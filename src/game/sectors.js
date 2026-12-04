// What the economy is made of: eight sectors, each with its own share of output and jobs.
//
// Starting shares come from World Bank data (see scripts/build-sectors.mjs). Sectors react
// differently to booms and slumps, to policies and to events. Most of that only changes the mix,
// but sector-specific policies (farm subsidies, industrial policy, bank rules, drilling) and some
// shocks change total output too. Shrinking sectors throw people out of work for a while.
import SECTOR_DATA from '../data/sectors.json' with { type: 'json' };

export const SECTORS = [
  { key: 'agriculture', label: 'Farming', icon: '🌾', color: '#a3c96b', drift: -1.2, beta: 0.2, jobWeight: 1.6 },
  { key: 'energy', label: 'Energy & mining', icon: '🛢️', color: '#e0a458', drift: 0, beta: 0.5, jobWeight: 0.3 },
  { key: 'manufacturing', label: 'Manufacturing', icon: '🏭', color: '#8ecae6', drift: 0, beta: 1.5, jobWeight: 1 },
  { key: 'construction', label: 'Construction', icon: '🏗️', color: '#ffbe0b', drift: 0, beta: 2.5, jobWeight: 1.4 },
  { key: 'finance', label: 'Banking & finance', icon: '🏦', color: '#c9a7ff', drift: 0.3, beta: 2, jobWeight: 0.5 },
  { key: 'tech', label: 'Tech', icon: '💻', color: '#5ec8c0', drift: 2, beta: 1.5, jobWeight: 0.6 },
  { key: 'tourism', label: 'Tourism', icon: '🏖️', color: '#ff9f6b', drift: 0.5, beta: 1.3, jobWeight: 1.5 },
  { key: 'services', label: 'Other services', icon: '🛒', color: '#b0b8c8', drift: 0.1, beta: 0.7, jobWeight: 1.1, note: 'Shops, transport, health, education, government and more.' },
];
export const SECTOR = Object.fromEntries(SECTORS.map((s) => [s.key, s]));
import { modelPolicy } from './policies.js';
import { SECTOR_FX as F } from './econConfig.js';

const KEYS = SECTORS.map((s) => s.key);
// Rough figures for places missing from the World Bank data.
const EXTRA = {
  TWN: { agri: 1.5, industry: 37, manuf: 33, credit: 170, ict: 15, tourism: 2.5, agriJobs: 4.5, industryJobs: 35 },
  VEN: { agri: 5, industry: 40, manuf: 12, oil: 15, credit: 10, agriJobs: 9, industryJobs: 20 },
  PRI: { agri: 0.8, industry: 50, manuf: 45, credit: 60, tourism: 4, agriJobs: 1.5, industryJobs: 18 },
  MAC: { agri: 0, industry: 7, manuf: 1, credit: 120, tourism: 60, agriJobs: 0, industryJobs: 8 },
};
const FINANCE_HUBS = ['GBR', 'CHE', 'LUX', 'SGP', 'HKG', 'IRL', 'NLD', 'BHS', 'CYM', 'MLT', 'CYP'];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wealthOf = (gdpPerPerson) => clamp(Math.log10(Math.max(1, gdpPerPerson) / 1000) / 2, 0, 1);

