import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geoEquirectangular, geoPath, geoContains, geoBounds, geoArea, geoCentroid } from 'd3-geo';
import { feature, mesh, neighbors } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { describe } from './countryInfo.js';
import STATS from './data/countryStats.json';
import { snapshot, TAXES } from './economy.js';
import * as GameUI from './game/ui.js';
import { initMobile, isPhone, TOUCH } from './mobile.js';
import { createWarFx } from './warfx.js';
import { createGlobeFx } from './globefx.js';
import { MAP_MODES, MAP_MODE, mapValues, legendHtml } from './game/mapData.js';
import { visuals, onVisualsChange } from './visuals.js';
import { setEra, ERA, ERAS } from './game/era.js';
import { worldState, onWorldChange, dividedStats } from './game/world1990.js';
import { divideFeature, unionFeature, DIVIDE_LINES } from './eraMap.js';

initMobile();
import { compact, money, pct, row } from './format.js';

const EARTH_KM = 6371;
const OCEAN = '#16324f';
const PALETTE = ['#e9c46a', '#a7c957', '#f4a261', '#8ecae6', '#e5989b', '#b5a8d6', '#c9ada7', '#90be6d'];
const SELECTED_FILL = '#ff4d8d';
const PLAYER_FILL = '#ffbe0b';

// ---------- Geometry helpers ----------
const DEG = Math.PI / 180;

/** lon/lat (degrees) -> point on a sphere of radius r, matching THREE.SphereGeometry's UVs. */
function lonLatToVec3(lon, lat, r = 1, target = new THREE.Vector3()) {
  const cl = Math.cos(lat * DEG);
  return target.set(cl * Math.cos(lon * DEG) * r, Math.sin(lat * DEG) * r, -cl * Math.sin(lon * DEG) * r);
}

function vec3ToLonLat(v) {
  const n = v.clone().normalize();
  return [Math.atan2(-n.z, n.x) / DEG, Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)) / DEG];
}

/** Line segments on the sphere for a list of [lon, lat] paths. */
function pathsToSegments(paths, radius) {
  const pos = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (const path of paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [lon1, lat1] = path[i];
      const [lon2, lat2] = path[i + 1];
      // Skip the artificial cut lines the data has along the antimeridian.
      if (Math.abs(lon1) > 179.99 && Math.abs(lon2) > 179.99 && Math.sign(lon1) === Math.sign(lon2)) continue;
      lonLatToVec3(lon1, lat1, 1, a);
      lonLatToVec3(lon2, lat2, 1, b);
      // Subdivide long edges so they hug the sphere.
      const steps = Math.max(1, Math.ceil(a.angleTo(b) / (1 * DEG)));
      for (let s = 0; s < steps; s++) {
        p.copy(a).lerp(b, s / steps).setLength(radius);
        q.copy(a).lerp(b, (s + 1) / steps).setLength(radius);
        pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return geom;
}

function featureRings(f) {
  const g = f.geometry;
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates;
  if (g.type === 'MultiPolygon') return g.coordinates.flat();
  return [];
}

function largestPolygon(f) {
  const g = f.geometry;
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates };
  let best = null;
  let bestArea = -1;
  for (const coords of g.coordinates) {
    const poly = { type: 'Polygon', coordinates: coords };
    const area = geoArea(poly);
    if (area > bestArea) { bestArea = area; best = poly; }
  }
  return best;
}

// ---------- Data ----------
const countriesObj = world.objects.countries;
const countries = feature(world, countriesObj).features.map((f, index) => {
  const { name, status } = describe(f.properties.name);
  const area = geoArea(f);
  const bounds = geoBounds(f); // [[west, south], [east, north]]; west > east when crossing 180°
  const anchor = geoCentroid(largestPolygon(f));
  const stats = STATS[f.properties.name];
  return { index, feature: f, name, status, area, bounds, anchor, stats, playable: stats.population > 0, feature0: f, name0: name, status0: status };
});
/** Give a country a new shape (a union, or what is left after a division), with its area, bounds and label point. */
function setGeom(c, f) {
  c.feature = f;
  c.area = geoArea(f);
  c.bounds = geoBounds(f);
  c.anchor = geoCentroid(largestPolygon(f));
}

// Color the map so neighbouring countries never share a color.
const adjacency = neighbors(countriesObj.geometries);
const colorOf = new Array(countries.length);
[...countries.keys()]
  .sort((a, b) => adjacency[b].length - adjacency[a].length)
  .forEach((i) => {
    const used = new Set(adjacency[i].map((j) => colorOf[j]));
    let c = (i * 7) % PALETTE.length; // vary the start so non-neighbours aren't all the same
    for (let k = 0; k < PALETTE.length && used.has(PALETTE[c]); k++) c = (c + 1) % PALETTE.length;
    colorOf[i] = PALETTE[c];
  });

// ---------- Renderer, scene, camera ----------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Tall phone screens get a wider field of view so the whole globe fits across.
const portrait = () => window.innerWidth < window.innerHeight;
const fovFor = () => (portrait() ? 62 : 45);
const camera = new THREE.PerspectiveCamera(fovFor(), window.innerWidth / window.innerHeight, 0.001, 100);
camera.position.copy(lonLatToVec3(15, 25, portrait() ? 4.0 : 3.2)); // start over Europe / Africa

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.15;
controls.maxDistance = 9;
controls.zoomSpeed = 0.8;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }; // one finger turns, pinch zooms

// Lights: a soft ambient plus a light that follows the camera, so the side you look at is always lit.
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const camLight = new THREE.DirectionalLight(0xffffff, 1.4);
camLight.position.set(-1, 1, 2);
camera.add(camLight);
scene.add(camera);

