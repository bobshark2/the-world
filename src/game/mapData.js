// What the globe's map modes show for each country. Your own country uses the live economy. Other
// countries aren't simulated month by month, so they show their 2026 figures, moved by what the game does
// know about them: world slowdowns, oil and food prices, wars, unrest, sanctions and your trade.
// Everything here only reads the game.
import { COMMODITIES as C } from './econConfig.js';
import { change12 } from './commodities.js';
import { startingSectors } from './sectors.js';
import { creditRisk, ratingFor, RATINGS } from './credit.js';
import { relationColor } from './diplomacy.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wealthOf = (st) => clamp(Math.log10(Math.max(1, st.gdp / Math.max(1, st.population)) / 1000) / 2, 0, 1);

// A steady per-country offset so neighbours don't all look the same (no randomness: same every frame).
function wobble(iso, salt) {
  let h = 2166136261 ^ salt;
  for (const c of iso) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

const oilRentsCache = new Map();
const oilRents = (st) => {
  if (!oilRentsCache.has(st.iso3)) oilRentsCache.set(st.iso3, startingSectors(st).oilRents || 0);
  return oilRentsCache.get(st.iso3);
};

/** Values for every country this month: { iso: { growth, inflation, unemployment, debtPct, rating, wealth, trade, relation } }. */
let cache = { game: null, month: -1, sig: '', values: null };
export function mapValues(game) {
  const sig = `${game.activeWars.length}|${game.economy.policy.tariffs}|${(game.kin?.abroad || []).map((a) => `${a.claim ? 1 : 0}${a.share.toFixed(3)}`).join('')}|${(game.kin?.claims || []).map((c) => `${c.declared ? 1 : 0}${c.treaty ? 1 : 0}`).join('')}`;
  if (cache.game === game && cache.month === game.month && cache.sig === sig) return cache.values;
  const out = {};
  const w = game.world;
  const slow = w.slowdown || 0;
  const com = w.commodities;
  const oilMove = com ? change12(com, 'oil') : 0;
  const foodMove = com ? change12(com, 'food') : 0;
  const d = game.diplomacy;
  const me = game.country.stats.iso3;
  // Who is at war, and how hard.
  const war = new Map();
  for (const x of game.activeWars) {
    for (const [side, k] of [[x.attacker, 1], [x.defender, 2.5]]) {
      const iso = side === 'player' ? me : side;
      war.set(iso, Math.max(war.get(iso) || 0, k * (x.commit === 'total' ? 1.4 : x.commit === 'limited' ? 0.6 : 1)));
    }
  }
  // Your people abroad, and claims either way.
  const kin = new Map();
  const claim = new Map(); // 1: you claim theirs, 2: they claim yours, 3: both, 0.5: a claim on yours may come
  for (const a of game.kin?.abroad || []) {
    kin.set(a.iso, (kin.get(a.iso) || 0) + a.share);
    if (a.claim) claim.set(a.iso, 1);
  }
  for (const c of game.kin?.claims || []) {
    if (c.treaty) continue;
    if (c.declared) claim.set(c.iso, (claim.get(c.iso) === 1 ? 3 : 2));
    else if (c.heat >= 40 && !claim.has(c.iso)) claim.set(c.iso, 0.5);
  }
  // Net movement of people between you and each country (a year): in from there minus out to there.
  const mig = new Map();
  for (const f of game.migrationMap?.() || []) {
    if (f.kind === 'world') continue;
    if (f.to === me) mig.set(f.from, (mig.get(f.from) || 0) + f.people);
    else if (f.from === me) mig.set(f.to, (mig.get(f.to) || 0) - f.people);
  }
  const partners = d.partners(game.economy.policy, 400);
  const share = new Map(partners.map((p) => [p.iso, p.share]));
  for (const n of Object.values(d.nations)) {
    const st = n.stats;
    if (!st?.population || n.removed || game.annexed?.[n.iso]) continue;
    const wealth = wealthOf(st);
    const rents = oilRents(st);
    const importer = clamp(1 - rents / 4, 0, 1);
    const fighting = war.get(n.iso) || 0;
    const unrest = Math.max((n.unrest || 0) / 100, n.puppet?.unrest || 0);
    const x = n.econ; // their real economy, once it has run a month (worldEcon.js)
    const growth = x ? x.growth * 100 : 1.2 + 3.4 * (1 - wealth) + 1.2 * wobble(n.iso, 1)
      - 2.6 * slow
      + 0.08 * rents * oilMove * 10 - 0.25 * importer * oilMove * 10 * (0.5 + 0.5 * wealth)
      - 2.2 * fighting - 3 * unrest
      - ((n.sanctioned || n.sanctionsUs) ? 0.4 : 0);
    const inflation = clamp(st.inflation ?? 3, -2, 200)
      + C.oilInflation * oilMove * 10 * (0.4 + 0.6 * importer)
      + C.foodInflation * foodMove * 10 * (1.2 - 0.8 * wealth)
      + 1.5 * fighting;
    const unemployment = clamp((st.unemployment ?? 6) + (x ? -40 * x.gap : 1.1 * slow) + 1.2 * fighting + 2 * unrest, 0.5, 45);
    const debtPct = (st.debtPct ?? 50) + 4 * fighting;
    const rating = x?.state === 'default' ? 'D' : ratingFor(creditRisk({ debtPct, deficitPct: 3 + fighting, inflation, growth, gdpPerPerson: st.gdp / Math.max(1, st.population) }));
    out[n.iso] = { growth, inflation, unemployment, debtPct, rating, wealth: st.gdp / Math.max(1, st.population), trade: share.get(n.iso) || 0, relation: n.relation, kin: kin.get(n.iso) || 0, claim: claim.get(n.iso) || 0, mig: signedLog(mig.get(n.iso) || 0) };
  }
  const e = game.economy;
  out[me] = {
    growth: e.gdpGrowth, inflation: e.inflation, unemployment: e.unemployment, debtPct: e.debtPct, rating: e.rating,
    wealth: e.gdp / Math.max(1, e.population), trade: null, relation: null, kin: null, claim: null, mig: null, mine: true,
  };
  cache = { game, month: game.month, sig, values: out };
  return out;
}

/** People a year on a signed log scale: ±1 is 1,000, ±2 is 10,000, ±3 is 100,000. */
function signedLog(x) { return x === 0 ? 0 : Math.sign(x) * Math.max(0, Math.log10(Math.abs(x) / 100)); }

// ---------- Colour scales ----------
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
/** A colour scale through [value, colour] stops (linear between them, clamped at the ends). */
function scale(stops) {
  const s = stops.map(([v, c]) => [v, hex(c)]);
  return (v) => {
    if (!Number.isFinite(v)) return null;
    if (v <= s[0][0]) return `rgb(${s[0][1]})`;
    for (let i = 1; i < s.length; i++) {
      if (v <= s[i][0]) {
        const t = (v - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
        return `rgb(${s[i][1].map((x, k) => Math.round(s[i - 1][1][k] + (x - s[i - 1][1][k]) * t)).join(',')})`;
      }
    }
    return `rgb(${s[s.length - 1][1]})`;
  };
}

const GROWTH = [[-4, '#b2182b'], [-1, '#ef8a62'], [1, '#f4e3a1'], [3, '#a6d96a'], [6, '#1a9850']];
const INFL = [[0, '#4575b4'], [2, '#91cf60'], [5, '#fee08b'], [12, '#fc8d59'], [40, '#b2182b']];
const UNEMP = [[2, '#1a9850'], [5, '#a6d96a'], [9, '#fee08b'], [15, '#fc8d59'], [25, '#b2182b']];
const DEBT = [[20, '#1a9850'], [60, '#a6d96a'], [100, '#fee08b'], [150, '#fc8d59'], [230, '#b2182b']];
const WEALTH = [[3, '#3b2c6b'], [3.6, '#3b528b'], [4.1, '#21918c'], [4.5, '#5ec962'], [4.9, '#fde725']]; // log10 of GDP per person
const TRADE = [[0, '#2a3242'], [0.002, '#335c8f'], [0.01, '#4a90c9'], [0.04, '#86d3f5'], [0.15, '#f0fbff']];
const KIN = [[0, '#2a3242'], [0.005, '#4b3f72'], [0.03, '#8e5ba8'], [0.1, '#d17fb4'], [0.25, '#ffd1e8']];
const MIG = [[-3, '#e07a3a'], [-1.5, '#7a4b38'], [0, '#2a3242'], [1.5, '#2c6a6e'], [3, '#6fe3d4']];
const CLAIM_COLORS = { 0: '#2a3242', 0.5: '#c9a227', 1: '#ff8f3d', 2: '#d64545', 3: '#9b1d4a' };
const RATING_COLORS = ['#1a9850', '#66bd63', '#a6d96a', '#d9ef8b', '#fee08b', '#fdae61', '#f46d43', '#a50026'];


/**
 * The map modes. value(v) picks the number from mapValues; color(x) gives a CSS colour (null: no data).
 * legend: { stops: [[value, colour]] (a gradient), ticks: labels } or { swatches: [[label, colour]] }.
 */
/** The kinds of arrow in the Migration mode (globefx.js draws them). */
export const MIG_KINDS = {
  legal: { color: '#4fd1c5', label: 'Legal', hint: 'Immigrants coming with visas and permits' },
  illegal: { color: '#ffb347', label: 'No papers', hint: 'People coming without papers' },
  refugee: { color: '#ff7eb6', label: 'Refugees', hint: 'Refugees from a crisis that you take in' },
  emigrant: { color: '#b388ff', label: 'Leaving', hint: 'Your own people leaving for richer countries' },
  fled: { color: '#ff4b4b', label: 'Fleeing you', hint: 'People fleeing land you hold' },
  world: { color: '#c8d0dc', label: 'War refugees', hint: 'Refugees from wars elsewhere in the world' },
};

export const MAP_MODES = [
  { key: 'relations', icon: '🤝', label: 'Relations', hint: 'How each country feels about you',
    value: (v) => v.relation, color: (x) => (x === null || x === undefined ? null : relationColor(x)),
    legend: { stops: [[-100, '#d64545'], [0, '#8a8f99'], [100, '#3fb56b']], ticks: [[-100, 'Hostile'], [0, 'Neutral'], [100, 'Friendly']] } },
  { key: 'growth', icon: '📈', label: 'Growth', hint: 'Growth over the last year, for every country: recessions, crises and booms',
    value: (v) => v.growth, color: scale(GROWTH), legend: { stops: GROWTH, ticks: [[-4, '−4%'], [0, '0'], [3, '3%'], [6, '6%+']] } },
  { key: 'inflation', icon: '🔥', label: 'Inflation', hint: 'Yearly price rises',
    value: (v) => v.inflation, color: scale(INFL), legend: { stops: INFL, ticks: [[0, '0'], [5, '5%'], [12, '12%'], [40, '40%+']] } },
  { key: 'unemployment', icon: '👷', label: 'Jobs', hint: 'Unemployment rate',
    value: (v) => v.unemployment, color: scale(UNEMP), legend: { stops: UNEMP, ticks: [[2, '2%'], [9, '9%'], [15, '15%'], [25, '25%+']] } },
  { key: 'debt', icon: '🏦', label: 'Debt', hint: 'Government debt, % of GDP',
    value: (v) => v.debtPct, color: scale(DEBT), legend: { stops: DEBT, ticks: [[20, '20%'], [100, '100%'], [150, '150%'], [230, '230%+']] } },
  { key: 'rating', icon: '💳', label: 'Rating', hint: 'Credit rating: yours from the agencies, others estimated',
    value: (v) => v.rating, color: (x) => (Number.isFinite(x) ? RATING_COLORS[x] : null),
    legend: { swatches: RATINGS.map((r, i) => [r, RATING_COLORS[i]]) } },
  { key: 'wealth', icon: '💰', label: 'Wealth', hint: 'GDP per person',
    value: (v) => Math.log10(Math.max(1, v.wealth)), color: scale(WEALTH), legend: { stops: WEALTH, ticks: [[3, '$1k'], [4, '$10k'], [4.48, '$30k'], [4.9, '$80k']] } },
  { key: 'trade', icon: '🚢', label: 'Trade', hint: 'Share of your trade with each country',
    value: (v) => v.trade, color: (x) => (x === null ? null : scale(TRADE)(x)), legend: { stops: TRADE, ticks: [[0, '0'], [0.04, '4%'], [0.15, '15%+']] } },
  { key: 'kin', icon: '🫂', label: 'Kin', hint: 'Where your own people live abroad, as a share of each country',
    value: (v) => v.kin, color: (x) => (x === null || x === undefined ? null : scale(KIN)(x)), legend: { stops: KIN, ticks: [[0, 'none'], [0.1, '10%'], [0.25, '25%+']] } },
  { key: 'claims', icon: '📜', label: 'Claims', hint: 'Land you claim, and countries that claim yours',
    value: (v) => v.claim, color: (x) => (x === null || x === undefined ? null : CLAIM_COLORS[x] ?? CLAIM_COLORS[0]),
    legend: { swatches: [['None', CLAIM_COLORS[0]], ['May claim yours', CLAIM_COLORS[0.5]], ['You claim theirs', CLAIM_COLORS[1]], ['Claims yours', CLAIM_COLORS[2]], ['Both', CLAIM_COLORS[3]]] } },
  { key: 'migration', icon: '🧳', label: 'Migration', hint: 'Who comes and goes, a year: arrows show the flows; countries are shaded by how many more come from there than go to there',
    value: (v) => v.mig, color: (x) => (x === null || x === undefined ? null : scale(MIG)(x)),
    legend: { stops: MIG, ticks: [[-3, '100k out'], [0, '0'], [3, '100k in']], arrows: true } },
];
export const MAP_MODE = Object.fromEntries(MAP_MODES.map((m) => [m.key, m]));

/** Legend HTML for a mode. */
export function legendHtml(mode) {
  const m = MAP_MODE[mode];
  if (!m) return '';
  const l = m.legend;
  let bar;
  if (l.swatches) bar = `<span class="ml-sw">${l.swatches.map(([t, c], i) => `<b style="background:${c}${i >= 6 ? ';color:#fff' : ''}">${t}</b>`).join('')}</span>`;
  else {
    const lo = l.stops[0][0];
    const hi = l.stops[l.stops.length - 1][0];
    const at = (v) => (((v - lo) / (hi - lo)) * 100).toFixed(0);
    const css = `linear-gradient(to right, ${l.stops.map(([v, c]) => `${c} ${at(v)}%`).join(', ')})`;
    bar = `<span class="ml-bar"><i style="background:${css}"></i><span class="ml-ticks">${l.ticks.map(([v, t]) => `<span style="left:${at(v)}%">${t}</span>`).join('')}</span></span>`;
  }
  const arrows = l.arrows ? `<span class="ml-arrows">${Object.entries(MIG_KINDS).map(([, k]) => `<b title="${k.hint}"><i style="background:${k.color};color:${k.color}"></i>${k.label}</b>`).join('')}</span>` : '';
  return `<span class="ml-title" title="${m.hint}">${m.icon} ${m.label}</span>${bar}<b class="you">You</b>${arrows}`;
}
