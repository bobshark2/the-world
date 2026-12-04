// Builds src/data/countryStats.json from World Bank CSV downloads.
//
// Usage: node scripts/build-data.mjs <dir-with-csvs>
//
// Expected files in <dir> (World Bank World Development Indicators, CSV export format,
// plus the datasets/country-codes table):
//   population.csv   https://raw.githubusercontent.com/datasets/population/main/data/population.csv
//   gdp.csv          https://raw.githubusercontent.com/datasets/gdp/main/data/gdp.csv
//   country-codes.csv https://raw.githubusercontent.com/datasets/country-codes/main/data/country-codes.csv
//   unemployment.csv World Bank SL.UEM.TOTL.ZS  (unemployment, % of labor force, ILO modelled)
//   laborforce.csv   World Bank SL.TLF.TOTL.IN  (labor force, total)
//   taxrevenue.csv   World Bank GC.TAX.TOTL.GD.ZS (tax revenue, % of GDP)
//   inflation.csv    https://raw.githubusercontent.com/datasets/inflation/main/data/inflation-consumer.csv
//   debt.csv         IMF WEO general government gross debt (% of GDP), open-numbers/ddf--imf--weo
//                    ddf--datapoints--ggxwdg_ngdp--by--country--year.csv (2018 = last actual year in that copy)
//   gini.csv         World Bank SI.POV.GINI (Gini index)
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const world = require('world-atlas/countries-50m.json');
const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-data.mjs <dir>');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
const read = (f) => parseCsv(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^﻿/, ''));

/** Long format: Country Name, Country Code, Year, Value -> latest value per ISO3. */
function latestLong(file) {
  const out = {};
  for (const [, code, year, value] of read(file).slice(1)) {
    if (!value) continue;
    if (!out[code] || +year > out[code].year) out[code] = { year: +year, value: +value };
  }
  return out;
}

/** Wide World Bank export: header row starting "Country Name", one column per year. */
function latestWide(file, minYear) {
  const rows = read(file);
  const hi = rows.findIndex((r) => r[0] === 'Country Name');
  const header = rows[hi];
  const out = {};
  for (const r of rows.slice(hi + 1)) {
    for (let c = header.length - 1; c >= 4; c--) {
      if (r[c] && r[c].trim() && +header[c] >= minYear) {
        out[r[1]] = { year: +header[c], value: +r[c] };
        break;
      }
    }
  }
  return out;
}

const population = latestLong('population.csv');
const gdp = latestLong('gdp.csv');
const unemployment = latestWide('unemployment.csv', 2015);
const laborForce = latestWide('laborforce.csv', 2015);
const taxRevenue = latestWide('taxrevenue.csv', 2010);
const inflation = latestLong('inflation.csv');
const gini = latestWide('gini.csv', 2005);
const debt = {};
for (const [year, code, value] of read('debt.csv').slice(1)) {
  const iso3 = code.toUpperCase();
  if (+year > 2018 || !value) continue; // later years in this copy are forecasts
  if (!debt[iso3] || +year > debt[iso3].year) debt[iso3] = { year: +year, value: +value };
}

const codes = read('country-codes.csv');
const ch = codes[0];
const col = (n) => ch.indexOf(n);
const byNumeric = {};
for (const r of codes.slice(1)) {
  const num = r[col('ISO3166-1-numeric')];
  if (num) byNumeric[num.padStart(3, '0')] = { iso3: r[col('ISO3166-1-Alpha-3')], region: r[col('Region Name')], subregion: r[col('Sub-region Name')] };
}

// Places World Bank doesn't cover (or that share an ISO code in the map data).
// Values are recent published estimates; `estimated: true` flags them in the UI.
const MANUAL = {
  'Taiwan': { region: 'Asia', subregion: 'Eastern Asia', population: 23_400_000, gdp: 775e9, unemployment: 3.4, laborForce: 12_000_000, taxRevenuePct: 12 },
  'Kosovo': { iso3: 'XKX', region: 'Europe', subregion: 'Southern Europe' },
  'N. Cyprus': { region: 'Asia', subregion: 'Western Asia', population: 390_000, gdp: 4.9e9, unemployment: 6.5 },
  'Somaliland': { region: 'Africa', subregion: 'Sub-Saharan Africa', population: 5_700_000, gdp: 3.4e9, unemployment: 20 },
  'Siachen Glacier': { region: 'Asia', subregion: 'Southern Asia', population: 0 },
  'Indian Ocean Ter.': { region: 'Oceania', subregion: 'Australia and New Zealand', population: 2_200, gdp: 0.1e9 },
  'Ashmore and Cartier Is.': { region: 'Oceania', subregion: 'Australia and New Zealand', population: 0 },
  'Antarctica': { region: 'Antarctica', subregion: 'Antarctica', population: 0 },
  'Heard I. and McDonald Is.': { population: 0 },
  'Fr. S. Antarctic Lands': { population: 0 },
  'S. Geo. and the Is.': { population: 0 },
  'Br. Indian Ocean Ter.': { population: 0 },
  'Falkland Is.': { population: 3_700, gdp: 0.25e9, unemployment: 1 },
  'Pitcairn Is.': { population: 40, gdp: 0.0002e9 },
  'Saint Helena': { population: 5_600, gdp: 0.04e9 },
  'Anguilla': { population: 16_000, gdp: 0.3e9 },
  'Montserrat': { population: 4_400, gdp: 0.07e9 },
  'Jersey': { population: 104_000, gdp: 6.8e9, unemployment: 1.5 },
  'Guernsey': { population: 64_000, gdp: 3.7e9, unemployment: 1.5 },
  'Niue': { population: 1_700, gdp: 0.01e9 },
  'Cook Is.': { population: 15_000, gdp: 0.38e9 },
  'Wallis and Futuna Is.': { population: 11_000, gdp: 0.06e9 },
  'St. Pierre and Miquelon': { population: 5_800, gdp: 0.25e9 },
  'St-Barthélemy': { population: 10_500, gdp: 0.4e9 },
  'Norfolk Island': { population: 2_200, gdp: 0.05e9 },
  'Åland': { population: 30_500, gdp: 1.6e9, unemployment: 4 },
  'Vatican': { population: 800, gdp: 0.02e9, unemployment: 0 },
  'W. Sahara': { region: 'Africa', subregion: 'Northern Africa', population: 600_000, gdp: 0.9e9 },
  'North Korea': { gdp: 28e9 },
  'Bermuda': { unemployment: 4 },
  'Cayman Is.': { unemployment: 4 },
};

