import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geoEquirectangular, geoPath, geoContains, geoBounds, geoArea, geoCentroid } from 'd3-geo';
import { feature, mesh, neighbors } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { describe } from './countryInfo.js';
import STATS from './data/countryStats.json';
import { Economy, snapshot, TAXES, MAX_RATE } from './economy.js';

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
  return { index, feature: f, name, status, area, bounds, anchor, stats, playable: stats.population > 0 };
});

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
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.001, 100);
camera.position.copy(lonLatToVec3(15, 25, 3.2)); // start over Europe / Africa

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.15;
controls.maxDistance = 6;
controls.zoomSpeed = 0.8;

// Lights: a soft ambient plus a light that follows the camera, so the side you look at is always lit.
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const camLight = new THREE.DirectionalLight(0xffffff, 1.4);
camLight.position.set(-1, 1, 2);
camera.add(camLight);
scene.add(camera);

// ---------- Earth texture ----------
const maxTex = renderer.capabilities.maxTextureSize;
const TEX_W = Math.min(8192, maxTex);
const TEX_H = TEX_W / 2;

const projection = geoEquirectangular()
  .scale(TEX_W / (2 * Math.PI))
  .translate([TEX_W / 2, TEX_H / 2])
  .precision(0.1);

// Pristine map, drawn once.
const baseCanvas = document.createElement('canvas');
baseCanvas.width = TEX_W;
baseCanvas.height = TEX_H;
{
  const ctx = baseCanvas.getContext('2d');
  const path = geoPath(projection, ctx);
  ctx.fillStyle = OCEAN;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  for (const c of countries) {
    ctx.beginPath();
    path(c.feature);
    ctx.fillStyle = c.name === 'Antarctica' ? '#eef3f7' : colorOf[c.index];
    ctx.fill();
  }
}

// What is shown on the globe: the pristine map plus the selected country highlighted.
const mapCanvas = document.createElement('canvas');
mapCanvas.width = TEX_W;
mapCanvas.height = TEX_H;
const mapCtx = mapCanvas.getContext('2d');
const mapPath = geoPath(projection, mapCtx);

function redrawMap(player, selected) {
  mapCtx.drawImage(baseCanvas, 0, 0);
  for (const [c, color] of [[player, PLAYER_FILL], [selected, SELECTED_FILL]]) {
    if (!c) continue;
    mapCtx.beginPath();
    mapPath(c.feature);
    mapCtx.fillStyle = color;
    mapCtx.fill();
  }
  mapTexture.needsUpdate = true;
}

const mapTexture = new THREE.CanvasTexture(mapCanvas);
mapTexture.colorSpace = THREE.SRGBColorSpace;
mapTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
redrawMap(null, null);

const earth = new THREE.Mesh(
  new THREE.SphereGeometry(1, 192, 128),
  new THREE.MeshLambertMaterial({ map: mapTexture }),
);
scene.add(earth);

