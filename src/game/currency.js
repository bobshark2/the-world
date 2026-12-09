// The currency: what it's worth abroad, how it's managed, and the central bank's reserves.
//
// Three set-ups, as in the real world:
//   float  - the market sets the value; interest rates, risk and mood move it.
//   peg    - the bank holds a fixed rate to the US dollar or the euro, using its reserves.
//            Rates must follow the anchor; when markets doubt the peg, reserves drain.
//   union  - the country shares a currency (the euro) or uses another country's (the dollar).
//            No exchange rate of its own, no rate setting, no printing money.
//
// q is the real value of the currency (1 at the start; above 1 is stronger). A weaker currency makes
// imports dearer (inflation) and helps exporters; it also swells any debt owed in foreign currency.
import { WORLD_ECON } from './econConfig.js';
import { rand } from './rng.js';
import { newCommodities, stepCommodities } from './commodities.js';
import { COMMODITIES, BALANCE, TRADE } from './econConfig.js';
import CURRENCY_DATA from '../data/currency.json' with { type: 'json' };
import { ERA } from './era.js';
import { TARGET_INFLATION, NEUTRAL_REAL_RATE } from './bank.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wealthOf = (gdpPerPerson) => clamp(Math.log10(Math.max(1, gdpPerPerson) / 1000) / 2, 0, 1);

/** Euro area members (Bulgaria joined on 1 January 2026). */
export const EURO_AREA = ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'PRT', 'SVK', 'SVN', 'ESP'];
/** Countries that simply use the euro or the dollar without a say in setting rates. */
export const ADOPTED = { MNE: 'EUR', XKX: 'EUR', AND: 'EUR', MCO: 'EUR', SMR: 'EUR', VAT: 'EUR', ECU: 'USD', SLV: 'USD', PAN: 'USD', TLS: 'USD', FSM: 'USD', MHL: 'USD', PLW: 'USD', ZWE: 'USD' };
/** Fixed exchange rates (approximate list of hard pegs). */
export const PEGS = {
  SAU: 'USD', ARE: 'USD', QAT: 'USD', BHR: 'USD', OMN: 'USD', JOR: 'USD', BHS: 'USD', BRB: 'USD', BLZ: 'USD', DJI: 'USD', AWG: 'USD', CUW: 'USD', TKM: 'USD', ERI: 'USD',
  DNK: 'EUR', BIH: 'EUR', CPV: 'EUR', COM: 'EUR', STP: 'EUR',
  // CFA francs, pegged to the euro
  BEN: 'EUR', BFA: 'EUR', CIV: 'EUR', GNB: 'EUR', MLI: 'EUR', NER: 'EUR', SEN: 'EUR', TGO: 'EUR',
  CMR: 'EUR', CAF: 'EUR', TCD: 'EUR', COG: 'EUR', GNQ: 'EUR', GAB: 'EUR',
};
export const EXTRA = {
  TWN: { code: 'TWD', name: 'New Taiwan Dollar', perUsd: 30.5, reserves: 5.8e11, imports: 55, exports: 63 },
  VEN: { code: 'VES', name: 'Bolívar', perUsd: 250, reserves: 1e10, imports: 15, exports: 20 },
  BGR: { code: 'EUR', name: 'Euro', perUsd: 0.885 },
};
const EUR_PER_USD = 0.885;
/** What euro members would call a new national currency. */
const OLD_CURRENCIES = {
  GRC: ['GRD', 'drachma'], ITA: ['ITL', 'lira'], FRA: ['FRF', 'franc'], DEU: ['DEM', 'Deutsche Mark'], ESP: ['ESP', 'peseta'],
  PRT: ['PTE', 'escudo'], IRL: ['IEP', 'punt'], NLD: ['NLG', 'guilder'], AUT: ['ATS', 'schilling'], BEL: ['BEF', 'franc'],
  FIN: ['FIM', 'markka'], LUX: ['LUF', 'franc'], SVN: ['SIT', 'tolar'], SVK: ['SKK', 'koruna'], EST: ['EEK', 'kroon'],
  LVA: ['LVL', 'lats'], LTU: ['LTL', 'litas'], MLT: ['MTL', 'lira'], CYP: ['CYP', 'pound'], HRV: ['HRK', 'kuna'], BGR: ['BGN', 'lev'],
};
const ANCHOR_NAME = { USD: 'US dollar', EUR: 'euro' };
export const ANCHORS = ANCHOR_NAME;

