// Animated conflict effects on the globe: explosions, missile and supply arcs, pulses when
// territory changes hands, smoke after sabotage, flickers where rebels fight, and blockades.
// Everything here is decoration: it reads the game state and never changes it.
import * as THREE from 'three';
import { geoContains } from 'd3-geo';

const DEG = Math.PI / 180;

function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * ctx: { scene, camera, lonLatToVec3, byIso, projection, getGame, playerIso, claimOf(w), running, speed, lite }
 *   claimOf(w) -> { victim, cx, cy, r } in map-texture pixels, or null: the land the attacker holds.
 */
export function createWarFx(ctx) {
  const { scene, lonLatToVec3, byIso, projection } = ctx;
  const lite = ctx.lite;
  const group = new THREE.Group();
  group.renderOrder = 5;
  scene.add(group);

  const flashTex = glowTexture([[0, 'rgba(255,255,235,1)'], [0.2, 'rgba(255,220,120,0.95)'], [0.45, 'rgba(255,110,30,0.6)'], [0.75, 'rgba(200,30,10,0.18)'], [1, 'rgba(120,0,0,0)']]);
  const smokeTex = glowTexture([[0, 'rgba(70,70,70,0.85)'], [0.5, 'rgba(60,60,60,0.45)'], [1, 'rgba(40,40,40,0)']]);
  const dotTex = glowTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']]);

  // ---- Pools ----
  const pool = (n, make) => {
    const items = [];
    for (let i = 0; i < n; i++) { const o = make(); o.visible = false; o.userData.life = 0; group.add(o); items.push(o); }
    return {
      items,
      take() { const o = items.find((x) => !x.visible) || items.reduce((a, b) => (a.userData.age / a.userData.life > b.userData.age / b.userData.life ? a : b)); o.visible = true; o.userData.age = 0; return o; },
    };
  };
  const flashes = pool(lite ? 40 : 90, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
  const smokes = pool(lite ? 24 : 50, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true })));
  const ARC_N = 48;
  const arcs = pool(lite ? 10 : 20, () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    line.frustumCulled = false;
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    line.add(head);
    line.userData.head = head;
    return line;
  });
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64);
  const rings = pool(8, () => new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })));

  // ---- Country geometry helpers ----
  const interior = new Map(); // iso -> random [lon, lat] points inside the country
  function pointsIn(iso) {
    if (interior.has(iso)) return interior.get(iso);
    const c = byIso.get(iso);
    const pts = [];
    if (c) {
      const [[w, s], [e, n]] = c.bounds;
      const east = e < w ? e + 360 : e;
      for (let tries = 0; pts.length < 60 && tries < 4000; tries++) {
        let lon = w + Math.random() * (east - w);
        if (lon > 180) lon -= 360;
        const u = Math.random();
        const lat = Math.asin(Math.sin(s * DEG) + u * (Math.sin(n * DEG) - Math.sin(s * DEG))) / DEG; // uniform by area
        if (geoContains(c.feature, [lon, lat])) pts.push([lon, lat]);
      }
      if (!pts.length) pts.push(c.anchor);
    }
    interior.set(iso, pts);
    return pts;
  }
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const jitter = ([lon, lat], d) => [lon + (Math.random() - 0.5) * d, lat + (Math.random() - 0.5) * d];
  /** Angular radius of a country, in radians. */
  const radiusOf = (iso) => { const c = byIso.get(iso); return c ? Math.sqrt(c.area / Math.PI) : 0.02; };
  const scaleFor = (iso, k = 1) => THREE.MathUtils.clamp(radiusOf(iso) * 0.35, 0.012, 0.04) * k;

  /** A point in the victim near the front line of the attacker's advance. */
  function nearFront(w, victimIso) {
    const pts = pointsIn(victimIso);
    const claim = ctx.claimOf(w);
    if (!claim || claim.victim !== victimIso) return pick(pts);
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < 7; i++) {
      const p = pick(pts);
      const [x, y] = projection(p);
      const d = Math.abs(Math.hypot(x - claim.cx, y - claim.cy) - claim.r) + Math.random() * claim.r * 0.15;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // ---- Spawners ----
  const tmp = new THREE.Vector3();
  function explode(lonlat, size, opts = {}) {
    const s = flashes.take();
    lonLatToVec3(lonlat[0], lonlat[1], 1.002, s.position);
    s.userData.life = opts.life || 0.55 + Math.random() * 0.5;
    s.userData.size = size * (0.7 + Math.random() * 0.6);
    s.material.color.set(opts.color || 0xffffff);
    s.userData.flicker = !!opts.flicker;
    if (!opts.noSmoke && Math.random() < 0.35) puff(lonlat, size * 1.3, 1.6);
  }
  function puff(lonlat, size, life = 3) {
    const s = smokes.take();
    lonLatToVec3(lonlat[0], lonlat[1], 1.003, s.position);
    s.userData.base = s.position.clone();
    s.userData.life = life * (0.8 + Math.random() * 0.4);
    s.userData.size = size;
    s.material.rotation = Math.random() * Math.PI * 2;
  }
  /** A great-circle arc raised above the globe, flown by a glowing head. */
  function arc(fromLL, toLL, opts = {}) {
    const a = lonLatToVec3(fromLL[0], fromLL[1], 1, new THREE.Vector3());
    const b = lonLatToVec3(toLL[0], toLL[1], 1, new THREE.Vector3());
    const ang = a.angleTo(b);
    if (ang < 0.004) return;
    const line = arcs.take();
    const pos = line.geometry.attributes.position;
    const h = (opts.height ?? 0.05) + ang * 0.12;
    for (let i = 0; i < ARC_N; i++) {
      const t = i / (ARC_N - 1);
      tmp.copy(a).lerp(b, t);
      if (tmp.lengthSq() < 1e-6) tmp.set(0, 1, 0); // antipodal: never in practice
      tmp.setLength(1.002 + h * Math.sin(Math.PI * t));
      pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    pos.needsUpdate = true;
    line.geometry.computeBoundingSphere();
    line.material.color.set(opts.color || 0xffc46b);
    line.userData.life = opts.life || 0.9 + ang * 1.4;
    line.userData.trail = opts.trail || 14;
    line.userData.onArrive = opts.onArrive || null;
    line.userData.headSize = opts.headSize || 0.012;
    line.userData.head.material.color.set(opts.headColor || opts.color || 0xffe2a8);
    line.geometry.setDrawRange(0, 0);
  }
  function pulse(iso, color = '#ff3b3b') {
    const c = byIso.get(iso);
    if (!c) return;
    for (let k = 0; k < 2; k++) {
      const m = rings.take();
      lonLatToVec3(c.anchor[0], c.anchor[1], 1.003, m.position);
      m.lookAt(tmp.copy(m.position).multiplyScalar(2));
      m.material.color.set(color);
      m.userData.life = 1.8;
      m.userData.age = -k * 0.45;
      m.userData.size = THREE.MathUtils.clamp(radiusOf(iso) * 1.6, 0.03, 0.35);
    }
  }

  // Lingering effects: smoke columns after sabotage.
  const emitters = []; // { iso, until, rate }

  // ---- Blockades (trade wars): a ring of ship lights off the target's coast ----
  let blockade = null;
  let blockadeSig = '';
  function rebuildBlockade(wars) {
    const sig = wars.map((w) => `${w.id}`).join(',');
    if (sig === blockadeSig) return;
    blockadeSig = sig;
    if (blockade) { group.remove(blockade); blockade.geometry.dispose(); blockade = null; }
    const pos = [];
    for (const w of wars) {
      const iso = side(w.defender);
      const c = byIso.get(iso);
      if (!c) continue;
      const ctr = lonLatToVec3(c.anchor[0], c.anchor[1], 1, new THREE.Vector3());
      const R = radiusOf(iso) * 1.35 + 0.03;
      const n = 18;
      // A circle around the country, kept only where it lies over the sea.
      const east = new THREE.Vector3(0, 1, 0).cross(ctr).normalize();
      if (east.lengthSq() < 0.5) east.set(1, 0, 0);
      const north = ctr.clone().cross(east).normalize();
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const dir = east.clone().multiplyScalar(Math.cos(t)).addScaledVector(north, Math.sin(t));
        const p = ctr.clone().multiplyScalar(Math.cos(R)).addScaledVector(dir, Math.sin(R)).setLength(1.003);
        const ll = [Math.atan2(-p.z, p.x) / DEG, Math.asin(THREE.MathUtils.clamp(p.y, -1, 1)) / DEG];
        let land = false;
        for (const other of byIso.values()) {
          const [[w0, s0], [e0, n0]] = other.bounds;
          if (ll[1] < s0 || ll[1] > n0) continue;
          if (e0 >= w0 && (ll[0] < w0 || ll[0] > e0)) continue;
          if (geoContains(other.feature, ll)) { land = true; break; }
        }
        if (!land) pos.push(p.x, p.y, p.z);
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blockade = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, color: 0x6fd6ff, size: 0.018, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    group.add(blockade);
  }

  // ---- Driving it from the game ----
  let game = null;
  let seenWars = new Set();
  let clock = 0;
  const side = (s) => (s === 'player' ? ctx.playerIso() : s);
  // How many to spawn this frame (a whole number, right on average at any frame rate).
  const count = (perSec, dt, k) => { const x = perSec * dt * k; return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); };
  const rate = (perSec, dt, k) => count(perSec, dt, k) > 0;

  function sync(g) {
    if (g !== game) {
      game = g;
      seenWars = new Set(g ? g.activeWars.map((w) => w.id) : []);
      if (g?.fx) g.fx.length = 0;
      emitters.length = 0;
      return;
    }
    if (!g) return;
    // New wars flash red over the country attacked.
    for (const w of g.activeWars) {
      if (seenWars.has(w.id)) continue;
      seenWars.add(w.id);
      pulse(side(w.defender), '#ff3b3b');
    }
    // One-off moments the game queued.
    const list = g.fx || [];
    for (const f of list) {
      if (f.type === 'pulse') pulse(f.iso, f.color);
      else if (f.type === 'smoke') emitters.push({ iso: f.iso, until: clock + 9, rate: 2.5 });
      else if (f.type === 'blast' && byIso.get(f.iso)) {
        // A bombing or raid: a few big flashes in one spot, then smoke.
        const at = pick(pointsIn(f.iso));
        const size = scaleFor(f.iso, 1.6);
        for (let i = 0; i < 2 + (f.n || 1) * 2; i++) setTimeout(() => explode(jitter(at, 0.25), size * (0.8 + Math.random() * 0.5), { color: i ? 0xffd08a : 0xffffff }), i * 140);
        emitters.push({ iso: f.iso, until: clock + 5, rate: 1.2, at });
      }
      else if (f.type === 'shipment') {
        const a = byIso.get(side(f.from));
        const b = byIso.get(side(f.to));
        if (a && b) for (let i = 0; i < 3; i++) setTimeout(() => arc(a.anchor, jitter(b.anchor, 1), { color: 0x58c8ff, headColor: 0xb8ecff, life: 2.6, trail: 22, height: 0.04, headSize: 0.016 }), i * 350);
      }
    }
    list.length = 0; // consumed
  }

  function spawn(dt) {
    const g = game;
    if (!g || g.over) return;
    const k = ctx.running() ? Math.min(1.6, 0.6 + 0.4 * ctx.speed()) : 0.15; // much calmer while paused
    const wars = g.activeWars;
    const me = ctx.playerIso();
    for (const w of wars) {
      const A = side(w.attacker);
      const D = side(w.defender);
      const ca = byIso.get(A);
      const cd = byIso.get(D);
      if (!ca || !cd) continue;
      const mine = w.attacker === 'player' || w.defender === 'player';
      const busy = (mine ? 1 : 0.6) * (w.commit === 'limited' ? 0.6 : w.commit === 'total' ? 1.4 : 1);
      const far = ca.anchor && cd.anchor ? lonLatToVec3(ca.anchor[0], ca.anchor[1]).angleTo(lonLatToVec3(cd.anchor[0], cd.anchor[1])) : 0;
      const sizeD = scaleFor(D);
      const sizeA = scaleFor(A);
      // Attacks come from the launch point (a base or overseas land) when there is one.
      const from = w.launch?.c || ca.anchor;
      if (w.goal === 'punitive') {
        // Air and missile strikes across the target.
        if (rate(1.6, dt, k * busy)) arc(jitter(from, w.launch ? 0.6 : 2), pick(pointsIn(D)), { onArrive: (ll) => { explode(ll, sizeD * 1.2); if (Math.random() < 0.5) explode(jitter(ll, 0.6), sizeD * 0.8); } });
        for (let i = count(2.2, dt, k * busy); i > 0; i--) explode(pick(pointsIn(D)), sizeD);
      } else if (w.goal === 'trade') {
        // A blockade: occasional strikes on coastal targets.
        if (rate(0.5, dt, k * busy)) explode(pick(pointsIn(D)), sizeD * 0.8);
      } else {
        // A ground war: shelling along the front, and long-range strikes behind the lines both ways.
        // Landing craft and troopships streaming in from the sea, heaviest while the beachhead is fought for.
        if (w.amphibious && rate(w.progress < 20 ? 0.9 : 0.3, dt, k * busy)) arc(jitter(from, w.launch ? 0.6 : 3), nearFront(w, D), { color: 0x9ad0ff, headColor: 0xe0f2ff, life: 2.4, trail: 26, height: 0.015, headSize: 0.011, onArrive: (ll) => explode(ll, sizeD * 0.6, { noSmoke: true }) });
        for (let i = count(4, dt, k * busy); i > 0; i--) explode(jitter(nearFront(w, D), 0.4), sizeD * 0.75, { noSmoke: Math.random() < 0.5 });
        if (rate(far > 0.25 ? 0.6 : 0.25, dt, k * busy)) arc(jitter(from, w.launch ? 0.6 : 2), pick(pointsIn(D)), { onArrive: (ll) => explode(ll, sizeD * 1.1) });
        if (rate(w.progress < 0 ? 0.5 : 0.2, dt, k * busy)) arc(jitter(cd.anchor, 2), pick(pointsIn(A)), { color: 0xff8c6b, onArrive: (ll) => explode(ll, sizeA * 1.1) });
        // Allies' arms deliveries to a side that is getting outside help.
        if (w.aid?.defender > 30 && rate(0.12, dt, k)) {
          const helper = (w.allies?.defender || []).map(side).find((x) => byIso.has(x));
          const from = helper ? byIso.get(helper).anchor : jitter(cd.anchor, 12);
          arc(from, jitter(cd.anchor, 1), { color: 0x58c8ff, headColor: 0xb8ecff, life: 2.8, trail: 22, height: 0.04, headSize: 0.014 });
        }
      }
    }
    rebuildBlockade(wars.filter((w) => w.goal === 'trade'));

    // Rebels and insurgents: scattered small flickers.
    for (const n of Object.values(g.diplomacy.nations)) {
      const level = Math.max((n.unrest || 0) / 100, n.puppet?.unrest || 0);
      if (level < 0.2 || n.removed) continue;
      for (let i = count(2 * level, dt, k); i > 0; i--) {
        // Skirmishes: a few quick flashes close together.
        const at = pick(pointsIn(n.iso));
        for (let j = 0; j < 3; j++) explode(jitter(at, 0.8), scaleFor(n.iso, 0.75), { color: 0xffc060, life: 0.45 + j * 0.15, noSmoke: j > 0, flicker: true });
      }
    }
    // Insurgents in land you annexed or took (a taken region sits on the side nearest you).
    const meC = byIso.get(me)?.anchor;
    for (const o of g.occupied || []) {
      if (o.lost || o.unrest < 0.2 || !byIso.has(o.iso)) continue;
      for (let i = count(2.4 * o.unrest, dt, k); i > 0; i--) {
        let at = pick(pointsIn(o.iso));
        if (o.kind === 'territory' && meC) {
          const d2 = (p) => (p[0] - meC[0]) ** 2 + (p[1] - meC[1]) ** 2;
          for (let t = 0; t < 5; t++) { const q = pick(pointsIn(o.iso)); if (d2(q) < d2(at)) at = q; }
        }
        for (let j = 0; j < 3; j++) explode(jitter(at, 0.8), scaleFor(o.iso, 0.75), { color: 0xffc060, life: 0.45 + j * 0.15, noSmoke: j > 0, flicker: true });
      }
    }
    // Smoke columns after sabotage.
    for (let i = emitters.length - 1; i >= 0; i--) {
      const e = emitters[i];
      if (clock > e.until) { emitters.splice(i, 1); continue; }
      if (rate(e.rate, dt, 1)) {
        const p = jitter(e.at || pick(pointsIn(e.iso).slice(0, 3)), e.at ? 0.2 : 0.5);
        puff(p, scaleFor(e.iso, 1.4), 3.5);
        if (Math.random() < 0.25) explode(p, scaleFor(e.iso, 0.7), { noSmoke: true });
      }
    }
  }

  function animate(dt) {
    clock += dt;
    // Size things against the camera so they stay readable from far away without swamping close-ups.
    const alt = ctx.camera.position.length() - 1;
    const zoomK = THREE.MathUtils.clamp(0.55 + alt * 0.28, 0.45, 1.4);
    for (const s of flashes.items) {
      if (!s.visible) continue;
      const u = (s.userData.age += dt) / s.userData.life;
      if (u >= 1) { s.visible = false; continue; }
      const grow = u < 0.15 ? u / 0.15 : 1 + (u - 0.15) * 0.4;
      s.scale.setScalar(s.userData.size * grow * zoomK);
      s.material.opacity = (u < 0.15 ? 1 : 1 - (u - 0.15) / 0.85) * (s.userData.flicker ? 0.5 + 0.5 * Math.random() : 1);
    }
    for (const s of smokes.items) {
      if (!s.visible) continue;
      const u = (s.userData.age += dt) / s.userData.life;
      if (u >= 1) { s.visible = false; continue; }
      s.position.copy(s.userData.base).setLength(1.003 + u * 0.02);
      s.scale.setScalar(s.userData.size * (0.6 + u * 1.6) * zoomK);
      s.material.opacity = 0.55 * (u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8);
    }
    for (const line of arcs.items) {
      if (!line.visible) continue;
      const d = line.userData;
      const u = (d.age += dt) / d.life;
      const headI = Math.min(ARC_N - 1, Math.floor(u * (ARC_N - 1)));
      if (u >= 1) {
        if (d.onArrive) {
          const p = line.geometry.attributes.position;
          tmp.set(p.getX(ARC_N - 1), p.getY(ARC_N - 1), p.getZ(ARC_N - 1)).normalize();
          d.onArrive([Math.atan2(-tmp.z, tmp.x) / DEG, Math.asin(THREE.MathUtils.clamp(tmp.y, -1, 1)) / DEG]);
          d.onArrive = null;
        }
        // Let the tail run out after the head lands.
        const tailU = (u - 1) * (ARC_N - 1);
        const start = Math.max(0, ARC_N - 1 - d.trail + Math.floor(tailU));
        if (start >= ARC_N - 1) { line.visible = false; continue; }
        line.geometry.setDrawRange(start, ARC_N - start);
        d.head.visible = false;
        line.material.opacity = 0.9;
        continue;
      }
      const start = Math.max(0, headI - d.trail);
      line.geometry.setDrawRange(start, headI - start + 1);
      line.material.opacity = 0.9;
      const p = line.geometry.attributes.position;
      d.head.visible = true;
      d.head.position.set(p.getX(headI), p.getY(headI), p.getZ(headI));
      d.head.scale.setScalar(d.headSize * zoomK);
    }
    for (const m of rings.items) {
      if (!m.visible) continue;
      const u = (m.userData.age += dt) / m.userData.life;
      if (u >= 1) { m.visible = false; continue; }
      const v = Math.max(0, u);
      m.scale.setScalar(Math.max(0.001, m.userData.size * (0.15 + v)));
      m.material.opacity = u < 0 ? 0 : 0.85 * (1 - v);
    }
    if (blockade) blockade.material.opacity = 0.55 + 0.45 * Math.sin(clock * 3);
  }

  return {
    update(dt) {
      const g = ctx.getGame();
      sync(g);
      spawn(dt);
      animate(dt);
    },
    stats: () => ({ flashes: flashes.items.filter((x) => x.visible).length, smokes: smokes.items.filter((x) => x.visible).length, arcs: arcs.items.filter((x) => x.visible).length }),
    pulse,
    explode,
    arc,
  };
}
