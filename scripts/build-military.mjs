// Builds src/data/military.json: what each country spends on its armed forces and how many serve.
//
// Usage: node scripts/build-military.mjs <dir-with-csvs>
//
// Files are World Bank World Development Indicators (from SIPRI and IISS) in the open-numbers DDF format
// (geo,time,value), from github.com/open-numbers/ddf--open_numbers--world_development_indicators,
// datapoints/ddf--datapoints--<indicator>--by--geo--time.csv:
//   ms_mil_xpnd_gd_zs  military spending, % of GDP
//   ms_mil_totl_p1     armed forces personnel (active and paramilitary)
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-military.mjs <dir>');

function latest(ind, minYear) {
  const out = {};
  const lines = fs.readFileSync(path.join(dir, `${ind}.csv`), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [geo, time, value] = line.split(',');
    if (value === '' || +time < minYear) continue;
    if (!out[geo] || +time > out[geo].year) out[geo] = { year: +time, value: +value };
  }
  return out;
}
const spend = latest('ms_mil_xpnd_gd_zs', 2015);
const troops = latest('ms_mil_totl_p1', 2012);
const out = {};
for (const geo of [...new Set([...Object.keys(spend), ...Object.keys(troops)])].sort()) {
  const row = {};
  if (spend[geo]) row.spend = Math.round(spend[geo].value * 100) / 100;
  if (troops[geo]) row.troops = Math.round(troops[geo].value);
  out[geo.toUpperCase()] = row;
}
// Gaps: Taiwan (not in World Bank data; government budget and MND figures, rounded).
out.TWN = { spend: 2.45, troops: 215000 };
fs.writeFileSync(new URL('../src/data/military.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`wrote ${Object.keys(out).length} countries`);