/** The rest of the world: the US and euro-area interest rates the anchors set. */
export class World {
  constructor() {
    this.usRate = ERA === '1990' ? 8.25 : 3.75; // Federal Reserve, early 2026 (or 1990)
    this.ecbRate = ERA === '1990' ? 8.0 : 2.0; // European Central Bank (in 1990, the Bundesbank)
    // In 1990 rates were far higher; the gap closes over the decade.
    this.highRates = ERA === '1990' ? { us: 2.5, ecb: 4 } : null;
    this.slowdown = 0; // global slowdowns pull rates down for a while
    this.commodities = newCommodities(); // oil, food and metals price indices (100 = 2026)
    this.cycle = 0; // the shared world business cycle (log output gap); worldEcon.js
    this.gap = 0; // the world's output gap, weighted by output (set by the game from every country)
  }
  fillDefaults() { this.commodities ??= newCommodities(); this.cycle ??= 0; this.gap ??= 0; }
  step() {
    this.slowdown *= 0.95;
    this.slowdown = Math.max(this.slowdown, Math.min(1, -this.gap * WORLD_ECON.slowdown)); // a real world recession
    stepCommodities(this.commodities, this.slowdown);
    if (this.highRates) { this.highRates.us *= 0.99; this.highRates.ecb *= 0.99; }
    const usTarget = 3.25 + (this.highRates?.us || 0) - 1.5 * this.slowdown;
    const ecbTarget = 2.0 + (this.highRates?.ecb || 0) - 1.2 * this.slowdown;
    const move = (rate, target) => {
      const gap = target - rate;
      if (Math.abs(gap) >= 0.25 && rand() < 0.2) return rate + 0.25 * Math.sign(gap);
      return rate;
    };
    this.usRate = Math.max(0, move(this.usRate, usTarget));
    this.ecbRate = Math.max(0, move(this.ecbRate, ecbTarget));
  }
  rate(anchor) { return anchor === 'EUR' ? this.ecbRate : this.usRate; }
}

export class Currency {
  constructor(stats) {
    const iso = stats.iso3;
    const d = { ...(CURRENCY_DATA[iso] || {}), ...(EXTRA[iso] || {}) };
    this.iso = iso;
    this.code = d.code || 'XXX';
    this.name = d.name || 'currency';
    this.isAnchor = iso === 'USA';
    if (EURO_AREA.includes(iso)) { this.regime = 'union'; this.anchor = 'EUR'; this.member = true; }
    else if (ADOPTED[iso]) { this.regime = 'union'; this.anchor = ADOPTED[iso]; this.member = false; }
    else if (PEGS[iso]) { this.regime = 'peg'; this.anchor = PEGS[iso]; }
    else { this.regime = 'float'; this.anchor = null; }
    if (this.regime === 'union') { this.code = this.anchor; this.name = ANCHOR_NAME[this.anchor]; }

    // Nominal rate: local currency per US dollar.
    this.perUsd0 = this.regime === 'union' ? (this.anchor === 'EUR' ? EUR_PER_USD : 1) : d.perUsd || 1;
    this.peg = this.perUsd0; // the official rate, for pegs and unions (per US dollar)
    this.prices = 1; // local price level since the start
    this.anchorPrices = 1; // price level in the anchor (US for floats)

    const gdpPerPerson = stats.gdp / Math.max(1, stats.population);
    this.imports = clamp((d.imports ?? 35) / 100, 0.08, 1.2);
    this.exports = clamp((d.exports ?? 30) / 100, 0.05, 1.5);
    this.openness = (this.imports + this.exports) / 2;
    // Share of government debt owed in foreign currency (poorer countries borrow more in dollars).
    this.fxDebt = this.isAnchor || this.regime === 'union' ? 0 : clamp(0.55 * (1 - wealthOf(gdpPerPerson)), 0.02, 0.55);
    // Reserves, in 2026 dollars. Countries in a union don't hold their own.
    this.reserves = d.reserves ?? (stats.gdp * this.imports * 4) / 12;
    // Euro members' weight in ECB decisions.
    this.ecbWeight = this.member ? clamp(stats.gdp / 16.5e12, 0, 0.35) : 0;

    this.q = 1;
    this.qHistory = [1];
    this.sentiment = 0; // market mood, in log points
    this.volatility = 0.012 + 0.012 * (1 - wealthOf(gdpPerPerson)); // monthly
    this.pressure = 0; // for pegs: how much the market thinks the currency is overvalued
    this.defense = 0; // extra rate points to defend a peg
    this.defenseUntil = -1;
    this.diff0 = null;
    this.rating0 = null;
    this.lastAction = -1;
    this.left = false; // left the euro
  }

  get floating() { return this.regime === 'float'; }
  /** Months of imports the reserves would pay for. */
  reserveMonths(econ) { return this.reserves / Math.max(1, (econ.gdp * this.imports) / 12); }
  /** Local currency per US dollar today. */
  get perUsd() {
    if (this.regime === 'float') return (this.perUsd0 * this.prices) / (this.anchorPrices * this.q);
    return this.peg;
  }
  /** How much the currency fell over the last year (log points; negative = it rose). */
  get fall12() { return Math.log(this.qHistory[0] / this.q); }
  /** Change in value since the start, in %. */
  get change() { return (this.q - 1) * 100; }