/** Starting sector shares of output and jobs (both in %, each summing to 100). */
export function startingSectors(stats) {
  const w = wealthOf(stats.gdp / Math.max(1, stats.population));
  const d = SECTOR_DATA[stats.iso3] || EXTRA[stats.iso3] || {};
  const agri = d.agri ?? 1 + 25 * (1 - w) ** 2;
  const manuf = d.manuf ?? 8 + 6 * w;
  const industry = Math.max(d.industry ?? manuf + 9, manuf + 4);
  const rents = (d.oil ?? 0) + (d.mining ?? 0);
  const energy = clamp(2 + rents, 2, Math.max(2, industry - manuf - 2));
  const construction = Math.max(2, industry - manuf - energy);
  const servicesTotal = Math.max(20, 100 - agri - industry);
  const tourism = Math.min(0.5 * servicesTotal, 1.2 + 1.3 * (d.tourism ?? 1.5));
  const finance = clamp(2 + 0.03 * (d.credit ?? 30 + 100 * w), 1.5, 12) + (FINANCE_HUBS.includes(stats.iso3) ? 3 : 0);
  const tech = clamp(1.5 + 2.5 * w + 0.06 * (d.ict ?? 5), 1, 12);
  const services = Math.max(10, servicesTotal - tourism - finance - tech);
  const raw = { agriculture: agri, energy, manufacturing: manuf, construction, finance, tech, tourism, services };
  const total = KEYS.reduce((a, k) => a + raw[k], 0);
  const output = Object.fromEntries(KEYS.map((k) => [k, (100 * raw[k]) / total]));

  // Jobs: farming and industry from data; the rest split by output, weighted by how many people each sector needs.
  const agriJobs = d.agriJobs ?? clamp(agri * 2.5, 1, 70);
  const industryJobs = d.industryJobs ?? 20;
  const split = (keys, total) => {
    const weights = keys.map((k) => output[k] * SECTOR[k].jobWeight);
    const sum = weights.reduce((a, v) => a + v, 0);
    return Object.fromEntries(keys.map((k, i) => [k, (total * weights[i]) / sum]));
  };
  const jobs = {
    agriculture: agriJobs,
    ...split(['energy', 'manufacturing', 'construction'], industryJobs),
    ...split(['finance', 'tech', 'tourism', 'services'], Math.max(10, 100 - agriJobs - industryJobs)),
  };
  return { output, jobs, oilRents: d.oil ?? 0, miningRents: d.mining ?? 0, fossilShare: clamp(rents / energy, 0.2, 1) };
}

/** Is this country a big oil and gas producer? */
export const oilRents = (stats) => (SECTOR_DATA[stats.iso3] || EXTRA[stats.iso3])?.oil ?? 0;
export const isOilProducer = (stats) => oilRents(stats) >= 3;

export class Sectors {
  constructor(stats) {
    const s = startingSectors(stats);
    this.output0 = s.output; // starting shares of output
    this.jobs0 = s.jobs; // starting shares of jobs
    this.fossilShare = s.fossilShare;
    this.oilRents = s.oilRents; // % of GDP at 2026 prices
    this.miningRents = s.miningRents;
    this.index = Object.fromEntries(KEYS.map((k) => [k, 1])); // output relative to the start
    this.shocks = []; // { key, size (% a year), monthsLeft, real }
    this.mood = Object.fromEntries(KEYS.map((k) => [k, 0])); // how each industry feels about you, -1..1
    this.displaced = 0; // % of workers who lost jobs in shrinking sectors and haven't found new ones
    this.history = []; // last 12 months of indexes, for yearly growth
    this.share = { ...this.output0 };
    this.jobs = { ...this.jobs0 };
  }

  /** Effects of policy on each sector's growth (% a year), relative to starting policy. */
  policyEffects(p, st) {
    const d = (k) => (p[k] ?? 0) - (st[k] ?? 0);
    const lin = (table) => Object.entries(table || {}).reduce((sum, [k, w]) => sum + w * d(k), 0);
    // "mix" effects shift output between sectors (the total is handled elsewhere); "real" ones add to it.
    const mix = Object.fromEntries(Object.entries(F.mix).map(([sec, t]) => [sec, lin(t)]));
    mix.energy += F.energyCarbon * this.fossilShare * d('carbonTax');
    // Tariffs shelter farms and factories from foreign competition (in % points of tariff).
    const shelter = (p.tariffRate ?? 3) - (st.tariffRate ?? 3);
    mix.manufacturing += F.shelter.manufacturing * shelter;
    mix.agriculture += F.shelter.agriculture * shelter;
    const real = Object.fromEntries(Object.entries(F.real).map(([sec, t]) => [sec, lin(t)])); // controls scare off investors
    real.tourism = F.tourismCrime * ((p.crime ?? 100) - 100);
    real.energy = (d('drilling') > 0 ? F.drilling.up : F.drilling.down) * this.fossilShare * d('drilling');
    return { mix, real };
  }

