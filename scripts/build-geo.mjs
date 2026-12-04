// Builds src/data/geo.json: each country's centre (lon, lat) and its land neighbours, by ISO3 code.
// Used for trade (distance) and diplomacy (neighbours). Also o: a country's outposts far from home
// (overseas territories and distant parts of its own land), which its forces can launch wars from.
// Usage: node scripts/build-geo.mjs
import fs from 'fs';
import { createRequire } from 'module';
import { geoCentroid, geoArea, geoDistance } from 'd3-geo';
import { describe } from '../src/countryInfo.js';
import { feature, neighbors } from 'topojson-client';

const require = createRequire(import.meta.url);
const world = require('world-atlas/countries-50m.json');
const stats = JSON.parse(fs.readFileSync(new URL('../src/data/countryStats.json', import.meta.url)));

const obj = world.objects.countries;
const feats = feature(world, obj).features;
const adj = neighbors(obj.geometries);
const isoOf = (f) => stats[f.properties.name]?.iso3;

function largest(f) {
  const g = f.geometry;
  if (g.type === 'Polygon') return f;
  let best = null;
  let bestArea = -1;
  for (const coords of g.coordinates) {
    const poly = { type: 'Polygon', coordinates: coords };
    const a = geoArea(poly);
    if (a > bestArea) { bestArea = a; best = poly; }
  }
  return best;
}

const out = {};
feats.forEach((f, i) => {
  const iso = isoOf(f);
  if (!iso || out[iso]) return;
  const [lon, lat] = geoCentroid(largest(f));
  const nb = [...new Set(adj[i].map((j) => isoOf(feats[j])).filter((x) => x && x !== iso))];
  out[iso] = { c: [Math.round(lon * 10) / 10, Math.round(lat * 10) / 10], n: nb };
});
// ---- Outposts: land far from home that a country holds ----
const KM = 6371;
const far = (a, b) => geoDistance(a, b) * KM > 1500;
// Names for the distant parts of a country's own land (the map data doesn't name them).
const PLACES = [
  ['FRA', 'French Guiana', -53, 4], ['FRA', 'Guadeloupe', -61.5, 16.2], ['FRA', 'Martinique', -61, 14.6], ['FRA', 'Réunion', 55.5, -21.1], ['FRA', 'Mayotte', 45.1, -12.8],
  ['USA', 'Alaska', -153, 62], ['USA', 'Hawaii', -157, 20.5], ['ESP', 'the Canary Islands', -16, 28.3], ['PRT', 'Madeira', -17, 32.8], ['PRT', 'the Azores', -28, 38.5],
  ['NOR', 'Svalbard', 17, 79], ['NLD', 'the Caribbean Netherlands', -63.5, 17.5], ['NLD', 'the Caribbean Netherlands', -68.3, 12.2], ['RUS', 'Kaliningrad', 21, 54.7],
  ['ECU', 'the Galápagos', -90.5, -0.6], ['CHL', 'Easter Island', -109.4, -27.1], ['IND', 'the Andaman and Nicobar Islands', 93, 11], ['JPN', 'Okinawa', 127.8, 26.4],
];
const placeName = (iso, c) => { const p = PLACES.find(([o, , lon, lat]) => o === iso && geoDistance(c, [lon, lat]) * KM < 1200); return p ? p[1] : null; };
/** Distance (km) from a point to the nearest vertex of a polygon. */
const toPolyRad = (c, poly) => Math.min(...poly.coordinates[0].map((v) => geoDistance(c, v)));
const toPoly = (c, poly) => Math.min(...poly.coordinates[0].map((v) => geoDistance(c, v))) * KM;
const OWNER = { 'United States': 'USA', 'United Kingdom': 'GBR', 'the British Crown': 'GBR', 'the Kingdom of the Netherlands': 'NLD', France: 'FRA', 'the Kingdom of Denmark': 'DNK', Australia: 'AUS', 'New Zealand (free association)': 'NZL', Finland: 'FIN', 'China (special administrative region)': 'CHN' };
const round = (c) => [Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10];
const outposts = {}; // iso -> [{ name, c, n, kind }]
feats.forEach((f, i) => {
  const iso = isoOf(f);
  if (!iso || !out[iso]) return;
  const home = out[iso].c;
  // Distant parts of the country's own land.
  if (f.geometry.type === 'MultiPolygon') {
    const parts = f.geometry.coordinates
      .map((coords) => ({ poly: { type: 'Polygon', coordinates: coords }, area: geoArea({ type: 'Polygon', coordinates: coords }) * KM * KM }))
      .filter((p) => p.area > 50)
      .map((p) => ({ ...p, c: geoCentroid(p.poly) }))
      .sort((a, b) => b.area - a.area);
    const main = parts[0]?.poly;
    // Only land well away from the main body: overseas, not just off the coast.
    const away = parts.slice(1).filter((p) => far(p.c, home) && toPoly(p.c, main) > 450 && placeName(iso, p.c));
    const kept = [];
    for (const p of away) if (!kept.some((k) => geoDistance(k.c, p.c) * KM < 600 || placeName(iso, k.c) === placeName(iso, p.c))) kept.push(p);
    for (const p of kept) {
      // Land neighbours of this part: the country's neighbours that are nearer it than home.
      // Each neighbour belongs to whichever part of the country is nearest it.
      const n = out[iso].n.filter((x) => out[x] && kept.every((k) => k === p || geoDistance(out[x].c, p.c) <= geoDistance(out[x].c, k.c)) && geoDistance(out[x].c, p.c) < toPolyRad(out[x].c, main));
      (outposts[iso] ||= []).push({ name: placeName(iso, p.c), c: round(p.c), n, kind: 'land' });
    }
  }
  // Separate territories.
  const info = describe(f.properties.name);
  const owner = info.status.startsWith('Territory of') ? OWNER[info.status.slice(13)] : null;
  if (owner && out[owner] && far(out[iso].c, out[owner].c)) {
    (outposts[owner] ||= []).push({ name: info.name, c: out[iso].c, n: out[iso].n.filter((x) => x !== owner), kind: 'territory', iso });
  }
});
for (const [iso, list] of Object.entries(outposts)) out[iso].o = list;
console.log('outposts:', Object.entries(outposts).map(([k, v]) => `${k}: ${v.map((x) => x.name).join(', ')}`).join('\n'));
fs.writeFileSync(new URL('../src/data/geo.json', import.meta.url), JSON.stringify(out));
console.log('countries:', Object.keys(out).length);