  /** The policy rate the bank must set when it doesn't float (null if it floats). */
  forcedRate(world, econ, month) {
    if (this.regime === 'float' || this.isAnchor) return null;
    const base = world.rate(this.anchor);
    if (this.regime === 'union') {
      // The ECB looks at the whole euro area; big members count for more.
      if (!this.member) return base;
      return clamp(base + this.ecbWeight * 1.5 * (econ.inflation - TARGET_INFLATION), 0, 50);
    }
    if (month >= this.defenseUntil) this.defense = 0;
    return base + this.spread + this.defense + Math.max(0, -this.pressure) * 6;
  }

  /** Where the market thinks the currency should be (log of q). */
  fundamental(econ, world, rating, crisis) {
    const real = econ.effectiveReal;
    const worldReal = world.rate(this.anchor || 'USD') - TARGET_INFLATION;
    const diff = clamp(real - worldReal, -15, 15);
    if (this.diff0 === null) this.diff0 = diff;
    if (this.rating0 === null) this.rating0 = rating;
    return 0.03 * (diff - this.diff0)
      - 0.04 * (rating - this.rating0)
      - (crisis ? 0.15 : 0)
      - 0.15 * Math.max(0, econ.defaultPenalty)
      + 0.04 * (econ.cycle.on ? econ.cycle.x : 0)
      // Inflation well above everyone else's makes people dump the currency.
      - 0.004 * Math.max(0, econ.expectedInflation - 10)
      // Commodity windfalls pull money in and lift the currency (the start of "Dutch disease").
      + COMMODITIES.dutchDisease * (econ.commodityFx?.windfallPct ?? 0) / 100
      // A bank buying up government bonds weakens the currency.
      + BALANCE.qe.currency * (econ.qe || 0)
      // A lasting trade deficit weighs on it; a surplus lifts it.
      + TRADE.sentiment * (this.tradeAvg || 0) / 100;
  }

  /** Trade balance (% of GDP) now, and its change since 2026 (gap). */
  get tradeBalance() { return (this.exports - this.imports) * 100 + (this.tradeGap || 0); }

  /** How the trade balance moved from its 2026 level this month (% of GDP). */
  tradeChange(econ) {
    const fx = econ.commodityFx || {};
    const oilRents = econ.sectors?.oilRents ?? 0;
    const importer = clamp(1 - oilRents / 4, 0, 1);
    const oil = econ.world?.commodities?.oil ?? 100;
    return TRADE.priceElasticity * this.fall12 * 10 // a cheaper currency sells more and buys less
      - TRADE.demand * this.imports * (econ.cycle?.on ? econ.cycle.x : 0) * 10 // booms suck in imports
      + TRADE.tariff * this.imports * 100 * ((econ.policy.tariffs ?? 0) - (econ.start.policy.tariffs ?? 0)) / 4
      + (fx.windfallPct ?? 0) // dearer oil and metals for exporters
      - 0.5 * this.imports * importer * (oil / 100 - 1) * 10 * (fx.oilShield ?? 1) ** 0.5; // the oil bill for importers
  }

