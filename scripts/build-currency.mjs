// Builds src/data/currency.json: each country's currency, exchange rate, reserves and trade.
//
// Usage: node scripts/build-currency.mjs <dir>
//
// <dir> holds World Bank WDI files in open-numbers DDF format (geo,time,value), from
// github.com/open-numbers/ddf--open_numbers--world_development_indicators (datapoints/ddf--datapoints--<id>--by--geo--time.csv):
//   pa_nus_fcrf     official exchange rate, local currency per US$ (period average)
//   fi_res_totl_cd  total reserves including gold, US$
//   fi_res_totl_mo  total reserves in months of imports
//   ne_imp_gnfs_zs  imports of goods and services, % of GDP
//   ne_exp_gnfs_zs  exports of goods and services, % of GDP
// and country-codes.csv from https://raw.githubusercontent.com/datasets/country-codes/main/data/country-codes.csv
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-currency.mjs <dir>');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function latest(ind, minYear = 2015) {
  const out = {};
  for (const line of fs.readFileSync(path.join(dir, `${ind}.csv`), 'utf8').trim().split('\n').slice(1)) {
    const [geo, time, value] = line.split(',');
    if (value === '' || +time < minYear) continue;
    if (!out[geo] || +time > out[geo].year) out[geo] = { year: +time, value: +value };
  }
  return out;
}

const fx = latest('pa_nus_fcrf');
const resUsd = latest('fi_res_totl_cd');
const resMonths = latest('fi_res_totl_mo');
const imp = latest('ne_imp_gnfs_zs');
const exp = latest('ne_exp_gnfs_zs');

const cc = parseCsv(fs.readFileSync(path.join(dir, 'country-codes.csv'), 'utf8'));
const head = cc[0];
const col = (name) => head.indexOf(name);
const iA3 = col('ISO3166-1-Alpha-3');
const iCode = col('ISO4217-currency_alphabetic_code');
const iName = col('ISO4217-currency_name');

const sig = (v) => (v === undefined ? undefined : +v.toPrecision(5));
const out = {};
for (const r of cc.slice(1)) {
  const iso = r[iA3];
  if (!iso || iso.length !== 3) continue;
  const geo = iso.toLowerCase();
  const code = (r[iCode] || '').split(',')[0].trim();
  const row = {
    code: code || undefined,
    name: (r[iName] || '').split(',')[0].trim() || undefined,
    perUsd: sig(fx[geo]?.value),
    reserves: sig(resUsd[geo]?.value),
    reserveMonths: sig(resMonths[geo]?.value),
    imports: sig(imp[geo]?.value),
    exports: sig(exp[geo]?.value),
  };
  for (const k of Object.keys(row)) if (row[k] === undefined || Number.isNaN(row[k])) delete row[k];
  if (Object.keys(row).length) out[iso] = row;
}
fs.writeFileSync(new URL('../src/data/currency.json', import.meta.url), JSON.stringify(out));
console.log('countries:', Object.keys(out).length);
