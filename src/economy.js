// A deliberately simple country economy model.
//
// Starting values come from real data (World Bank / IMF): population, GDP, labor force,
// unemployment, inflation, government debt and central-government tax revenue as % of GDP.
// Starting tax rates are "effective" rates calibrated so that the model's tax income matches
// that real figure. Money is shown in constant 2026 dollars. From there it's a game, not a forecast.
import { dateOf, START_YEAR } from './game/era.js';
import { rand } from './game/rng.js';
import { commodityEffects } from './game/commodities.js';
import { old65Start, stepAgeing } from './game/demography.js';
import MILITARY from './data/military.json' with { type: 'json' };
import { startingLaws, PUBLIC_PARTY, partyIdeals, policyScale, startingBudget, BUDGET_KEYS, modelPolicy, POLICY } from './game/policies.js';
import { programTotal, policyRevenue, policyEffects, stepStocks, stepCrime, hoursOf } from './game/programs.js';
import { NEUTRAL_REAL_RATE, TARGET_INFLATION } from './game/bank.js';
import { Society, GROUPS, GROUP_KEYS } from './game/society.js';
import { regimeOf } from './game/regimes.js';
import { peopleLaws } from './game/peoplesData.js';
import { justiceLaws, initJustice, stepJustice, prisonLabour } from './game/justice.js';
import { familyLaws, initFamily, stepBirths, extraKids } from './game/births.js';
import { modernLaws, initSituations, stepSituations } from './game/situations.js';
import { creditRisk, ratingFor, PREMIUM, debtRoom, debtCapacity, homeYield } from './game/credit.js';
import { Sectors } from './game/sectors.js';
import { Currency } from './game/currency.js';

import { PROGRAMS } from './game/econConfig.js';
import { CORE, TAXES, LAW_SHOCKS as LS, STEP as K, APPROVAL as A, CYCLE, INVESTMENT, CRISIS, BALANCE as BAL, AGEING, COMPLIANCE as COMP, LABOUR, FISCAL } from './game/econConfig.js';

// base: share of GDP the tax is levied on. jobs/growth/mood: harm per point (see econConfig.js).
export { TAXES };
export const MAX_RATE = 60;