// ---------- Earth texture ----------
const maxTex = renderer.capabilities.maxTextureSize;
// Phones get a smaller map texture: iPhones refuse canvases much bigger than 4096 x 2048.
const TEX_W = Math.min(TOUCH || isPhone() ? 4096 : 8192, maxTex);
const TEX_H = TEX_W / 2;

const projection = geoEquirectangular()
  .scale(TEX_W / (2 * Math.PI))
  .translate([TEX_W / 2, TEX_H / 2])
  .precision(0.1);

// Pristine map, drawn once.
const baseCanvas = document.createElement('canvas');
baseCanvas.width = TEX_W;
baseCanvas.height = TEX_H;
function drawBase() {
  const ctx = baseCanvas.getContext('2d');
  const path = geoPath(projection, ctx);
  ctx.fillStyle = OCEAN;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  for (const c of [...countries, ...eraExtra.values()]) {
    if (c.hidden) continue;
    ctx.beginPath();
    path(c.feature);
    ctx.fillStyle = c.name === 'Antarctica' ? '#eef3f7' : c.color ?? colorOf[c.index];
    ctx.fill();
  }
}
const eraExtra = new Map(); // iso -> country cut from another by the era's borders (East Germany, South Yemen)
drawBase();

// What is shown on the globe: the pristine map plus the selected country highlighted.
const mapCanvas = document.createElement('canvas');
mapCanvas.width = TEX_W;
mapCanvas.height = TEX_H;
const mapCtx = mapCanvas.getContext('2d');
const mapPath = geoPath(projection, mapCtx);

let mapMode = 'normal'; // 'normal' or one of MAP_MODES (drawn as an overlay above the map)
let lastMode = 'relations';
let mapMonth = -1;

function redrawMap(player, selected) {
  mapCtx.drawImage(baseCanvas, 0, 0);
  const game = GameUI.getGame();
  const fill = (c, color) => {
    if (!c) return;
    mapCtx.beginPath();
    mapPath(c.feature);
    mapCtx.fillStyle = color;
    mapCtx.fill();
  };
  // Your country first, so land taken from you (drawn by the war layer) shows on top of it.
  fill(player, PLAYER_FILL);
  if (game) drawWarLayer(game, player);
  fill(selected, SELECTED_FILL);
  mapTexture.needsUpdate = true;
}

// ---- Wars on the map: conquered land and hatching over countries at war ----
const STATS_NAME = Object.fromEntries(countries.filter((c) => c.stats?.iso3).map((c) => [c.stats.iso3, c.name]));
const byIso0 = new Map(countries.filter((c) => c.stats?.iso3).map((c) => [c.stats.iso3, c])); // every 2026 country
const byIso = new Map(byIso0); // what is on the map now: the era's countries and those born in the game
const hatch = (() => {
  const t = document.createElement('canvas');
  t.width = t.height = 14;
  const x = t.getContext('2d');
  x.strokeStyle = 'rgba(200, 20, 30, 0.75)';
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(-2, 16); x.lineTo(16, -2);
  x.moveTo(-2, 2); x.lineTo(2, -2);
  x.moveTo(12, 16); x.lineTo(16, 12);
  x.stroke();
  return mapCtx.createPattern(t, 'repeat');
})();
const fillOf = (iso, player) => (player && iso === player.stats.iso3 ? PLAYER_FILL : byIso.has(iso) ? byIso.get(iso).color ?? colorOf[byIso.get(iso).index] : '#999');
function warSignature(game) {
  return `${game.activeWars.map((w) => `${w.id}:${Math.round(w.progress / 4)}`).join(',')}|${game.mapChanges.map((c) => `${c.type[0]}${c.iso}${c.by}${c.newIso || ''}`).join(',')}`;
}