  /**
   * One month. Returns { realGrowth: extra yearly growth of total output (fraction), displaced: % of workers }.
   */
  step(econ, fx = { exporters: 0 }) {
    const { mix, real } = this.policyEffects({ ...modelPolicy(econ.policy), tariffRate: econ.policy.tariffs, crime: econ.crime }, { ...modelPolicy(econ.start.policy), tariffRate: econ.start.policy.tariffs });
    // A cheap currency helps the industries that sell abroad (and a dear one hurts them).
    const ex = clamp(fx.exporters, -40, 60);
    for (const [k, w] of Object.entries(F.exporters)) mix[k] += w * ex;
    // World prices: energy and mining boom while oil and metals climb; factories feel dear fuel.
    const c = econ.world?.commodities;
    if (c) {
      const oil = Math.log(c.oil / c.past.oil[0]);
      const metals = Math.log(c.metals / c.past.metals[0]);
      mix.energy += 30 * this.fossilShare * oil + 15 * (1 - this.fossilShare) * metals;
      mix.manufacturing -= 4 * oil;
      mix.agriculture += 10 * Math.log(c.food / c.past.food[0]);
    }
    const x = econ.cycle.on ? econ.cycle.x : 0;
    const shock = Object.fromEntries(KEYS.map((k) => [k, { mix: 0, real: 0 }]));
    for (const s of this.shocks) { shock[s.key][s.real ? 'real' : 'mix'] += s.size; s.monthsLeft--; }
    this.shocks = this.shocks.filter((s) => s.monthsLeft > 0);

    // Relative moves (drift, cycle, mix effects) are re-centred so they don't change the total.
    const rel = {};
    for (const sec of SECTORS) {
      const k = sec.key;
      rel[k] = sec.drift + (sec.beta - 1) * 1.2 * x + (mix[k] ?? 0) + shock[k].mix;
    }
    const meanRel = KEYS.reduce((a, k) => a + this.share[k] * rel[k], 0) / 100;
    let realGrowth = 0;
    let lost = 0;
    for (const k of KEYS) {
      const r = (real[k] ?? 0) + shock[k].real;
      realGrowth += (this.share[k] / 100) * r;
      const g = rel[k] - meanRel + r;
      this.index[k] *= 1 + g / 100 / 12;
      // Jobs lost to policy and shocks (not the normal drift, and not the business cycle,
      // whose job losses are counted elsewhere).
      const hit = (mix[k] ?? 0) + shock[k].mix + r;
      if (hit < 0) lost += (this.jobs[k] * -hit) / 100 / 12;
      // Industries like growing and like policies that favour them.
      const target = clamp(0.25 * (hit + (k === 'agriculture' ? 0.8 * ((econ.policy.farmSubsidy ?? 0) - (econ.start.policy.farmSubsidy ?? 0)) : 0)) + 0.3 * (k === 'construction' || k === 'finance' ? x : 0), -1, 1);
      this.mood[k] += (target - this.mood[k]) * 0.08;
    }
    this.displaced = this.displaced * 0.96 + 0.7 * lost;

    // Shares of output and jobs.
    const weighted = KEYS.map((k) => this.output0[k] * this.index[k]);
    const total = weighted.reduce((a, v) => a + v, 0);
    KEYS.forEach((k, i) => { this.share[k] = (100 * weighted[i]) / total; });
    const jw = KEYS.map((k) => this.jobs0[k] * this.index[k] ** 0.7);
    const jt = jw.reduce((a, v) => a + v, 0);
    KEYS.forEach((k, i) => { this.jobs[k] = (100 * jw[i]) / jt; });

    this.history.push({ ...this.index });
    if (this.history.length > 13) this.history.shift();
    return { realGrowth: realGrowth / 100, displaced: this.displaced };
  }

  /** Yearly growth of a sector's output (in %), including the economy's overall growth. */
  growth(k, econ) {
    const h = this.history;
    if (h.length < 4) return econ.gdpGrowth;
    const rel = (this.index[k] / h[0][k]) ** (12 / (h.length - 1));
    return ((1 + econ.gdpGrowth / 100) * rel - 1) * 100;
  }

  /** Add a temporary push to a sector's growth (% a year). Real shocks change total output; others only the mix. */
  addShock(key, size, months, real = false) { this.shocks.push({ key, size, monthsLeft: months, real }); }

  /** A sudden one-off change in a sector's output (e.g. a crash): a fraction like -0.1. */
  jolt(key, fraction) { this.index[key] *= 1 + fraction; }

  /** Overall industry mood, weighted by size: feeds political donations. */
  get businessMood() { return KEYS.reduce((a, k) => a + (this.share[k] / 100) * this.mood[k], 0); }
}
