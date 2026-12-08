// Saving and loading a game. The whole game is an object graph (with class instances, shared
// references, Maps and Sets), so it is written as a table of nodes that point at each other by number.
import { setEra } from './era.js';
import { applyWorld } from './world1990.js';
import { rand, makeStream, useStream } from './rng.js';
import { Game } from './game.js';
import { Economy } from '../economy.js';
import { Bank } from './bank.js';
import { World, Currency } from './currency.js';
import { Diplomacy, registerCountry } from './diplomacy.js';
import { Military, War, bumpGeneralIds } from './military.js';
import { Sectors, startingSectors } from './sectors.js';
import { Society } from './society.js';
import { setPartySystem, POLICIES, PARTIES, PUBLIC_PARTY, partyIdeals, startingLaws, fromModel, clampPolicy, policyScale } from './policies.js';
import { makeNameGenerator } from './names.js';
import { BLOCS } from './worldData.js';
import { startingLeader } from './leaders.js';
import { bumpLegislatorIds } from './legislature.js';
import { bumpAideIds } from './staff.js';
import { bumpSpyIds } from './intel.js';
import { peopleLaws } from './peoplesData.js';
import { justiceLaws } from './justice.js';
import { regimeOf } from './regimes.js';
import { familyLaws } from './births.js';
import { modernLaws } from './situations.js';

export const SAVE_VERSION = 5;
const CLASSES = { Game, Economy, Bank, World, Currency, Diplomacy, Military, War, Sectors, Society };
const NAME_OF = new Map(Object.entries(CLASSES).map(([k, c]) => [c.prototype, k]));
const SKIP = new Set(['nameGen']); // rebuilt on load

/** Prompts that carry live callbacks (event choices) cannot be saved: they must be answered first. */
export function hasOpenDecision(game) {
  return game.prompts.some((p) => p.choices?.some((c) => typeof c.run === 'function') || Object.values(p).some((v) => typeof v === 'function'));
}

function encode(root) {
  const ids = new Map();
  const nodes = [];
  const ref = (v) => {
    if (v === undefined) return { u: 1 };
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : { n: String(v) };
    if (typeof v === 'function') return { u: 1 };
    if (typeof v !== 'object') return { u: 1 };
    if (ids.has(v)) return { r: ids.get(v) };
    const id = nodes.length;
    ids.set(v, id);
    nodes.push(null);
    let node;
    if (Array.isArray(v)) node = { a: v.map(ref) };
    else if (v instanceof Map) node = { m: [...v].map(([k, x]) => [ref(k), ref(x)]) };
    else if (v instanceof Set) node = { s: [...v].map(ref) };
    else if (v instanceof Date) node = { d: v.getTime() };
    else {
      const proto = Object.getPrototypeOf(v);
      const cls = NAME_OF.get(proto);
      if (!cls && proto !== Object.prototype && proto !== null) throw new Error(`Cannot save a ${proto?.constructor?.name}`);
      const o = {};
      for (const k of Object.keys(v)) {
        if (SKIP.has(k)) continue;
        const x = v[k];
        if (typeof x === 'function') continue;
        o[k] = ref(x);
      }
      node = cls ? { c: cls, o } : { o };
    }
    nodes[id] = node;
    return { r: id };
  };
  ref(root);
  return nodes;
}

function decode(nodes) {
  const out = new Array(nodes.length);
  // Make every node first, so shared and circular references can be filled in afterwards.
  nodes.forEach((n, i) => {
    if (n.a) out[i] = [];
    else if (n.m) out[i] = new Map();
    else if (n.s) out[i] = new Set();
    else if ('d' in n) out[i] = new Date(n.d);
    else out[i] = n.c ? Object.create(CLASSES[n.c].prototype) : {};
  });
  const val = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if ('r' in v) return out[v.r];
    if ('n' in v) return Number(v.n);
    return undefined;
  };
  nodes.forEach((n, i) => {
    const t = out[i];
    if (n.a) for (const x of n.a) t.push(val(x));
    else if (n.m) for (const [k, x] of n.m) t.set(val(k), val(x));
    else if (n.s) for (const x of n.s) t.add(val(x));
    else if (n.o) for (const [k, x] of Object.entries(n.o)) t[k] = val(x);
  });
  return out[0];
}

/** The game as a JSON string. Throws if a decision with live choices is still open. */
export function serialize(game, meta = {}) {
  if (hasOpenDecision(game)) throw new Error('Answer the open decision first.');
  // The country you play holds its map shape too: keep only what the game needs.
  const country = game.country;
  game.country = { name: country.name, stats: country.stats };
  try { return JSON.stringify({ v: SAVE_VERSION, meta, nodes: encode(game) }); } finally { game.country = country; }
}