  /**
   * One month. Call after the economy steps. Returns nothing; read q, fall12 and friends.
   */
  step(econ, world, { rating, crisis, month }) {
    const anchorInfl = TARGET_INFLATION;
    this.prices *= 1 + econ.inflation / 1200;
    this.anchorPrices *= 1 + anchorInfl / 1200;
    const controls = econ.mp?.capitalControls ?? 0; // 0 none, 1 some, 2 strict (2.7 closed)
    const calm = controls <= 1 ? 1 - 0.35 * controls : Math.max(0.15, 0.65 - 0.3 * (controls - 1));
    this.tradeGap = this.tradeChange(econ);
    this.tradeAvg = (this.tradeAvg || 0) + (this.tradeGap - (this.tradeAvg || 0)) / 12;
    const target = this.fundamental(econ, world, rating, crisis);
    const qPrev = this.q;

    if (this.regime === 'float') {
      const n = (rand() + rand() + rand() - 1.5) * 2;
      this.sentiment = this.sentiment * 0.95 + n * this.volatility * calm;
      const logQ = Math.log(this.q);
      this.q = Math.exp(logQ + 0.12 * (target + this.sentiment - logQ));
      // Reserves keep pace with the economy.
      this.reserves *= 1 + 0.02 / 12;
    } else {
      // A fixed nominal rate: the real value moves with inflation differences.
      const anchorPerUsd = this.anchor === 'EUR' ? EUR_PER_USD : 1;
      this.q = ((this.perUsd0 / anchorPerUsd) / (this.peg / anchorPerUsd)) * (this.prices / this.anchorPrices);
      if (this.regime === 'peg') {
        const n = (rand() + rand() + rand() - 1.5) * 2;
        this.sentiment = this.sentiment * 0.95 + n * this.volatility * 0.5 * calm;
        this.pressure = target + this.sentiment - Math.log(this.q);
        // Doubts drain reserves; confidence adds to them. Controls slow the flows.
        const flow = clamp(this.pressure, -0.5, 0.2) * econ.gdp * 0.12 / 12 * calm;
        // Trade deficits are paid out of reserves too (and surpluses add to them).
        const tradeFlow = TRADE.reserveFlow * (this.tradeGap / 100) * econ.gdp / 12;
        this.reserves = Math.max(0, this.reserves * (1 + 0.02 / 12) + flow + tradeFlow);
      }
    }

    // Debt owed in foreign currency grows when the currency falls.
    if (econ.debt > 0 && this.fxDebt) econ.debt *= 1 + this.fxDebt * (qPrev / this.q - 1);

    this.qHistory.push(this.q);
    if (this.qHistory.length > 13) this.qHistory.shift();
  }

  /** Effects on the economy (read by the economy each month). */
  effects() {
    const fall = this.fall12;
    // With a fixed rate, a currency that has become dear (prices rose faster than abroad) holds back
    // prices and growth until it's competitive again.
    const dear = this.regime === 'float' ? 0 : Math.log(this.q);
    return {
      inflation: 0.5 * this.imports * fall * 100 - 25 * this.openness * dear, // dearer imports (points)
      growth: 0.25 * this.openness * fall - 0.05 * this.openness * dear, // exports pick up when the currency is cheap (yearly fraction)
      exporters: fall * 100, // % change used to tilt export industries
    };
  }

  // ---------- Changes the government can make ----------
  /** Devalue (or revalue) a peg by a fraction, e.g. 0.15 = 15% weaker. */
  devalue(fraction) {
    this.peg *= 1 / (1 - fraction);
    this.sentiment = 0;
    this.pressure = 0;
  }

  /** Let a pegged currency float. Markets push it to where they think it belongs, and overshoot. */
  float(econ, world, ctx) {
    const target = this.fundamental(econ, world, ctx.rating, ctx.crisis);
    const qNow = this.q;
    this.regime = 'float';
    this.perUsd0 = (this.peg * this.anchorPrices) / this.prices * qNow; // keep today's rate continuous
    this.anchor = null;
    this.q = qNow;
    this.sentiment = Math.min(0, target - Math.log(qNow)) * 0.5 - 0.05; // overshoot
    this.pressure = 0;
    this.defense = 0;
  }

  /** Fix the currency to an anchor at today's rate. */
  pegTo(anchor) {
    const now = this.perUsd;
    this.regime = 'peg';
    this.anchor = anchor;
    this.peg = now;
    this.perUsd0 = (this.q * now * this.anchorPrices) / this.prices; // so q stays continuous
    this.spread = 0.5;
  }

  /** Adopt the euro (from a peg to it): the rate is locked in for good. */
  joinEuro(gdp) {
    this.perUsd0 = (this.perUsd0 * EUR_PER_USD) / this.peg; // keeps the real value continuous
    this.peg = EUR_PER_USD;
    this.regime = 'union';
    this.anchor = 'EUR';
    this.member = true;
    this.left = false;
    this.code = 'EUR';
    this.name = ANCHOR_NAME.EUR;
    this.fxDebt = 0; // debts are redenominated in euros
    this.ecbWeight = clamp(gdp / 16.5e12, 0, 0.35);
    this.pressure = 0;
    this.defense = 0;
  }

  /** Leave the euro: a new national currency that starts well below the euro's value. */
  leaveUnion() {
    const now = this.perUsd;
    this.regime = 'float';
    this.left = true;
    this.member = false;
    this.ecbWeight = 0;
    this.anchor = null;
    const [code, name] = OLD_CURRENCIES[this.iso] || ['NEW', 'new currency'];
    this.code = code;
    this.name = `new ${name}`;
    this.perUsd0 = (now * this.anchorPrices * this.q) / this.prices; // same formula as float()
    this.sentiment = -0.6; // it plunges
  }

  initSpread(bankRate, world) {
    this.spread = this.regime === 'peg' ? clamp(bankRate - world.rate(this.anchor), 0.25, 3) : 0;
  }
}

/** Neutral real rate, re-exported for convenience. */
export { NEUTRAL_REAL_RATE };
