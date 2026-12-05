// Income groups and housing.
//
// Four income groups, each with a median income, take-home income after taxes and benefits,
// and its own approval of the leader. Housing tracks prices, rents, mortgages and ownership.
// Starting incomes come from GDP per worker and the country's real inequality (Gini index);
// housing starting values are estimates.

export const GROUPS = [
  { key: 'low', label: 'Low income', short: 'Low', pop: 0.4, pct: 0.2, vote: 0.36 },
  { key: 'middle', label: 'Middle income', short: 'Middle', pop: 0.3, pct: 0.55, vote: 0.31 },
  { key: 'upper', label: 'Upper-middle income', short: 'Upper-mid', pop: 0.25, pct: 0.825, vote: 0.27 },
  { key: 'rich', label: 'Rich', short: 'Rich', pop: 0.05, pct: 0.975, vote: 0.06 },
];
export const GROUP_KEYS = GROUPS.map((g) => g.key);

// How much of each tax each group bears (BURDEN), who gets benefits, and how wages lag prices: econConfig.js.
import { BURDEN, SOCIETY, LABOUR } from './econConfig.js';
const CARBON_BURDEN = SOCIETY.carbonBurden; // % of income per carbon-tax level
const WELFARE_SHARE = SOCIETY.welfareShare; // who receives benefits and pensions
const INFLATION_HIT = SOCIETY.inflationHit; // how far wages lag surprise inflation
const OWN_SHARE = SOCIETY.ownShare; // homeowners, at 65% national ownership

// Home ownership rates (%), rounded published estimates. Others default to 65%.
const OWNERSHIP = {
  USA: 65, CAN: 66, MEX: 80, BRA: 73, ARG: 68, CHL: 64, COL: 50, PER: 75, GBR: 64, IRL: 69, FRA: 64, DEU: 47,
  AUT: 55, CHE: 42, NLD: 70, BEL: 72, ESP: 76, PRT: 78, ITA: 75, GRC: 73, SWE: 64, NOR: 80, DNK: 59, FIN: 69,
  ISL: 74, POL: 87, CZE: 76, SVK: 93, HUN: 90, ROU: 95, BGR: 86, HRV: 91, SRB: 91, RUS: 89, UKR: 90, TUR: 57,
  ISR: 66, SAU: 62, ARE: 30, EGY: 70, ZAF: 69, NGA: 25, KEN: 22, IND: 87, PAK: 80, BGD: 85, CHN: 90, JPN: 61,
  KOR: 57, TWN: 84, SGP: 89, IDN: 84, PHL: 60, THA: 75, VNM: 90, MYS: 77, AUS: 66, NZL: 65, LTU: 89, LVA: 82, EST: 82,
};

