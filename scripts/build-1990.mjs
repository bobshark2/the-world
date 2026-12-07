// Builds src/data/stats1990.json: each country's figures in January 1990, for the 1990 start.
//
// Usage: node scripts/build-1990.mjs <dir-with-csvs>
//
// Expected files in <dir> (the same open datasets build-data.mjs uses, all years):
//   population.csv  https://raw.githubusercontent.com/datasets/population/main/data/population.csv
//   gdp.csv         https://raw.githubusercontent.com/datasets/gdp/main/data/gdp.csv
//   inflation-consumer.csv https://raw.githubusercontent.com/datasets/inflation/main/data/inflation-consumer.csv
//
// Money is kept in 2026 US dollars (1990 dollars × US_PRICES), like the rest of the game, so every
// threshold tuned on 2026 figures still means the same thing. Unemployment, debt and gaps in the data come
// from the hand tables below (published figures for the big economies, estimates elsewhere).
// Countries that were part of another in 1990 are folded into it (see world1990.js; their own figures are
// kept, marked partOf, for when they break away), and East Germany and South Yemen are added. Fields a country lacks keep their 2026 values.
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-1990.mjs <dir>');
const STATS = JSON.parse(fs.readFileSync('src/data/countryStats.json', 'utf8'));
const US_PRICES = 2.46; // US consumer prices, 1990 → 2026

function csv(file) {
  const [head, ...rows] = fs.readFileSync(path.join(dir, file), 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const cols = head.split(',');
  return rows.filter(Boolean).map((line) => {
    const out = [];
    let f = '';
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { out.push(f); f = ''; } else f += ch;
    }
    out.push(f);
    return Object.fromEntries(cols.map((c, i) => [c, out[i]]));
  });
}
function year1990(file, col) {
  const out = {};
  for (const r of csv(file)) if (r.Year === '1990' && r[col] !== '' && r[col] != null) out[r['Country Code']] = +r[col];
  return out;
}
const pop = year1990('population.csv', 'Value');
const gdp = year1990('gdp.csv', 'Value');
const infl = year1990('inflation-consumer.csv', 'Inflation');

// ---- Hand tables (1990) ----
// GDP in billions of 1990 US dollars, where the data has none.
const GDP_EST = {
  AFG: 3.6, EST: 6.8, LVA: 7.4, LTU: 10.0, MNE: 1.6, SRB: 30, XKX: 2.0, MOZ: 2.5, PRK: 15, TWN: 166.6, PSE: 2.5,
  ERI: 0.6, SSD: 4.0, SMR: 0.6, CUW: 1.0, ESH: 0.3,
};
const UNEMP = {
  USA: 5.6, CAN: 8.1, GBR: 7.0, FRA: 8.4, DEU: 5.0, ITA: 9.1, ESP: 16.2, PRT: 4.6, NLD: 5.8, BEL: 6.6, IRL: 13.4, DNK: 7.7,
  SWE: 1.7, NOR: 5.2, FIN: 3.2, AUT: 3.2, CHE: 0.5, GRC: 7.0, LUX: 1.7, ISL: 1.8, JPN: 2.1, AUS: 6.9, NZL: 7.8, KOR: 2.4,
  TUR: 8.0, MEX: 2.7, BRA: 4.3, ARG: 7.4, CHL: 7.8, COL: 10.2, VEN: 10.4, PER: 8.3, URY: 8.5, ZAF: 20, ISR: 9.6, EGY: 8.6,
  CHN: 2.5, IDN: 2.5, PHL: 8.1, THA: 2.2, MYS: 5.1, SGP: 1.7, HKG: 1.3, POL: 6.5, HUN: 1.7, BGR: 1.5, ROU: 1.0, ALB: 9,
  CUB: 5, PRK: 2, VNM: 8, IND: 6, PAK: 5.5, IRN: 11, IRQ: 5, SAU: 5, MAR: 15, DZA: 20, TUN: 15, JOR: 16,
};
const DEBT = {
  USA: 62, JPN: 64, ITA: 94, GBR: 33, FRA: 35, DEU: 42, CAN: 74, ESP: 43, NLD: 76, BEL: 125, SWE: 41, GRC: 72, IRL: 92,
  PRT: 55, DNK: 60, AUT: 56, FIN: 14, NOR: 29, CHE: 30, AUS: 16, NZL: 57, KOR: 13, TUR: 30, MEX: 40, BRA: 40, ARG: 90,
  CHL: 45, IND: 70, CHN: 6, EGY: 100, ISR: 140, ZAF: 30, POL: 85, HUN: 66, BGR: 100, ROU: 3, NGA: 100, PHL: 70, IDN: 45,
  PAK: 85, MAR: 80, DZA: 40, VEN: 60, COL: 35, PER: 70, THA: 15, MYS: 75, SGP: 75, IRN: 20, IRQ: 80, SAU: 15,
};
// Places with very high inflation are started at a level the game can carry (it can still run away).
const INFL_CAP = 600;
const INFL_EST = { ARG: 2314, POL: 586, ROU: 5, BGR: 26, ALB: 0, CUB: 3, PRK: 2, VNM: 67, TWN: 4.1, AFG: 40, MOZ: 47, IRQ: 30, LBN: 70 };

