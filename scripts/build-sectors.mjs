// Builds src/data/sectors.json: what each country's economy is made of.
//
// Usage: node scripts/build-sectors.mjs <dir-with-csvs>
//
// Files are World Bank World Development Indicators in the open-numbers DDF format
// (geo,time,value), from github.com/open-numbers/ddf--open_numbers--world_development_indicators,
// datapoints/ddf--datapoints--<indicator>--by--geo--time.csv for these indicators:
//   nv_agr_totl_zs    agriculture, % of GDP          nv_ind_totl_zs   industry (incl. construction), % of GDP
//   nv_ind_manf_zs    manufacturing, % of GDP        nv_srv_totl_zs   services, % of GDP
//   ny_gdp_petr_rt_zs oil rents, % of GDP            ny_gdp_ngas_rt_zs natural gas rents
//   ny_gdp_coal_rt_zs coal rents                     ny_gdp_minr_rt_zs mineral rents
//   st_int_rcpt_cd    tourism receipts, US$          ny_gdp_mktp_cd   GDP, US$
//   fs_ast_prvt_gd_zs credit to the private sector, % of GDP
//   bx_gsr_ccis_zs    ICT and computer services, % of service exports
//   sl_agr_empl_zs    jobs in agriculture, %         sl_ind_empl_zs   jobs in industry, %
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-sectors.mjs <dir>');
const MIN_YEAR = 2012;

function latest(ind, maxYear = 9999, minYear = MIN_YEAR) {
  const out = {};
  const lines = fs.readFileSync(path.join(dir, `${ind}.csv`), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [geo, time, value] = line.split(',');
    if (value === '' || +time < minYear || +time > maxYear) continue;
    if (!out[geo] || +time > out[geo].year) out[geo] = { year: +time, value: +value };
  }
  return out;
}

const ind = {
  agri: 'nv_agr_totl_zs', industry: 'nv_ind_totl_zs', manuf: 'nv_ind_manf_zs', services: 'nv_srv_totl_zs',
  oil: 'ny_gdp_petr_rt_zs', gas: 'ny_gdp_ngas_rt_zs', coal: 'ny_gdp_coal_rt_zs', minerals: 'ny_gdp_minr_rt_zs',
  tourismUsd: 'st_int_rcpt_cd', gdpUsd: 'ny_gdp_mktp_cd', credit: 'fs_ast_prvt_gd_zs', ict: 'bx_gsr_ccis_zs',
  agriJobs: 'sl_agr_empl_zs', industryJobs: 'sl_ind_empl_zs',
};
const data = Object.fromEntries(Object.entries(ind).map(([k, v]) => [k, latest(v)]));
// Tourism collapsed in 2020-21, so use 2019 (or the latest year before it), against GDP that year.
data.tourismUsd = latest(ind.tourismUsd, 2019, 1995); // a few countries only have older figures
const gdpByYear = {};
for (const line of fs.readFileSync(path.join(dir, `${ind.gdpUsd}.csv`), 'utf8').trim().split('\n').slice(1)) {
  const [geo, time, value] = line.split(',');
  if (value) gdpByYear[`${geo}:${time}`] = +value;
}
const geos = new Set(Object.keys(data.agri));
const r1 = (v) => (v === undefined ? undefined : Math.round(v * 10) / 10);
const out = {};
for (const geo of [...geos].sort()) {
  const v = (k) => data[k][geo]?.value;
  if (v('industry') === undefined) continue;
  const row = {
    agri: r1(v('agri')), industry: r1(v('industry')), manuf: r1(v('manuf')), services: r1(v('services')),
    oil: r1((v('oil') ?? 0) + (v('gas') ?? 0)), mining: r1((v('coal') ?? 0) + (v('minerals') ?? 0)),
    tourism: (() => {
      const t = data.tourismUsd[geo];
      const g = t && gdpByYear[`${geo}:${t.year}`];
      return g ? r1((100 * t.value) / g) : undefined;
    })(),
    credit: r1(v('credit')), ict: r1(v('ict')),
    agriJobs: r1(v('agriJobs')), industryJobs: r1(v('industryJobs')),
  };
  for (const k of Object.keys(row)) if (row[k] === undefined || Number.isNaN(row[k])) delete row[k];
  out[geo.toUpperCase()] = row;
}
fs.writeFileSync(new URL('../src/data/sectors.json', import.meta.url), JSON.stringify(out));
console.log('countries:', Object.keys(out).length);
