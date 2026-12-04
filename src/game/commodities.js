// World prices for oil, food and metals (100 = January 2026), and what they do to one country.
// The indices live on the World and wander back toward normal after shocks. Exporters earn windfalls
// (royalties, a stronger currency, booming energy and mining) when prices rise; importers pay through
// prices at the pump and in the shops. Fuel subsidies and years of renewables shield drivers, at a cost.
import { COMMODITIES as C } from './econConfig.js';
import { rand, gauss } from './rng.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const COMMODITY_KEYS = ['oil', 'food', 'metals'];
export const COMMODITY_LABELS = { oil: 'Oil', food: 'Food', metals: 'Metals' };

export function newCommodities() {
  return { oil: 100, food: 100, metals: 100, past: { oil: [100], food: [100], metals: [100] }, last: null };
}

/** One month of world prices. Global slowdowns pull them down. Returns the biggest jump, if any. */
export function stepCommodities(c, slowdown = 0) {
  let jump = null;
  for (const k of COMMODITY_KEYS) {
    const p = C[k];
    const target = Math.log(100) - 0.25 * slowdown * (k === 'food' ? 0.3 : 1);
    let x = Math.log(c[k]);
    x += p.revert * (target - x) + p.vol * gauss();
    if (rand() < p.jump) {
      const size = (rand() < 0.6 ? 1 : -0.8) * p.jumpSize * (0.6 + 0.4 * rand()); // rises are a bit likelier and bigger
      x += size;
      if (!jump || Math.abs(size) > Math.abs(jump.size)) jump = { key: k, size };
    }
    c[k] = clamp(Math.exp(x), 30, 400);
    c.past[k].push(c[k]);
    if (c.past[k].length > 13) c.past[k].shift();
  }
  c.last = jump;
  return jump;
}

/** Change over the last year (log points) and over the last three months. */
export const change12 = (c, k) => Math.log(c[k] / c.past[k][0]);
export const change3 = (c, k) => Math.log(c[k] / c.past[k][Math.max(0, c.past[k].length - 4)]);

/**
 * What world prices do to this economy this month (all relative to 2026 prices).
 * Returns { inflation (pts), growth (per year), revenuePct (% GDP, royalties), windfallPct (% GDP, all rents),
 *   oilShield (0..1, share of the oil move that reaches pumps), subsidyFactor (fuel subsidies' cost multiple) }.
 */
export function commodityEffects(e) {
  const c = e.world?.commodities;
  if (!c) return { inflation: 0, growth: 0, revenuePct: 0, windfallPct: 0, oilShield: 1, subsidyFactor: 1 };
  const sec = e.sectors;
  const oilRents = sec.oilRents ?? 0; // % of GDP at 2026 prices
  const minRents = sec.miningRents ?? 0;
  const wealth = clamp(Math.log10(Math.max(1, e.start.gdp / Math.max(1, e.start.population)) / 1000) / 2, 0, 1);
  const fuel = e.policy.fuelSubsidies ?? 0;
  const green = Math.max(0, e.policyStocks?.green ?? 0);
  const oilShield = clamp((1 - C.fuelSubsidyShield * fuel) * (1 - C.greenShield * green), 0.15, 1);
  // Price rises pass through to the shops while they're happening, and fade once prices settle.
  const oilMove = change12(c, 'oil');
  const foodMove = change12(c, 'food');
  const importer = clamp(1 - oilRents / 4, 0, 1); // big producers fill their own tanks
  const inflation = C.oilInflation * (oilMove * 10) * oilShield * (0.4 + 0.6 * importer)
    + C.foodInflation * (foodMove * 10) * (1.2 - 0.8 * wealth);
  // Windfalls: rents scale with the price level.
  const oilLevel = c.oil / 100 - 1;
  const metalLevel = c.metals / 100 - 1;
  const windfallPct = oilRents * oilLevel + minRents * metalLevel;
  const revenuePct = C.windfall * windfallPct;
  // Importers lose real income when energy is dear; exporters gain. Small, steady effects on growth.
  const growth = 0.002 * windfallPct - 0.006 * importer * oilLevel * oilShield * (0.5 + 0.5 * wealth);
  return { inflation, growth, revenuePct, windfallPct, oilShield, subsidyFactor: clamp(c.oil / 100, 0.4, 3) };
}