import { modelPolicy } from './policies.js';
import { basicIncomePerWorker } from './programs.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Inverse of the standard normal CDF (Acklam's approximation). */
function normInv(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -normInv(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Median income of each group from a lognormal distribution with the country's Gini. */
export function groupIncomes(meanIncome, gini) {
  const g = clamp(gini, 20, 65) / 100;
  const sigma = Math.SQRT2 * normInv((g + 1) / 2);
  const mu = Math.log(meanIncome) - (sigma * sigma) / 2;
  return Object.fromEntries(GROUPS.map((gr) => [gr.key, Math.exp(mu + sigma * normInv(gr.pct))]));
}

export const HOUSEHOLD_SIZE = 2.6;
const MORTGAGE_SPREAD = 2;

/** Home-price-to-income ratio for a country, an estimate: higher where incomes are more unequal. */
const startingPriceToIncome = (gini) => clamp(6 + (gini - 35) / 10, 4.5, 9);

export class Society {
  constructor(stats, econ) {
    this.gini = stats.gini || 35;
    const meanIncome = (0.55 * econ.gdp) / Math.max(1, econ.employed);
    this.pre0 = groupIncomes(meanIncome, this.gini);
    this.pre = { ...this.pre0 };
    this.lag = Object.fromEntries(GROUP_KEYS.map((k) => [k, 1]));
    this.productivity0 = econ.productivity;
    this.rate0 = econ.effectiveReal;

    // Housing.
    this.priceToIncome0 = startingPriceToIncome(this.gini);
    this.price0 = this.priceToIncome0 * this.pre0.middle;
    this.price = this.price0;
    this.rent0 = (this.price0 * 0.045) / 12; // monthly
    this.rent = this.rent0;
    this.homes0 = econ.population / HOUSEHOLD_SIZE;
    this.homes = this.homes0;
    this.ownership0 = OWNERSHIP[stats.iso3] ?? 65;
    this.ownership = this.ownership0;
    this.mortgage0 = this.mortgageRateFor(econ.effectiveRate);
    this.realMortgage0 = this.realMortgage(econ.effectiveRate, econ.expectedInflation);
    this.built = 0; // homes added in the last year
    this.builtLog = [];
    this.approvalTerms = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0]));
  }

  mortgageRateFor(rate) { return Math.max(0.5, rate + MORTGAGE_SPREAD); }
  /** What a mortgage really costs after inflation, with a floor (used for prices and affordability). */
  realMortgage(rate, expectedInflation) { return Math.max(0.5, this.mortgageRateFor(rate) - Math.max(0, expectedInflation)) + 2; }
  get priceToIncome() { return this.price / this.pre.middle; }
  get housingValue() { return this.homes * this.price; }

  /** Yearly property-tax revenue at a given rate. */
  propertyRevenue(ratePct) { return (ratePct / 100) * this.housingValue * (this.ownership / 100) * 0.9; }
  /** Yearly revenue from the top-earners surcharge. */
  topTaxRevenue(ratePct, employed) {
    const richIncome = employed * SOCIETY.topTax.richShare * this.pre.rich;
    const t = SOCIETY.topTax;
    const flight = t.flight * (Math.max(0, ratePct - t.free) / 100) ** 2; // reported less, or moved abroad
    return (ratePct / 100) * BURDEN.topTax.rich * richIncome * Math.max(0, 1 - t.avoidance * (ratePct / 100) ** 2 - flight);
  }

  /** Share of each group's income paid in tax, at the given policy. */
  burden(key, p) {
    let b = 0;
    for (const [tax, w] of Object.entries(BURDEN)) b += ((p[tax] || 0) / 100) * w[key];
    b += (CARBON_BURDEN[key] * p.carbonTax) / 100;
    // Property tax falls on owners, roughly in proportion to home value vs income.
    const own = clamp(OWN_SHARE[key] * (this.ownership / 65), 0, 1);
    b += ((p.propertyTax / 100) * this.price * own * 0.5) / this.pre[key];
    return clamp(b, 0, 0.9);
  }

  benefit(key, econ) {
    const g = GROUPS.find((x) => x.key === key);
    const ubi = econ.start ? basicIncomePerWorker(econ) : 0; // the same for everyone
    return ((econ.budget.welfare / 100) * econ.gdp * WELFARE_SHARE[key]) / Math.max(1, econ.employed * g.pop) + ubi;
  }

  takeHome(key, econ) { return this.pre[key] * (1 - this.burden(key, econ.mp)) + this.benefit(key, econ); }

  /** Monthly update. Returns nothing; read approvalTerms for each group's mood about money and homes. */
  step(econ, extraTerms = {}) {
    this.econ = econ;
    const p = econ.mp;
    const st = modelPolicy(econ.start.policy);
    const raw = econ.policy;
    const raw0 = econ.start.policy;
    const dn = (k) => (raw[k] ?? 0) - (raw0[k] ?? 0); // newer policies, in their own units
    const du = econ.unemployment - econ.start.unemployment;
    const prod = econ.productivity / this.productivity0;

    // ---- Incomes ----
    const surprise = Math.max(0, econ.inflation - econ.expectedInflation);
    // Wages catch up with prices over time, faster where unions are strong; catching up pushes prices
    // in turn (the wage-price channel, read by the economy as wagePush, in points a year).
    const speed = Math.max(0.005, SOCIETY.wageCatchUp + LABOUR.unionCatchUp * dn('unionRights'));
    let push = 0;
    for (const g of GROUPS) {
      const k = g.key;
      this.lag[k] *= 1 - (surprise / 100 / 12) * INFLATION_HIT[k];
      // Runaway prices outpace pay rises even when everyone expects them.
      this.lag[k] *= 1 - SOCIETY.hyperErosion.per * Math.max(0, econ.inflation - Math.max(SOCIETY.hyperErosion.above, econ.start.inflation)) * INFLATION_HIT[k];
      const catchUp = (1 - this.lag[k]) * speed;
      this.lag[k] += catchUp;
      push += g.pop * catchUp * 12 * 100;
    }
    this.wagePush = push;
    const adj = {
      low: (1 + 0.04 * (p.minimumWage - st.minimumWage)) * (1 - 0.015 * du) * (1 + 0.02 * dn('unionRights')),
      middle: (1 - 0.008 * du) * (1 + 0.01 * dn('unionRights')),
      upper: 1,
      rich: 1 + 0.01 * (econ.effectiveReal - this.rate0), // savers gain from higher real rates
    };
    for (const k of GROUP_KEYS) this.pre[k] = this.pre0[k] * prod * adj[k] * this.lag[k];

    // ---- Housing ----
    const incomeRatio = this.pre.middle / this.pre0.middle;
    const real = this.realMortgage(econ.effectiveRate, econ.expectedInflation);
    const rateEffect = Math.sqrt(this.realMortgage0 / real);
    const households = econ.population / HOUSEHOLD_SIZE;
    const tightness = households / this.homes;
    // Immigration only moves housing demand at the extremes.
    const migration = p.immigration < 1 ? 0.96 + 0.04 * p.immigration : p.immigration > 3 ? 1 + 0.04 * (p.immigration - 3) : 1;
    const foreign = 0.03 * dn('foreignBuyers') * clamp(this.priceToIncome0 / 6, 0.6, 1.5); // matters most where homes are dear
    const priceTarget = this.price0 * incomeRatio * rateEffect * tightness ** 3 * migration
      * (1 + 0.02 * p.buyerSubsidy) * (1 - 0.08 * (p.propertyTax - st.propertyTax))
      * (1 - 0.05 * dn('mortgageRules')) * (1 - foreign)
      * (1 + 0.12 * econ.cycle.x + 0.25 * Math.max(0, econ.cycle.credit)); // booms and easy credit
    this.price += (priceTarget - this.price) * 0.02;
    const rentTarget = this.rent0 * incomeRatio * tightness ** 2.5 * (1 - 0.1 * p.rentControl) * (1 - 0.03 * dn('publicHousing'));
    this.rent += (rentTarget - this.rent) * 0.03;

    const z = p.zoning;
    const zoning = z <= 0 ? 0.6 + 0.3 * z : z <= 1 ? 0.6 + 0.4 * z : 1 + 0.6 * (z - 1); // building rules: the old 0.6 / 1 / 1.6
    const PUBLIC = [0, 0.001, 0.0025, 0.005, 0.009];
    const publicBuild = PUBLIC[raw.publicHousing ?? 0] - PUBLIC[raw0.publicHousing ?? 0];
    const profit = clamp(this.price / (this.price0 * incomeRatio), 0.5, 1.8);
    const buildRate = 0.01 * zoning * (1 - 0.15 * p.rentControl) * profit * Math.sqrt(rateEffect);
    const added = this.homes * Math.max(0, buildRate + publicBuild) / 12;
    this.homes += added - this.homes * 0.001 / 12; // a few old homes are demolished
    this.builtLog.push(added);
    if (this.builtLog.length > 12) this.builtLog.shift();
    this.built = this.builtLog.reduce((a, b) => a + b, 0) * (12 / this.builtLog.length);

    const afford = this.pre.middle / (this.price * real);
    const afford0 = this.pre0.middle / (this.price0 * this.realMortgage0);
    const ownTarget = clamp(this.ownership0 + 25 * Math.log(afford / afford0) + 1.5 * p.buyerSubsidy - 1.5 * p.rentControl - 1.5 * dn('mortgageRules'), 10, 97);
    this.ownership += (ownTarget - this.ownership) * 0.015;

    // ---- How each group feels about its money and homes (approval points) ----
    const years = econ.month / 12;
    // What each group expects to take home, relative to the start (see SOCIETY.expectGrowth and habit).
    this.expect ??= Object.fromEntries(GROUP_KEYS.map((k) => [k, (1 + SOCIETY.expectGrowth) ** years]));
    const rentBurden = (k) => (this.rent * 12) / this.takeHome(k, econ);
    const p2i = this.priceToIncome / this.priceToIncome0;
    const priceGain = this.price / (this.price0 * incomeRatio);
    for (const k of GROUP_KEYS) {
      const th0 = this.takeHome0[k];
      const got = this.takeHome(k, econ) / th0;
      this.expect[k] *= 1 + SOCIETY.expectGrowth / 12;
      this.expect[k] += (got - this.expect[k]) / SOCIETY.habit;
      let term = clamp(100 * Math.log(got / this.expect[k]), -25, 25);
      if (k === 'low') term += clamp(-25 * Math.log(rentBurden('low') / this.rentBurden0.low), -15, 15);
      if (k === 'middle') term += clamp(-12 * Math.log(p2i) - 8 * Math.log(rentBurden('middle') / this.rentBurden0.middle), -15, 15);
      if (k === 'upper') term += clamp(6 * Math.log(priceGain), -8, 8);
      if (k === 'rich') term += clamp(4 * Math.log(priceGain), -6, 6);
      // Group views on specific laws.
      const d = (key) => p[key] - st[key];
      if (k === 'low') term += 2 * d('minimumWage') + 2 * d('healthcare') + 2 * d('rentControl');
      if (k === 'middle') term += d('healthcare') + 1.5 * d('buyerSubsidy');
      if (k === 'upper') term += -d('minimumWage') - d('rentControl');
      if (k === 'rich') term += -1.5 * d('minimumWage') - 1.5 * d('rentControl');
      this.approvalTerms[k] = term + (extraTerms[k] || 0);
    }
  }

  /** Call once after the economy is fully set up, to fix starting reference values. */
  init(econ) {
    this.econ = econ;
    this.takeHome0 = Object.fromEntries(GROUP_KEYS.map((k) => [k, this.takeHome(k, econ)]));
    this.rentBurden0 = Object.fromEntries(GROUP_KEYS.map((k) => [k, (this.rent0 * 12) / this.takeHome0[k]]));
  }
}