// ---- New countries born during a game: a region carved out of an old one ----
const born = new Map(); // iso -> country, like the entries of `countries`
let bornGame = null;
let bornBorders = null;
const DIR_ANGLE = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
/** A unit step on the map toward a compass point (x east, y down). */
const dirVec = (dir) => { const a = (DIR_ANGLE[dir] * Math.PI) / 180; return [Math.sin(a), -Math.cos(a)]; };
/** Where a taken region lies: a disc on the side that was chosen, or else facing whoever took it, in map pixels. */
function regionDisc(victim, taker, f, dir = null) {
  const [vx, vy] = projection(geoCentroid(victim.feature));
  if (dir && DIR_ANGLE[dir] !== undefined) {
    const areaPx = mapPath.area(victim.feature);
    const [ux, uy] = dirVec(dir);
    const reach = Math.sqrt(areaPx / Math.PI) * 0.8;
    return { cx: vx + ux * reach, cy: vy + uy * reach, r: Math.sqrt((f * areaPx) / Math.PI) * 1.4 };
  }
  const [tx, ty] = taker ? projection(geoCentroid(taker.feature)) : [vx, vy];
  if (Math.abs(tx - vx) > TEX_W / 2) return null;
  const areaPx = mapPath.area(victim.feature);
  const r = Math.sqrt((f * areaPx) / Math.PI) * 1.4;
  const len = Math.hypot(tx - vx, ty - vy) || 1;
  const reachPx = Math.min(len, Math.sqrt(areaPx / Math.PI));
  return { cx: vx + ((tx - vx) / len) * reachPx, cy: vy + ((ty - vy) / len) * reachPx, r };
}
/** Clip a ring (lon, lat; first point repeated last) to a convex polygon (Sutherland-Hodgman). */
function clipRing(ring, clip) {
  const area = clip.reduce((a, p, i) => { const q = clip[(i + 1) % clip.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const sign = Math.sign(area) || 1;
  let out = ring.slice(0, -1);
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const inside = (p) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0;
    const cross = (p, q) => {
      const d1 = [q[0] - p[0], q[1] - p[1]];
      const d2 = [b[0] - a[0], b[1] - a[1]];
      const den = d1[0] * d2[1] - d1[1] * d2[0];
      const t = den ? ((a[0] - p[0]) * d2[1] - (a[1] - p[1]) * d2[0]) / den : 0;
      return [p[0] + d1[0] * t, p[1] + d1[1] * t];
    };
    const inp = out;
    out = [];
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j];
      const q = inp[(j + 1) % inp.length];
      if (inside(q)) { if (!inside(p)) out.push(cross(p, q)); out.push(q); } else if (inside(p)) out.push(cross(p, q));
    }
  }
  return out.length >= 3 ? [...out, out[0]] : null;
}
function makeBorn(game, ch) {
  const n = game.diplomacy.nations[ch.newIso];
  const victim = byIso.get(ch.iso);
  if (!n || !victim) return;
  const disc = regionDisc(victim, byIso.get(ch.by), ch.f, ch.dir);
  let coords = [];
  if (disc) {
    const [lon, lat] = projection.invert([disc.cx, disc.cy]);
    const rd = (disc.r * 360) / TEX_W; // equirectangular: same degrees per pixel both ways
    const circle = Array.from({ length: 72 }, (_, i) => [lon + rd * Math.cos((i / 72) * Math.PI * 2), lat - rd * Math.sin((i / 72) * Math.PI * 2)]);
    const g = victim.feature.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) { const r = clipRing(poly[0], circle); if (r) coords.push([r]); }
    if (!coords.length) coords = [[[...circle, circle[0]]]];
  }
  if (!coords.length) return;
  const feature = { type: 'Feature', properties: { name: n.name }, geometry: { type: 'MultiPolygon', coordinates: coords } };
  if (geoArea(feature) > 2 * Math.PI) for (const p of coords) for (const r of p) r.reverse(); // wound the wrong way
  const used = new Set([fillOf(ch.iso, null), PLAYER_FILL, '#e9c46a', '#f4a261']); // nothing close to your own gold
  const color = PALETTE.find((p, i) => !used.has(p) && i % 3 === born.size % 3) || PALETTE.find((p) => !used.has(p));
  const parentName = STATS_NAME[ch.iso] || ch.iso;
  const c = {
    index: -1, feature, name: n.name, status: `Independent country, formerly part of ${parentName}`, area: geoArea(feature),
    bounds: geoBounds(feature), anchor: geoCentroid(largestPolygon(feature)), stats: n.stats, playable: true, born: true, color,
  };
  born.set(ch.newIso, c);
  byIso.set(ch.newIso, c);
  STATS_NAME[ch.newIso] = n.name;
  const geo = game.diplomacy.newGeo?.[ch.newIso];
  if (geo) geo.c = c.anchor; // the real centre, for distances
}
/** Keep the new countries in step with the game: build new ones, and forget them for a new game. */
function syncBorn(game) {
  if (bornGame !== game) {
    for (const iso of born.keys()) { byIso.delete(iso); delete STATS_NAME[iso]; }
    born.clear();
    bornGame = game;
  }
  if (!game) return;
  let changed = false;
  for (const ch of game.mapChanges) if (ch.type === 'split' && !born.has(ch.newIso)) { makeBorn(game, ch); changed = true; }
  if (changed || (!born.size && bornBorders?.geometry.attributes.position)) {
    if (!bornBorders) {
      bornBorders = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.85 }));
      scene.add(bornBorders);
    }
    bornBorders.geometry.dispose();
    bornBorders.geometry = born.size ? pathsToSegments([...born.values()].flatMap((c) => featureRings(c.feature)), 1.0006) : new THREE.BufferGeometry();
  }
}
/** How much of the defender the attacker holds right now, as a share of its land. */
const CLAIM_MAX = { territory: 0.3, regime: 0.8, annex: 0.9 };
/**
 * The land an attacker holds in an ongoing war: a disc on the side facing the attacker, in map
 * pixels, clipped to the defender when drawn. Null when nothing is held.
 */