/**
 * Version 1 saves kept older policies on the economy's internal scale and lacked the newer policies.
 * Convert every stored policy set to the new units and fill in the missing laws and ideals.
 */
function migrateV1(game) {
  const e = game.economy;
  const keyed = POLICIES.filter((p) => p.model || p.pts).map((p) => p.key);
  const conv = (obj) => { if (obj) for (const k of keyed) if (obj[k] !== undefined) obj[k] = clampPolicy(k, fromModel(k, obj[k])); };
  const seen = new Set();
  const once = (obj) => { if (obj && !seen.has(obj)) { seen.add(obj); conv(obj); } };
  once(e.policy); once(e.start.policy); once(e.start.rates); once(game.start);
  const laws = startingLaws(e.start.gdp / Math.max(1, e.start.population));
  for (const obj of new Set([e.policy, e.start.policy, e.start.rates, game.start].filter(Boolean))) {
    for (const p of POLICIES) if (obj[p.key] === undefined) obj[p.key] = clampPolicy(p.key, laws[p.key] ?? 0);
  }
  // Ideals are rebuilt from the converted laws; members keep their own lean on policies they already had.
  e.publicIdeals = partyIdeals(PUBLIC_PARTY, e.start.policy);
  game.partyIdeals = Object.fromEntries(PARTIES.map((p) => [p.id, partyIdeals(p, game.start)]));
  for (const m of game.members || []) {
    once(m.ideals);
    const base = game.partyIdeals[m.party] || {};
    for (const p of POLICIES) {
      if (m.ideals[p.key] === undefined) m.ideals[p.key] = clampPolicy(p.key, (base[p.key] ?? 0) + (rand() - 0.5) * 0.8 * policyScale(p.key, game.start));
    }
    if (m.promise && keyed.includes(m.promise.key)) m.promise.from = clampPolicy(m.promise.key, fromModel(m.promise.key, m.promise.from));
  }
  if (game.bill) once(game.bill.changes);
  for (const pr of game.prompts || []) if (pr.changes) once(pr.changes);
  e.crime ??= 100;
  e.policyStocks ??= { rd: 0, edu: 0, green: 0 };
  e.hoursFx ??= 1;
}

/** Version 2 → 3: fill in what the newer economy keeps (each system adds its defaults here). */
function migrateV2(game) {
  fillDefaults(game);
}
/** New fields every older save needs. Kept in one place so each addition has a default. */
export function fillDefaults(game) {
  const e = game.economy;
  // Version 4: the timeline (chart markers) and law forecasts. Wars already going on aren't news.
  game.timeline ??= [];
  game.forecasts ??= [];
  game.seenWarIds ??= (game.wars || []).map((w) => w.id);
  // Policies added since the save was made: start them at the country's usual level everywhere.
  const missing = POLICIES.filter((p) => e.policy[p.key] === undefined || e.start.policy[p.key] === undefined);
  if (missing.length) {
    const perHead = e.start.gdp / Math.max(1, e.start.population);
    const iso = game.country.stats.iso3;
    const laws = { ...startingLaws(perHead), ...peopleLaws(iso, perHead), ...justiceLaws(iso, regimeOf(iso)?.type), ...familyLaws(iso), ...modernLaws(iso, perHead), ...(regimeOf(iso)?.laws || {}) };
    for (const obj of new Set([e.policy, e.start.policy, e.start.rates, game.start].filter(Boolean))) {
      for (const p of missing) if (obj[p.key] === undefined) obj[p.key] = clampPolicy(p.key, laws[p.key] ?? 0);
    }
    e.publicIdeals = partyIdeals(PUBLIC_PARTY, e.start.policy);
    game.partyIdeals = Object.fromEntries(PARTIES.map((p) => [p.id, partyIdeals(p, game.start)]));
    for (const m of game.members || []) {
      const base = game.partyIdeals[m.party] || {};
      for (const p of missing) if (m.ideals[p.key] === undefined) m.ideals[p.key] = clampPolicy(p.key, base[p.key] ?? 0);
    }
  }
  // Since version 5 (no bump needed): IMF programme, last default (rating cap), favours legislators owe.
  // (Newer economy fields are filled in Economy.fillDefaults; Society.expect is created on its first step.)
  game.imfUntil ??= -1;
  game.unrest ??= 0; // dictatorships: how close the streets are to rising
  game.unrestWarned ??= false;
  if (game.ctrl === undefined) game.initControl(); // dictatorships: the tools of control (secret police, cult, camps)
  else if (game.ctrl && game.ctrl.food === undefined) { game.initRegimeEcon(); game.applyControl(); } // and their economy
  game.transition ??= null; // how a dictatorship ends: succession, reform, and the world's dictatorships
  game.freed ??= false;
  if (game.ruler === undefined) game.initSuccession();
  game.initWorldRegimes();
  if (game.peoples === undefined) game.initPeoples(); // peoples: minorities, immigrants and integration
  else if (game.peoples && !game.peoples.undoc) game.initMigrationLate(); // peoples phase 2: migration routes, undocumented, crises
  if (game.military) game.initDefence(); // small-country defence: reserves, stay-behind, legion, peacekeeping
  if (game.kin === undefined) game.initKin(); // peoples phase 4: kin abroad and claims
  // Peoples phase 3: land held from before has no people yet; give it its people as they are today.
  for (const o of game.occupied || []) {
    const n = o.nation || game.diplomacy.nations[o.iso];
    if (game.peoples && !o.groups && !o.lost && n?.stats) { game.peopleOccupy(o, n); for (const id of o.groups || []) { const x = game.peopleGroup(id); x.griev = x.start = Math.min(95, x.griev * 0.6 + 40 * o.unrest); } }
  }
  if (game.defaultedAt === undefined) game.defaultedAt = e.defaulted ? game.month : null;
  for (const m of game.members || []) m.credit ??= 0;
  e.fillDefaults?.();
  game.world.fillDefaults?.();
  game.bank.fillDefaults?.();
  e.world ??= game.world;
  if (e.sectors.miningRents === undefined) {
    const s = startingSectors(game.country.stats);
    e.sectors.oilRents = s.oilRents;
    e.sectors.miningRents = s.miningRents;
  }
}

