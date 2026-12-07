// The world of January 1990: which countries exist, what they're called, and their figures.
//
// The map and data are those of 2026, so 1990 is made from them:
// - Unions: the Soviet Union, Yugoslavia and Czechoslovakia (and Ethiopia with Eritrea, Sudan with South
//   Sudan, Indonesia with East Timor) are one country each, played under the ISO code of the part that
//   carries on (RUS, SRB, CZE...). Their other parts are "absorbed": hidden from the world until they break
//   away (history1990.js), when they come back with their own 1990 figures.
// - Divided countries: East Germany (DDR) and South Yemen (YMD) are new countries cut from Germany and
//   Yemen; West Germany and North Yemen keep the 2026 codes.
// The live state (who is still absorbed, names, divided countries still standing) belongs to the game
// (game.w90) and is applied to the shared tables by applyWorld(): country figures (stats objects, in
// place), geography (neighbours and centres) and the country list (diplomacy.js listens).
import STATS from '../data/countryStats.json' with { type: 'json' };
import GEO from '../data/geo.json' with { type: 'json' };
import S1990 from '../data/stats1990.json' with { type: 'json' };
import { onEra, ERA } from './era.js';

export { S1990 };
/** Union → its other parts (from the data). */
export const UNIONS = Object.fromEntries(Object.entries(S1990).filter(([, s]) => s.members).map(([iso, s]) => [iso, s.members]));
/** New countries cut from a 2026 one. */
export const DIVIDED = {
  DDR: { from: 'DEU', centre: [12.4, 52.3], neighbours: ['DEU', 'POL', 'CZE'] },
  YMD: { from: 'YEM', centre: [48.3, 15.2], neighbours: ['YEM', 'SAU', 'OMN'] },
};
/** Names in January 1990 that differ from today's. */
export const NAMES_1990 = {
  RUS: 'Soviet Union', SRB: 'Yugoslavia', CZE: 'Czechoslovakia', DEU: 'West Germany', YEM: 'North Yemen',
  DDR: 'East Germany', YMD: 'South Yemen', COD: 'Zaire', SWZ: 'Swaziland', MKD: 'Macedonia', TLS: 'East Timor',
};

/** A fresh 1990 world state (game.w90). */
export function startState() {
  const absorbed = {};
  for (const [core, ms] of Object.entries(UNIONS)) for (const m of ms) absorbed[m] = core;
  return { absorbed, names: { ...NAMES_1990 }, divided: Object.keys(DIVIDED), events: {} };
}

// ---- Applying a state to the shared tables ----
const GEO0 = JSON.parse(JSON.stringify(GEO)); // pristine 2026 geography
const statsByIso = {};
for (const s of Object.values(STATS)) if (s.iso3 && !statsByIso[s.iso3]) statsByIso[s.iso3] = s;
const STATS0 = new Map(); // stats object → its 2026 fields
const FIELDS = ['population', 'gdp', 'laborForce', 'inflation', 'unemployment', 'debtPct', 'taxRevenuePct', 'gini', 'estimated'];
let current = null; // the applied state (null: 2026)
const listeners = [];
/** Run fn(state) whenever the applied world changes (state is null for 2026). */
export function onWorldChange(fn) { listeners.push(fn); }
/** The state in force (null in a 2026 world). */
export const worldState = () => current;
/** Who a 2026 country belongs to right now (itself unless absorbed into a union). */
export const ownerOf = (iso) => current?.absorbed[iso] ?? iso;
/** Is this 2026 country part of another right now? */
export const isAbsorbed = (iso) => !!current?.absorbed[iso];
/** Today's name for a country, if the 1990 world names it differently. */
export const eraName = (iso) => current?.names[iso] ?? null;
/** Figures for a country cut from another (East Germany, South Yemen). */
export const dividedStats = (iso) => DIVIDED[iso] ? S1990[iso] : null;

function setStats(on) {
  for (const [iso, s] of Object.entries(statsByIso)) {
    const v = S1990[iso];
    if (on && v) {
      if (!STATS0.has(s)) STATS0.set(s, Object.fromEntries(FIELDS.map((f) => [f, s[f]])));
      for (const f of FIELDS) if (v[f] !== undefined) s[f] = v[f];
    } else if (!on && STATS0.has(s)) {
      Object.assign(s, STATS0.get(s));
    }
  }
  if (!on) STATS0.clear();
}

function setGeo(state) {
  for (const k of Object.keys(GEO)) delete GEO[k];
  for (const [k, v] of Object.entries(GEO0)) GEO[k] = { ...v, n: [...v.n] };
  if (!state) return;
  const own = (iso) => state.absorbed[iso] ?? iso;
  // Unions: the core takes its parts' neighbours; everyone else's neighbours are mapped to their owner.
  for (const [m, core] of Object.entries(state.absorbed)) {
    GEO[core].n.push(...(GEO0[m]?.n || []));
    GEO[core].o = [...(GEO[core].o || []), ...(GEO0[m]?.o || [])];
    delete GEO[m];
  }
  for (const [iso, g] of Object.entries(GEO)) g.n = [...new Set(g.n.map(own))].filter((x) => x !== iso && GEO[x]);
  // Divided countries: West Germany doesn't border Poland; Poland borders East Germany instead.
  for (const iso of state.divided) {
    const d = DIVIDED[iso];
    GEO[iso] = { c: d.centre, n: d.neighbours.map(own), o: [] };
    for (const nb of d.neighbours) {
      const g = GEO[own(nb)];
      if (g && !g.n.includes(iso)) g.n.push(iso);
    }
  }
  if (state.divided.includes('DDR')) {
    GEO.DEU.n = GEO.DEU.n.filter((x) => x !== 'POL');
    GEO.POL.n = GEO.POL.n.filter((x) => x !== 'DEU');
  }
  if (state.divided.includes('YMD')) {
    GEO.YEM.n = GEO.YEM.n.filter((x) => x !== 'OMN');
    GEO.OMN.n = GEO.OMN.n.filter((x) => x !== 'YEM');
  }
}

/** Apply a 1990 world state (or null for 2026) to the shared tables. */
export function applyWorld(state) {
  current = state;
  setGeo(state);
  for (const fn of listeners) fn(state);
}

onEra((era) => {
  setStats(era === '1990');
  applyWorld(era === '1990' ? startState() : null);
});
void ERA;