function claimOf(w, player) {
  const max = CLAIM_MAX[w.goal];
  if (!max || w.progress <= 0) return null;
  const me = player?.stats.iso3;
  const A = w.attacker === 'player' ? me : w.attacker;
  const D = w.defender === 'player' ? me : w.defender;
  const victim = byIso.get(D);
  if (!victim) return null;
  // A chosen region: grow from that side of the country toward its full size.
  if (w.region?.dir) {
    const full = regionDisc(victim, null, w.region.f, w.region.dir);
    const k = Math.max(0.2, w.progress / 100);
    return { victim: D, cx: full.cx, cy: full.cy, r: full.r * Math.sqrt(k) };
  }
  const f = Math.max(0.04, (w.progress / 100) * max);
  const taker = byIso.get(A);
  const [vx, vy] = projection(victim.anchor);
  let [tx, ty] = taker ? projection(taker.anchor) : [vx, vy - 1];
  if (Math.abs(tx - vx) > TEX_W / 2) tx += tx > vx ? -TEX_W : TEX_W; // across the date line
  const areaPx = mapPath.area(largestPolygon(victim.feature));
  const rad = Math.sqrt(areaPx / Math.PI);
  const len = Math.hypot(tx - vx, ty - vy) || 1;
  // Start just outside the border facing the attacker and grow inward.
  const cx = vx + ((tx - vx) / len) * rad * 1.15;
  const cy = vy + ((ty - vy) / len) * rad * 1.15;
  const r = rad * (0.25 + Math.sqrt(f) * 1.9);
  return { victim: D, cx, cy, r };
}
let warSig = '';
function drawWarLayer(game, player) {
  warSig = warSignature(game);
  syncBorn(game);
  for (const ch of game.mapChanges) {
    if (ch.type === 'split') {
      const c = born.get(ch.newIso);
      if (!c) continue;
      mapCtx.beginPath();
      mapPath(c.feature);
      mapCtx.fillStyle = c.color;
      mapCtx.fill();
      continue;
    }
    const victim = byIso.get(ch.iso);
    if (!victim) continue;
    const color = fillOf(ch.by, player);
    if (ch.type === 'annex') {
      mapCtx.beginPath();
      mapPath(victim.feature);
      mapCtx.fillStyle = color;
      mapCtx.fill();
      continue;
    }
    // A taken region: a disc of the right size, on the side facing the conqueror, clipped to the victim.
    const disc = regionDisc(victim, byIso.get(ch.by), ch.f, ch.dir);
    if (!disc) continue;
    const { cx, cy, r } = disc;
    mapCtx.save();
    mapCtx.beginPath();
    mapPath(victim.feature);
    mapCtx.clip();
    mapCtx.beginPath();
    mapCtx.arc(cx, cy, r, 0, Math.PI * 2);
    mapCtx.fillStyle = color;
    mapCtx.fill();
    mapCtx.restore();
  }
  const me = player?.stats.iso3;
  const atWar = new Set();
  for (const w of game.activeWars) for (const s of [w.attacker, w.defender]) atWar.add(s === 'player' ? me : s);
  for (const iso of atWar) {
    const c = byIso.get(iso);
    if (!c || c === player) continue;
    mapCtx.beginPath();
    mapPath(c.feature);
    mapCtx.fillStyle = hatch;
    mapCtx.fill();
  }
  // Land held by invaders: translucent red, with a bright front line.
  for (const w of game.activeWars) {
    const cl = claimOf(w, player);
    if (!cl) continue;
    const victim = byIso.get(cl.victim);
    mapCtx.save();
    mapCtx.beginPath();
    mapPath(victim.feature);
    mapCtx.clip();
    mapCtx.beginPath();
    mapCtx.arc(cl.cx, cl.cy, cl.r, 0, Math.PI * 2);
    mapCtx.fillStyle = 'rgba(225, 25, 35, 0.5)';
    mapCtx.fill();
    mapCtx.lineWidth = Math.max(2, TEX_W / 2200);
    mapCtx.strokeStyle = 'rgba(255, 70, 50, 0.95)';
    mapCtx.setLineDash([TEX_W / 900, TEX_W / 1800]);
    mapCtx.stroke();
    mapCtx.restore();
  }
}

const mapTexture = new THREE.CanvasTexture(mapCanvas);
mapTexture.colorSpace = THREE.SRGBColorSpace;
mapTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
redrawMap(null, null);

