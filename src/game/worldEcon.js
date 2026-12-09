// Other countries' economies. Each country has a trend rate of growth and an output gap: how far it sits
// above or below that trend. Gaps follow a shared world cycle (more for open economies), oil and metal prices
// (for exporters of them), wars, your sanctions and their own luck. Now and then a country has a financial
// crisis, and an indebted poorer one may default; a crisis in a big economy shakes the whole world.
// What happens abroad reaches you: your output moves with your trading partners' gaps, crises shake your
// markets (and raise weaker borrowers' rates), slumps push migrants out, and a world recession cuts interest
// rates abroad and commodity prices.
import { WORLD_ECON as W, POP } from './econConfig.js';
import { rand } from './rng.js';
import { helpers as H } from './events.js';
import { markOther } from './timeline.js';
import { RATINGS } from './credit.js';
import SECTOR_DATA from '../data/sectors.json' with { type: 'json' };
import CURRENCY_DATA from '../data/currency.json' with { type: 'json' };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const band = (perHead) => (perHead > 30000 ? 'rich' : perHead > 8000 ? 'mid' : 'poor');
const gauss = () => { const u = Math.max(1e-9, rand()); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };

/** Trend growth for big economies (recent IMF-style medium-term rates); others by income. */
export const TREND = {
  USA: 0.02, CHN: 0.045, IND: 0.063, JPN: 0.007, DEU: 0.008, GBR: 0.012, FRA: 0.01, ITA: 0.006, CAN: 0.016,
  KOR: 0.02, AUS: 0.022, ESP: 0.017, BRA: 0.02, MEX: 0.018, RUS: 0.012, IDN: 0.05, TUR: 0.035, SAU: 0.03,
  NLD: 0.014, CHE: 0.015, POL: 0.03, ARG: 0.02, VNM: 0.06, BGD: 0.055, PHL: 0.058, EGY: 0.04, NGA: 0.03,
  ETH: 0.065, PAK: 0.035, IRN: 0.02, ZAF: 0.012, THA: 0.028, MYS: 0.042, SGP: 0.025, ISR: 0.03, ARE: 0.04,
  COL: 0.025, CHL: 0.022, PER: 0.027, KEN: 0.05, TZA: 0.055, UKR: 0.03, VEN: 0.01,
};

export function initNationEcon(n) {
  const st = n.stats || {};
  const perHead = (st.gdp || 0) / Math.max(1, st.population || 1);
  const b = band(perHead);
  const sec = SECTOR_DATA[n.iso] || {};
  const cur = CURRENCY_DATA[n.iso] || {};
  const open = clamp(((cur.exports ?? 30) + (cur.imports ?? 35)) / 200, 0.1, 1);
  n.econ = {
    band: b,
    trend: TREND[n.iso] ?? W.trend[b],
    gap: 0,
    beta: W.beta[0] + (W.beta[1] - W.beta[0]) * open,
    commodity: clamp(((sec.oil || 0) + (sec.mining || 0)) / 100, 0, 0.6),
    sigma: W.noise[b],
    debt: st.debtPct ?? 50,
    g12: [], // the last twelve months' growth (log)
    growth: TREND[n.iso] ?? W.trend[b], // over the last year
    state: 'normal',
    crisis: null, // { left, size } while one is unfolding
    boom: null,
    lastCrisis: -99,
    defaulted: null, // month
  };
  n.gdp0 ??= n.gdp;
}

export const STATE_LABEL = { normal: 'Growing', slow: 'Slowing', recession: 'In recession', crisis: 'Financial crisis', boom: 'Booming', default: 'In default' };

