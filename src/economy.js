// A deliberately simple country economy model.
//
// Starting values come from real data (World Bank): population, GDP, labor force,
// unemployment and central-government tax revenue as % of GDP. Starting tax rates are
// "effective" rates calibrated so that the model's tax income matches that real figure.
// From there the simulation is a game, not a forecast.

export const TAXES = [
  // base: share of GDP the tax is levied on.
  // jobs/growth/mood: how strongly raising this tax by 1 point hurts employment, growth and approval.
  { key: 'income', label: 'Income tax', base: 0.45, nominal: 15, jobs: 0.10, growth: 0.04, mood: 0.9 },
  { key: 'corporate', label: 'Corporate tax', base: 0.12, nominal: 20, jobs: 0.12, growth: 0.07, mood: 0.3 },
  { key: 'sales', label: 'Sales tax / VAT', base: 0.55, nominal: 10, jobs: 0.05, growth: 0.03, mood: 1.0 },
  { key: 'payroll', label: 'Payroll tax', base: 0.45, nominal: 8, jobs: 0.16, growth: 0.03, mood: 0.5 },
];
export const MAX_RATE = 60;

const BASE_GDP_GROWTH = 0.025; // per year, at starting tax levels
const BASE_POP_GROWTH = 0.009; // per year
const START_APPROVAL = 55;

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
    this.start = { ...s, rates: { ...s.rates } };
    this.rates = { ...s.rates };
    this.population = s.population;
    this.laborShare = s.population ? s.laborForce / s.population : 0.47;
    this.laborForce = s.laborForce;
    this.unemployment = s.unemployment;
    this.productivity = s.employed ? s.gdp / s.employed : 0;
    this.gdp = s.gdp;
    this.spendingShare = s.income.total / Math.max(1, s.gdp); // government spends what it used to collect
    this.treasury = 0;
    this.approval = START_APPROVAL;
    this.month = 0; // months since January 2026
  }

  get employed() { return this.laborForce * (1 - this.unemployment / 100); }
  get employmentRate() { return 100 - this.unemployment; }
  get income() { return taxIncome(this.gdp, this.rates); }
  get spending() { return this.gdp * this.spendingShare; }
  get date() { return new Date(Date.UTC(2026, this.month, 1)); }

  setRate(key, value) { this.rates[key] = clamp(value, 0, MAX_RATE); }

  /** Advance the simulation by one month. */
  step() {
    const d = {};
    for (const t of TAXES) d[t.key] = this.rates[t.key] - this.start.rates[t.key];
    const sum = (f) => TAXES.reduce((s, t) => s + f(t) * d[t.key], 0);
    const noise = () => (Math.random() - 0.5);

    // Employment drifts toward a level set by how far taxes moved from where they started.
    const u0 = this.start.unemployment;
    const uTarget = clamp(u0 + sum((t) => t.jobs), 0.5, 45);
    this.unemployment = clamp(this.unemployment + (uTarget - this.unemployment) * 0.08 + noise() * 0.06, 0.3, 50);

    // Productivity grows more slowly when taxes are higher.
    const growth = BASE_GDP_GROWTH - sum((t) => t.growth) / 100;
    this.productivity *= 1 + (growth + noise() * 0.004) / 12;

    // Population: natural growth, minus emigration when taxes and unemployment rise.
    const popGrowth = clamp(BASE_POP_GROWTH - sum((t) => t.mood) * 0.0003 - (this.unemployment - u0) * 0.0006, -0.05, 0.04);
    this.population *= 1 + popGrowth / 12;
    this.laborForce = this.population * this.laborShare;

    this.gdp = this.productivity * this.employed;
    this.treasury += (this.income.total - this.spending) / 12;

    const approvalTarget = clamp(START_APPROVAL - sum((t) => t.mood) * 1.2 - (this.unemployment - u0) * 2.5, 2, 95);
    this.approval += (approvalTarget - this.approval) * 0.1;

    this.month += 1;
  }
}