// ---------- The globe's surface: one shader for the map and the map-mode overlays ----------
// Lit like before (soft ambient plus a light from the camera) on the day side; with day and night on,
// the side facing away from the sun goes dark. `dayNight` fades the night side in and out.
const globeUniforms = {
  sunDir: { value: new THREE.Vector3(1, 0, 0) },
  camLight: { value: new THREE.Vector3(0, 0, 1) },
  dayNight: { value: visuals.dayNight ? 1 : 0 },
};
function globeMaterial(map, overlay = false) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, opacity: { value: overlay ? 0 : 1 }, ...globeUniforms },
    transparent: overlay,
    depthWrite: !overlay,
    polygonOffset: overlay,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float opacity;
      uniform vec3 sunDir;
      uniform vec3 camLight;
      uniform float dayNight;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vec4 tex = texture2D(map, vUv);
        vec3 n = normalize(vNormalW);
        float lit = 0.51 + 0.45 * max(0.0, dot(n, camLight));
        float sun = dot(n, sunDir);
        float day = smoothstep(-0.08, 0.1, sun);
        float night = 0.14 + 0.08 * max(0.0, dot(n, camLight));
        vec3 col = tex.rgb * mix(lit, mix(night, lit, day), dayNight);
        col += dayNight * (1.0 - day) * vec3(0.012, 0.02, 0.05); // a blue night sky glow
        // A warm band along the terminator.
        col += dayNight * tex.rgb * vec3(0.25, 0.1, 0.0) * smoothstep(0.1, 0.0, abs(sun - 0.01));
        gl_FragColor = vec4(col, tex.a * opacity);
        #include <colorspace_fragment>
      }`,
  });
}
const earthGeo = new THREE.SphereGeometry(1, 192, 128);
const earth = new THREE.Mesh(earthGeo, globeMaterial(mapTexture));
scene.add(earth);

// ---------- Map modes: two overlay layers that cross-fade ----------
const OV_W = Math.min(2048, TEX_W);
const OV_H = OV_W / 2;
const ovProjection = geoEquirectangular().scale(OV_W / (2 * Math.PI)).translate([OV_W / 2, OV_H / 2]).precision(0.3);
const OV_OPACITY = 0.9;
const overlays = [0, 1].map(() => {
  const canvas = document.createElement('canvas');
  canvas.width = OV_W;
  canvas.height = OV_H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mesh = new THREE.Mesh(earthGeo, globeMaterial(tex, true));
  mesh.renderOrder = 1;
  mesh.visible = false;
  scene.add(mesh);
  return { canvas, ctx: canvas.getContext('2d'), tex, mesh, target: 0 };
});
let activeOverlay = 0;
let overlayKey = '';

/** Draw a mode into one overlay canvas: each country in its colour, yours outlined in gold. */
function drawOverlay(o, mode, game) {
  const m = MAP_MODE[mode];
  const vals = mapValues(game);
  const ctx = o.ctx;
  const path = geoPath(ovProjection, ctx);
  ctx.clearRect(0, 0, OV_W, OV_H);
  const me = player?.stats.iso3;
  const all = [...countries.filter((c) => !c.hidden), ...eraExtra.values(), ...born.values()];
  for (const c of all) {
    const iso = c.stats?.iso3;
    if (!iso || c.name === 'Antarctica' || game.annexed?.[iso]) continue;
    if (c.born ? false : born.has(iso)) continue;
    const v = vals[iso];
    const color = v ? m.color(m.value(v)) : null;
    ctx.beginPath();
    path(c.feature);
    ctx.fillStyle = color || 'rgba(70, 76, 88, 0.85)'; // no data
    ctx.fill();
  }
  // Your country: its value, with a bright double outline so it stands out in every mode.
  if (player) {
    ctx.beginPath();
    path(player.feature);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(11, 21, 32, 0.9)';
    ctx.lineWidth = Math.max(4, OV_W / 420);
    ctx.stroke();
    ctx.strokeStyle = PLAYER_FILL;
    ctx.lineWidth = Math.max(2, OV_W / 900);
    ctx.stroke();
  }
  o.tex.needsUpdate = true;
  mapMonth = game.month;
}

/** Show a mode (or 'normal'), fading from what was there. */
function showMode(mode, instant = false) {
  const game = GameUI.getGame();
  const key = `${mode}|${game?.month}`;
  if (mode === 'normal' || !game) {
    for (const o of overlays) o.target = 0;
    overlayKey = '';
  } else if (key !== overlayKey) {
    const next = overlays[1 - activeOverlay];
    drawOverlay(next, mode, game);
    next.target = OV_OPACITY;
    overlays[activeOverlay].target = 0;
    // The new layer goes on top, so fading it in reads as a smooth change.
    next.mesh.renderOrder = 2;
    overlays[activeOverlay].mesh.renderOrder = 1;
    activeOverlay = 1 - activeOverlay;
    overlayKey = key;
  }
  if (instant || visuals.reducedMotion) for (const o of overlays) o.mesh.material.uniforms.opacity.value = o.target;
  updateLegend();
}
function fadeOverlays(dt) {
  for (const o of overlays) {
    const u = o.mesh.material.uniforms.opacity;
    if (u.value !== o.target) {
      const step = dt / 0.45;
      u.value = o.target > u.value ? Math.min(o.target, u.value + step) : Math.max(o.target, u.value - step);
    }
    o.mesh.visible = u.value > 0.001;
  }
}

function setMapMode(m) {
  if (m !== 'normal') lastMode = m;
  mapMode = m;
  showMode(m);
  $('hud-map')?.classList.toggle('active', m !== 'normal');
}
function cycleMapMode(dir = 1) {
  const keys = ['normal', ...MAP_MODES.map((x) => x.key)];
  const i = keys.indexOf(mapMode);
  setMapMode(keys[(i + dir + keys.length) % keys.length]);
}

// ---------- Vector borders (crisp at any zoom) ----------
function meshToPaths(m) {
  return m.type === 'MultiLineString' ? m.coordinates : [m.coordinates];
}
const geomOwner = new Map(countriesObj.geometries.map((g, i) => [g, countries[i]]));
const ownerCountry = (g) => { const c = geomOwner.get(g); return c.hidden ? c.owner : c; };
const borderGeometry = () => pathsToSegments([
  ...meshToPaths(mesh(world, countriesObj, (a, b) => a !== b && ownerCountry(a) !== ownerCountry(b))),
  ...[...eraExtra.values()].flatMap((c) => c.cut), // the lines dividing a country
], 1.0006);
const borders = new THREE.LineSegments(
  borderGeometry(),
  new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.85 }),
);
const coasts = new THREE.LineSegments(
  pathsToSegments(meshToPaths(mesh(world, countriesObj, (a, b) => a === b)), 1.0006),
  new THREE.LineBasicMaterial({ color: 0x0b1a2a, transparent: true, opacity: 0.9 }),
);
scene.add(borders, coasts);

// Outlines for hovered / selected country.
const hoverOutline = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }),
);
const selectOutline = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xffffff }),
);
const playerOutline = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xffe08a }),
);
scene.add(hoverOutline, selectOutline, playerOutline);

function setOutline(line, country) {
  line.geometry.dispose();
  line.geometry = country ? pathsToSegments(featureRings(country.feature), 1.0012) : new THREE.BufferGeometry();
}

// ---------- Atmosphere & stars ----------
const atmosphere = new THREE.Mesh(
  new THREE.SphereGeometry(1.12, 96, 64),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = 1.0 - abs(dot(vNormal, vView));
        float glow = pow(clamp(1.0 - rim, 0.0, 1.0), 3.0);
        gl_FragColor = vec4(0.35, 0.65, 1.0, 1.0) * glow * 0.9;
      }`,
  }),
);
scene.add(atmosphere);

{
  const n = 4000;
  const pos = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.randomDirection().multiplyScalar(40 + Math.random() * 20);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.08, sizeAttenuation: true })));
}

// ---------- Picking ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function inBounds([lon, lat], [[w, s], [e, n]]) {
  if (lat < s - 0.01 || lat > n + 0.01) return false;
  return w <= e ? lon >= w - 0.01 && lon <= e + 0.01 : lon >= w - 0.01 || lon <= e + 0.01;
}

function angularDistance([lon1, lat1], [lon2, lat2]) {
  return lonLatToVec3(lon1, lat1).angleTo(lonLatToVec3(lon2, lat2));
}

const SMALL_AREA = 0.0005; // steradians (~20,000 km²): tiny countries get a little click tolerance

function pickCountry(clientX, clientY) {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(earth, false)[0];
  if (!hit) return null;
  const lonLat = vec3ToLonLat(hit.point);

  for (const c of [...born.values(), ...eraExtra.values()]) {
    if (inBounds(lonLat, c.bounds) && geoContains(c.feature, lonLat)) return c;
  }
  for (const c of countries) {
    if (!c.hidden && inBounds(lonLat, c.bounds) && geoContains(c.feature, lonLat)) return c;
  }

  // Nothing directly under the cursor: allow near-misses on tiny countries / islands.
  const tolerance = (camera.position.length() - 1) * 0.012;
  let best = null;
  let bestDist = tolerance;
  for (const c of countries) {
    if (c.hidden || c.area > SMALL_AREA) continue;
    const d = angularDistance(lonLat, c.anchor);
    if (d < bestDist) { bestDist = d; best = c; }
  }
  return best;
}

