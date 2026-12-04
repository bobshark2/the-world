// A deliberately simple country economy model.
//
// Starting values come from real data (World Bank): population, GDP, labor force,
// unemployment and central-government tax revenue as % of GDP. Starting tax rates are
// "effective" rates calibrated so that the model's tax income matches that real figure.
// From there the simulation is a game, not a forecast.
import { startingLaws, PUBLIC_PARTY, partyIdeals, policyScale } from './game/policies.js';

export const TAXES = [
  // base: share of GDP the tax is levied on.
  // jobs/growth/mood: how strongly raising this tax by 1 point hurts employment, growth and approval.
  { key: 'income', label: 'Income tax', base: 0.45, nominal: 15, jobs: 0.10, growth: 0.04, mood: 0.9 },
  { key: 'corporate', label: 'Corporate tax', base: 0.12, nominal: 20, jobs: 0.12, growth: 0.07, mood: 0.3 },
  { key: 'sales', label: 'Sales tax / VAT', base: 0.55, nominal: 10, jobs: 0.05, growth: 0.03, mood: 1.0 },
  { key: 'payroll', label: 'Payroll tax', base: 0.45, nominal: 8, jobs: 0.16, growth: 0.03, mood: 0.5 },
];
export const MAX_RATE = 60;

const BASE_GDP_GROWTH = 0.025; // per year, at starting policy
const BASE_POP_GROWTH = 0.009; // per year
const START_APPROVAL = 55;
const CARBON_REVENUE = 0.004; // share of GDP per carbon-tax level
const HEALTHCARE_COST = 1.5; // % of GDP per healthcare level
const PENSION_COST = 0.3; // % of GDP per year of earlier retirement

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Tax bases shrink as rates rise (avoidance, evasion, less activity). */
const baseFactor = (ratePct) => 1 - 0.9 * (ratePct / 100) ** 2;

/** Starting effective tax rates that reproduce the country's real tax revenue (% of GDP). */
export function defaultRates(taxRevenuePct) {
  const nominalShare = TAXES.reduce((s, t) => s + (t.nominal / 100) * t.base * baseFactor(t.nominal), 0);
  const k = taxRevenuePct / 100 / nominalShare;
  const rates = {};
  for (const t of TAXES) rates[t.key] = clamp(Math.round(t.nominal * k * 2) / 2, 0, MAX_RATE);
  return rates;
}

/** Yearly tax income by tax, for a GDP and set of rates. */
export function taxIncome(gdp, rates) {
  const byTax = {};
  let total = 0;
  for (const t of TAXES) {
    const r = rates[t.key];
    byTax[t.key] = gdp * t.base * baseFactor(r) * (r / 100);
    total += byTax[t.key];
  }
  if (rates.carbonTax) {
    byTax.carbonTax = gdp * CARBON_REVENUE * rates.carbonTax;
    total += byTax.carbonTax;
  }
  return { byTax, total };
}

/** Static snapshot for any country (no simulation). */
export function snapshot(stats) {
  const rates = defaultRates(stats.taxRevenuePct);
  const employed = stats.laborForce * (1 - stats.unemployment / 100);
  return {
    population: stats.population,
    laborForce: stats.laborForce,
    unemployment: stats.unemployment,
    employed,
    gdp: stats.gdp,
    rates,
    income: taxIncome(stats.gdp, rates),
  };
}

export class Economy {
  constructor(stats) {
    const s = snapshot(stats);
    const laws = startingLaws(s.gdp / Math.max(1, s.population));
    const income = taxIncome(s.gdp, { ...s.rates, ...laws });
    // Government starts with a balanced budget.
    const spending = Math.round((income.total / Math.max(1, s.gdp)) * 1000) / 10;
    this.policy = { ...s.rates, spending, ...laws };
    this.start = { ...s, policy: { ...this.policy }, income };
    this.publicIdeals = partyIdeals(PUBLIC_PARTY, this.start.policy);

    this.population = s.population;
    this.laborShareBase = s.population ? s.laborForce / s.population : 0.47;
    this.laborForce = s.laborForce;
    this.unemployment = s.unemployment;
    this.productivity = s.employed ? s.gdp / s.employed : 0;
    this.gdp = s.gdp;
    this.gdpYearAgo = [];
    this.treasury = 0;
    this.approval = START_APPROVAL;
    this.scandal = 0; // approval penalty that fades over time
    this.month = 0; // months since January 2026
  }