// ---------- Vector borders (crisp at any zoom) ----------
function meshToPaths(m) {
  return m.type === 'MultiLineString' ? m.coordinates : [m.coordinates];
}
const borders = new THREE.LineSegments(
  pathsToSegments(meshToPaths(mesh(world, countriesObj, (a, b) => a !== b)), 1.0006),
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

  for (const c of countries) {
    if (inBounds(lonLat, c.bounds) && geoContains(c.feature, lonLat)) return c;
  }

  // Nothing directly under the cursor: allow near-misses on tiny countries / islands.
  const tolerance = (camera.position.length() - 1) * 0.012;
  let best = null;
  let bestDist = tolerance;
  for (const c of countries) {
    if (c.area > SMALL_AREA) continue;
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
const startBanner = $('start');
const hud = $('hud');
const dashboard = $('dashboard');

// ---- Number formatting ----
function compact(n, digits = 1) {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1e12) return `${sign}${(a / 1e12).toFixed(digits + 1)}T`;
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e4) return `${sign}${(a / 1e3).toFixed(0)}K`;
  return `${sign}${Math.round(a).toLocaleString()}`;
}
const money = (n, digits) => (n < 0 ? `−$${compact(-n, digits)}` : `$${compact(n, digits)}`);
const pct = (n, d = 1) => `${n.toFixed(d)}%`;
const fmtDate = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function delta(now, start, { goodWhenUp = true, unit = '' } = {}) {
  if (!start) return '';
  const diff = unit === 'pp' ? now - start : ((now - start) / Math.abs(start)) * 100;
  if (Math.abs(diff) < 0.05) return '';
  const good = diff > 0 === goodWhenUp;
  const txt = unit === 'pp' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts` : `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}%`;
  return `<span class="delta ${good ? 'good' : 'bad'}">${txt}</span>`;
}

const row = (label, value, extra = '') => `<div class="row"><span>${label}</span><span>${value}${extra}</span></div>`;

// ---- Game state ----
let phase = 'choose'; // 'choose' | 'play'
let player = null; // country being governed
let economy = null;
let hovered = null;
let selected = null;
let selectedAnchor = null;
let speed = 1; // 0 = paused
let monthClock = 0;
const SECONDS_PER_MONTH = 2;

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
  const live = c === player && economy;
  const s = live
    ? { population: economy.population, unemployment: economy.unemployment, employed: economy.employed, laborForce: economy.laborForce, gdp: economy.gdp, rates: economy.rates, income: economy.income }
    : snapshot(c.stats);
  const km2 = c.area * EARTH_KM * EARTH_KM;

  let html = `
    <div class="title">${c.name}</div>
    <div class="status">${c === player ? 'Your country' : c.status}${c.stats.region ? ` · ${c.stats.subregion || c.stats.region}` : ''}</div>`;

  if (!c.playable) {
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
  $('play-btn')?.addEventListener('click', () => startGame(c));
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
}

$('info-close').addEventListener('click', () => select(null));

// ---- Starting the game ----
let flight = null;
function flyTo(c, distance = 2.4, duration = 1.6) {
  const from = camera.position.clone();
  const to = lonLatToVec3(c.anchor[0], c.anchor[1] - 8, distance);
  flight = { from, to, t: 0, duration };
}

function startGame(c) {
  phase = 'play';
  player = c;
  economy = new Economy(c.stats);
  startBanner.hidden = true;
  hud.hidden = false;
  dashboard.hidden = false;
  setOutline(playerOutline, c);
  buildDashboard();
  select(null);
  redrawMap(player, null);
  flyTo(c);
  setSpeed(1);
}

// ---- Dashboard (your country) ----
function buildDashboard() {
  $('dash-name').textContent = player.name;
  const sliders = $('dash-taxes');
  sliders.innerHTML = '';
  for (const t of TAXES) {
    const el = document.createElement('div');
    el.className = 'tax';
    el.innerHTML = `
      <div class="tax-head"><span>${t.label}</span><span class="tax-rate" id="rate-${t.key}"></span></div>
      <input type="range" min="0" max="${MAX_RATE}" step="0.5" value="${economy.rates[t.key]}" id="slider-${t.key}" />
      <div class="tax-income" id="income-${t.key}"></div>`;
    sliders.appendChild(el);
    el.querySelector('input').addEventListener('input', (e) => {
      economy.setRate(t.key, +e.target.value);
      updateDashboard();
    });
  }
  updateDashboard();
}

function updateDashboard() {
  const e = economy;
  const st = e.start;
  const inc = e.income;
  $('hud-date').textContent = fmtDate(e.date);
  $('dash-stats').innerHTML = [
    row('Population', compact(e.population, 2), delta(e.population, st.population)),
    row('Employment rate', pct(e.employmentRate), delta(e.employmentRate, 100 - st.unemployment, { unit: 'pp' })),
    row('Unemployment', pct(e.unemployment), delta(e.unemployment, st.unemployment, { unit: 'pp', goodWhenUp: false })),
    row('Employed people', compact(e.employed, 2)),
    row('GDP', money(e.gdp, 2), delta(e.gdp, st.gdp)),
    row('Approval', pct(e.approval, 0), delta(e.approval, 55, { unit: 'pp' })),
  ].join('');
  for (const t of TAXES) {
    $(`rate-${t.key}`).innerHTML = `${pct(e.rates[t.key])}${delta(e.rates[t.key], st.rates[t.key], { unit: 'pp', goodWhenUp: false })}`;
    $(`income-${t.key}`).textContent = `${money(inc.byTax[t.key])} per year`;
  }
  const balance = inc.total - e.spending;
  $('dash-budget').innerHTML = [
    row('<b>Tax income</b>', `<b>${money(inc.total, 2)}/yr</b>`, delta(inc.total, st.income.total)),
    row('Government spending', `${money(e.spending, 2)}/yr`),
    row('Budget balance', `<span class="${balance >= 0 ? 'good' : 'bad'}">${money(balance, 2)}/yr</span>`),
    row('Treasury', `<span class="${e.treasury >= 0 ? 'good' : 'bad'}">${money(e.treasury, 2)}</span>`),
  ].join('');
  if (selected === player) renderInfo();
}

function setSpeed(s) {
  speed = s;
  for (const b of hud.querySelectorAll('[data-speed]')) b.classList.toggle('active', +b.dataset.speed === s);
}
for (const b of hud.querySelectorAll('[data-speed]')) b.addEventListener('click', () => setSpeed(+b.dataset.speed));
$('hud-home').addEventListener('click', () => player && flyTo(player, camera.position.length()));
window.addEventListener('keydown', (e) => {
  if (phase !== 'play' || e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
});

// ---- Pointer handling ----
// Click vs drag: only treat it as a click if the pointer barely moved.
let downPos = null;
canvasEl.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
  canvasEl.classList.add('dragging');
  flight = null;
});
window.addEventListener('pointerup', (e) => {
  canvasEl.classList.remove('dragging');
  if (!downPos || e.target !== canvasEl) { downPos = null; return; }
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (moved < 5) select(pickCountry(e.clientX, e.clientY));
});

let pointer = null;
canvasEl.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; });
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
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
let lastPointer = null;
let lastCamPos = new THREE.Vector3();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (flight) {
    flight.t = Math.min(1, flight.t + dt / flight.duration);
    const k = flight.t < 0.5 ? 2 * flight.t * flight.t : 1 - (-2 * flight.t + 2) ** 2 / 2; // ease in-out
    const len = THREE.MathUtils.lerp(flight.from.length(), flight.to.length(), k);
    camera.position.copy(flight.from).normalize().lerp(flight.to.clone().normalize(), k).setLength(len);
    if (flight.t >= 1) flight = null;
  }

  if (phase === 'play' && speed > 0) {
    monthClock += (dt * speed) / SECONDS_PER_MONTH;
    while (monthClock >= 1) {
      monthClock -= 1;
      economy.step();
      updateDashboard();
    }
  }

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
  renderer.render(scene, camera);
}

$('loading').remove();
animate();

// Exposed for debugging in the browser console.
window.__world = { countries, select, startGame, camera, controls, get economy() { return economy; } };