// ---------- UI ----------
const canvasEl = renderer.domElement;
const $ = (id) => document.getElementById(id);
const tooltip = $('tooltip');
const pin = $('pin');
const info = $('info');

let phase = 'choose'; // 'choose' | 'play'
let player = null; // country being governed
let hovered = null;
let selected = null;
let selectedAnchor = null;

function setHovered(c) {
  if (c === hovered) return;
  hovered = c;
  setOutline(hoverOutline, c && c !== selected ? c : null);
  canvasEl.classList.toggle('over-country', !!c);
}

/** Stats panel for any country. The player's country shows live numbers. */
function renderInfo() {
  const c = selected;
  if (!c) { info.hidden = true; return; }
  const game = GameUI.getGame();
  const e = c === player && game ? game.economy : null;
  const s = e
    ? { population: e.population, unemployment: e.unemployment, employed: e.employed, gdp: e.gdp, rates: e.policy, income: e.income }
    : snapshot((phase === 'play' && game?.diplomacy.nations[c.stats?.iso3]?.stats) || c.stats);
  const km2 = c.area * EARTH_KM * EARTH_KM;

  let html = `
    <div class="title">${c.name}</div>
    <div class="status">${c === player ? 'Your country' : c.status}${c.stats.region ? ` · ${c.stats.subregion || c.stats.region}` : ''}</div>`;

  const iso = c.stats?.iso3;
  if (phase === 'play' && c !== player && game?.diplomacy.nations[iso]) html += GameUI.diplomacyHtml(iso);
  const taker = phase === 'play' && game?.annexed[iso];
  if (taker) html += `<div class="note bad">Annexed by ${taker === player?.stats.iso3 ? 'you' : (STATS_NAME[taker] || taker)}. It no longer exists as a country.</div>`;
  if (phase === 'play' && iso) html += GameUI.occupationInfoHtml(iso);

  if (taker) {
    html += row('Area', `${Math.round(km2).toLocaleString()} km²`);
  } else if (!c.playable) {
    html += `<div class="note">No permanent population.</div>`;
    html += row('Area', `${Math.round(km2).toLocaleString()} km²`);
  } else {
    html += `<div class="section">People</div>`;
    html += row('Population', compact(s.population, 2));
    html += row('Employment rate', pct(100 - s.unemployment));
    html += row('Unemployment', pct(s.unemployment));
    html += row('Employed people', compact(s.employed, 2));
    html += `<div class="section">Economy</div>`;
    html += row('GDP', money(s.gdp, 2));
    html += row('GDP per person', money(s.gdp / s.population, 1));
    html += row('Area', `${Math.round(km2).toLocaleString()} km²`);
    html += `<div class="section">Taxes (effective rates)</div>`;
    for (const t of TAXES) html += row(t.label, `${pct(s.rates[t.key])} · ${money(s.income.byTax[t.key])}/yr`);
    html += row('<b>Tax income</b>', `<b>${money(s.income.total, 2)}/yr</b>`);
    if (c.stats.estimated) html += `<div class="note">Some figures are estimates where data was missing.</div>`;
  }

  if (phase === 'choose') {
    html += c.playable
      ? `<button class="play" id="play-btn">▶ Play as ${c.name}</button>`
      : `<button class="play" disabled>Can't play here (no population)</button>`;
  }
  $('info-body').innerHTML = html;
  $('play-btn')?.addEventListener('click', () => GameUI.showSetup(c, (party) => beginGame(c, party)));
  if (phase === 'play' && c !== player && iso) GameUI.bindDiplomacy($('info-body'), iso, renderInfo);
  if (phase === 'play' && iso) GameUI.bindResistance($('info-body'), renderInfo);
  info.hidden = false;
}

function select(c) {
  if (c === selected) return;
  selected = c;
  redrawMap(player, c === player ? null : c);
  setOutline(selectOutline, c);
  setOutline(hoverOutline, hovered && hovered !== c ? hovered : null);
  if (c) {
    pin.textContent = c.name;
    pin.classList.toggle('mine', c === player);
    selectedAnchor = lonLatToVec3(c.anchor[0], c.anchor[1], 1.0012);
  } else {
    pin.hidden = true;
    selectedAnchor = null;
  }
  renderInfo();
  info.scrollTop = 0;
  $('info-body').scrollTop = 0;
}

$('info-close').addEventListener('click', () => select(null));

// ---- Starting the game ----
let flight = null;
function flyTo(c, distance = portrait() ? 3.4 : 2.4, duration = 1.6) {
  const from = camera.position.clone();
  // On phones the panel covers the bottom of the screen, so aim lower to keep the country up top.
  const to = lonLatToVec3(c.anchor[0], c.anchor[1] - (isPhone() ? 16 : 8), distance);
  flight = { from, to, t: 0, duration };
}

function beginGame(c, party, loaded = null) {
  phase = 'play';
  player = c;
  if (loaded) loaded.country = c; // the save keeps only the name and figures; use the country on the globe
  $('start').hidden = true;
  setOutline(playerOutline, c);
  select(null);
  redrawMap(player, null);
  flyTo(c);
  GameUI.startGame(c, party, {
    onUpdate: ({ monthly } = {}) => {
      if (selected && (selected === player || monthly)) renderInfo();
      const g = GameUI.getGame();
      if (g && warSignature(g) !== warSig) redrawMap(player, selected === player ? null : selected);
      if (mapMode !== 'normal' && g && g.month !== mapMonth) showMode(mapMode); // this month's numbers, cross-faded in
    },
    getMapMode: () => mapMode,
    setMapMode: (m) => setMapMode(m === 'toggle' ? (mapMode === 'normal' ? lastMode : 'normal') : m),
    selectIso: (iso) => { const c = byIso.get(iso) || byIso.get(worldState()?.absorbed[iso]); if (c) { select(c); flyTo(c, camera.position.length()); } },
  }, loaded);
}