const PRODUCTIVITY_GROWTH = CORE.productivityGrowth;
const NORMAL_GDP_GROWTH = CORE.normalGdpGrowth;
const BASE_POP_GROWTH = CORE.basePopGrowth;
const START_APPROVAL = CORE.startApproval;
const CARBON_REVENUE = CORE.carbonRevenue;
const SUBSIDY_COST = CORE.subsidyCost;
const RATE_LAG = CORE.rateLag;
const DEBT_RATE_LAG = CORE.debtRateLag;
const MAX_START_INFLATION = CORE.maxStartInflation;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Tax bases shrink as rates rise (avoidance, evasion, less activity). */
const baseFactor = (ratePct) => 1 - CORE.baseErosion * (ratePct / 100) ** 2;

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
    // Dictatorships start with their own laws: state media, surveillance, a state-run economy, closed borders.
    this.policy = { ...s.rates, ...laws, ...peopleLaws(stats.iso3, s.gdp / Math.max(1, s.population)), ...justiceLaws(stats.iso3, regimeOf(stats.iso3)?.type), ...familyLaws(stats.iso3), ...modernLaws(stats.iso3, s.gdp / Math.max(1, s.population)), ...(regimeOf(stats.iso3)?.laws || {}) };

    this.inflation = clamp(stats.inflation, -2, MAX_START_INFLATION);
    this.expectedInflation = this.inflation;
    this.inflationHistory = [this.inflation];
    this.effectiveReal = startRate - this.inflation; // the real rate the economy "feels" (lagged)
    // Average real (after-inflation) rate on the existing debt. Everything is in constant dollars, so
    // the government pays real interest, and only inflation nobody expected erodes the debt.
    this.debtRate = clamp(startRate + 0.5 - this.inflation, -1, 6);
    this.debt = (s.gdp * stats.debtPct) / 100;
    this.initDebtMix();
    this.qe = 0; // bonds the national bank holds, share of GDP (set by the bank each month)
    this.fund = BAL.funds0[stats.iso3] ?? 0; // sovereign wealth fund, 2026 dollars
    this.fund0 = this.fund;
    this.fundRule = { save: false, draw: false }; // save commodity windfalls in it; spend part of it each year
    this.shocks = []; // one-off price shocks: { size, monthsLeft }
    this.growthShocks = []; // temporary hits to growth: { size (per year), monthsLeft }
    this.shutdown = null; // { factor (share of program spending still paid), penalty (approval points) }
    this.defaultPenalty = 0; // fades after a default
    this.defaultMood = 0; // approval lost to a default (savings, pensions, jobs), fades over years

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
    this.peopleFx = null; // peoples: what integration (or its failure) does, relative to 2026 (set by the game)
    this.regimeCost = 0; // dictatorships: secret police and camps, per year (set by the game)
    this.regimeMood = 0; // dictatorships: the personality cult's pull on approval
    this.regimeDrag = 0; // dictatorships: growth lost to censorship (yearly fraction)
    this.spyMood = 0; // home effects of foreign meddling (set by the game)
    this.pressMood = 0; // how the press covers the government (set by the game)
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
    this.policyStocks = { rd: 0, edu: 0, green: 0, invest: 0 }; // slow results of research, universities, renewables; investment
    this.old65 = old65Start(stats); // % of people aged 65 and over
    this.old650 = this.old65;
    initJustice(this, stats.iso3); // prisons: the start is the steady state of its laws
    initFamily(this, stats.iso3); // births
    initSituations(this, stats.iso3); // overdoses, young people's mental health, obesity, AI
    this.compliance = COMP.start; // share of taxes owed that get paid
    this.world = null; // the rest of the world (rates, commodity prices), set by the game
    this.commodityFx = null; // this month's effects of world prices
    // Risk points lenders add after a default or printing spree; fades over years. Serial defaulters start stained.
    this.creditStain = BAL.defaultHistory[stats.iso3] ?? 0;
    this.defaulted = false; // cut off from lending: deficits are paid for by printing
    this.hoursFx = 1; // output lost (or gained) to a shorter working week
    this.demandFx = 1; // output moved by changes in government spending (short-run fiscal multiplier)
    this.fiscalRef = null; // program spending (% of GDP) the economy has got used to; set on the first step
    const propertyPct = (this.society.propertyRevenue(this.policy.propertyTax) / s.gdp) * 100
      + (diplomacy ? (diplomacy.tariffRevenue(this) / s.gdp) * 100 : 0);
    const otherPct = Math.max(stats.taxRevenuePct * 0.4, stats.taxRevenuePct - propertyPct);
    Object.assign(this.policy, defaultRates(otherPct));
    const income = this.income;

    // Start with a modest deficit, as most governments run: about half of what would keep
    // the debt ratio steady, capped at 3% of GDP.
    const deficitPct = Math.min(3, (stats.debtPct / 100) * 3.5 * 0.6);
    // The starting credit rating sets the extra interest lenders charge.
    this.rating = ratingFor(creditRisk({ debtPct: stats.debtPct, deficitPct, inflation: this.inflation, growth: 2.5, gdpPerPerson: s.gdp / Math.max(1, s.population), room: debtRoom(stats.iso3), defaultPenalty: this.creditStain }));
    this.debtPremium = PREMIUM[this.rating];
    const interestPct = (this.debt * Math.max(0, this.debtRate + this.debtPremium - homeYield(stats.iso3))) / 100 / s.gdp * 100;
    const programPct = Math.max(2, ((income.total - this.blocDues) / s.gdp) * 100 - interestPct - (this.industryCost / s.gdp) * 100 - 0.08 + deficitPct);
    this.budget = startingBudget(programPct, MILITARY[stats.iso3]?.spend);

    this.start = { ...s, rates: { ...this.policy }, policy: { ...this.policy }, budget: { ...this.budget }, income, inflation: this.inflation };
    this.publicIdeals = partyIdeals(PUBLIC_PARTY, this.start.policy);
    this.society.init(this);
  }

  /** Short and long debt: blended so that at the starting mix the rate is what it always was. */
  initDebtMix() {
    this.shortShare = BAL.shortShare0;
    this.shortTarget = BAL.shortShare0;
    this.longRate = this.debtRate + BAL.shortShare0 * BAL.shortDiscount;
    this.shortRate = this.longRate - BAL.shortDiscount;
  }

  /** Fields added since older saves (save.js calls this when loading one). */
  fillDefaults() {
    if (this.shortShare === undefined) this.initDebtMix();
    this.qe ??= 0;
    this.fund ??= 0;
    this.fund0 ??= this.fund;
    this.fundRule ??= { save: false, draw: false };
    if (this.old65 === undefined) {
      this.old65 = old65Start({ iso3: this.currency.iso, gdp: this.start.gdp, population: this.start.population });
      this.old650 = this.old65;
    }
    this.compliance ??= COMP.start;
    this.policyStocks ??= { rd: 0, edu: 0, green: 0 };
    this.policyStocks.invest ??= 0;
    this.creditStain ??= 0;
    this.defaulted ??= false;
    this.defaultMood ??= 0;
    this.demandFx ??= 1;
    this.fiscalRef ??= null;
    // Prisons and births (added later): as if the save had started with them.
    if (!this.justice || !this.family) {
      const then = { population: this.start.population, gdp: this.start.gdp, policy: this.start.policy };
      if (!this.justice) { initJustice(then, this.currency.iso); this.justice = then.justice; }
      if (!this.family) { initFamily(then, this.currency.iso); this.family = then.family; this.family.months = this.month ?? 0; }
    }
    if (!this.social) {
      const then = { population: this.start.population, gdp: this.start.gdp, policy: this.start.policy, month: 0 };
      initSituations(then, this.currency.iso);
      this.social = then.social;
    }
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
    // Taxes owed vs paid: the 2026 take already reflects 2026 compliance.
    const cf = (this.compliance ?? COMP.start) / COMP.start;
    if (cf !== 1) { for (const k of Object.keys(inc.byTax)) inc.byTax[k] *= cf; inc.total *= cf; }
    if (this.diplomacy) {
      inc.byTax.tariffs = this.diplomacy.tariffRevenue(this);
      inc.total += inc.byTax.tariffs;
      const net = this.diplomacy.blocBudget(this);
      if (net > 0) { inc.byTax.blocFunds = net; inc.total += net; }
    }
    if (this.commodityFx?.revenuePct) {
      // Royalties and state oil and mining companies earn more (or less) than at 2026 prices.
      // With the fund rule on, a windfall goes into the fund instead of the budget.
      const r = (this.gdp * this.commodityFx.revenuePct) / 100;
      if (r > 0 && this.fundRule?.save) inc.saved = r;
      else { inc.byTax.commodities = r; inc.total += r; }
    }
    if (this.fundRule?.draw && this.fund > 0) {
      inc.byTax.fund = this.fund * BAL.fund.draw;
      inc.total += inc.byTax.fund;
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
  /** Extra debt this country can carry because its own savers hold it (see credit.debtRoom). */
  get debtRoom() { return debtRoom(this.currency?.iso); }

  /** Yearly interest on the debt. Savings (negative debt) earn a modest return. */
  get interest() {
    // In default the old debt is frozen while it's restructured: no default premium on it.
    const premium = this.defaulted ? 0 : this.debtPremium;
    const rate = this.debt > 0 ? Math.max(0, this.debtRate + premium - homeYield(this.currency?.iso)) : Math.min(Math.max(0, this.debtRate), 3);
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
  get spending() { return this.programSpending + this.subsidyCost + this.industryCost + this.programCost + this.interest + this.blocDues + this.agencyCost + this.basesCost + (this.regimeCost || 0) + (this.peopleFx?.cost || 0); }
  get balance() { return this.income.total - this.spending; }
  get debtPct() { return (this.debt / this.gdp) * 100; }
  get treasury() { return -this.debt; }
  set treasury(v) { this.debt = -v; }
  get date() { return dateOf(this.month); }
  get gdpGrowth() {
    const n = this.gdpHistory.length;
    return n >= 3 ? ((this.gdp / this.gdpHistory[0]) ** (12 / n) - 1) * 100 : NORMAL_GDP_GROWTH * 100;
  }
  /** Healthcare spending the current healthcare system needs. */
  get healthNeed() {
    const older = 1 + AGEING.healthPerPoint * ((this.old65 ?? 0) - (this.old650 ?? 0)); // more older people need more care
    return this.start.budget.health * (1 + 0.35 * (this.mp.healthcare - modelPolicy(this.start.policy).healthcare)) * older;
  }

  setPolicy(changes) {
    const p = this.policy;
    const before = this.mp;
    const after = modelPolicy({ ...p, ...changes });
    const d = (k) => (changes[k] !== undefined ? after[k] - before[k] : 0);
    // Some changes push prices up (or down) for a year.
    if (changes.sales !== undefined) this.shocks.push({ size: (changes.sales - p.sales) * LS.salesPerPoint, monthsLeft: 12 });
    if (changes.minimumWage !== undefined) this.shocks.push({ size: d('minimumWage') * LS.minimumWage, monthsLeft: 12 });
    if (changes.carbonTax !== undefined) this.shocks.push({ size: d('carbonTax') * LS.carbonTax, monthsLeft: 12 });
    if (changes.fuelSubsidies !== undefined) this.shocks.push({ size: d('fuelSubsidies') * LS.fuelSubsidies, monthsLeft: 12 });
    if (changes.tariffs !== undefined && p.tariffs !== undefined) {
      // Dearer imports: a one-off rise in prices.
      const t = (changes.tariffs - p.tariffs) * (this.currency?.imports ?? 0.3) * (this.diplomacy ? this.diplomacy.tariffBase(p) : 0.6);
      this.shocks.push({ size: t * LS.tariffPass, monthsLeft: 12 });
    }
    if (changes.basicIncome !== undefined) {
      // A flood of new spending money: prices jump when it starts.
      const share = ((changes.basicIncome - (p.basicIncome || 0)) * 12 * this.population * PROGRAMS.adultShare) / this.gdp;
      this.shocks.push({ size: clamp(share * 100 * LS.basicIncome, ...LS.basicIncomeCap), monthsLeft: 12 });
    }
    if (changes.stateOwnership !== undefined) {
      // Selling state companies raises money once; buying them costs it.
      this.debt += this.gdp * LS.stateOwnershipDebt * (changes.stateOwnership - (p.stateOwnership ?? 2));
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
    this.productivity = this.gdp / Math.max(1, this.employed * (this.hoursFx || 1) * (this.demandFx || 1));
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
    const w = (2 * Math.PI) / CYCLE.period;
    const n = (rand() + rand() + rand() - 1.5) * 2;
    c.v += -w * w * c.x - 2 * CYCLE.damping * w * c.v + CYCLE.noise * n - CYCLE.rateNudge * realGap;
    c.x = clamp(c.x + c.v, -1.5, 1.5);
    const bank = this.mp.bankRules ?? 1;
    const lending = (bank <= 0 ? 1.35 - 0.4 * bank : bank <= 1 ? 1.35 - 0.35 * bank : 1 - 0.35 * (bank - 1)) * (1 - 0.12 * ((this.policy.mortgageRules ?? 1) - (this.start?.policy.mortgageRules ?? 1))); // light rules let credit run
    c.credit += CYCLE.creditBuild * lending * c.x - CYCLE.creditDecay * c.credit - CYCLE.creditRate * realGap + BAL.qe.credit * (this.qe || 0);
  }

  /** A crash: confidence collapses and credit unwinds. */
  crash(kind) {
    const c = this.cycle;
    c.x = Math.min(c.x, kind === 'banking' ? -1.1 : -0.7);
    c.v = -0.01;
    c.credit *= 0.4;
    if (kind === 'stock' || kind === 'banking') this.stockShock *= 0.65;
    if (kind === 'housing' || kind === 'banking') this.society.price *= 0.78 + rand() * 0.07;
    const s = this.sectors;
    if (kind === 'stock') { s.jolt('finance', -0.08); s.jolt('tech', -0.08); }
    if (kind === 'housing') { s.jolt('construction', -0.15); s.addShock('construction', -6, 18); }
    if (kind === 'banking') { s.jolt('finance', -0.2); s.jolt('construction', -0.15); s.addShock('finance', -5, 24); s.addShock('construction', -6, 18); }
  }

  /** Advance the simulation by one month, given the bank's policy rate and credibility. */
  /** Net debt for lenders: what's owed, less what the national fund has gained (or plus what it has lost) since 2026. */
  get netDebtPct() { return ((this.debt - ((this.fund || 0) - (this.fund0 || 0))) / this.gdp) * 100; }

  step(policyRate, credibility, qe = 0) {
    this.qe = qe;
    const p = this.mp;
    const st = modelPolicy(this.start.policy);
    stepStocks(this);
    const fx2 = policyEffects(this, POLICY); // newer policies
    const cfx = (this.commodityFx = commodityEffects(this)); // world prices
    const b = this.budget;
    const sb = this.start.budget;
    const d = {};
    for (const t of TAXES) d[t.key] = p[t.key] - st[t.key];
    const sum = (f) => TAXES.reduce((s, t) => s + f(t) * d[t.key], 0);
    const noise = () => rand() - 0.5;

    // ---- Interest rates feed through with a lag ----
    if (this.month === 0) this.effectiveReal = policyRate - this.expectedInflation; // start in balance
    this.effectiveReal += (policyRate - this.expectedInflation - this.effectiveReal) / RATE_LAG;
    // Long debt reprices over years, short debt within months; bank bond buying holds long rates down.
    const base = clamp(policyRate + 0.5 - this.expectedInflation, -3, 15) + BAL.shortShare0 * BAL.shortDiscount;
    this.longRate += (base - BAL.qe.rateCut * this.qe - this.longRate) / DEBT_RATE_LAG;
    this.shortRate += (base - BAL.shortDiscount - this.shortRate) / BAL.shortLag;
    this.shortShare += (this.shortTarget - this.shortShare) / BAL.shortShift;
    this.debtRate = this.shortShare * this.shortRate + (1 - this.shortShare) * this.longRate;
    // Tightness is judged against the inflation people expect (the real rate borrowers face).
    // Capped: deeply negative real rates in a hyperinflation are not a stimulus (see STEP.realGapClamp).
    const realGap = clamp(this.effectiveReal - NEUTRAL_REAL_RATE, ...K.realGapClamp); // > 0: tight money

    // ---- Business cycle and sectors ----
    this.stepCycle(realGap);
    const cx = this.cycle.x;
    const fx = this.currency.effects();
    const sec = this.sectors.step(this, fx);

    // ---- Fiscal multiplier: spending changes move demand for a few years ----
    const progPct = BUDGET_KEYS.reduce((a, k) => a + b[k], 0) * (this.shutdown ? this.shutdown.factor : 1);
    if (this.fiscalRef == null) this.fiscalRef = progPct;
    const fiscalMult = FISCAL.base + FISCAL.slack * clamp((this.unemployment - this.naturalUnemployment) / 3, 0, 1)
      + (policyRate <= FISCAL.zlbRate ? FISCAL.zlb : 0);
    const demandGap = fiscalMult * (progPct - this.fiscalRef); // % of output
    this.fiscalRef += (progPct - this.fiscalRef) / FISCAL.fade;
    this.demandFx += (1 + demandGap / 100 - this.demandFx) * FISCAL.speed;
    if (this.demandFx < 1) this.productivity *= 1 - FISCAL.scar * (1 - this.demandFx) / 12; // some of it lasts

    // ---- Jobs ----
    // The "natural" level is set by policy; tight or loose money pushes actual unemployment around it.
    this.naturalUnemployment = clamp(
      this.start.unemployment + sum((t) => t.jobs) + K.minWageJobs * (p.minimumWage - st.minimumWage)
        + K.welfareJobs * (b.welfare - sb.welfare) + K.infraJobs * (b.infrastructure - sb.infrastructure) + fx2.unemployment,
      0.5, 45,
    ) + K.displacedJobs * sec.displaced // people who lost jobs in shrinking industries take time to find new ones
      + (this.peopleFx?.jobs || 0); // newcomers who haven't found their feet
    const hyper = (x) => Math.min(K.hyperDrag.max, K.hyperDrag.quad * Math.max(0, x - K.hyperDrag.above) ** 2);
    const hyperDrag = Math.max(0, hyper(this.inflation) - hyper(this.start.inflation)); // yearly growth lost to runaway prices
    const uTarget = clamp(this.naturalUnemployment + K.rateJobs * realGap - K.cycleJobs * cx + K.hyperDrag.jobs * hyperDrag
      - FISCAL.okun * (this.demandFx - 1) * 100, 0.3, 50);
    this.unemployment = clamp(this.unemployment + (uTarget - this.unemployment) * K.jobsSpeed + noise() * K.jobsNoise, 0.3, 50);

    // ---- Inflation ----
    const avg = this.inflationHistory.reduce((a, v) => a + v, 0) / this.inflationHistory.length;
    this.expectedInflation = credibility * TARGET_INFLATION + (1 - credibility) * avg;
    const deficitPct = Math.max(0, (-this.balance / this.gdp) * 100);
    // While cut off from lenders after a default, the bank prints whatever the government can't pay.
    const monetised = this.defaulted ? CRISIS.default.monetise * deficitPct : 0;
    // Voters worry about borrowing they can see getting out of hand.
    const dw = CRISIS.deficitWorry;
    const worry = Math.min(dw.max, Math.max(0, deficitPct - dw.over) * dw.per);
    let shock = 0;
    for (const s of this.shocks) { shock += s.size; s.monthsLeft--; }
    this.shocks = this.shocks.filter((s) => s.monthsLeft > 0);
    const inflTarget = this.expectedInflation + K.phillips * (this.naturalUnemployment - this.unemployment) + K.deficitInflation * deficitPct + shock + K.cycleInflation * cx + fx.inflation + fx2.inflation + cfx.inflation + monetised + BAL.qe.inflation * this.qe + LABOUR.wagePush * (this.society.wagePush || 0);
    this.inflation = clamp(this.inflation + (inflTarget - this.inflation) * K.inflSpeed + noise() * K.inflNoise, -5, 200);
    this.inflationHistory.push(this.inflation);
    if (this.inflationHistory.length > 12) this.inflationHistory.shift();

    // ---- Growth ----
    let growth = PRODUCTIVITY_GROWTH - sum((t) => t.growth) / 100 + K.cycleGrowth * cx;
    growth += K.carbonGrowth * (p.carbonTax - st.carbonTax);
    growth += K.eduGrowth * (b.education - sb.education) + K.infraGrowth * (b.infrastructure - sb.infrastructure);
    growth -= K.hollowAdmin * Math.max(0, sb.admin * 0.6 - b.admin); // a hollowed-out government works badly
    growth += K.rateGrowth * realGap;
    const dragFrom = K.debtDrag.above * debtCapacity(this.gdp / Math.max(1, this.population), this.debtRoom);
    growth -= K.debtDrag.size * clamp((this.debtPct - dragFrom) / K.debtDrag.ramp, 0, 1);
    for (const g of this.growthShocks) { growth += g.size; g.monthsLeft--; }
    this.growthShocks = this.growthShocks.filter((g) => g.monthsLeft > 0);
    growth += sec.realGrowth + fx.growth + fx2.growth + cfx.growth;
    // Investment adjusts over a few years to corporate tax and to a punishing top rate.
    const inv = INVESTMENT.corporate * (this.policy.corporate - this.start.policy.corporate)
      + INVESTMENT.topTaxFlight * Math.max(0, (this.policy.topTax || 0) - 10);
    this.policyStocks.invest += (inv - this.policyStocks.invest) / INVESTMENT.months;
    growth += this.policyStocks.invest;
    if (this.shutdown) growth += K.shutdownGrowth; // closed offices, unpaid workers, delayed contracts
    // Very high inflation hurts growth (relative to where the country started, so bringing it down pays off).
    growth -= K.highInflationGrowth * (Math.max(15, this.inflation) - Math.max(15, this.start.inflation));
    // Hyperinflation: shortages, barter and capital flight (relative to the start, like the line above).
    growth -= hyperDrag;
    growth -= this.regimeDrag || 0; // dictatorships: censorship cuts off ideas and trade
    this.productivity *= 1 + (growth + noise() * K.growthNoise) / 12;

    // ---- People ----
    stepSituations(this); // AI raises output per worker and displaces some workers
    const births = stepBirths(this); // fertility above or below the start's
    const popGrowth = clamp(
      BASE_POP_GROWTH + births + K.immigrationPop * (p.immigration - st.immigration) + fx2.pop + (this.diplomacy?.migration ?? 0) - sum((t) => t.mood) * K.taxMoodPop - (this.unemployment - this.start.unemployment) * K.unemploymentPop,
      -0.05, 0.05,
    );
    this.population *= 1 + popGrowth / 12;
    stepAgeing(this, p.immigration - st.immigration);
    const ageing = 1 - AGEING.labour * (this.old65 - this.old650);
    // Extra (or missing) children aren't workers yet; prisoners aren't working.
    this.laborForce = (this.population - extraKids(this)) * this.laborShareBase * (1 + K.retirementLabour * (p.retirementAge - st.retirementAge)) * fx2.labour * ageing - this.conscripts - prisonLabour(this);

    this.gdpHistory.push(this.gdp);
    if (this.gdpHistory.length > 12) this.gdpHistory.shift();
    // A shorter working week: each hour is a bit more productive, but fewer hours are worked.
    const hoursTarget = (hoursOf(this.policy, POLICY) / hoursOf(this.start.policy, POLICY)) ** K.hoursElasticity;
    this.hoursFx += (hoursTarget - this.hoursFx) * K.hoursSpeed;
    this.gdp = this.productivity * this.employed * this.hoursFx * (this.demandFx ?? 1);

    // ---- Budget: deficits add to debt; inflation erodes its real value ----
    const inc = this.income;
    // In default nobody lends: any deficit is printed (new money, not new debt; see `monetised` above).
    if (!(this.defaulted && this.balance < 0)) this.debt -= this.balance / 12;
    // The national fund: earns its return, takes saved windfalls, pays out its draw.
    if (this.fund > 0 || inc.saved) {
      this.fund *= 1 + BAL.fund.returnReal / 1200;
      this.fund += ((inc.saved || 0) - (inc.byTax.fund || 0)) / 12;
      this.fund = Math.max(0, this.fund);
    }
    this.debt /= 1 + (this.inflation - this.expectedInflation) / 100 / 12;

    this.society.step(this, fx2.terms);
    stepJustice(this);
    stepCrime(this);

    // ---- Stock market: follows the economy's output per worker and confidence ----
    this.stockShock += (1 - this.stockShock) * 0.04;
    const stockTarget = 100 * (this.productivity / (this.start.gdp / this.start.employed)) * Math.exp(0.35 * cx + 0.3 * this.cycle.credit) * this.stockShock;
    this.stocks += (stockTarget - this.stocks) * 0.25 + this.stocks * noise() * 0.03;

    // ---- Approval ----
    let lawPenalty = 0;
    for (const [key, weight] of Object.entries(A.lawKeys)) {
      const ideal = this.publicIdeals[key];
      const now = this.policy[key];
      const then = this.start.policy[key];
      if (ideal === undefined || now === undefined) continue;
      lawPenalty += (weight * (Math.abs(now - ideal) - Math.abs(then - ideal))) / policyScale(key, this.start.policy);
    }
    let morePenalty = 0;
    for (const [key, weight] of Object.entries(A.lawKeysMore)) {
      const ideal = this.publicIdeals[key];
      const now = this.policy[key];
      const then = this.start.policy[key];
      if (ideal === undefined || now === undefined || then === undefined) continue;
      const d = (weight * (Math.abs(now - ideal) - Math.abs(then - ideal))) / policyScale(key, this.start.policy);
      morePenalty += d < 0 ? d * A.lawMoreGain : d;
    }
    lawPenalty += Math.max(morePenalty, -A.lawMoreCap / A.lawPenalty);
    this.lawPenalty = lawPenalty;
    const healthGap = Math.max(0, (this.healthNeed - b.health) / Math.max(0.1, this.healthNeed));
    // Inflation above where it started hurts a lot; bringing it down from a high start earns some credit.
    const inflationPain = A.inflationAbove * Math.max(0, this.inflation - Math.max(3, this.start.inflation))
      + A.inflationTail * (Math.max(0, this.inflation - 3) - Math.max(0, this.start.inflation - 3))
      + A.deflation * Math.max(0, -this.inflation);
    // What everyone shares: jobs, prices, growth, services, laws, debt and scandals.
    // Services people notice: pensions and benefits, roads and transit, offices that answer the phone.
    let services = 0;
    for (const [k, w] of Object.entries(FISCAL.services)) { const dv = w * (b[k] - sb[k]); services += dv > 0 ? dv * FISCAL.gain : dv; }
    const common = START_APPROVAL
      + A.education * (b.education - sb.education) + A.health * (b.health - sb.health) + services
      - A.healthGap * healthGap
      - A.lawPenalty * lawPenalty
      - (this.unemployment - this.start.unemployment) * A.unemployment * clamp(1 - 0.1 * ((this.policy.unemploymentBenefits ?? 2) - (this.start.policy.unemploymentBenefits ?? 2)), 0.6, 1.3)
      + fx2.common
      + (this.gdpGrowth / 100 - NORMAL_GDP_GROWTH) * A.growth
      - Math.min(A.debt.max, Math.max(0, this.debtPct - Math.max(A.debt.over, this.start.debtPct)) * A.debt.per)
      - this.scandal
      + this.warMood
      + this.draftMood
      + this.spyMood
      + (this.pressMood || 0)
      + (this.regimeMood || 0)
      + (this.peopleFx?.mood || 0)
      + (this.defaultMood || 0)
      - (this.shutdown ? this.shutdown.penalty : 0)
      - worry;
    // Each income group adds its own view of its money and homes. Prices hurt the poor most.
    const pain = clamp(inflationPain, ...A.painClamp);
    const painWeight = A.painWeight;
    const fairness = Math.min(A.fairness.cap, p.topTax || 0) * A.fairness.per // most people like taxing the top
      - INVESTMENT.corporateFairness * Math.max(0, this.start.policy.corporate - this.policy.corporate); // and dislike corporate giveaways
    let overall = 0;
    for (const g of GROUPS) {
      const k = g.key;
      const target = clamp(common - pain * painWeight[k] + this.society.approvalTerms[k] + (k === 'rich' ? 0 : fairness) + this.groupBoost[k] + (k === 'low' ? this.peopleFx?.low || 0 : 0), 2, 95);
      this.groupBoost[k] *= 0.9;
      this.groupApproval[k] += (target - this.groupApproval[k]) * 0.1;
      overall += g.vote * this.groupApproval[k];
    }
    this.approval = overall;
    // Tax compliance: enforcement and a well-run tax office raise it; corruption and scandal wear it down.
    const enf = COMP.enforcement[this.policy.taxEnforcement ?? 1] - COMP.enforcement[this.start.policy.taxEnforcement ?? 1];
    const compTarget = clamp(COMP.start + enf + COMP.admin * (b.admin / Math.max(0.01, sb.admin) - 1) - COMP.corruption * this.scandal, ...COMP.range);
    this.compliance += (compTarget - this.compliance) * COMP.speed;
    this.scandal *= 0.93;
    this.creditStain *= CRISIS.stainDecay;
    if (this.defaultMood) this.defaultMood *= CRISIS.default.moodDecay;

    this.month += 1;
  }
}
