// A bill's 12-month forecast: copy the economy (with its bank, currency and the world), run it a year with
// and without the bill through a few futures, and compare. The live game is never touched: the copies are
// deep, the random numbers come from throwaway streams, and the country's diplomacy is only read.
import { useStream } from './rng.js';
import { PREMIUM } from './credit.js';

const FUTURES = 4; // paired futures: the same luck with and without the bill
const MONTHS = 12;

/** Deep copy keeping classes, cycles, Maps and Sets. Objects in `share` are kept as they are (read-only). */
export function deepClone(root, share = new Set()) {
  const seen = new Map();
  const copy = (v) => {
    if (v === null || typeof v !== 'object' || share.has(v)) return v;
    if (seen.has(v)) return seen.get(v);
    if (v instanceof Date) return new Date(v.getTime());
    if (v instanceof Map) { const m = new Map(); seen.set(v, m); v.forEach((x, k) => m.set(k, copy(x))); return m; }
    if (v instanceof Set) { const s = new Set(); seen.set(v, s); v.forEach((x) => s.add(copy(x))); return s; }
    if (Array.isArray(v)) { const a = []; seen.set(v, a); for (const x of v) a.push(copy(x)); return a; }
    const o = Object.create(Object.getPrototypeOf(v));
    seen.set(v, o);
    for (const k of Object.keys(v)) o[k] = copy(v[k]);
    return o;
  };
  return copy(root);
}

/** One copied future, `months` long, from the game's current state. Returns the end state. */
function runFuture(game, changes, seed) {
  const { economy: e, bank, world } = deepClone(
    { economy: game.economy, bank: game.bank, world: game.world },
    new Set([game.diplomacy]),
  );
  if (changes) e.setPolicy(changes);
  const old = useStream({ seed, state: seed });
  const snap = () => ({
    balance: (e.balance / e.gdp) * 100, debtPct: e.debtPct, inflation: e.inflation, unemployment: e.unemployment,
    approval: e.approval, crime: e.crime, growth: e.gdpGrowth,
  });
  try {
    const startDebt = e.debt;
    const path = [snap()];
    let month = game.month;
    for (let i = 0; i < MONTHS; i++) {
      const cur = e.currency;
      bank.decide(e.inflation, e.unemployment, e.naturalUnemployment, e.expectedInflation);
      const forced = cur.forcedRate(world, e, month);
      if (forced !== null) bank.rate = Math.round(forced * 4) / 4;
      e.step(bank.rate, bank.credibility, bank.qe || 0);
      bank.update(e.inflation, e);
      if (cur.regime !== 'float') bank.credibility = Math.max(bank.credibility, 0.75);
      cur.step(e, world, { rating: e.rating, crisis: false, month });
      if (cur.isAnchor) world.usRate = bank.rate;
      world.step?.();
      e.debtPremium += (PREMIUM[e.rating] - e.debtPremium) / 12;
      month++;
      path.push(snap());
    }
    return {
      path,
      balance: (e.balance / e.gdp) * 100, debtPct: e.debtPct, debtAdded: (e.debt - startDebt) / e.gdp * 100,
      inflation: e.inflation, unemployment: e.unemployment, approval: e.approval, crime: e.crime, growth: e.gdpGrowth,
    };
  } finally { useStream(old); }
}

const KEYS = ['balance', 'debtPct', 'inflation', 'unemployment', 'growth', 'approval', 'crime'];

/**
 * Forecast a draft bill a year ahead. Returns, for each measure, the range with the bill ({lo, hi, mid})
 * and the change it makes against doing nothing ({lo, hi, mid}).
 */
export function forecastBill(game, changes) {
  const base = game.month * 7919 + 17; // the same futures for the same month, so the numbers don't flicker
  const withBill = [];
  const without = [];
  for (let i = 0; i < FUTURES; i++) {
    const seed = (base + i * 104729) >>> 0;
    withBill.push(runFuture(game, changes, seed));
    without.push(runFuture(game, null, seed));
  }
  const out = {};
  const stat = (a) => ({ lo: Math.min(...a), hi: Math.max(...a), mid: a.reduce((x, y) => x + y, 0) / a.length });
  for (const k of KEYS) {
    const vals = withBill.map((r) => r[k]);
    const diffs = withBill.map((r, i) => r[k] - without[i][k]);
    // Month by month, for the sparklines: the range with the bill, and the middle path without it.
    const path = { lo: [], hi: [], mid: [], base: [] };
    for (let m = 0; m <= MONTHS; m++) {
      const w = stat(withBill.map((r) => r.path[m][k]));
      path.lo.push(w.lo); path.hi.push(w.hi); path.mid.push(w.mid);
      path.base.push(stat(without.map((r) => r.path[m][k])).mid);
    }
    out[k] = { ...stat(vals), change: stat(diffs), now: withBill[0].path[0][k], path };
  }
  return out;
}