// ---- The era's borders: unions drawn as one country, divided countries as two ----
const pickColor = (avoid) => { const used = new Set([...avoid, PLAYER_FILL, '#e9c46a']); return PALETTE.find((p) => !used.has(p)) || PALETTE[1]; };
const neighbourColors = (cs) => {
  const own = new Set(cs.map((c) => c.index));
  return cs.flatMap((c) => adjacency[c.index]).filter((j) => !own.has(j)).map((j) => countries[j].color ?? colorOf[j]);
};
/** Redraw the globe for the world in force: the 1990 world (worldState()), or today's (null). */
function applyEraMap() {
  const st = worldState();
  for (const c of countries) {
    c.hidden = false; c.owner = null; c.color = undefined; c.name = c.name0; c.status = c.status0;
    if (c.feature !== c.feature0) setGeom(c, c.feature0);
  }
  eraExtra.clear();
  if (st) {
    const members = {};
    for (const [m, core] of Object.entries(st.absorbed)) (members[core] ||= []).push(m);
    for (const [core, ms] of Object.entries(members)) {
      const c = byIso0.get(core);
      const parts = ms.map((m) => byIso0.get(m)).filter(Boolean);
      if (!c || !parts.length) continue;
      setGeom(c, unionFeature(world, [c, ...parts].map((x) => countriesObj.geometries[x.index]), c.feature0.properties));
      for (const x of parts) { x.hidden = true; x.owner = c; }
      const around = neighbourColors([c, ...parts]);
      if (around.includes(colorOf[c.index])) c.color = pickColor(around);
    }
    for (const iso of st.divided) {
      const spec = DIVIDE_LINES[iso];
      const from = byIso0.get(spec?.from);
      const stats = dividedStats(iso);
      if (!from || !stats) continue;
      const name = st.names[iso] || stats.name;
      const { part, rest, cut } = divideFeature(from.feature, spec, name);
      setGeom(from, rest);
      const c = { index: -1, feature: part, name, status: 'Sovereign country', stats, playable: true, era: true, cut: [cut] };
      setGeom(c, part);
      c.color = pickColor([...neighbourColors([from]), from.color ?? colorOf[from.index]]);
      eraExtra.set(iso, c);
    }
    for (const [iso, nm] of Object.entries(st.names)) { const c = byIso0.get(iso); if (c) c.name = nm; }
  }
  // Who is on the map now.
  byIso.clear();
  for (const [iso, c] of byIso0) if (!c.hidden) byIso.set(iso, c);
  for (const [iso, c] of [...eraExtra, ...born]) byIso.set(iso, c);
  for (const [iso, c] of byIso) STATS_NAME[iso] = c.name;
  drawBase();
  borders.geometry.dispose();
  borders.geometry = borderGeometry();
  if (selected?.hidden || (selected?.era && !eraExtra.has(selected.stats.iso3))) select(null);
  redrawMap(player, selected === player ? null : selected);
  if (selected) { pin.textContent = selected.name; setOutline(selectOutline, selected); renderInfo(); }
  if (player) setOutline(playerOutline, player);
  if (mapMode !== 'normal') { overlayKey = ''; showMode(mapMode, true); }
}
onWorldChange(() => applyEraMap());
if (worldState()) applyEraMap();

// ---- Start screen: which year to begin in ----
function renderEraChoice() {
  const box = $('start-era');
  if (!box) return;
  box.innerHTML = Object.entries(ERAS).map(([k, o]) => `<button data-era="${k}" class="${ERA === k ? 'on' : ''}" title="${o.blurb}">${o.label}</button>`).join('')
    + `<div class="muted small">${ERAS[ERA].blurb}</div>`;
}
$('start-era')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-era]');
  if (!b || phase !== 'choose') return;
  GameUI.settings.era = b.dataset.era;
  setEra(b.dataset.era); // swaps the tables and redraws the map (onWorldChange)
  renderEraChoice();
});
renderEraChoice();

/** Carry on with a saved game. */
GameUI.setLoader((game) => {
  const iso = game.country.stats.iso3;
  const c = byIso.get(iso) || countries.find((x) => x.stats?.iso3 === iso && x.playable);
  if (!c) throw new Error('That country is not on this map.');
  setMapMode('normal');
  beginGame(c, game.leaderParty, game);
});
// The start screen offers to carry on where you left off.
function showStartSaves() {
  const box = $('start-saves');
  const saves = GameUI.savedGames();
  box.hidden = !saves.length;
  if (!saves.length) return;
  const m = saves[0].meta;
  const when = new Date(m.date).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  box.innerHTML = `<button class="primary" id="start-continue">Continue: ${m.country} · ${when}</button><button class="secondary" id="start-load">Load…</button>`;
  $('start-continue').addEventListener('click', () => GameUI.loadSlot(saves[0].slot));
  $('start-load').addEventListener('click', () => GameUI.showSaves());
}
showStartSaves();

GameUI.bindHud();
$('hud-home').addEventListener('click', () => player && flyTo(player, camera.position.length()));
$('hud-map').addEventListener('click', () => GameUI.toggleMap());

// ---- Map modes: a row of buttons under the HUD, a legend, and the M key ----
const modeRow = document.createElement('div');
modeRow.id = 'map-modes';
modeRow.hidden = true;
modeRow.innerHTML = MAP_MODES.map((m) => `<button data-mode="${m.key}" title="${m.label}: ${m.hint} (M cycles)"><span class="ico">${m.icon}</span><span class="lbl">${m.label}</span></button>`).join('')
  + '<button data-mode="normal" title="Back to the plain map (M)" class="off">✕</button>';
