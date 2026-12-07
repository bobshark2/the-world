// The globe's living layer: the sun moving over a night side where cities glow, shipping lanes to your
// trade partners, and rings spreading from where big events start. All of it reads the game (the economy,
// diplomacy, wars and the timeline's ripples in game.fx) and never changes it.
import * as THREE from 'three';
import { geoContains, geoEquirectangular, geoPath } from 'd3-geo';
import { mapValues, MIG_KINDS } from './game/mapData.js';
import { change12 } from './game/commodities.js';
import { startingSectors } from './game/sectors.js';
import { visuals, onVisualsChange } from './visuals.js';

const DEG = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;

/**
 * ctx: { scene, camera, renderer, lonLatToVec3, byIso, globeUniforms, getGame, playerIso, running, speed, lite }
 * Call update(dt) every frame BEFORE warFx.update (which empties game.fx). shake() gives a camera offset.
 */
export function createGlobeFx(ctx) {
  const { scene, camera, lonLatToVec3, byIso, globeUniforms, lite } = ctx;
  const motion = () => !visuals.reducedMotion;
  let clock = 0;
  let game = null;

  // ======================= Sun and night =======================
  // The sun goes round about every two minutes of play (faster at higher speeds, still while paused);
  // its latitude follows the season. It starts so the night side shows just east of the opening view.
  let sunLon = -40;
  let dayNight = visuals.dayNight ? 1 : 0;
  function updateSun(dt) {
    const g = game;
    if (g && ctx.running() && motion()) sunLon -= (360 / 120) * dt * Math.min(3, 0.5 + 0.5 * ctx.speed());
    else if (!g && motion()) sunLon -= (360 / 240) * dt; // a slow turn on the start screen
    sunLon = ((sunLon + 540) % 360) - 180;
    const moy = g ? ((g.month % 12) + 12) % 12 : 0;
    const decl = 23.44 * Math.sin(((moy - 2.7) / 12) * Math.PI * 2); // highest in late June
    lonLatToVec3(sunLon, decl, 1, globeUniforms.sunDir.value);
    const want = visuals.dayNight ? 1 : 0;
    dayNight += clamp(want - dayNight, -dt * 1.5, dt * 1.5);
    globeUniforms.dayNight.value = dayNight;
  }

  // ======================= City lights =======================
  // Points spread over each country: clustered around a few "cities" (more for bigger populations), plus a
  // thin rural scatter. Brightness per country lives in a small texture the shader reads, so changing it
  // is one tiny upload: richer countries glow brighter, recessions dim, energy shocks and wars flicker.
  const MAX_C = 512;
  const isoIndex = new Map();
  const lightData = new Uint8Array(MAX_C * 4);
  const lightTex = new THREE.DataTexture(lightData, MAX_C, 1, THREE.RGBAFormat);
  lightTex.needsUpdate = true;
  const level = new Float32Array(MAX_C); // smoothed brightness 0..1.5
  const flick = new Float32Array(MAX_C); // smoothed flicker 0..1
  const target = new Float32Array(MAX_C);
  const flickTarget = new Float32Array(MAX_C);
  const lightMat = new THREE.ShaderMaterial({
    uniforms: {
      sunDir: globeUniforms.sunDir, dayNight: globeUniforms.dayNight, levels: { value: lightTex },
      time: { value: 0 }, scale: { value: 1 }, still: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float cidx;
      attribute vec2 seed; // x: size, y: random 0..1
      uniform sampler2D levels;
      uniform vec3 sunDir;
      uniform float dayNight, time, scale, still;
      varying float vA;
      void main() {
        vec4 lv = texture2D(levels, vec2((cidx + 0.5) / ${MAX_C}.0, 0.5));
        float lvl = lv.r * 1.6;  // brightness
        float fl = lv.g;         // flicker
        float night = smoothstep(0.06, -0.18, dot(normalize(position), sunDir)) * dayNight;
        // Flicker: lights drop out in random bursts; with reduced motion they just dim.
        float tick = floor(time * (5.0 + seed.y * 4.0) + seed.y * 37.0);
        float r = fract(sin(tick * 12.9898 + seed.y * 78.233) * 43758.5453);
        float out_ = still > 0.5 ? fl * 0.45 : fl * step(r, 0.55);
        vA = night * clamp(lvl * (0.55 + 0.45 * seed.y), 0.0, 1.6) * (1.0 - out_);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = vA > 0.003 ? seed.x * scale / -mv.z : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * a * vA, 1.0);
      }`,
  });
  let lights = null;
  const lightQueue = []; // isos still to place
  const lightPos = [];
  const lightIdx = [];
  const lightSeed = [];
  let lightsDirty = false;
  function indexOf(iso) {
    if (!isoIndex.has(iso) && isoIndex.size < MAX_C) isoIndex.set(iso, isoIndex.size);
    return isoIndex.get(iso);
  }
  function startLights() {
    if (lightQueue.length || lights) return;
    for (const [iso, c] of byIso) if (c.stats?.population > 0 && c.name !== 'Antarctica') lightQueue.push(iso);
    lightQueue.sort((a, b) => byIso.get(b).stats.population - byIso.get(a).stats.population);
  }
  const randIn = (c) => {
    const [[w, s], [e, n]] = c.bounds;
    const east = e < w ? e + 360 : e;
    for (let i = 0; i < 400; i++) {
      let lon = w + Math.random() * (east - w);
      if (lon > 180) lon -= 360;
      const lat = Math.asin(Math.sin(s * DEG) + Math.random() * (Math.sin(n * DEG) - Math.sin(s * DEG))) / DEG;
      if (geoContains(c.feature, [lon, lat])) return [lon, lat];
    }
    return null;
  };
  const tmpV = new THREE.Vector3();
  function placeCountry(iso) {
    const c = byIso.get(iso);
    const idx = indexOf(iso);
    if (!c || idx === undefined) return;
    const popM = c.stats.population / 1e6;
    const total = Math.round(clamp(Math.sqrt(popM) * (lite ? 5 : 9), 3, lite ? 90 : 180));
    const nCities = Math.max(1, Math.round(Math.sqrt(total) * 0.9));
    const spread = clamp(Math.sqrt(c.area || 0.001) * 18, 0.25, 2.2); // degrees, by country size
    const cities = [];
    for (let i = 0; i < nCities; i++) { const p = randIn(c); if (p) cities.push([p, 1 / (i + 1)]); }
    if (!cities.length) cities.push([c.anchor, 1]);
    const add = (lon, lat, size) => {
      lonLatToVec3(lon, lat, 1.0015, tmpV);
      lightPos.push(tmpV.x, tmpV.y, tmpV.z);
      lightIdx.push(idx);
      lightSeed.push(size, Math.random());
    };
    // Cities: the first is the biggest; points bunch near each centre.
    const wsum = cities.reduce((a, x) => a + x[1], 0);
    let placed = 0;
    for (const [[lon, lat], w] of cities) {
      const k = Math.max(1, Math.round((total * 0.8 * w) / wsum));
      const r = spread * (0.15 + 0.5 * w);
      for (let i = 0; i < k; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = r * Math.sqrt(-Math.log(1 - Math.random() * 0.95)) * 0.5;
        const p = [lon + (Math.cos(a) * d) / Math.max(0.2, Math.cos(lat * DEG)), clamp(lat + Math.sin(a) * d, -85, 85)];
        if (i && !geoContains(c.feature, p)) continue;
        add(p[0], p[1], (i === 0 ? 16 : 7 + 6 * Math.random()) * (0.7 + 0.5 * w));
        placed++;
      }
    }
    // Countryside.
    for (let i = 0; i < total - placed; i++) { const p = randIn(c); if (p) add(p[0], p[1], 4 + 3 * Math.random()); }
    lightsDirty = true;
  }
  function buildLightsStep() {
    if (!lightQueue.length) return;
    const t0 = performance.now();
    while (lightQueue.length && performance.now() - t0 < 6) placeCountry(lightQueue.shift());
    if (lightsDirty && (!lightQueue.length || lightPos.length / 3 - (lights?.geometry.attributes.position.count || 0) > 600)) {
      lightsDirty = false;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(lightPos, 3));
      g.setAttribute('cidx', new THREE.Float32BufferAttribute(lightIdx, 1));
      g.setAttribute('seed', new THREE.Float32BufferAttribute(lightSeed, 2));
      if (lights) { lights.geometry.dispose(); lights.geometry = g; }
      else {
        lights = new THREE.Points(g, lightMat);
        lights.renderOrder = 2;
        lights.frustumCulled = false;
        scene.add(lights);
      }
    }
  }

  // What each country's lights should be, from the sim. Recomputed once a month.
  const oilRentsOf = new Map();
  const importerOf = (iso) => {
    if (!oilRentsOf.has(iso)) { const c = byIso.get(iso); oilRentsOf.set(iso, c?.stats ? startingSectors(c.stats).oilRents || 0 : 0); }
    return clamp(1 - oilRentsOf.get(iso) / 4, 0, 1);
  };
  function wealthGlow(st) {
    const perHead = st.gdp / Math.max(1, st.population);
    return clamp((Math.log10(Math.max(300, perHead)) - 2.6) / 2.1, 0.12, 1);
  }
  /** How the economy moves the lights: 1 normal; a recession dims (to ~0.5), a boom brightens a little. */
  const econGlow = (growth, slack) => clamp(1 + 0.09 * clamp(growth, -6, 5) - 0.05 * Math.max(0, slack), 0.45, 1.3);
  let lightMonth = -1;
  function lightTargets() {
    const g = game;
    target.fill(0);
    flickTarget.fill(0);
    if (!g) {
      for (const [iso, i] of isoIndex) { const c = byIso.get(iso); if (c?.stats) target[i] = wealthGlow(c.stats); }
      return;
    }
    const vals = mapValues(g);
    const me = ctx.playerIso();
    const oilMove = g.world.commodities ? change12(g.world.commodities, 'oil') : 0;
    const atWar = new Map();
    for (const w of g.activeWars) {
      for (const [s, k] of [[w.attacker, 0.25], [w.defender, 0.7]]) {
        const iso = s === 'player' ? me : s;
        atWar.set(iso, Math.max(atWar.get(iso) || 0, k));
      }
    }
    const e = g.economy;
    const myGlow = econGlow(e.gdpGrowth, e.unemployment - e.naturalUnemployment);
    for (const [iso, i] of isoIndex) {
      const c = byIso.get(iso);
      if (!c?.stats) continue;
      const mine = iso === me || g.annexed?.[iso] === me;
      const v = vals[iso];
      const base = wealthGlow(c.stats);
      let glow;
      if (mine) glow = myGlow;
      else if (v) glow = econGlow(v.growth - 2.2, v.unemployment - (c.stats.unemployment ?? 6)); // others: their growth around a normal ~2%
      else glow = g.annexed?.[iso] ? 0.6 : 1;
      const war = atWar.get(iso) || 0;
      target[i] = base * glow * (1 - 0.35 * war);
      // Flicker: dear oil for importers, sabotaged power, war on their soil.
      let f = Math.max(0, oilMove - 0.25) * 1.2 * importerOf(iso) + war * 0.8;
      if (mine) {
        if (e.sectors?.shocks?.some((s) => s.key === 'energy' && s.size < 0)) f = Math.max(f, 0.6);
        if (g.economy.recession) f += 0.05;
      }
      flickTarget[i] = clamp(f, 0, 0.85);
    }
  }
  function updateLights(dt) {
    if (!lights && !lightQueue.length && visuals.dayNight) startLights();
    if (lightQueue.length) buildLightsStep();
    const m = game ? game.month : -2;
    if (m !== lightMonth || lightMonth === -1) { lightMonth = m; lightTargets(); }
    // Lights change gradually: about three seconds to settle (instant with reduced motion).
    const k = motion() ? 1 - Math.exp(-dt / 1.2) : 1;
    let changed = false;
    for (const i of isoIndex.values()) {
      const l = level[i] + (target[i] - level[i]) * k;
      const f = flick[i] + (flickTarget[i] - flick[i]) * k;
      if (Math.abs(l - level[i]) > 1e-4 || Math.abs(f - flick[i]) > 1e-4) changed = true;
      level[i] = l;
      flick[i] = f;
      lightData[i * 4] = clamp(Math.round((l / 1.6) * 255), 0, 255);
      lightData[i * 4 + 1] = Math.round(f * 255);
    }
    if (changed) lightTex.needsUpdate = true;
    lightMat.uniforms.time.value = clock;
    lightMat.uniforms.still.value = motion() ? 0 : 1;
    lightMat.uniforms.scale.value = ctx.renderer.getPixelRatio() * (window.innerHeight / 900) * 1.35;
    if (lights) lights.visible = dayNight > 0.01;
  }

  // ======================= Trade lanes =======================
  // Raised great-circle ribbons from you to your biggest partners. Width and the number of ships follow
  // each partner's share of your trade. Tariffs thin a lane and turn it amber; a trade war turns it red
  // and slows it; sanctions or a war between you break it in the middle.
  const LANE_N = lite ? 8 : 12;
  const SEG = 40;
  const laneMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, still: { value: 0 }, opacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 rgba;
      attribute vec3 lane; // x: 0..1 along, y: flow speed, z: broken
      varying vec4 vC;
      varying vec3 vL;
      varying float vSide;
      attribute float side_;
      void main() { vC = rgba; vL = lane; vSide = side_; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time, still, opacity;
      varying vec4 vC;
      varying vec3 vL;
      varying float vSide;
      void main() {
        float t = vL.x;
        if (vL.z > 0.5 && abs(t - 0.5) < 0.09) discard; // broken lane
        float edge = 1.0 - abs(vSide);                     // soft edges across the ribbon
        float ends = smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
        float flow = still > 0.5 ? 0.75 : 0.55 + 0.45 * smoothstep(0.35, 0.5, fract(t * 9.0 - time * vL.y));
        gl_FragColor = vec4(vC.rgb, vC.a * edge * ends * flow * opacity);
      }`,
  });
  const shipMat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 1 }, opacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 rgba;
      attribute float size;
      uniform float scale;
      varying vec4 vC;
      void main() {
        vC = rgba;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float opacity;
      varying vec4 vC;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vC.rgb, vC.a * a * opacity);
      }`,
  });
  let laneMesh = null;
  let ships = null;
  let laneList = []; // { pts: Vector3[], speed, broken, color, n, phase[] }
  let laneSig = '';
  let laneFade = 0;
  const COLORS = {
    open: new THREE.Color('#3fd0c9'), deal: new THREE.Color('#6cf0b0'), tariff: new THREE.Color('#ffb347'), war: new THREE.Color('#ff4040'),
  };

  /** Which lanes to draw and how, straight from diplomacy and the wars. */
  function laneSpecs(g) {
    const d = g.diplomacy;
    const policy = g.economy.policy;
    const me = ctx.playerIso();
    const warWith = new Set();
    for (const w of g.activeWars) {
      const a = w.attacker === 'player' ? me : w.attacker;
      const b = w.defender === 'player' ? me : w.defender;
      if (a === me) warWith.add(b);
      if (b === me) warWith.add(a);
    }
    const all = d.partners(policy, 400).filter((p) => !p.removed && !g.annexed?.[p.iso] && byIso.has(p.iso));
    const top = all.slice(0, LANE_N);
    // Partners cut off by sanctions or war still get a (broken) lane if they'd otherwise be big partners.
    const cut = all.filter((p) => !top.includes(p) && (p.sanctioned || p.sanctionsUs || warWith.has(p.iso)) && p.share / 0.05 >= (top[top.length - 1]?.share || 0)).slice(0, 3);
    const maxShare = Math.max(...top.map((p) => p.share), 1e-6);
    const highTariffs = (policy.tariffs ?? 3) >= 15;
    return [...top, ...cut].map((p) => {
      const sanctions = p.sanctioned || p.sanctionsUs || warWith.has(p.iso);
      const tradeWar = !sanctions && p.theirTariff >= 2 && p.tariff >= 1;
      const tariffs = !sanctions && !tradeWar && (p.tariff > 0 || p.theirTariff > 0 || (highTariffs && !d.freeTrade(p)));
      const vol = Math.sqrt(Math.min(1, (sanctions ? p.share / 0.05 : p.share) / maxShare));
      const kind = sanctions ? 'cut' : tradeWar ? 'tradeWar' : tariffs ? 'tariff' : d.freeTrade(p) ? 'deal' : 'open';
      return { iso: p.iso, vol, kind };
    });
  }

  function buildLanes(specs) {
    const me = byIso.get(ctx.playerIso());
    if (laneMesh) { scene.remove(laneMesh); laneMesh.geometry.dispose(); laneMesh = null; }
    if (ships) { scene.remove(ships); ships.geometry.dispose(); ships = null; }
    laneList = [];
    if (!me || !specs.length) return;
    const a = lonLatToVec3(me.anchor[0], me.anchor[1], 1, new THREE.Vector3());
    const pos = [];
    const rgba = [];
    const lane = [];
    const sideA = [];
    const index = [];
    const up = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const across = new THREE.Vector3();
    for (const s of specs) {
      const c = byIso.get(s.iso);
      const b = lonLatToVec3(c.anchor[0], c.anchor[1], 1, new THREE.Vector3());
      const ang = a.angleTo(b);
      if (ang < 0.01) continue;
      const h = 0.012 + ang * 0.07;
      const pts = [];
      for (let i = 0; i < SEG; i++) {
        const t = i / (SEG - 1);
        const p = new THREE.Vector3().copy(a).lerp(b, t);
        if (p.lengthSq() < 1e-6) p.set(0, 1, 0);
        pts.push(p.setLength(1.003 + h * Math.sin(Math.PI * t)));
      }
      const look = {
        open: [COLORS.open, 1, 1, 0.55], deal: [COLORS.deal, 1, 1, 0.6], tariff: [COLORS.tariff, 0.6, 0.8, 0.6],
        tradeWar: [COLORS.war, 0.45, 0.35, 0.7], cut: [COLORS.war, 0.35, 0.2, 0.55],
      }[s.kind];
      const [col, widthK, speed, alpha] = look;
      const width = (0.0025 + 0.011 * s.vol) * widthK;
      const base = pos.length / 3;
      for (let i = 0; i < SEG; i++) {
        const p = pts[i];
        up.copy(p).normalize();
        dir.copy(pts[Math.min(SEG - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
        across.crossVectors(dir, up).normalize().multiplyScalar(width);
        for (const k of [-1, 1]) {
          pos.push(p.x + across.x * k, p.y + across.y * k, p.z + across.z * k);
          rgba.push(col.r, col.g, col.b, alpha);
          lane.push(i / (SEG - 1), speed, s.kind === 'cut' ? 1 : 0);
          sideA.push(k);
        }
        if (i < SEG - 1) { const q = base + i * 2; index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
      const nShips = s.kind === 'cut' ? 1 : Math.max(1, Math.round((lite ? 3 : 6) * s.vol * (s.kind === 'open' || s.kind === 'deal' ? 1 : 0.6)));
      laneList.push({ pts, speed: (0.05 + 0.04 / Math.max(0.3, ang)) * speed, broken: s.kind === 'cut', color: col, n: nShips, phase: Array.from({ length: nShips }, (_, i) => (i + Math.random() * 0.5) / nShips), size: 5 + 5 * s.vol });
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('rgba', new THREE.Float32BufferAttribute(rgba, 4));
    g.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 3));
    g.setAttribute('side_', new THREE.Float32BufferAttribute(sideA, 1));
    g.setIndex(index);
    laneMesh = new THREE.Mesh(g, laneMat);
    laneMesh.renderOrder = 3;
    laneMesh.frustumCulled = false;
    scene.add(laneMesh);
    const total = laneList.reduce((s, l) => s + l.n, 0);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    const sc = new Float32Array(total * 4);
    const ss = new Float32Array(total);
    let j = 0;
    for (const l of laneList) for (let i = 0; i < l.n; i++, j++) { sc.set([Math.min(1, l.color.r * 1.3 + 0.2), Math.min(1, l.color.g * 1.3 + 0.2), Math.min(1, l.color.b * 1.3 + 0.2), 0.95], j * 4); ss[j] = l.size; }
    sg.setAttribute('rgba', new THREE.BufferAttribute(sc, 4));
    sg.setAttribute('size', new THREE.BufferAttribute(ss, 1));
    ships = new THREE.Points(sg, shipMat);
    ships.renderOrder = 4;
    ships.frustumCulled = false;
    scene.add(ships);
  }

  const pAt = (pts, t, out) => {
    const x = t * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(x));
    return out.copy(pts[i]).lerp(pts[i + 1], x - i);
  };
  function updateLanes(dt) {
    const g = game;
    const show = !!g && visuals.lanes && !g.over && ctx.mapMode?.() !== 'migration'; // the Migration mode has its own arrows
    if (show) {
      const d = g.diplomacy;
      const sig = `${g.month}|${ctx.playerIso()}|${g.economy.policy.tariffs}|${g.activeWars.length}|${Object.values(d.nations).filter((n) => n.tariff || n.theirTariff || n.sanctioned || n.sanctionsUs).map((n) => `${n.iso}${n.tariff}${n.theirTariff}${+n.sanctioned}${+n.sanctionsUs}`).join(',')}`;
      if (sig !== laneSig) { laneSig = sig; buildLanes(laneSpecs(g)); }
    }
    laneFade += clamp((show ? 1 : 0) - laneFade, -dt * 2, dt * 2);
    laneMat.uniforms.opacity.value = laneFade;
    shipMat.uniforms.opacity.value = laneFade;
    laneMat.uniforms.time.value = clock;
    laneMat.uniforms.still.value = motion() ? 0 : 1;
    shipMat.uniforms.scale.value = ctx.renderer.getPixelRatio() * (window.innerHeight / 900) * 2.2;
    if (laneMesh) laneMesh.visible = laneFade > 0.01;
    if (!ships) return;
    ships.visible = laneFade > 0.01;
    if (!ships.visible) return;
    const pos = ships.geometry.attributes.position;
    const col = ships.geometry.attributes.rgba;
    const running = ctx.running() && motion();
    const k = running ? Math.min(3, 0.5 + 0.5 * ctx.speed()) : 0;
    let j = 0;
    for (const l of laneList) {
      for (let i = 0; i < l.n; i++, j++) {
        if (running) l.phase[i] = (l.phase[i] + dt * l.speed * k) % 1;
        // On a broken lane the ship turns back at the gap: it runs out and fades.
        let t = l.phase[i];
        let a = 0.95;
        if (l.broken) { t *= 0.4; a = 0.95 * (1 - l.phase[i] ** 3); }
        pAt(l.pts, t, tmpV);
        pos.setXYZ(j, tmpV.x, tmpV.y, tmpV.z);
        col.setW(j, a);
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // ======================= Migration arrows =======================
  // In the Migration map mode: an arrow for each big movement of people (game.migrationMap()), from where
  // they leave to where they go. Width follows how many a year; chevrons run along it toward the head.
  // Arrows between the same two countries bow to opposite sides, so coming and going don't overlap.
  const ARROW_N = lite ? 10 : 18;
  const arrowMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, still: { value: 0 }, opacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 rgba;
      attribute vec3 arr; // x: 0..1 along, y: chevrons along the body, z: 1 on the head
      attribute float side_;
      varying vec4 vC;
      varying vec3 vA;
      varying float vSide;
      void main() { vC = rgba; vA = arr; vSide = side_; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time, still, opacity;
      varying vec4 vC;
      varying vec3 vA;
      varying float vSide;
      void main() {
        float t = vA.x;
        float start = smoothstep(0.0, 0.1, t);
        float edge = 1.0 - 0.5 * pow(abs(vSide), 4.0);
        float body = 1.0;
        if (vA.z < 0.5) {
          float ph = fract(t * vA.y + abs(vSide) * 0.6 - (still > 0.5 ? 0.0 : time * 0.9));
          body = 0.5 + 0.5 * smoothstep(0.1, 0.25, ph) * smoothstep(0.75, 0.6, ph);
        }
        gl_FragColor = vec4(vC.rgb * (vA.z > 0.5 ? 1.15 : 1.0), vC.a * start * edge * body * opacity);
      }`,
  });
  let arrowMesh = null;
  let arrowSig = '';
  let arrowFade = 0;
  let arrowList = [];

  /** The biggest flows: the top few of each kind first, then the biggest of the rest. */
  function arrowSpecs(g) {
    const all = (g.migrationMap?.() || []).filter((f) => byIso.has(f.from) && byIso.has(f.to) && !g.annexed?.[f.from] && !g.annexed?.[f.to]);
    all.sort((a, b) => b.people - a.people);
    const pick = new Set();
    for (const k of Object.keys(MIG_KINDS)) all.filter((f) => f.kind === k).slice(0, lite ? 2 : 3).forEach((f) => pick.add(f));
    for (const f of all) { if (pick.size >= ARROW_N) break; pick.add(f); }
    return [...pick].slice(0, ARROW_N + 4);
  }

  function buildArrows(specs) {
    if (arrowMesh) { scene.remove(arrowMesh); arrowMesh.geometry.dispose(); arrowMesh = null; }
    arrowList = specs;
    if (!specs.length) return;
    // Width is relative to the flows that involve you; wars elsewhere can't drown them out.
    const max = Math.max(1, ...specs.filter((s) => s.kind !== 'world').map((s) => s.people));
    const pairs = new Map(); // arrows from the same place to the same place fan out
    const pos = [];
    const rgba = [];
    const arr = [];
    const sideA = [];
    const index = [];
    const up = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const across = new THREE.Vector3();
    const bow = new THREE.Vector3();
    const col = new THREE.Color();
    const SEGS = 36;
    for (const s of specs) {
      const ca = byIso.get(s.from);
      const cb = byIso.get(s.to);
      let a0 = lonLatToVec3(ca.anchor[0], ca.anchor[1], 1, new THREE.Vector3());
      const b0 = lonLatToVec3(cb.anchor[0], cb.anchor[1], 1, new THREE.Vector3());
      // People fleeing land you hold leave from that land: inside their old country, on the side facing you.
      if (s.kind === 'fled') a0 = b0.clone().lerp(a0, Math.min(0.5, 0.07 / Math.max(0.01, b0.angleTo(a0)))).normalize();
      const ang0 = a0.angleTo(b0);
      if (ang0 < 0.004) continue;
      // Pull both ends in a little, so the heads don't all pile onto one point.
      const trim = Math.min(0.015, ang0 * 0.08) / ang0;
      const a = a0.clone().lerp(b0, trim).normalize();
      const b = b0.clone().lerp(a0, trim).normalize();
      const ang = a.angleTo(b);
      const key = `${s.from}>${s.to}`;
      const nth = pairs.get(key) || 0;
      pairs.set(key, nth + 1);
      const vol = Math.min(s.kind === 'world' ? 0.7 : 1, Math.sqrt(s.people / max));
      const width = 0.0022 + 0.0085 * vol;
      const headLen = Math.min(0.3, (0.012 + width * 2.2) / Math.max(ang, 1e-3));
      const h = 0.01 + ang * 0.09;
      bow.crossVectors(a, b).normalize().multiplyScalar(Math.min(0.08, ang * 0.14) * (1 + 1.3 * nth) + 0.012 * nth);
      const at = (t, out) => {
        out.copy(a).lerp(b, t);
        if (out.lengthSq() < 1e-6) out.set(0, 1, 0);
        out.normalize().addScaledVector(bow, Math.sin(Math.PI * t));
        return out.setLength(1.004 + h * Math.sin(Math.PI * t));
      };
      // Along the arrow: the body, a shoulder (the same point twice: body width, then head width), the tip.
      const H = 1 - headLen;
      const ts = [];
      for (let i = 0; i <= SEGS; i++) ts.push([H * i / SEGS, width, 0]);
      ts.push([H, width * 2.7, 1], [1, 0, 1]);
      col.set(MIG_KINDS[s.kind].color);
      const alpha = s.kind === 'world' ? 0.65 : 0.92;
      const chev = Math.max(2, Math.round(ang / 0.035));
      const base = pos.length / 3;
      const p = new THREE.Vector3();
      const q = new THREE.Vector3();
      const r = new THREE.Vector3();
      ts.forEach(([t, w, head], i) => {
        at(t, p);
        at(Math.min(1, t + 0.01), q);
        at(Math.max(0, t - 0.01), r);
        up.copy(p).normalize();
        dir.copy(q).sub(r).normalize();
        across.crossVectors(dir, up).normalize().multiplyScalar(w);
        for (const k of [-1, 1]) {
          pos.push(p.x + across.x * k, p.y + across.y * k, p.z + across.z * k);
          rgba.push(col.r, col.g, col.b, alpha);
          arr.push(t, chev, head);
          sideA.push(k);
        }
        if (i < ts.length - 1) { const v = base + i * 2; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      });
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('rgba', new THREE.Float32BufferAttribute(rgba, 4));
    geo.setAttribute('arr', new THREE.Float32BufferAttribute(arr, 3));
    geo.setAttribute('side_', new THREE.Float32BufferAttribute(sideA, 1));
    geo.setIndex(index);
    arrowMesh = new THREE.Mesh(geo, arrowMat);
    arrowMesh.renderOrder = 5;
    arrowMesh.frustumCulled = false;
    scene.add(arrowMesh);
  }

  function updateArrows(dt) {
    const g = game;
    const show = !!g && !g.over && ctx.mapMode?.() === 'migration';
    if (show) {
      const sig = `${g.month}|${ctx.playerIso()}`;
      if (sig !== arrowSig) { arrowSig = sig; buildArrows(arrowSpecs(g)); }
    }
    arrowFade += clamp((show ? 1 : 0) - arrowFade, -dt * 2.5, dt * 2.5);
    arrowMat.uniforms.opacity.value = arrowFade;
    arrowMat.uniforms.time.value = clock;
    arrowMat.uniforms.still.value = motion() ? 0 : 1;
    if (arrowMesh) arrowMesh.visible = arrowFade > 0.01;
  }

  // ======================= Event ripples =======================
  // A ring runs out over the globe from where the event started, coloured by kind and sized by how big it
  // is. Where it passes the countries most exposed (your biggest trade partners, the origin's bloc), they
  // light up in the same colour for a moment.
  const RIP_N = 4;
  const TINT_W = lite ? 512 : 1024;
  const tintProj = geoEquirectangular().scale(TINT_W / (2 * Math.PI)).translate([TINT_W / 2, TINT_W / 4]).precision(0.5);
  const shellGeo = new THREE.SphereGeometry(1.004, 96, 64);
  const ripples = [];
  for (let i = 0; i < RIP_N; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = TINT_W;
    canvas.height = TINT_W / 2;
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        center: { value: new THREE.Vector3(1, 0, 0) }, radius: { value: 0 }, width: { value: 0.05 },
        color: { value: new THREE.Color() }, alpha: { value: 0 }, tint: { value: tex }, tintOn: { value: 0 }, tintAll: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vP;
        varying vec2 vUv;
        void main() { vP = normalize(position); vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 center, color;
        uniform float radius, width, alpha, tintOn, tintAll;
        uniform sampler2D tint;
        varying vec3 vP;
        varying vec2 vUv;
        void main() {
          float ang = acos(clamp(dot(vP, center), -1.0, 1.0));
          float d = ang - radius;
          float ring = smoothstep(width, 0.0, abs(d)) * (0.75 + 0.25 * smoothstep(0.0, -width, d));
          float wake = d < 0.0 ? 0.18 * exp(d * 6.0) : 0.0;          // a faint glow behind the front
          float lit = tintOn * texture2D(tint, vUv).a * (tintAll > 0.5 ? 1.0 : d < 0.0 ? exp(d * 2.2) : 0.0); // exposed countries
          float a = alpha * (ring + wake) + min(1.0, alpha * 1.4) * lit * 0.55;
          if (a < 0.003) discard;
          gl_FragColor = vec4(color * a, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(shellGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    ripples.push({ mesh, mat, canvas, ctx2: canvas.getContext('2d'), tex, age: 0, life: 1, maxR: 1, still: false });
  }
  let shakeT = 0;
  let shakeAmp = 0;
  const shakeV = new THREE.Vector3();

  /** Countries most exposed to an event: your biggest partners (and theirs), the origin's bloc. */
  function exposedTo(g, origin) {
    const me = ctx.playerIso();
    const d = g.diplomacy;
    const out = new Set();
    const partners = d.partners(g.economy.policy, 8).map((p) => p.iso);
    if (origin === me) partners.slice(0, 6).forEach((x) => out.add(x));
    else {
      out.add(me);
      partners.slice(0, 3).forEach((x) => out.add(x));
    }
    for (const b of d.blocsOf(origin) || []) if (b.members.length <= 40) b.members.slice(0, 12).forEach((x) => out.add(x));
    out.delete(origin);
    return [...out].filter((x) => byIso.has(x) && !g.annexed?.[x]);
  }

  function ripple(f, g) {
    const c = byIso.get(f.iso);
    if (!c) return;
    const r = ripples.find((x) => !x.mesh.visible) || ripples.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    const imp = f.imp || 2;
    lonLatToVec3(c.anchor[0], c.anchor[1], 1, r.mat.uniforms.center.value);
    r.mat.uniforms.color.value.set(f.color || '#ffb347');
    r.maxR = [0, 0.45, 0.8, 1.35][imp];
    r.life = [0, 2.6, 3.4, 4.4][imp];
    r.mat.uniforms.width.value = [0, 0.03, 0.045, 0.06][imp];
    r.age = 0;
    r.still = !motion();
    r.mesh.visible = true;
    // Paint the exposed countries into this ripple's tint layer.
    const x = r.ctx2;
    x.clearRect(0, 0, r.canvas.width, r.canvas.height);
    const list = f.contagion ? exposedTo(g, f.iso) : [];
    if (list.length) {
      const path = geoPath(tintProj, x);
      x.fillStyle = '#fff';
      for (const iso of list) { x.beginPath(); path(byIso.get(iso).feature); x.fill(); }
      // The origin glows too.
      x.beginPath(); path(c.feature); x.fill();
      r.tex.needsUpdate = true;
      // Reach far enough to touch them.
      const o = r.mat.uniforms.center.value;
      for (const iso of list) {
        const p = byIso.get(iso).anchor;
        r.maxR = Math.max(r.maxR, Math.min(2.6, lonLatToVec3(p[0], p[1], 1, tmpV).angleTo(o) + 0.25));
      }
      r.life = Math.max(r.life, 1.4 + r.maxR * 2.2);
    }
    r.mat.uniforms.tintOn.value = list.length ? 1 : 0;
    if (imp >= 3 && motion()) { shakeT = 0.7; shakeAmp = 0.012 * camera.position.length(); }
  }
  function updateRipples(dt) {
    for (const r of ripples) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const u = r.age / r.life;
      if (u >= 1) { r.mesh.visible = false; continue; }
      const m = r.mat.uniforms;
      if (r.still) {
        // Reduced motion: no spreading; the ring and the exposed countries fade in and out in place.
        m.radius.value = Math.min(r.maxR, 0.35);
        m.alpha.value = Math.sin(Math.PI * u) * 0.9;
        m.tintAll.value = 1; // the exposed countries light up all at once
      } else {
        m.tintAll.value = 0;
        const e = 1 - (1 - u) ** 2.2; // fast out, slowing down
        m.radius.value = 0.01 + r.maxR * e;
        m.alpha.value = (u < 0.08 ? u / 0.08 : 1) * (1 - u) ** 1.3;
      }
    }
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      const a = shakeAmp * (shakeT / 0.7) ** 2;
      shakeV.set(Math.sin(clock * 47) * a, Math.cos(clock * 39) * a, 0).applyQuaternion(camera.quaternion);
    } else shakeV.set(0, 0, 0);
  }

  // ======================= Driving it =======================
  function sync(g) {
    if (g !== game) {
      game = g;
      laneSig = '';
      lightMonth = -1;
      for (const r of ripples) r.mesh.visible = false;
      if (!g) buildLanes([]);
      return;
    }
    if (!g?.fx?.length) return;
    for (const f of g.fx) if (f.type === 'ripple' && visuals.ripples) ripple(f, g);
  }

  onVisualsChange((key) => {
    if (key === 'ripples' && !visuals.ripples) for (const r of ripples) r.mesh.visible = false;
    if (key === 'reducedMotion' && visuals.reducedMotion) shakeT = 0;
    if (key === 'dayNight') lightMonth = -1;
  });

  return {
    update(dt) {
      clock += dt;
      sync(ctx.getGame());
      updateSun(dt);
      updateLights(dt);
      updateLanes(dt);
      updateArrows(dt);
      updateRipples(dt);
    },
    /** A small camera offset after the biggest events (zero otherwise). */
    shake: () => shakeV,
    ripple: (f) => game && ripple(f, game),
    setSun: (lon) => { sunLon = lon; }, // for testing and the console
    stats: () => ({
      lights: lights ? lights.geometry.attributes.position.count : 0, lanes: laneList.map((l) => ({ broken: l.broken, n: l.n, color: `#${l.color.getHexString()}` })),
      ripples: ripples.filter((r) => r.mesh.visible).length, sunLon, dayNight,
      arrows: arrowList.map((a) => `${a.from}>${a.to}:${a.kind}:${Math.round(a.people)}`),
      level: (iso) => level[isoIndex.get(iso)], flicker: (iso) => flick[isoIndex.get(iso)],
    }),
  };
}
