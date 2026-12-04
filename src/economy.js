// A deliberately simple country economy model.
//
// Starting values come from real data (World Bank / IMF): population, GDP, labor force,
// unemployment, inflation, government debt and central-government tax revenue as % of GDP.
// Starting tax rates are "effective" rates calibrated so that the model's tax income matches
// that real figure. Money is shown in constant 2026 dollars. From there it's a game, not a forecast.
import MILITARY from './data/military.json' with { type: 'json' };
import { startingLaws, PUBLIC_PARTY, partyIdeals, policyScale, startingBudget, BUDGET_KEYS, modelPolicy, POLICY } from './game/policies.js';
import { programTotal, policyRevenue, policyEffects, stepStocks, stepCrime, hoursOf } from './game/programs.js';
import { NEUTRAL_REAL_RATE, TARGET_INFLATION } from './game/bank.js';
import { Society, GROUPS, GROUP_KEYS } from './game/society.js';
import { creditRisk, ratingFor, PREMIUM } from './game/credit.js';
import { Sectors } from './game/sectors.js';
import { Currency } from './game/currency.js';

export const TAXES = [
  // base: share of GDP the tax is levied on.
  // jobs/growth/mood: how strongly raising this tax by 1 point hurts employment, growth and approval.
  { key: 'income', label: 'Income tax', base: 0.45, nominal: 15, jobs: 0.10, growth: 0.04, mood: 0.9 },
  { key: 'corporate', label: 'Corporate tax', base: 0.12, nominal: 20, jobs: 0.12, growth: 0.07, mood: 0.3 },
  { key: 'sales', label: 'Sales tax / VAT', base: 0.55, nominal: 10, jobs: 0.05, growth: 0.03, mood: 1.0 },
  { key: 'payroll', label: 'Payroll tax', base: 0.45, nominal: 8, jobs: 0.16, growth: 0.03, mood: 0.5 },
];
export const MAX_RATE = 60;

const PRODUCTIVITY_GROWTH = 0.015; // per year, at starting policy (GDP also grows with the workforce)
const NORMAL_GDP_GROWTH = 0.025; // what voters consider normal growth
const BASE_POP_GROWTH = 0.009; // per year
const START_APPROVAL = 55;
const CARBON_REVENUE = 0.004; // share of GDP per carbon-tax level
const SUBSIDY_COST = 0.0015; // share of GDP per buyer-subsidy level
const RATE_LAG = 7; // months for interest-rate changes to take (most of their) effect
const DEBT_RATE_LAG = 36; // government debt is refinanced slowly
const MAX_START_INFLATION = 80;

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
    inflation: stats.inflation,
    debtPct: stats.debtPct,
  };
}