$('map-legend').before(modeRow);
modeRow.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { setMapMode(b.dataset.mode); GameUI.refresh?.(); } });
function updateLegend() {
  const on = mapMode !== 'normal' && phase === 'play';
  modeRow.hidden = !on;
  for (const b of modeRow.querySelectorAll('[data-mode]')) b.classList.toggle('active', b.dataset.mode === mapMode);
  const legend = $('map-legend');
  legend.hidden = !on;
  if (on) legend.innerHTML = legendHtml(mapMode);
}
window.addEventListener('keydown', (e) => {
  if (phase !== 'play' || e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'm' || e.key === 'M') { e.preventDefault(); cycleMapMode(e.shiftKey ? -1 : 1); GameUI.refresh?.(); }
});

// ---- Pointer handling ----
// Click vs drag: only treat it as a click if the pointer barely moved.
let downPos = null;
let touchPointer = false;
canvasEl.addEventListener('pointerdown', (e) => {
  touchPointer = e.pointerType === 'touch';
  downPos = { x: e.clientX, y: e.clientY };
  canvasEl.classList.add('dragging');
  flight = null;
});
window.addEventListener('pointerup', (e) => {
  canvasEl.classList.remove('dragging');
  if (!downPos || e.target !== canvasEl) { downPos = null; return; }
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (moved < (touchPointer ? 12 : 5)) select(pickCountry(e.clientX, e.clientY));
});

let pointer = null;
// Hover only means something with a mouse; touches select on tap instead.
canvasEl.addEventListener('pointermove', (e) => { pointer = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }; });
canvasEl.addEventListener('pointerleave', () => { pointer = null; });

function updateHover() {
  if (!pointer || downPos) {
    if (!pointer) setHovered(null);
    tooltip.hidden = true;
    return;
  }
  const c = pickCountry(pointer.x, pointer.y);
  setHovered(c);
  if (c && c !== selected) {
    tooltip.textContent = c.name;
    tooltip.style.left = `${pointer.x}px`;
    tooltip.style.top = `${pointer.y}px`;
    tooltip.hidden = false;
  } else {
    tooltip.hidden = true;
  }
}

const projected = new THREE.Vector3();
function updatePin() {
  if (!selectedAnchor) return;
  // Visible only when the anchor is on the hemisphere facing the camera.
  const facing = selectedAnchor.dot(camera.position) > selectedAnchor.lengthSq();
  if (!facing) { pin.hidden = true; return; }
  projected.copy(selectedAnchor).project(camera);
  pin.style.left = `${(projected.x * 0.5 + 0.5) * window.innerWidth}px`;
  pin.style.top = `${(-projected.y * 0.5 + 0.5) * window.innerHeight}px`;
  pin.hidden = false;
}

// ---------- Loop ----------
window.addEventListener('resize', () => {
  camera.fov = fovFor();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const warFx = createWarFx({
  scene, camera, lonLatToVec3, byIso, projection,
  getGame: () => (phase === 'play' ? GameUI.getGame() : null),
  playerIso: () => player?.stats.iso3,
  claimOf: (w) => claimOf(w, player),
  running: GameUI.isRunning,
  speed: GameUI.getSpeed,
  lite: TOUCH || isPhone(),
});
const globeFx = createGlobeFx({
  scene, camera, renderer, lonLatToVec3, byIso, globeUniforms,
  getGame: () => (phase === 'play' ? GameUI.getGame() : null),
  playerIso: () => player?.stats.iso3,
  mapMode: () => mapMode,
  running: GameUI.isRunning,
  speed: GameUI.getSpeed,
  lite: TOUCH || isPhone(),
});

const timer = new THREE.Timer();
timer.connect(document); // pauses cleanly while the tab is hidden
let lastPointer = null;
let lastCamPos = new THREE.Vector3();
function animate(timestamp) {
  requestAnimationFrame(animate);
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1);

  if (flight) {
    flight.t = Math.min(1, flight.t + dt / flight.duration);
    const k = flight.t < 0.5 ? 2 * flight.t * flight.t : 1 - (-2 * flight.t + 2) ** 2 / 2; // ease in-out
    const len = THREE.MathUtils.lerp(flight.from.length(), flight.to.length(), k);
    camera.position.copy(flight.from).normalize().lerp(flight.to.clone().normalize(), k).setLength(len);
    if (flight.t >= 1) flight = null;
  }

  GameUI.tick(dt);
  globeFx.update(dt); // first: it reads the ripples in game.fx, which warFx then clears
  warFx.update(dt);
  fadeOverlays(dt);
  // The camera's light, in world space (it sits up and to the left of the camera).
  globeUniforms.camLight.value.set(-1, 1, 2).normalize().applyQuaternion(camera.quaternion);

  // Slower rotation when zoomed in, so the globe stays controllable up close.
  const altitude = camera.position.length() - 1;
  controls.rotateSpeed = THREE.MathUtils.clamp(altitude * 0.45, 0.03, 1);
  controls.update();

  // Re-pick only when the pointer or camera moved.
  if (pointer !== lastPointer || !camera.position.equals(lastCamPos)) {
    lastPointer = pointer;
    lastCamPos.copy(camera.position);
    updateHover();
  }
  updatePin();
  const shake = globeFx.shake();
  camera.position.add(shake);
  renderer.render(scene, camera);
  camera.position.sub(shake);
}

$('loading').remove();
animate();

// Exposed for debugging in the browser console.
window.__world = { countries, select, flyTo, beginGame, camera, controls, warFx, globeFx, get game() { return GameUI.getGame(); } };