  get rates() { return this.policy; }
  get employed() { return this.laborForce * (1 - this.unemployment / 100); }
  get employmentRate() { return 100 - this.unemployment; }
  get income() { return taxIncome(this.gdp, this.policy); }
  get spendingPct() {
    const p = this.policy;
    const st = this.start.policy;
    return p.spending + HEALTHCARE_COST * (p.healthcare - st.healthcare) + PENSION_COST * (st.retirementAge - p.retirementAge);
  }
  get spending() { return (this.gdp * this.spendingPct) / 100; }
  get date() { return new Date(Date.UTC(2026, this.month, 1)); }
  get debtRatio() { return this.treasury < 0 ? -this.treasury / this.gdp : 0; }

  setPolicy(changes) { Object.assign(this.policy, changes); }
  addScandal(points) { this.scandal += points; }

  /** Advance the simulation by one month. */
  step() {
    const p = this.policy;
    const st = this.start.policy;
    const d = {};
    for (const t of TAXES) d[t.key] = p[t.key] - st[t.key];
    const sum = (f) => TAXES.reduce((s, t) => s + f(t) * d[t.key], 0);
    const noise = () => Math.random() - 0.5;

    // Employment drifts toward a level set by taxes and the minimum wage.
    const u0 = this.start.unemployment;
    const uTarget = clamp(u0 + sum((t) => t.jobs) + 0.8 * (p.minimumWage - st.minimumWage), 0.5, 45);
    this.unemployment = clamp(this.unemployment + (uTarget - this.unemployment) * 0.08 + noise() * 0.06, 0.3, 50);

    // Productivity growth: hurt by taxes and carbon tax, helped by public investment, hurt by heavy debt.
    let growth = BASE_GDP_GROWTH - sum((t) => t.growth) / 100;
    growth -= 0.0015 * (p.carbonTax - st.carbonTax);
    growth += 0.0004 * (p.spending - st.spending);
    if (this.debtRatio > 0.6) growth -= 0.01;
    this.productivity *= 1 + (growth + noise() * 0.004) / 12;

    // Population: natural growth and immigration, minus emigration when taxes and unemployment rise.
    const popGrowth = clamp(
      BASE_POP_GROWTH + 0.003 * (p.immigration - st.immigration) - sum((t) => t.mood) * 0.0003 - (this.unemployment - u0) * 0.0006,
      -0.05, 0.05,
    );
    this.population *= 1 + popGrowth / 12;
    this.laborForce = this.population * this.laborShareBase * (1 + 0.012 * (p.retirementAge - st.retirementAge));

    this.gdpYearAgo.push(this.gdp);
    if (this.gdpYearAgo.length > 12) this.gdpYearAgo.shift();
    this.gdp = this.productivity * this.employed;
    this.treasury += (this.income.total - this.spending) / 12;

    // Approval: taxes, laws compared with what the public wants, jobs, growth, debt and scandals.
    let lawPenalty = 0;
    for (const key of ['minimumWage', 'retirementAge', 'immigration', 'carbonTax', 'healthcare']) {
      const ideal = this.publicIdeals[key];
      lawPenalty += (Math.abs(p[key] - ideal) - Math.abs(st[key] - ideal)) / policyScale(key, st);
    }
    const n = this.gdpYearAgo.length;
    const yoy = n ? (this.gdp / this.gdpYearAgo[0]) ** (12 / n) - 1 : BASE_GDP_GROWTH; // annualized
    const approvalTarget = clamp(
      START_APPROVAL
        - sum((t) => t.mood) * 1.2
        + 0.4 * (p.spending - st.spending)
        - 4 * lawPenalty
        - (this.unemployment - u0) * 2.5
        + (yoy - BASE_GDP_GROWTH) * 150
        - Math.min(15, this.debtRatio * 30)
        - this.scandal,
      2, 95,
    );
    this.approval += (approvalTarget - this.approval) * 0.1;
    this.scandal *= 0.93;

    this.month += 1;
  }
}
