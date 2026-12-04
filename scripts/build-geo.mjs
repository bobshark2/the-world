// Builds src/data/geo.json: each country's centre (lon, lat) and its land neighbours, by ISO3 code.
// Used for trade (distance) and diplomacy (neighbours). Usage: node scripts/build-geo.mjs
import fs from 'fs';
import { createRequire } from 'module';
import { geoCentroid, geoArea } from 'd3-geo';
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
fs.writeFileSync(new URL('../src/data/geo.json', import.meta.url), JSON.stringify(out));
console.log('countries:', Object.keys(out).length);