const LABOR_SHARE = 0.47; // fallback: labor force as share of population

// Fallbacks for missing unemployment / tax data: the median of the same sub-region.
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
}
const subregionValues = { unemployment: {}, tax: {}, inflation: {}, debt: {}, gini: {} };
for (const r of codes.slice(1)) {
  const iso3 = r[col('ISO3166-1-Alpha-3')];
  const sub = r[col('Sub-region Name')];
  if (!sub) continue;
  if (unemployment[iso3]) (subregionValues.unemployment[sub] ||= []).push(unemployment[iso3].value);
  if (taxRevenue[iso3]) (subregionValues.tax[sub] ||= []).push(taxRevenue[iso3].value);
  if (inflation[iso3]) (subregionValues.inflation[sub] ||= []).push(inflation[iso3].value);
  if (debt[iso3]) (subregionValues.debt[sub] ||= []).push(debt[iso3].value);
  if (gini[iso3]) (subregionValues.gini[sub] ||= []).push(gini[iso3].value);
}
const all = (k) => Object.values(subregionValues[k]).flat();
const fallback = (k, sub) => median(subregionValues[k][sub] || []) ?? median(all(k));

const out = {};
const missing = [];
for (const g of world.objects.countries.geometries) {
  const name = g.properties.name;
  const man = MANUAL[name] || {};
  const meta = (g.id && name !== 'Ashmore and Cartier Is.' && byNumeric[g.id]) || {};
  const iso3 = man.iso3 || meta.iso3;
  const pick = (table, key) => (man[key] !== undefined ? { value: man[key], estimated: true } : iso3 && table[iso3] ? { value: table[iso3].value, year: table[iso3].year } : null);

  const pop = pick(population, 'population');
  const g$ = pick(gdp, 'gdp');
  const u = pick(unemployment, 'unemployment');
  const lf = pick(laborForce, 'laborForce');
  const tax = pick(taxRevenue, 'taxRevenuePct');
  const infl = pick(inflation, 'inflation');
  const dbt = pick(debt, 'debtPct');
  const gn = pick(gini, 'gini');
  if (!pop) missing.push(name);
  const popV = pop ? pop.value : 0;
  const subregion = man.subregion || meta.subregion || null;

  out[name] = {
    iso3: iso3 || null,
    region: man.region || meta.region || null,
    subregion,
    population: Math.round(popV),
    populationYear: pop?.year ?? null,
    gdp: g$ ? Math.round(g$.value) : Math.round(popV * 10_000),
    gdpYear: g$?.year ?? null,
    unemployment: +(u ? u.value : fallback('unemployment', subregion)).toFixed(2),
    unemploymentYear: u?.year ?? null,
    laborForce: Math.round(lf ? lf.value : popV * LABOR_SHARE),
    taxRevenuePct: +(tax ? tax.value : fallback('tax', subregion)).toFixed(2),
    taxRevenueYear: tax?.year ?? null,
    inflation: +(infl ? infl.value : fallback('inflation', subregion)).toFixed(2),
    inflationYear: infl?.year ?? null,
    debtPct: +(dbt ? dbt.value : fallback('debt', subregion)).toFixed(1),
    debtYear: dbt?.year ?? null,
    gini: +(gn ? gn.value : fallback('gini', subregion)).toFixed(1),
    giniYear: gn?.year ?? null,
    estimated: !!(pop?.estimated || !g$ || !u || !lf || !tax || g$?.estimated),
  };
}

fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/countryStats.json', JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} countries; no population data for:`, missing.join(', ') || 'none');