// ---- 1990 states (must match src/game/world1990.js) ----
const COMPOSITES = {
  RUS: { name: 'Soviet Union', members: ['UKR', 'BLR', 'EST', 'LVA', 'LTU', 'MDA', 'GEO', 'ARM', 'AZE', 'KAZ', 'UZB', 'TKM', 'KGZ', 'TJK'],
    inflation: 5.6, unemployment: 1, debtPct: 50, taxRevenuePct: 35, gini: 27 },
  SRB: { name: 'Yugoslavia', members: ['HRV', 'SVN', 'BIH', 'MKD', 'MNE', 'XKX'], inflation: 580, unemployment: 16, debtPct: 40, gini: 32 },
  CZE: { name: 'Czechoslovakia', members: ['SVK'], inflation: 10.8, unemployment: 1, debtPct: 12, gini: 20 },
  ETH: { members: ['ERI'] },
  SDN: { members: ['SSD'] },
  IDN: { members: ['TLS'] },
};
// Divided countries: [part kept by the 2026 country, new country]. Shares of the 1990 total.
const SPLITS = {
  DEU: { name: 'West Germany', keep: { pop: 63.25e6, gdp: 1600e9, unemployment: 5.0, inflation: 2.7, debtPct: 42 },
    add: { iso3: 'DDR', name: 'East Germany', region: 'Europe', subregion: 'Eastern Europe', pop: 16.1e6, gdp: 150e9, unemployment: 1, inflation: 1, debtPct: 20, taxRevenuePct: 40, gini: 22 } },
  YEM: { name: 'North Yemen', keep: { pop: 11.3e6, gdp: 10e9 },
    add: { iso3: 'YMD', name: 'South Yemen', region: 'Asia', subregion: 'Western Asia', pop: 2.6e6, gdp: 2.6e9, unemployment: 10, inflation: 10, debtPct: 80, taxRevenuePct: 15, gini: 33 } },
};

const byIso = {};
for (const s of Object.values(STATS)) if (s.iso3 && s.population > 0) byIso[s.iso3] = s;
const out = {};
const gdpOf = (iso) => {
  if (gdp[iso] != null) return gdp[iso];
  if (GDP_EST[iso] != null) return GDP_EST[iso] * 1e9;
  const s = byIso[iso];
  // Nothing known: the 2026 economy, per person 40% smaller in real terms, for the 1990 population.
  return s ? (s.gdp / US_PRICES) * 0.6 * ((pop[iso] ?? s.population) / s.population) : 0;
};
const popOf = (iso) => pop[iso] ?? byIso[iso]?.population * 0.75;

for (const [iso, s] of Object.entries(byIso)) {
  const p = popOf(iso);
  const e = { population: Math.round(p), gdp: Math.round(gdpOf(iso) * US_PRICES) };
  e.laborForce = Math.round(s.laborForce * (p / s.population));
  const i = infl[iso] ?? INFL_EST[iso];
  if (i != null) e.inflation = Math.round(Math.min(INFL_CAP, i) * 100) / 100;
  if (UNEMP[iso] != null) e.unemployment = UNEMP[iso];
  if (DEBT[iso] != null) e.debtPct = DEBT[iso];
  e.estimated = gdp[iso] == null || pop[iso] == null;
  out[iso] = e;
}
// Fold members into the state they belonged to.
for (const [core, c] of Object.entries(COMPOSITES)) {
  const all = [core, ...c.members];
  const e = out[core];
  e.population = all.reduce((a, x) => a + Math.round(popOf(x)), 0);
  e.gdp = Math.round(all.reduce((a, x) => a + gdpOf(x), 0) * US_PRICES);
  e.laborForce = all.reduce((a, x) => a + (out[x]?.laborForce || 0), 0);
  for (const k of ['inflation', 'unemployment', 'debtPct', 'taxRevenuePct', 'gini']) if (c[k] != null) e[k] = c[k];
  if (c.name) e.name = c.name;
  e.members = c.members;
  for (const m of c.members) out[m].partOf = core; // kept for when it breaks away
}
for (const [iso, sp] of Object.entries(SPLITS)) {
  const e = out[iso];
  const k = sp.keep;
  const lfShare = e.laborForce / e.population;
  Object.assign(e, { name: sp.name, population: k.pop, gdp: Math.round(k.gdp * US_PRICES), laborForce: Math.round(k.pop * lfShare) });
  for (const f of ['unemployment', 'inflation', 'debtPct']) if (k[f] != null) e[f] = k[f];
  const a = sp.add;
  out[a.iso3] = {
    iso3: a.iso3, name: a.name, region: a.region, subregion: a.subregion, population: a.pop, gdp: Math.round(a.gdp * US_PRICES),
    laborForce: Math.round(a.pop * lfShare), unemployment: a.unemployment, inflation: a.inflation, debtPct: a.debtPct,
    taxRevenuePct: a.taxRevenuePct, gini: a.gini, estimated: true, splitFrom: iso,
  };
}
fs.writeFileSync('src/data/stats1990.json', `${JSON.stringify(out)}\n`);
const big = Object.entries(out).sort((a, b) => b[1].gdp - a[1].gdp).slice(0, 12);
console.log(Object.keys(out).length, 'countries;', big.map(([k, v]) => `${v.name || k} $${(v.gdp / 1e12).toFixed(2)}T`).join(', '));