/** Rebuild a game from serialize()'s output, restoring the module state it depends on. */
export function deserialize(text) {
  const data = JSON.parse(text);
  if (!(data.v >= 1 && data.v <= SAVE_VERSION)) throw new Error('This save is from an incompatible version of the game.');
  const game = decode(data.nodes);
  if (!(game instanceof Game)) throw new Error('Not a saved game.');
  setEra(game.era || '2026'); // before anything reads the country tables
  if (game.era === '1990' && game.w90) applyWorld(game.w90);
  setPartySystem(game.country.stats.iso3, { free: !!game.freed });
  // Saves before version 3 had no seeded stream: start one.
  if (!game.rng) game.rng = makeStream();
  useStream(game.rng);
  if (data.v === 1) migrateV1(game);
  // Before version 5 leaders had made-up names: the original ones become the parodies of real leaders
  // (governments you installed and countries born during play keep theirs).
  if (data.v < 5) for (const n of Object.values(game.diplomacy.nations)) if (n.leader && !n.puppet && !n.born && startingLeader(n.iso)) n.leader = null;
  migrateV2(game); // every load: fills whatever newer systems the save lacks (does nothing to a complete save)
  game.namesUsed ??= new Set();
  game.nameGen = makeNameGenerator(game.country.stats, game.namesUsed);
  if (game.military) { game.military.namesUsed ??= new Set(); game.military.nameGen = makeNameGenerator(game.country.stats, game.military.namesUsed); }
  // Bloc rules hold functions: take them from the bloc tables again.
  for (const b of game.diplomacy.blocs || []) { const src = BLOCS.find((x) => x.id === b.id); if (src) b.joining = src.joining; }
  // Countries born during play live in the shared country table.
  for (const c of game.mapChanges || []) if (c.type === 'split' && c.newIso) registerCountry(c.newIso, c.name, {});
  for (const n of Object.values(game.diplomacy.nations)) if (n.born) registerCountry(n.iso, n.name, n.stats);
  // Keep id counters ahead of every id already in use.
  let maxId = 0;
  const seen = new Set();
  const walk = (v) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v instanceof Map) { v.forEach(walk); return; }
    if (v instanceof Set || v instanceof Date) return;
    if (typeof v.id === 'number' && v.id > maxId) maxId = v.id;
    for (const k of Object.keys(v)) walk(v[k]);
  };
  walk(game);
  for (const bump of [bumpGeneralIds, bumpLegislatorIds, bumpAideIds, bumpSpyIds]) bump(maxId + 1);
  return { game, meta: data.meta || {} };
}