export class Economy {
  constructor(stats, startRate, currency = null, diplomacy = null) {
    const s = snapshot(stats);
    const laws = startingLaws(s.gdp / Math.max(1, s.population));
    this.policy = { ...s.rates, ...laws };

    this.inflation = clamp(stats.inflation, -2, MAX_START_INFLATION);
    this.expectedInflation = this.inflation;
    this.inflationHistory = [this.inflation];
    this.effectiveReal = startRate - this.inflation; // the real rate the economy "feels" (lagged)
    // Average real (after-inflation) rate on the existing debt. Everything is in constant dollars, so
    // the government pays real interest, and only inflation nobody expected erodes the debt.
    this.debtRate = clamp(startRate + 0.5 - this.inflation, -1, 6);
    this.debt = (s.gdp * stats.debtPct) / 100;
    this.shocks = []; // one-off price shocks: { size, monthsLeft }
    this.growthShocks = []; // temporary hits to growth: { size (per year), monthsLeft }
    this.shutdown = null; // { factor (share of program spending still paid), penalty (approval points) }
    this.defaultPenalty = 0; // fades after a default

    this.population = s.population;
    this.laborShareBase = s.population ? s.laborForce / s.population : 0.47;
    this.laborForce = s.laborForce;
    this.unemployment = s.unemployment;
    this.naturalUnemployment = s.unemployment;
    this.productivity = s.employed ? s.gdp / s.employed : 0;
    this.gdp = s.gdp;
    this.gdpHistory = [];
    this.approval = START_APPROVAL;
    this.groupApproval = Object.fromEntries(GROUP_KEYS.map((k) => [k, START_APPROVAL]));
    this.scandal = 0; // approval penalty that fades over time
    this.warMood = 0; // rallying round the flag (+) or war weariness (-), set by the game
    this.agencyPct = 0.08; // intelligence agency, % of GDP (set by the game)
    this.spyMood = 0; // home effects of foreign meddling (set by the game)
    this.draftMood = 0; // conscription and foreign bases (−), set by the game
    this.conscripts = 0; // extra people in uniform, out of the labour force
    this.groupBoost = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0])); // event mood swings, fade over time
    // Business cycle: confidence (x) swings around zero; credit builds up in good times.
    this.cycle = { on: true, x: 0, v: 0, credit: 0 };
    this.stocks = 100; // stock market index
    this.stockShock = 1; // multiplier from crashes and booms, fades back to 1
    this.month = 0; // months since January 2026

    // Income groups and housing. Property tax is part of the real tax take, so the other
    // taxes are calibrated to the rest of it.
    this.society = new Society(stats, this);
    this.sectors = new Sectors(stats);
    this.currency = currency || new Currency(stats);
    this.diplomacy = diplomacy; // trade with the rest of the world (optional, for tests)
    if (diplomacy?.lockedTariff != null) this.policy.tariffs = diplomacy.lockedTariff;
    this.crime = 100; // crime rate, 2026 = 100
    this.policyStocks = { rd: 0, edu: 0, green: 0 }; // slow results of research, universities, renewables
    this.hoursFx = 1; // output lost (or gained) to a shorter working week
    const propertyPct = (this.society.propertyRevenue(this.policy.propertyTax) / s.gdp) * 100
      + (diplomacy ? (diplomacy.tariffRevenue(this) / s.gdp) * 100 : 0);
    const otherPct = Math.max(stats.taxRevenuePct * 0.4, stats.taxRevenuePct - propertyPct);
    Object.assign(this.policy, defaultRates(otherPct));
    const income = this.income;

    // Start with a modest deficit, as most governments run: about half of what would keep
    // the debt ratio steady, capped at 3% of GDP.
    const deficitPct = Math.min(3, (stats.debtPct / 100) * 3.5 * 0.6);
    // The starting credit rating sets the extra interest lenders charge.
    this.rating = ratingFor(creditRisk({ debtPct: stats.debtPct, deficitPct, inflation: this.inflation, growth: 2.5, gdpPerPerson: s.gdp / Math.max(1, s.population) }));
    this.debtPremium = PREMIUM[this.rating];
    const interestPct = (this.debt * (this.debtRate + this.debtPremium)) / 100 / s.gdp * 100;
    const programPct = Math.max(2, ((income.total - this.blocDues) / s.gdp) * 100 - interestPct - (this.industryCost / s.gdp) * 100 - 0.08 + deficitPct);
    this.budget = startingBudget(programPct, MILITARY[stats.iso3]?.spend);

    this.start = { ...s, rates: { ...this.policy }, policy: { ...this.policy }, budget: { ...this.budget }, income, inflation: this.inflation };
    this.publicIdeals = partyIdeals(PUBLIC_PARTY, this.start.policy);
    this.society.init(this);
  }

  get rates() { return this.policy; }
  /** Borrowing costs the economy feels: the lagged real rate plus expected inflation. */
  get effectiveRate() { return this.effectiveReal + this.expectedInflation; }
  get employed() { return this.laborForce * (1 - this.unemployment / 100); }
  get employmentRate() { return 100 - this.unemployment; }
  /** The policy set on the scale the formulas use (see policies.js). */
  get mp() { return modelPolicy(this.policy); }
  get income() {
    const inc = taxIncome(this.gdp, this.mp);
    const soc = this.society;
    if (soc) {
      inc.byTax.propertyTax = soc.propertyRevenue(this.policy.propertyTax);
      inc.byTax.topTax = soc.topTaxRevenue(this.policy.topTax, this.employed);
      inc.total += inc.byTax.propertyTax + inc.byTax.topTax;
    }
    if (this.diplomacy) {
      inc.byTax.tariffs = this.diplomacy.tariffRevenue(this);
      inc.total += inc.byTax.tariffs;
      const net = this.diplomacy.blocBudget(this);
      if (net > 0) { inc.byTax.blocFunds = net; inc.total += net; }
    }
    if (this.start) {
      inc.newTaxes = policyRevenue(this); // newer taxes, change since 2026
      for (const v of Object.values(inc.newTaxes)) inc.total += v;
    }
    return inc;
  }
  /** Yearly cost of the first-time buyer subsidy. */
  get subsidyCost() { return this.gdp * SUBSIDY_COST * (this.mp.buyerSubsidy || 0); }
  /** Newer programmes (benefits, police, research...): yearly cost compared with 2026. */
  get programCost() { return this.start ? programTotal(this) : 0; }
  get programSpending() {
    const full = (this.gdp * BUDGET_KEYS.reduce((a, k) => a + this.budget[k], 0)) / 100;
    return full * (this.shutdown ? this.shutdown.factor : 1);
  }
  /** Yearly interest on the debt. Savings (negative debt) earn a modest return. */
  get interest() {
    const rate = this.debt > 0 ? Math.max(0, this.debtRate + this.debtPremium) : Math.min(Math.max(0, this.debtRate), 3);
    return (this.debt * rate) / 100;
  }
  /** Yearly cost of farm subsidies and industrial policy. */
  get industryCost() {
    const p = this.mp;
    const farmShare = this.sectors ? this.sectors.share.agriculture : 2;
    return this.gdp * ((p.farmSubsidy || 0) * clamp(0.0012 * farmShare, 0.0003, 0.005) + (p.industrialPolicy || 0) * 0.003);
  }
  /** Yearly net payment into blocs' shared budgets (0 if you receive more than you pay). */
  get blocDues() { return this.diplomacy ? Math.max(0, -this.diplomacy.blocBudget(this)) : 0; }
  get agencyCost() { return (this.gdp * (this.agencyPct || 0)) / 100; }
  get basesCost() { return (this.gdp * (this.basesPct || 0)) / 100; }
  get spending() { return this.programSpending + this.subsidyCost + this.industryCost + this.programCost + this.interest + this.blocDues + this.agencyCost + this.basesCost; }
  get balance() { return this.income.total - this.spending; }
  get debtPct() { return (this.debt / this.gdp) * 100; }
  get treasury() { return -this.debt; }
  set treasury(v) { this.debt = -v; }
  get date() { return new Date(Date.UTC(2026, this.month, 1)); }
  get gdpGrowth() {
    const n = this.gdpHistory.length;
    return n >= 3 ? ((this.gdp / this.gdpHistory[0]) ** (12 / n) - 1) * 100 : NORMAL_GDP_GROWTH * 100;
  }
  /** Healthcare spending the current healthcare system needs. */
  get healthNeed() { return this.start.budget.health * (1 + 0.35 * (this.mp.healthcare - modelPolicy(this.start.policy).healthcare)); }

  setPolicy(changes) {
    const p = this.policy;
    const before = this.mp;
    const after = modelPolicy({ ...p, ...changes });
    const d = (k) => (changes[k] !== undefined ? after[k] - before[k] : 0);
    // Some changes push prices up (or down) for a year.
    if (changes.sales !== undefined) this.shocks.push({ size: (changes.sales - p.sales) * 0.4, monthsLeft: 12 });
    if (changes.minimumWage !== undefined) this.shocks.push({ size: d('minimumWage') * 0.5, monthsLeft: 12 });
    if (changes.carbonTax !== undefined) this.shocks.push({ size: d('carbonTax') * 0.3, monthsLeft: 12 });
    if (changes.fuelSubsidies !== undefined) this.shocks.push({ size: -d('fuelSubsidies') * 0.25, monthsLeft: 12 });
    if (changes.tariffs !== undefined && p.tariffs !== undefined) {
      // Dearer imports: a one-off rise in prices.
      const t = (changes.tariffs - p.tariffs) * (this.currency?.imports ?? 0.3) * (this.diplomacy ? this.diplomacy.tariffBase(p) : 0.6);
      this.shocks.push({ size: t * 0.6, monthsLeft: 12 });
    }
    if (changes.basicIncome !== undefined) {
      // A flood of new spending money: prices jump when it starts.
      const share = ((changes.basicIncome - (p.basicIncome || 0)) * 12 * this.population * 0.75) / this.gdp;
      this.shocks.push({ size: clamp(share * 100 * 0.25, -4, 12), monthsLeft: 12 });
    }
    if (changes.stateOwnership !== undefined) {
      // Selling state companies raises money once; buying them costs it.
      this.debt += this.gdp * 0.03 * (changes.stateOwnership - (p.stateOwnership ?? 2));
    }
    Object.assign(p, changes);
  }
  setBudget(budget) { this.budget = { ...budget }; }
  addScandal(points) { this.scandal += points; }
  /** Take in people and output (conquered land). damage: share of its output lost to the war. */
  absorb(population, gdp, damage = 0.3) {
    const before = this.gdp;
    this.population += population;
    if (this.society) this.society.homes += (population / Math.max(1, this.population - population)) * this.society.homes;
    this.laborForce = this.population * this.laborShareBase;
    this.gdp = before + gdp * (1 - damage);
    this.productivity = this.gdp / Math.max(1, this.employed * (this.hoursFx || 1));
    this.gdpHistory = this.gdpHistory.map((v) => v * (this.gdp / before)); // growth isn't counted as a boom
  }
  /** Lose a share of the country (land taken by an enemy). */
  cede(fraction) {
    this.population *= 1 - fraction;
    if (this.society) this.society.homes *= 1 - fraction;
    this.laborForce = this.population * this.laborShareBase;
    this.gdp *= 1 - fraction;
    this.gdpHistory = this.gdpHistory.map((v) => v * (1 - fraction));
  }

  /** How overheated things are (0 = calm). Drives the chance of a crash. */
  get heat() {
    const c = this.cycle;
    if (!c.on) return 0;
    const homes = Math.max(0, this.society.priceToIncome / this.society.priceToIncome0 - 1.15);
    return Math.max(0, c.credit) * 1.5 + Math.max(0, c.x - 0.3) + 1.5 * homes;
  }

  /** One month of the business cycle: a swing that sustains itself, nudged by random news and by money. */
  stepCycle(realGap) {
    const c = this.cycle;
    if (!c.on) { c.x = 0; c.v = 0; c.credit = 0; return; }
    const w = (2 * Math.PI) / 96;
    const n = (Math.random() + Math.random() + Math.random() - 1.5) * 2;
    c.v += -w * w * c.x - 2 * 0.12 * w * c.v + 0.006 * n - 0.0015 * realGap;
    c.x = clamp(c.x + c.v, -1.5, 1.5);
    const bank = this.mp.bankRules ?? 1;
    const lending = (bank <= 0 ? 1.35 - 0.4 * bank : bank <= 1 ? 1.35 - 0.35 * bank : 1 - 0.35 * (bank - 1)) * (1 - 0.12 * ((this.policy.mortgageRules ?? 1) - (this.start?.policy.mortgageRules ?? 1))); // light rules let credit run
    c.credit += 0.02 * lending * c.x - 0.012 * c.credit - 0.002 * realGap;
  }

  /** A crash: confidence collapses and credit unwinds. */
  crash(kind) {
    const c = this.cycle;
    c.x = Math.min(c.x, kind === 'banking' ? -1.1 : -0.7);
    c.v = -0.01;
    c.credit *= 0.4;
    if (kind === 'stock' || kind === 'banking') this.stockShock *= 0.65;
    if (kind === 'housing' || kind === 'banking') this.society.price *= 0.78 + Math.random() * 0.07;
    const s = this.sectors;
    if (kind === 'stock') { s.jolt('finance', -0.08); s.jolt('tech', -0.08); }
    if (kind === 'housing') { s.jolt('construction', -0.15); s.addShock('construction', -6, 18); }
    if (kind === 'banking') { s.jolt('finance', -0.2); s.jolt('construction', -0.15); s.addShock('finance', -5, 24); s.addShock('construction', -6, 18); }
  }

  /** Advance the simulation by one month, given the bank's policy rate and credibility. */
  step(policyRate, credibility) {
    const p = this.mp;
    const st = modelPolicy(this.start.policy);
    stepStocks(this);
    const fx2 = policyEffects(this, POLICY); // newer policies
    const b = this.budget;
    const sb = this.start.budget;
    const d = {};
    for (const t of TAXES) d[t.key] = p[t.key] - st[t.key];
    const sum = (f) => TAXES.reduce((s, t) => s + f(t) * d[t.key], 0);
    const noise = () => Math.random() - 0.5;

    // ---- Interest rates feed through with a lag ----
    if (this.month === 0) this.effectiveReal = policyRate - this.expectedInflation; // start in balance
    this.effectiveReal += (policyRate - this.expectedInflation - this.effectiveReal) / RATE_LAG;
    this.debtRate += (clamp(policyRate + 0.5 - this.expectedInflation, -3, 15) - this.debtRate) / DEBT_RATE_LAG;
    // Tightness is judged against the inflation people expect (the real rate borrowers face).
    const realGap = this.effectiveReal - NEUTRAL_REAL_RATE; // > 0: tight money

    // ---- Business cycle and sectors ----
    this.stepCycle(realGap);
    const cx = this.cycle.x;
    const fx = this.currency.effects();
    const sec = this.sectors.step(this, fx);

    // ---- Jobs ----
    // The "natural" level is set by policy; tight or loose money pushes actual unemployment around it.
    this.naturalUnemployment = clamp(
      this.start.unemployment + sum((t) => t.jobs) + 0.8 * (p.minimumWage - st.minimumWage)
        + 0.15 * (b.welfare - sb.welfare) - 0.2 * (b.infrastructure - sb.infrastructure) + fx2.unemployment,
      0.5, 45,
    ) + 0.6 * sec.displaced; // people who lost jobs in shrinking industries take time to find new ones
    const uTarget = clamp(this.naturalUnemployment + 0.35 * realGap - 1.0 * cx, 0.3, 50);
    this.unemployment = clamp(this.unemployment + (uTarget - this.unemployment) * 0.08 + noise() * 0.06, 0.3, 50);

    // ---- Inflation ----
    const avg = this.inflationHistory.reduce((a, v) => a + v, 0) / this.inflationHistory.length;
    this.expectedInflation = credibility * TARGET_INFLATION + (1 - credibility) * avg;
    const deficitPct = Math.max(0, (-this.balance / this.gdp) * 100);
    let shock = 0;
    for (const s of this.shocks) { shock += s.size; s.monthsLeft--; }
    this.shocks = this.shocks.filter((s) => s.monthsLeft > 0);
    const inflTarget = this.expectedInflation + 0.5 * (this.naturalUnemployment - this.unemployment) + 0.08 * deficitPct + shock + 0.8 * cx + fx.inflation + fx2.inflation;
    this.inflation = clamp(this.inflation + (inflTarget - this.inflation) * 0.2 + noise() * 0.08, -5, 200);
    this.inflationHistory.push(this.inflation);
    if (this.inflationHistory.length > 12) this.inflationHistory.shift();

    // ---- Growth ----
    let growth = PRODUCTIVITY_GROWTH - sum((t) => t.growth) / 100 + 0.012 * cx;
    growth -= 0.0015 * (p.carbonTax - st.carbonTax);
    growth += 0.0012 * (b.education - sb.education) + 0.0015 * (b.infrastructure - sb.infrastructure);
    growth -= 0.002 * Math.max(0, sb.admin * 0.6 - b.admin); // a hollowed-out government works badly
    growth -= 0.005 * realGap;
    if (this.debtPct > 120) growth -= 0.005;
    for (const g of this.growthShocks) { growth += g.size; g.monthsLeft--; }
    this.growthShocks = this.growthShocks.filter((g) => g.monthsLeft > 0);
    growth += sec.realGrowth + fx.growth + fx2.growth;
    if (this.shutdown) growth -= 0.015; // closed offices, unpaid workers, delayed contracts
    // Very high inflation hurts growth (relative to where the country started, so bringing it down pays off).
    growth -= 0.0005 * (Math.max(15, this.inflation) - Math.max(15, this.start.inflation));
    this.productivity *= 1 + (growth + noise() * 0.004) / 12;

    // ---- People ----
    const popGrowth = clamp(
      BASE_POP_GROWTH + 0.0015 * (p.immigration - st.immigration) + fx2.pop + (this.diplomacy?.migration ?? 0) - sum((t) => t.mood) * 0.0003 - (this.unemployment - this.start.unemployment) * 0.0006,
      -0.05, 0.05,
    );
    this.population *= 1 + popGrowth / 12;
    this.laborForce = this.population * this.laborShareBase * (1 + 0.012 * (p.retirementAge - st.retirementAge)) * fx2.labour - this.conscripts;

    this.gdpHistory.push(this.gdp);
    if (this.gdpHistory.length > 12) this.gdpHistory.shift();
    // A shorter working week: each hour is a bit more productive, but fewer hours are worked.
    const hoursTarget = (hoursOf(this.policy, POLICY) / hoursOf(this.start.policy, POLICY)) ** 0.45;
    this.hoursFx += (hoursTarget - this.hoursFx) * 0.08;
    this.gdp = this.productivity * this.employed * this.hoursFx;

    // ---- Budget: deficits add to debt; inflation erodes its real value ----
    this.debt -= this.balance / 12;
    this.debt /= 1 + (this.inflation - this.expectedInflation) / 100 / 12;

    this.society.step(this, fx2.terms);
    stepCrime(this);

    // ---- Stock market: follows the economy's output per worker and confidence ----
    this.stockShock += (1 - this.stockShock) * 0.04;
    const stockTarget = 100 * (this.productivity / (this.start.gdp / this.start.employed)) * Math.exp(0.35 * cx + 0.3 * this.cycle.credit) * this.stockShock;
    this.stocks += (stockTarget - this.stocks) * 0.25 + this.stocks * noise() * 0.03;

    // ---- Approval ----
    let lawPenalty = 0;
    for (const key of ['minimumWage', 'retirementAge', 'immigration', 'carbonTax', 'healthcare']) {
      const ideal = this.publicIdeals[key];
      const now = this.policy[key];
      const then = this.start.policy[key];
      lawPenalty += (Math.abs(now - ideal) - Math.abs(then - ideal)) / policyScale(key, this.start.policy);
    }
    const healthGap = Math.max(0, (this.healthNeed - b.health) / Math.max(0.1, this.healthNeed));
    // Inflation above where it started hurts a lot; bringing it down from a high start earns some credit.
    const inflationPain = 1.0 * Math.max(0, this.inflation - Math.max(3, this.start.inflation))
      + 0.15 * (Math.max(0, this.inflation - 3) - Math.max(0, this.start.inflation - 3))
      + 1.5 * Math.max(0, -this.inflation);
    // What everyone shares: jobs, prices, growth, services, laws, debt and scandals.
    const common = START_APPROVAL
      + 0.6 * (b.education - sb.education) + 0.4 * (b.health - sb.health)
      - 12 * healthGap
      - 4 * lawPenalty
      - (this.unemployment - this.start.unemployment) * 2.5 * clamp(1 - 0.1 * ((this.policy.unemploymentBenefits ?? 2) - (this.start.policy.unemploymentBenefits ?? 2)), 0.6, 1.3)
      + fx2.common
      + (this.gdpGrowth / 100 - NORMAL_GDP_GROWTH) * 150
      - Math.min(15, Math.max(0, this.debtPct - Math.max(60, this.start.debtPct)) * 0.15)
      - this.scandal
      + this.warMood
      + this.draftMood
      + this.spyMood
      - (this.shutdown ? this.shutdown.penalty : 0);
    // Each income group adds its own view of its money and homes. Prices hurt the poor most.
    const pain = clamp(inflationPain, -8, 25);
    const painWeight = { low: 1.25, middle: 1, upper: 0.85, rich: 0.6 };
    const fairness = Math.min(15, p.topTax || 0) * 0.12; // most people like taxing the top
    let overall = 0;
    for (const g of GROUPS) {
      const k = g.key;
      const target = clamp(common - pain * painWeight[k] + this.society.approvalTerms[k] + (k === 'rich' ? 0 : fairness) + this.groupBoost[k], 2, 95);
      this.groupBoost[k] *= 0.9;
      this.groupApproval[k] += (target - this.groupApproval[k]) * 0.1;
      overall += g.vote * this.groupApproval[k];
    }
    this.approval = overall;
    this.scandal *= 0.93;

    this.month += 1;
  }
}