/** Game side: step every other country's economy and pass what happens on to you. */
export const WorldEconMethods = {
  stepWorldEconomy() {
    const d = this.diplomacy;
    const wd = this.world;
    const e = this.economy;
    const m = this.month;
    const me = this.country.stats.iso3;
    // The shared world cycle, plus any shock the month brought (a crisis in a big economy, a global slowdown).
    const cyclePrev = wd.cycle;
    wd.cycle = W.world.persist * wd.cycle + W.world.noise * gauss() + (wd.cycleShock || 0);
    wd.cycleShock = 0;
    const dCycle = wd.cycle - cyclePrev;
    const oilLog = Math.log(Math.max(20, wd.commodities?.oil ?? 100) / 100);
    const atWar = new Set((this.activeWars || []).flatMap((w) => [w.attacker, w.defender]));
    let total = 0;
    let weighted = 0;
    for (const n of Object.values(d.nations)) total += n.gdp || 0;
    const myShare = e.gdp / Math.max(1, total + e.gdp);
    const events = [];
    for (const n of Object.values(d.nations)) {
      if (n.territory || !n.gdp) continue;
      if (!n.econ) initNationEcon(n);
      const x = n.econ;
      const prev = x.gap;
      // Where the gap is being pulled: commodities, war, your sanctions.
      let level = W.commodity * x.commodity * oilLog;
      if (atWar.has(n.iso)) level += W.war;
      if (n.sanctioned) level += W.sanction * myShare;
      x.gap = W.persist * x.gap + (1 - W.persist) * level + x.beta * dCycle + x.sigma * gauss();
      // A financial crisis: likelier with heavy debt, in poorer countries, and when the world is already down.
      const worldShare = n.gdp / Math.max(1, total);
      if (!x.crisis && m - x.lastCrisis >= W.crisis.cooldown) {
        const C = W.crisis;
        const chance = C.chance * (x.debt > C.debt ? 2 : 1) * (x.band === 'poor' ? C.poorMul : 1) * (wd.gap < -0.015 ? C.worldMul : 1);
        if (rand() < chance) {
          x.crisis = { left: C.months, size: C.depth[0] + rand() * (C.depth[1] - C.depth[0]) };
          x.lastCrisis = m;
          if (worldShare > W.contagion.worldShare) wd.cycleShock = (wd.cycleShock || 0) + W.contagion.shock * (worldShare / 0.1);
          const defaults = x.band !== 'rich' && x.debt > C.defaultDebt && rand() < C.defaultChance;
          if (defaults) x.defaulted = m;
          events.push({ n, kind: defaults ? 'default' : 'crisis', worldShare });
        } else if (!x.boom && rand() < W.boom.chance) {
          x.boom = { left: W.boom.months, size: W.boom.size[0] + rand() * (W.boom.size[1] - W.boom.size[0]) };
        }
      }
      if (x.crisis) { x.gap -= x.crisis.size / W.crisis.months; if (--x.crisis.left <= 0) x.crisis = null; }
      if (x.boom) { x.gap += x.boom.size / W.boom.months; if (--x.boom.left <= 0) x.boom = null; }
      x.gap = clamp(x.gap, -0.35, 0.15);
      const dlog = x.trend / 12 + x.gap - prev;
      n.gdp *= Math.exp(dlog);
      x.g12.push(dlog);
      if (x.g12.length > 12) x.g12.shift();
      x.growth = x.g12.reduce((a, b) => a + b, 0) * (12 / x.g12.length);
      // What the news calls it.
      const was = x.state;
      x.state = x.defaulted != null && m - x.defaulted < 24 ? 'default'
        : x.crisis || (m - x.lastCrisis < 12 && x.growth < 0) ? 'crisis'
          : x.growth < 0 ? 'recession' : x.growth < x.trend - 0.015 ? 'slow' : x.growth > x.trend + 0.025 ? 'boom' : 'normal';
      if (was !== x.state && (x.state === 'recession' || (was === 'recession' && x.state !== 'crisis'))) events.push({ n, kind: x.state === 'recession' ? 'recession' : 'recovery', worldShare });
      weighted += n.gdp * x.gap;
    }
    const worldGap = total ? weighted / total : 0;
    const wasDown = wd.gap < -0.015;
    wd.gap = worldGap;
    if (!wasDown && worldGap < -0.015) { this.log('The world economy is in recession: output across the world is falling below its trend.', 'bad'); markOther(this, { kind: 'world', icon: '🌍', title: 'World recession', imp: 3, detail: 'Output across the world is falling below its trend.' }); }
    else if (wasDown && worldGap > -0.008) this.log('The world economy is recovering.', 'good');
    this.foreignSpillover(events);
  },

  /** Your partners' slumps and booms, and crises abroad, reach your economy. */
  foreignSpillover(events) {
    const d = this.diplomacy;
    const e = this.economy;
    const exp = e.currency?.exports ?? 0.3;
    // Output: your exports follow your partners' output gaps (top partners by trade).
    const parts = d.partners(e.policy, 25);
    const level = parts.reduce((a, n) => a + n.share * (n.econ?.gap || 0), 0) * W.demand * exp;
    const prev = e.foreignFx?.level ?? 0;
    e.productivity *= Math.exp(level - prev);
    e.foreignFx = { level, parts: parts.slice(0, 6).filter((n) => n.econ && Math.abs(n.econ.gap * n.share * exp) > 0.0005).map((n) => ({ iso: n.iso, name: n.name, v: n.share * n.econ.gap * W.demand * exp })) };
    const shareOf = Object.fromEntries(parts.map((n) => [n.iso, n.share]));
    for (const ev of events) {
      const n = ev.n;
      const share = shareOf[n.iso] || 0;
      const big = ev.worldShare > W.news.world;
      const partner = share > W.news.partner;
      if (!big && !partner) continue;
      const tie = partner ? ` It buys ${Math.round(share * 100)}% of what you sell abroad.` : '';
      if (ev.kind === 'crisis' || ev.kind === 'default') {
        const what = ev.kind === 'default' ? `${n.name} has defaulted on its debts. Banks are failing and its currency has collapsed.` : `A financial crisis has hit ${n.name}: banks are failing and markets are in free fall.`;
        this.log(what + tie, 'bad');
        markOther(this, { kind: 'world', icon: ev.kind === 'default' ? '💥' : '📉', title: ev.kind === 'default' ? `${n.name} defaults` : `Financial crisis in ${n.name}`, imp: big ? 3 : 2, iso: n.iso, detail: what + tie });
        H.confidence(this, W.confidence * (big ? 1.5 : 1) * Math.max(0.5, share * 5));
        // Lenders pull back from weaker borrowers when an emerging economy crashes.
        if (n.econ.band !== 'rich' && RATINGS.indexOf(e.rating) >= RATINGS.indexOf('BBB')) e.debtPremium += W.premium;
      } else if (ev.kind === 'recession') {
        this.log(`${n.name} is in recession.${tie}`, partner ? 'bad' : '');
      } else if (ev.kind === 'recovery') {
        this.log(`${n.name} is out of recession.`, partner ? 'good' : '');
      }
    }
  },
};

/** How hard a country's economy pushes its people out (added to migration's push). */
export function econPush(n) {
  const x = n?.econ;
  if (!x) return 0;
  const P = POP.illegal.push;
  return (x.state === 'crisis' || x.state === 'default' ? P.econ : 0) + Math.max(0, -x.gap) * P.gap;
}
