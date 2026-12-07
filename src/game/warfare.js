// The game's side of war: your commands and generals, campaigns you start, wars started against
// you or between other countries, and what winning or losing means. Mixed into Game.
import { rand } from './rng.js';
import { ERA } from './era.js';
import {
  Military, War, WAR_GOALS, COMMIT_LEVELS, COMMANDS, NUCLEAR, fightMonth, estimate, nationForces, makeGeneral,
  projection, reach, traitMul, airEdge, LANDLOCKED, REAL_BASES, BASE_UPKEEP, hasTrait, gstat, quality, DRAFT, DOCTRINES, SELLERS, ARMS_PACKAGES, PROTECTORS, DEFAULT_SPLIT,
} from './military.js';
import { BLOCS } from './worldData.js';
import { compassFrom, sideName, sideSteps, SIDES } from './regions.js';
import { markOther } from './timeline.js';

/** How much land a territory war aims for: share of the country, and how much harder it is to take. */
export const TERRITORY_SIZES = [
  { key: 'border', label: 'A border strip', f: 0.06, diff: 0.85 },
  { key: 'province', label: 'A province', f: 0.12, diff: 1 },
  { key: 'large', label: 'A large region', f: 0.22, diff: 1.3 },
];
import { makeNameGenerator } from './names.js';
import { partyBase } from './policies.js';
import { tally, SEATS } from './legislature.js';
import { POP, DEFENCE } from './econConfig.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

export const MIL_COSTS = { ask: 8, baseAbroad: 15, leaveBase: 5, appoint: 5, dismiss: 10, war: 20, strike: 15, peace: 5, arms: 10, escalate: 10, draft: 15, split: 5, doctrine: 10, industry: 10, buy: 10, base: 20, closeBase: 10 };

/** Defence blocs a foreign country belongs to (Realism only). */
function defenceBlocsOf(d, iso) {
  return d.mode === 'realism' ? BLOCS.filter((b) => b.benefits.defence && b.members.includes(iso)) : [];
}

export const WarMethods = {
  initMilitary() {
    const d = this.diplomacy;
    this.military = new Military(this.country.stats, this.economy);
    for (const n of Object.values(d.nations)) n.forces = nationForces(n);
    // Bases you already have abroad (Realism): part of today's defence budget, so no extra upkeep.
    this.aiBases = {};
    if (d.mode === 'realism') for (const [iso, hosts] of Object.entries(REAL_BASES)) if (iso !== this.country.stats.iso3 && d.nations[iso]) this.aiBases[iso] = hosts.filter((h) => h !== this.country.stats.iso3 && d.nations[h]);
    if (d.mode === 'realism') this.military.abroad = (REAL_BASES[this.country.stats.iso3] || []).filter((h) => d.nations[h]).map((iso) => ({ iso, ready: -1, paid: false }));
    this.wars = [];
    this.warSeq = 1;
    this.mapChanges = []; // { type: 'territory' | 'annex', iso, by, f }
    this.annexed = {}; // iso -> who took it
    this.tension = {}; // iso -> month their troops started massing on your border
    this.worldWarCalm = 12;
    if (d.mode === 'realism') this.seedWars();
  },

  /** Wars already going on in January 2026 (none between countries in January 1990). */
  seedWars() {
    if (ERA !== '2026') return;
    const me = this.country.stats.iso3;
    const side = (iso) => (iso === me ? 'player' : iso);
    if (!this.nationOrMe('RUS') || !this.nationOrMe('UKR')) return;
    const w = this.newWar({ attacker: side('RUS'), defender: side('UKR'), goal: 'territory', commit: 'major', label: 'Russia–Ukraine war' });
    w.started = 'Feb 2022';
    w.months = 47; // four years in: both economies have adapted to war
    // Western arms keep Ukraine in the fight.
    w.aid.defender = 270;
    if (w.playerSide) {
      const foe = w.attacker === 'player' ? 'UKR' : 'RUS';
      this.prompts.push({ type: 'info', urgent: true, title: 'Your country is at war', text: `The war between Russia and Ukraine, which began in February 2022, is still going on. See the Military tab: your generals are in command, and you can seek peace at any time.${foe === 'UKR' ? '' : ' Western countries are sending arms.'}` });
    }
  },
  nationOrMe(iso) { return iso === this.country.stats.iso3 ? 'me' : this.diplomacy.nations[iso]; },

  newWar(spec) {
    const w = new War({ id: this.warSeq++, month: this.month, ...spec });
    w.amphibious = this.isAmphibious(w.attacker, w.defender, w.goal);
    // Where it is launched from (for the record and the globe).
    const st = w.attacker === 'player' ? (this.diplomacy.nations[w.defender] ? this.staging(w.defender) : null) : this.aiStaging(w.attacker, w.defender);
    if (st && st.key !== 'home') w.launch = { c: st.c, name: st.outpost || this.diplomacy.nations[st.from]?.name || '' };
    for (const s of ['attacker', 'defender']) {
      const iso = w[s];
      if (iso !== 'player') {
        const n = this.diplomacy.nations[iso];
        const g = makeGeneral(n.stats, makeNameGenerator(n.stats));
        if (s === 'attacker') w.foeGeneral = g; else w.defGeneral = g;
      }
    }
    if (w.defender === 'player' && !w.commander) w.commander = (this.military.commands.army || this.military.commands.chief)?.id ?? null;
    this.wars.push(w);
    return w;
  },
  /** A ground war against a country you don't border, across the sea. */
  isAmphibious(attacker, defender, goal) {
    if (!['territory', 'regime', 'annex'].includes(goal)) return false;
    const me = this.country.stats.iso3;
    const a = attacker === 'player' ? me : attacker;
    const b = defender === 'player' ? me : defender;
    if (attacker === 'player' && this.diplomacy.nations[b] && this.staging(b).overland) return false; // marching in from a base next door
    if (attacker !== 'player' && this.aiStaging(attacker, defender).overland) return false;
    return !this.diplomacy.neighbours(a, b) && !LANDLOCKED.includes(b) && !LANDLOCKED.includes(a);
  },
  get activeWars() { return this.wars.filter((w) => !w.over); },
  warName(w) {
    if (w.label) return w.label;
    const name = (s) => (s === 'player' ? this.country.name : this.diplomacy.nations[s]?.name ?? s);
    return `${name(w.attacker)}–${name(w.defender)} war`;
  },
  sideName(s) { return s === 'player' ? this.country.name : this.diplomacy.nations[s]?.name ?? s; },

  // ---------- Forces ----------
  /** Fighting strength of one side, as fightMonth wants it. */
  sideForces(w, s) {
    const iso = w[s];
    const mil = this.military;
    if (iso === 'player') {
      const general = mil.general(w.commander) || mil.commands.chief;
      const called = this.reservistsIn?.(w) || 0; // reservists, once called up (defence.js)
      return { power: mil.power(this.economy, called), troops: mil.fielded + called, general, support: mil.commands, nuclear: mil.nuclear, doctrine: mil.doctrine };
    }
    const n = this.diplomacy.nations[iso];
    return { power: n.forces.power, troops: n.forces.troops, general: s === 'attacker' ? w.foeGeneral : w.defGeneral, support: null, nuclear: n.forces.nuclear };
  },
  /** How much of the attacker's strength reaches the defender. */
  projectionOf(w) {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const iso = (s) => (s === 'player' ? me : s);
    const a = iso(w.attacker);
    const b = iso(w.defender);
    const neighbor = d.neighbours(a, b);
    if (w.attacker === 'player') return d.nations[b] ? this.staging(b).proj : 1;
    return this.aiStaging(w.attacker, w.defender).proj;
  },
  canReach(iso) {
    return this.staging(iso).proj > 0.25;
  },
  /**
   * Will the host let you launch a war from your base on its soil? { ok, why }
   * Hosts refuse to be used against a country they get on with, or a defence ally; against a
   * country they merely don't mind, only a close friend of yours agrees. Client states always do.
   */
  basePermission(host, target) {
    const d = this.diplomacy;
    const h = d.nations[host];
    const t = d.nations[target];
    if (!h) return { ok: false, why: 'Gone' };
    if (host === target) return { ok: false, why: 'This is the target' };
    if (h.puppet) return { ok: true, why: 'Client state: does as you say' };
    const ties = d.between(host, target);
    if (defenceBlocsOf(d, host).some((b) => b.members.includes(target))) return { ok: false, why: `Refuses: a defence ally of ${t?.name ?? target}` };
    if (t?.puppet && h.relation < 50) return { ok: false, why: 'Refuses' };
    if (ties > 10) return { ok: false, why: `Refuses: on good terms with ${t?.name ?? target} (${Math.round(ties)})` };
    if (h.relation < 20) return { ok: false, why: `Refuses: not friendly enough with you (${Math.round(h.relation)})` };
    if (ties > -30 && h.relation < 50) return { ok: false, why: `Refuses: no quarrel with ${t?.name ?? target}, and you aren't close enough friends (needs 50+)` };
    return { ok: true, why: ties <= -30 ? `Agrees: hostile to ${t?.name ?? target}` : 'Agrees: a close friend of yours' };
  },
  /**
   * Every possible launch point against a country: home and each of your bases, nearest first.
   * proj: share of your force that arrives. overland: next door (no landing from the sea).
   */
  stagingOptions(iso) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    const r = this.military.reach();
    const out = [{ from: null, km: n.distance, proj: projection(n.distance, n.neighbor, r), overland: n.neighbor, ok: true, why: n.neighbor ? 'You share a border' : '' }];
    // Your own land overseas: no host to ask. Small islands can't stage a whole army, though.
    const me = this.country.stats.iso3;
    for (const o of d.outposts(me)) {
      if (o.iso === iso) continue;
      if (o.iso && this.annexed?.[o.iso]) continue;
      const near = o.n.includes(iso);
      const km = d.distanceFrom(o.c, iso);
      const proj = near ? 0.9 : Math.min(0.8, 0.95 * projection(km, false, r));
      out.push({ from: null, outpost: o.name, c: o.c, km, proj, overland: near, ok: true, why: `Your ${o.kind === 'territory' ? 'territory' : 'own land'}: no permission needed${!near && proj >= 0.8 ? ' (too small to stage a whole army: 80% at most)' : ''}` });
    }
    for (const b of this.military.abroad) {
      if (b.iso === iso) continue;
      const near = d.neighbours(b.iso, iso);
      const km = d.distanceBetween(b.iso, iso);
      // Supplies still come from home, so a base is never quite as good as a shared border.
      const proj = near ? 0.9 : 0.95 * projection(km, false, r);
      const perm = this.basePermission(b.iso, iso);
      const ready = b.ready <= this.month;
      out.push({ from: b.iso, c: d.centre(b.iso), km, proj, overland: near, ok: perm.ok && ready, why: !ready ? `Not ready until ${b.ready - this.month} more month${b.ready - this.month === 1 ? '' : 's'}` : perm.why });
    }
    for (const o of out) o.key = o.outpost ? `o:${o.outpost}` : o.from || 'home';
    return out.sort((a, b) => a.km - b.km);
  },
  /**
   * Launch points for a foreign country's war: its home, its overseas land and its bases abroad
   * (Realism: the real ones), with the same host rules as yours. target may be 'player'.
   */
  aiStaging(att, target) {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const tIso = target === 'player' ? me : target;
    const A = d.nations[att];
    if (!A) return { proj: 0.5, overland: false, key: 'home' };
    const r = A.forces.reach;
    const near0 = d.neighbours(att, tIso);
    let best = { proj: projection(d.distanceBetween(att, tIso), near0, r), overland: near0, key: 'home', c: null };
    if (near0) return best;
    const consider = (o) => { if (o.proj > best.proj) best = o; };
    for (const o of d.outposts(att)) {
      if (o.iso === tIso || (o.iso && this.annexed?.[o.iso])) continue;
      const near = o.n.includes(tIso);
      const km = d.distanceFrom(o.c, tIso);
      consider({ proj: near ? 0.9 : Math.min(0.8, 0.95 * projection(km, false, r)), overland: near, key: `o:${o.name}`, outpost: o.name, c: o.c });
    }
    for (const host of this.aiBases?.[att] || []) {
      if (host === tIso || !d.nations[host] || !this.aiHostAgrees(host, att, target)) continue;
      const near = d.neighbours(host, tIso);
      const km = d.distanceBetween(host, tIso);
      consider({ proj: near ? 0.9 : 0.95 * projection(km, false, r), overland: near, key: host, from: host, c: d.centre(host) });
    }
    return best;
  },
  /** Will this host let a foreign country attack the target from its soil? */
  aiHostAgrees(host, att, target) {
    const d = this.diplomacy;
    const h = d.nations[host];
    if (h.puppet) return false; // your client states don't serve other powers' wars
    const tIso = target === 'player' ? this.country.stats.iso3 : target;
    if (defenceBlocsOf(d, host).some((b) => b.members.includes(tIso))) return false;
    const withTarget = target === 'player' ? h.relation : d.between(host, tIso);
    const withAtt = d.between(host, att);
    if (withTarget > 10 || withAtt < 20) return false;
    return withTarget <= -30 || withAtt >= 50;
  },
  /** Where a campaign against this country would be launched from: the best usable option. */
  staging(iso) {
    const opts = this.stagingOptions(iso);
    return opts.filter((o) => o.ok).reduce((a, b) => (b.proj > a.proj ? b : a));
  },
  /** Can you go to war with this country for this goal? { ok, why } */
  warGoalCheck(iso, goal) {
    const n = this.diplomacy.nations[iso];
    const e = this.economy;
    if (!n || n.territory) return { ok: false, why: 'Not an independent country.' };
    if (this.activeWars.some((w) => [w.attacker, w.defender].includes(iso) && w.playerSide)) return { ok: false, why: 'You are already at war with them.' };
    if (this.activeWars.filter((w) => w.attacker === 'player').length >= 2) return { ok: false, why: 'You are already running two campaigns.' };
    if (!this.canReach(iso)) return { ok: false, why: 'Too far away for your forces to reach.' };
    if (goal === 'territory' && !n.neighbor && !this.staging(iso).overland && (this.military.landlocked || LANDLOCKED.includes(iso))) return { ok: false, why: this.military.landlocked ? 'Without a coast, you can only take land from a neighbour.' : 'They have no coast: you can only take their land if you border them.' };
    if ((goal === 'regime' || goal === 'annex') && NUCLEAR.includes(iso)) return { ok: false, why: 'They have nuclear weapons: invading is too dangerous.' };
    if (goal === 'annex' && (n.stats.population > 0.15 * e.population || n.forces.power * 4 > this.military.power(e))) return { ok: false, why: 'Too big to annex: only countries much smaller and weaker than you.' };
    if (n.puppet && goal === 'regime') return { ok: false, why: 'Their government already answers to you.' };
    if (goal === 'liberate' && !this.occupationsBy(iso).length) return { ok: false, why: 'They hold no land seized during the game.' };
    return { ok: true };
  },
  /** Countries likely to fight on their side (defence allies). */
  likelyDefenders(iso) {
    const d = this.diplomacy;
    const mine = new Set(d.blocs.filter((b) => b.benefits?.defence).flatMap((b) => b.members));
    const out = new Map();
    for (const b of defenceBlocsOf(d, iso)) {
      for (const m of b.members) {
        const n = d.nations[m];
        if (!n || m === iso || mine.has(m) || n.puppet) continue;
        const p = clamp(0.55 - n.relation / 120, 0.05, 0.9) * (b.id === 'NATO' || b.id === 'CSTO' ? 1 : 0.6);
        if (!out.has(m) || out.get(m).p < p) out.set(m, { n, p });
      }
    }
    return [...out.values()].sort((a, b) => b.n.forces.power * b.p - a.n.forces.power * a.p);
  },
  /** The sides of a country you could take land from: each with a name and how hard it is to reach. */
  territoryOptions(iso) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    const facing = compassFrom(d.centre(iso) || [0, 0], d.home);
    return { facing, sides: SIDES.map((dir) => { const steps = sideSteps(dir, facing); return { dir, name: sideName(iso, n.name, dir), steps, difficulty: 1 + 0.12 * steps }; }) };
  },
  /** The region a territory war aims for: { dir, name, size, f (share of the country), difficulty }. */
  makeRegion(iso, region) {
    const opts = this.territoryOptions(iso);
    const claim = this.myClaimOn?.(iso);
    const side = opts.sides.find((x) => x.dir === region?.dir) || (claim?.dir && opts.sides.find((x) => x.dir === claim.dir)) || opts.sides.find((x) => x.dir === opts.facing);
    const size = TERRITORY_SIZES.find((x) => x.key === region?.size) || TERRITORY_SIZES[1];
    return { dir: side.dir, name: side.name, size: size.key, f: size.f, difficulty: side.difficulty * size.diff };
  },
  // ---------- Coalitions: asking other countries to fight with you ----------
  /** How likely a country is to join your side against `foe`. side: 'attacker' (your war) or 'defender' (you were attacked). */
  coalitionChance(iso, foe, goal, side) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    if (!n) return 0;
    let p = 0.05 + (n.relation - 20) / 100;
    if (n.treaty) p += 0.2;
    const myDefence = d.blocs.filter((b) => b.benefits?.defence && !b.weak).some((b) => b.members.includes(iso));
    if (myDefence) p += side === 'defender' ? 0.35 : 0.15;
    if (n.puppet) p += 0.4;
    const view = d.between(iso, foe); // how they get on with your enemy
    p += view < 0 ? -view / 150 : -view / 100;
    p += side === 'defender' ? 0.2 : ({ punitive: 0, trade: -0.05, territory: -0.15, regime: -0.1, liberate: 0.05, annex: -0.3 }[goal] ?? 0);
    if (NUCLEAR.includes(foe)) p -= 0.15;
    return clamp(p, 0.02, 0.95);
  },
  /** Countries you could ask to join a war against `foe`, likeliest first. */
  coalitionCandidates(foe, goal, side, w = null) {
    const d = this.diplomacy;
    const foeAllies = new Set(defenceBlocsOf(d, foe).flatMap((b) => b.members));
    const inWar = new Set(w ? [...w.allies.attacker, ...w.allies.defender].map((x) => x.iso) : []);
    return Object.values(d.nations)
      .filter((n) => !n.territory && n.forces && n.iso !== foe && !foeAllies.has(n.iso) && !inWar.has(n.iso) && (n.relation >= 20 || n.treaty || n.puppet)
        && !this.activeWars.some((x) => (x.attacker === n.iso || x.defender === n.iso) && x !== w))
      .map((n) => ({ n, p: this.coalitionChance(n.iso, foe, goal, side), asked: w?.asked?.[n.iso] }))
      .sort((a, b) => b.n.forces.power * b.p - a.n.forces.power * a.p)
      .slice(0, 12);
  },
  /** Ask a country to join one of your wars. Returns a message. */
  askToJoin(warId, iso, free = false) {
    const w = this.wars.find((x) => x.id === warId);
    const d = this.diplomacy;
    const n = d.nations[iso];
    const side = w?.playerSide;
    if (!w || w.over || !side || !n) return null;
    if (!free && this.capital < MIL_COSTS.ask) return null;
    w.asked ??= {};
    if (this.month - (w.asked[iso] ?? -99) < 6) return null;
    if (!free) this.capital -= MIL_COSTS.ask;
    w.asked[iso] = this.month;
    const foe = side === 'attacker' ? w.defender : w.attacker;
    const foeName = this.sideName(foe);
    if (rand() < this.coalitionChance(iso, foe, w.goal, side)) {
      w.allies[side].push({ iso, power: n.forces.power * 0.6 });
      d.nudge(iso, 5);
      const msg = `${n.name} joined the war on your side against ${foeName}.`;
      this.log(msg, 'good');
      markOther(this, { kind: 'diplo', icon: '🤝', title: `${n.name} joined your side against ${foeName}`, imp: 2, iso });
      return msg;
    }
    d.nudge(iso, -3);
    const msg = `${n.name} declined to join the war against ${foeName}.`;
    this.log(msg, 'bad');
    return msg;
  },
  /** The planner's forecast for a campaign. region: { dir, size } for territory wars; coalition: countries you'll ask. */
  planCampaign(iso, goal, commit, commanderId, region = null, coalition = []) {
    const check = this.warGoalCheck(iso, goal);
    const n = this.diplomacy.nations[iso];
    const stage = this.staging(iso);
    const proj = stage.proj;
    const amph = this.isAmphibious('player', iso, goal);
    const allies = this.likelyDefenders(iso);
    const exp = allies.filter((x) => x.p >= 0.5).map((x) => ({ power: x.n.forces.power }));
    const est = estimate(() => {
      const w = new War({ id: 0, attacker: 'player', defender: iso, goal, commit, month: 0, commander: commanderId });
      w.amphibious = amph;
      if (goal === 'territory') w.region = this.makeRegion(iso, region);
      w.allies.defender = exp;
      // Partners you plan to ask, weighted by how likely they are to say yes.
      w.allies.attacker = coalition.map((x) => this.diplomacy.nations[x]).filter(Boolean).map((n) => ({ power: n.forces.power * 0.6 * this.coalitionChance(n.iso, iso, goal, 'attacker') }));
      const a = { power: this.military.power(this.economy), troops: this.military.troops, general: this.military.general(commanderId), support: this.military.commands, doctrine: this.military.doctrine };
      const b = { power: n.forces.power, troops: n.forces.troops, general: null, support: null, nuclear: n.forces.nuclear };
      return { w, a, b, proj, limit: 48 };
    });
    const cost = this.monthlyWarCost({ attacker: 'player', goal, commit, commander: commanderId, amphibious: amph });
    const air = amph ? airEdge({ power: this.military.power(this.economy), support: this.military.commands, doctrine: this.military.doctrine }, { power: n.forces.power }, proj) : null;
    return { ...check, ...est, proj, stage, allies, cost, amphibious: amph, region: goal === 'territory' ? this.makeRegion(iso, region) : null, airEdge: air, vote: WAR_GOALS[goal].vote, votes: WAR_GOALS[goal].vote ? this.warVoteEstimate(iso, goal) : null };
  },
  committedTroops(w) {
    const goal = WAR_GOALS[w.goal];
    const c = COMMIT_LEVELS.find((x) => x.key === w.commit) || COMMIT_LEVELS[1];
    return w.attacker === 'player' ? this.military.troops * goal.commit * c.factor : this.military.troops * Math.min(1, 0.25 + goal.commit);
  },
  /** Your monthly cost of a war, in dollars. */
  monthlyWarCost(w) {
    const perHead = this.economy.gdp / this.economy.population;
    const g = this.military.general(w.commander);
    return this.committedTroops(w) * (2.5 * perHead / 12) * (w.attacker === 'player' ? 1 : 0.6) * traitMul(g, 'cost') * (w.amphibious ? 1.3 : 1); // ships and landing craft
  },

  // ---------- Declaring war ----------
  warLean(iso, goal) {
    const n = this.diplomacy.nations[iso];
    const hostile = n.relation < -40 ? 0.25 : n.relation < 0 ? 0.1 : -0.15;
    const g = { punitive: 0.1, trade: -0.1, territory: -0.15, regime: -0.05, liberate: 0.15, annex: -0.3 }[goal];
    // Land you claim, where your own people live: easier to sell.
    const cl = goal === 'territory' && this.myClaimOn?.(iso) ? POP.kin.warLean : {};
    return { national: 0.35 + hostile + g + (cl.national || 0), centre: 0.05 + hostile + g + (cl.centre || 0), liberty: -0.05 + hostile + g, workers: -0.25 + hostile + g, green: -0.4 + hostile + g };
  },
  warVoteEstimate(iso, goal) {
    const lean = this.warLean(iso, goal);
    return this.members.filter((m) => (lean[partyBase(m.party)] ?? 0) + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0) > 0).length;
  },
  declareWar({ iso, goal, commit = 'major', commander, region = null, coalition = [] }) {
    const check = this.warGoalCheck(iso, goal);
    const cost = WAR_GOALS[goal].vote ? MIL_COSTS.war : MIL_COSTS.strike;
    if (!check.ok || this.capital < cost) return null;
    const n = this.diplomacy.nations[iso];
    this.capital -= cost;
    if (WAR_GOALS[goal].vote) {
      const lean = this.warLean(iso, goal);
      const result = tally(this.members, (m) => (lean[partyBase(m.party)] ?? 0) + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0) + (rand() - 0.5) * 0.4);
      const passed = result.yes > SEATS / 2;
      this.prompts.push({ type: 'vote', title: passed ? 'War authorised' : 'War not authorised', passed, result, lines: [`${WAR_GOALS[goal].label}: ${n.name}`], needed: 51 });
      if (!passed) { this.log(`The legislature refused to authorise war against ${n.name}.`, 'bad'); return `The legislature voted ${result.yes}–${result.no} against the war.`; }
    }
    if (this.military.abroad.some((b) => b.iso === iso)) {
      this.military.abroad = this.military.abroad.filter((b) => b.iso !== iso);
      this.updateBaseUpkeep();
      this.log(`Your base in ${n.name} was overrun and its troops withdrawn.`, 'bad');
    }
    const w = this.newWar({ attacker: 'player', defender: iso, goal, commit, commander });
    if (goal === 'territory') w.region = this.makeRegion(iso, region);
    w.rally = n.relation < -40 ? 6 : n.relation < 0 ? 3 : -2;
    // Your coalition: each partner you asked decides now (⚡ per ask).
    let joined = 0;
    for (const x of coalition.slice(0, 6)) {
      const before = w.allies.attacker.length;
      this.askToJoin(w.id, x);
      if (w.allies.attacker.length > before) joined++;
    }
    // A broad coalition makes the war look less like aggression.
    const claimed = goal === 'territory' && this.myClaimOn?.(iso) && this.myClaimOn(iso).dir === w.region?.dir ? POP.kin.outrage : 1;
    this.worldReaction(iso, WAR_GOALS[goal].outrage * 0.5 * Math.max(0.4, 1 - 0.15 * joined) * claimed, false);
    this.callAllies(w);
    const msg = goal === 'punitive' ? `You ordered strikes on ${n.name}.` : `You went to war with ${n.name}. Goal: ${w.region ? `take ${w.region.name}` : WAR_GOALS[goal].label.toLowerCase()}.`;
    this.log(msg, 'bad');
    return msg;
  },
  /** When a war starts, defence allies decide whether to join. */
  callAllies(w) {
    const d = this.diplomacy;
    if (w.attacker === 'player') {
      for (const { n, p } of this.likelyDefenders(w.defender)) {
        if (rand() < p) {
          w.allies.defender.push({ iso: n.iso, power: n.forces.power });
          d.nudge(n.iso, -30);
          this.log(`${n.name} joined the war on ${this.sideName(w.defender)}'s side.`, 'bad');
        }
      }
    } else if (w.defender === 'player') {
      const mine = d.blocs.filter((b) => b.benefits?.defence);
      const seen = new Set();
      for (const iso of this.military.bases) {
        const n = d.nations[iso];
        if (!n || iso === w.attacker) continue;
        seen.add(iso);
        if (rand() < DEFENCE.base.join) {
          w.allies.defender.push({ iso, power: n.forces.power * 0.6 });
          this.log(`${n.name}, whose troops are based in your country, joined the fight.`, 'good');
        }
      }
      for (const b of mine) {
        for (const m of b.members) {
          const n = d.nations[m];
          if (!n || seen.has(m) || m === w.attacker) continue;
          seen.add(m);
          if (rand() < clamp(0.35 + n.relation / 100, 0.05, 0.95)) {
            w.allies.defender.push({ iso: m, power: n.forces.power });
            this.log(`${n.name} came to your defence.`, 'good');
          }
        }
      }
    }
  },
  /** How the rest of the world takes an attack on `iso`. */
  worldReaction(iso, outrage, sanctions) {
    const d = this.diplomacy;
    const target = d.nations[iso];
    if (!target) return;
    for (const n of Object.values(d.nations)) {
      if (n.iso === iso || n.puppet) continue;
      const tie = d.between(n.iso, iso);
      const delta = tie >= 30 ? -outrage * (0.6 + tie / 150) : tie <= -30 ? outrage * 0.25 : -outrage * 0.25;
      d.nudge(n.iso, delta);
      n.base0 += delta * 0.3; // some of it lasts
      if (sanctions && tie >= 40 && n.relation < 30 && !n.sanctionsUs && rand() < 0.6) {
        n.sanctionsUs = true;
        n.deal = false;
      }
    }
    if (target) { d.nudge(iso, -outrage * 1.5); target.base0 -= outrage; }
    d.refreshBases();
  },

  // ---------- Your commands ----------
  appointGeneral(command, id) {
    const mil = this.military;
    const g = mil.general(id);
    if (!g || !COMMANDS[command] || (command === 'navy' && mil.landlocked) || this.capital < MIL_COSTS.appoint) return null;
    this.capital -= MIL_COSTS.appoint;
    const old = mil.commands[command];
    const from = mil.commandOf(g);
    if (from) mil.commands[from] = null;
    mil.pool = mil.pool.filter((x) => x !== g);
    mil.commands[command] = g;
    g.rank = COMMANDS[command].rank;
    g.loyalty = clamp(g.loyalty + 1, 1, 10);
    if (old && old !== g) {
      old.loyalty = clamp(old.loyalty - 2, 1, 10);
      mil.pool.push(old);
      if (old.popularity > 60) this.economy.addScandal(2);
    }
    const msg = `${g.rank} ${g.name} now leads the ${COMMANDS[command].label}.`;
    this.log(msg);
    return msg;
  },
  dismissGeneral(id) {
    const mil = this.military;
    const g = mil.general(id);
    if (!g || this.capital < MIL_COSTS.dismiss) return null;
    this.capital -= MIL_COSTS.dismiss;
    const from = mil.commandOf(g);
    if (from) mil.commands[from] = null;
    mil.pool = mil.pool.filter((x) => x !== g);
    for (const w of this.activeWars) if (w.commander === id) w.commander = null;
    if (g.popularity > 55) this.economy.addScandal(g.popularity / 15);
    const msg = `You dismissed ${g.name}.${g.popularity > 55 ? ' The public liked them, and many are angry.' : ''}`;
    this.log(msg, g.popularity > 55 ? 'bad' : '');
    return msg;
  },
  setCommander(warId, id) {
    const w = this.wars.find((x) => x.id === warId);
    if (!w || w.over || !w.playerSide || !this.military.general(id)) return null;
    w.commander = id;
    const g = this.military.general(id);
    const msg = `${g.name} takes command of the ${this.warName(w)}.`;
    this.log(msg);
    return msg;
  },
  setCommitment(warId, commit) {
    const w = this.wars.find((x) => x.id === warId);
    if (!w || w.over || w.attacker !== 'player' || this.capital < MIL_COSTS.escalate) return null;
    this.capital -= MIL_COSTS.escalate;
    w.commit = commit;
    const msg = `You set the ${this.warName(w)} to ${COMMIT_LEVELS.find((c) => c.key === commit).label.toLowerCase()} commitment.`;
    this.log(msg);
    return msg;
  },

  // ---------- Peace ----------
  /** Peace options for a war you are in: [{ id, label, chance, blurb }]. */
  peaceOptions(w) {
    if (!w.playerSide || w.over) return [];
    const mine = w.playerSide === 'attacker' ? w.progress : -w.progress; // >0: you are winning
    const tired = Math.min(0.3, w.months / 80);
    const out = [
      { id: 'white', label: 'Offer peace on the old borders', chance: clamp(0.15 + mine / 150 + tired, 0.02, 0.95), blurb: 'Both sides stop where they started.' },
    ];
    if (mine > 40) out.push({ id: 'demand', label: 'Demand they accept your terms', chance: clamp((mine - 30) / 80 + tired, 0.05, 0.95), blurb: w.playerSide === 'attacker' ? `They give you what you went to war for: ${WAR_GOALS[w.goal].label.toLowerCase()}.` : 'They withdraw and pay for the damage.' });
    // Take the land and swap peoples: theirs leave it, yours in their country come home.
    if (w.playerSide === 'attacker' && w.goal === 'territory' && mine > 40) out.push({ id: 'exchange', label: 'Take the land with a population exchange', chance: clamp(((mine - 30) / 80 + tired) * POP.kin.exchangeChance, 0.04, 0.9), blurb: `They give you ${w.region?.name ?? 'the land'}; its people move to their country${this.kin?.abroad.some((a) => a.iso === w.defender) ? ', and your own people living there move to yours' : ''}. The land is quiet at once, but a million lives are uprooted and no one forgets.` });
    // Widened a territory war? You can settle for what you first went to war for.
    if (w.pushes && w.region0 && mine > 30) out.push({ id: 'hold', label: 'Settle for your first goal', chance: clamp((mine - 20) / 70 + tired + 0.15, 0.05, 0.95), blurb: `They give you ${w.region0.name}, what you first went to war for, and the fighting stops.` });
    if (mine < 0) out.push({ id: 'concede', label: 'Give in to their demands', chance: 0.97, blurb: w.playerSide === 'defender' ? (w.goal === 'regime' ? 'Not possible: they want to remove you.' : 'They get what they went to war for.') : 'You withdraw and pay for the damage.' });
    if (w.playerSide === 'defender' && w.goal === 'regime') return out.filter((o) => o.id !== 'concede');
    return out;
  },
  seekPeace(warId, id) {
    const w = this.wars.find((x) => x.id === warId);
    const o = w && this.peaceOptions(w).find((x) => x.id === id);
    if (!o || this.capital < MIL_COSTS.peace) return null;
    this.capital -= MIL_COSTS.peace;
    if (rand() > o.chance) {
      const msg = `${this.sideName(w.playerSide === 'attacker' ? w.defender : w.attacker)} rejected your peace offer.`;
      this.log(msg, 'bad');
      return msg;
    }
    const you = w.playerSide;
    const them = you === 'attacker' ? 'defender' : 'attacker';
    if (id === 'white') return this.endWar(w, 'peace');
    if (id === 'exchange') { w.exchange = true; return this.endWar(w, 'attacker'); }
    if (id === 'hold') { w.region = { ...w.region0 }; w.pushes = 0; return this.endWar(w, 'attacker'); }
    if (id === 'demand') return this.endWar(w, you === 'attacker' ? 'attacker' : 'peace', { reparations: you === 'defender' });
    return this.endWar(w, them === 'attacker' ? 'attacker' : 'peace', { reparations: you === 'attacker', paidBy: 'player' });
  },

  // ---------- Monthly ----------
  stepMilitary() {
    const e = this.economy;
    const m = this.month;
    const mil = this.military;
    mil.step(e);
    this.stepBuild();
    if (m % 12 === 0) {
      for (const { g, command } of mil.yearly()) {
        this.log(`${g.rank} ${g.name} retired from the ${COMMANDS[command].label}. Appoint a replacement in the Military tab.`);
      }
    }
    let mood = 0;
    for (const w of this.activeWars) {
      const a = this.sideForces(w, 'attacker');
      const b = this.sideForces(w, 'defender');
      const proj = this.projectionOf(w);
      const res = fightMonth(w, a, b, proj);
      if (w.playerSide) { const wm = this.playerWarMonth(w, res); w.mood = wm; mood += wm; }
      else {
        if (w.months % 6 === 0) this.log(`${this.warName(w)}: ${this.frontText(w)}.`);
        if (w.allyPlayer) { // your troops fight alongside an ally
          const k = Math.round(res.killedB * 0.12);
          this.economy.population -= k;
          w.killed.player = (w.killed.player || 0) + k;
          this.economy.debt += this.military.troops * 0.1 * (8 * this.economy.gdp / this.economy.population / 12);
          mood -= Math.min(8, w.months * 0.1);
        }
      }
      // Generals gain fame (or lose it) with the front.
      const g = w.playerSide ? mil.general(w.commander) : null;
      if (g) g.popularity = clamp(g.popularity + (w.playerSide === 'attacker' ? res.step : -res.step) * 0.25 * traitMul(g, 'fame'), 0, 100);
      if (w.progress >= 100) this.endWar(w, 'attacker');
      else if (w.progress <= -100) this.endWar(w, 'defender');
      else if (w.months > 18 && Math.abs(w.progress) < 35 && rand() < 0.02 + w.months / 3000) this.endWar(w, 'ceasefire');
      else if (!w.playerSide && w.months > 30 && rand() < 0.01) this.endWar(w, 'peace');
    }
    this.stepPuppets();
    mood += this.stepInsurgencies();
    this.stepResistance();
    e.warMood = mood + (e.warMood - mood) * 0.8; // eases toward this month's mood
    this.stepWarThreats();
  },
  frontText(w) {
    const p = w.progress;
    const att = this.sideName(w.attacker);
    const def = this.sideName(w.defender);
    if (p > 60) return `${att} is close to victory`;
    if (p > 20) return `${att} is advancing`;
    if (p > -20) return 'the front barely moves';
    if (p > -60) return `${def} is pushing back`;
    return `${att}'s offensive is collapsing`;
  },
  /** Your side of a war this month: losses, money, the economy and how voters feel. Returns approval points. */
  playerWarMonth(w, res) {
    const e = this.economy;
    const you = w.playerSide;
    const killed = you === 'attacker' ? res.killedA : res.killedB;
    e.population -= killed + (you === 'defender' ? res.civilians : 0);
    const cost = this.monthlyWarCost(w);
    e.debt += cost;
    w.cost += cost;
    const goal = WAR_GOALS[w.goal];
    if (you === 'defender' && w.goal !== 'punitive') {
      // The first months hit hardest; then the economy adapts to war.
      e.growthShocks.push({ size: -(0.1 * goal.intensity * (0.4 + res.even)) * Math.max(0.12, 0.88 ** w.months), monthsLeft: 1 });
      if (w.goal !== 'trade') e.population -= e.population * 0.0015 * goal.intensity * Math.max(0.1, 0.9 ** w.months); // people flee
      e.sectors.addShock('tourism', -15, 1);
    } else e.growthShocks.push({ size: -0.004, monthsLeft: 1 });
    e.shocks.push({ size: 0.15 * goal.intensity, monthsLeft: 1 });
    // Mood: a rally at first (more when defending), then weariness from losses and time.
    const mine = w.killed[you] + (you === 'defender' ? w.killed.civilians : 0);
    const perMillion = (mine / e.population) * 1e6;
    // People defending their country rally behind the government for a long time.
    const rally = you === 'defender' ? Math.max(5, (w.rally ?? 10) * 0.97 ** w.months) : (w.rally ?? 3) * 0.95 ** w.months;
    const weary = you === 'attacker'
      ? Math.min(25, perMillion * 0.008 + w.months * 0.15)
      : Math.min(18, perMillion * 0.002 + w.months * 0.04);
    const winning = (you === 'attacker' ? w.progress : -w.progress) / 25;
    if (w.months % 3 === 0) this.log(`${this.warName(w)}: ${this.frontText(w)}. ${fmt(w.killed[you])} of your soldiers killed so far.`, (you === 'attacker' ? w.progress : -w.progress) >= 0 ? '' : 'bad');
    // Brutal commanders cause scandals.
    const g = this.military.general(w.commander);
    if (hasTrait(g, 'brutal') && rand() < 0.04) {
      e.addScandal(5);
      this.worldReaction(w[you === 'attacker' ? 'defender' : 'attacker'], 5, false);
      this.log(`Reports of atrocities by troops under ${g.name} cause outrage at home and abroad.`, 'bad');
    }
    return rally - weary + winning * (hasTrait(g, 'media') ? 1.5 : 1);
  },

  /** A war ends. winner: 'attacker' | 'defender' | 'peace' | 'ceasefire'. */
  endWar(w, winner, { reparations = false, paidBy = null } = {}) {
    w.over = true;
    w.end = this.month;
    w.result = winner;
    if (w.playerSide && winner === w.playerSide) this.warExperience?.(); // veterans make a better army
    const d = this.diplomacy;
    const e = this.economy;
    const att = this.sideName(w.attacker);
    const def = this.sideName(w.defender);
    let msg;
    if (winner === 'ceasefire' || winner === 'peace') {
      msg = winner === 'ceasefire' ? `A ceasefire froze the ${this.warName(w)} along the front line.` : `The ${this.warName(w)} ended in a peace deal on the old borders.`;
      if (reparations && w.playerSide) {
        const amt = 0.01 * e.gdp;
        e.debt += paidBy === 'player' ? amt : -amt;
        msg += paidBy === 'player' ? ` You pay ${fmt(amt / 1e9)} billion dollars in reparations.` : ` They pay you ${fmt(amt / 1e9)} billion dollars.`;
      }
    } else if (winner === 'defender') {
      msg = `${att}'s ${WAR_GOALS[w.goal].label.toLowerCase()} campaign against ${def} failed.`;
    } else {
      msg = this.applyConquest(w);
    }
    // Generals' records.
    const g = w.playerSide ? this.military.general(w.commander) : null;
    if (g) {
      g.wars += 1;
      const won = (w.playerSide === 'attacker' && winner === 'attacker') || (w.playerSide === 'defender' && winner === 'defender');
      if (won) { g.wins += 1; g.popularity = clamp(g.popularity + 15, 0, 100); const k = ['attack', 'defence', 'logistics', 'leadership'][Math.floor(rand() * 4)]; g[k] = clamp(g[k] + 1, 1, 10); }
    }
    if (w.playerSide) {
      const won = (w.playerSide === 'attacker' && winner === 'attacker') || (w.playerSide === 'defender' && winner === 'defender');
      const lost = (w.playerSide === 'attacker' && winner === 'defender') || (w.playerSide === 'defender' && winner === 'attacker');
      e.addScandal(won ? -6 : lost ? 8 : -1);
      // Partners who fought beside you remember it.
      for (const x of w.allies[w.playerSide] || []) if (x.iso && x.iso !== 'player') d.nudge(x.iso, won ? 10 : 4);
      this.prompts.push({ type: 'info', title: won ? 'Victory' : lost ? 'Defeat' : winner === 'ceasefire' ? 'Ceasefire' : 'Peace', text: `${msg} Your soldiers killed: ${fmt(w.killed[w.playerSide])}. Enemy soldiers killed: ${fmt(w.killed[w.playerSide === 'attacker' ? 'defender' : 'attacker'])}. Civilians killed: ${fmt(w.killed.civilians)}.` });
    }
    this.log(msg, w.playerSide ? (winner === w.playerSide ? 'good' : winner === 'attacker' || winner === 'defender' ? 'bad' : '') : '');
    return msg;
  },

  /** The attacker won: carry out its war goal. */
  applyConquest(w) {
    if (w.goal !== 'punitive') this.fx.push({ type: 'pulse', iso: w.defender === 'player' ? this.country.stats.iso3 : w.defender, color: '#ff3b3b' });
    const d = this.diplomacy;
    const e = this.economy;
    const me = this.country.stats.iso3;
    const att = this.sideName(w.attacker);
    const def = this.sideName(w.defender);
    const victimIso = w.defender === 'player' ? me : w.defender;
    const victim = w.defender === 'player' ? null : d.nations[w.defender];
    const taker = w.attacker === 'player' ? null : d.nations[w.attacker];
    switch (w.goal) {
      case 'punitive':
        if (victim) d.nudge(victim.iso, -15);
        return `${att}'s strikes on ${def} are over.`;
      case 'trade':
        if (w.attacker === 'player') { for (const x of d.group(victim.iso)) { const n = d.nations[x]; n.deal = true; n.theirTariff = 0; n.sanctionsUs = false; } }
        else if (w.defender === 'player') { taker.deal = true; taker.tariff = 0; taker.sanctioned = false; }
        return `${def} was forced to open its markets to ${att}.`;
      case 'territory': {
        const f = w.region ? w.region.f : 0.06 + rand() * 0.1;
        if (w.attacker === 'player') {
          const pop = Math.min(victim.stats.population * f, e.population * 0.3);
          const share = pop / victim.stats.population;
          e.absorb(pop, victim.stats.gdp * share, 0.35);
          const o = this.occupy({ kind: 'territory', nation: victim, pop, gdp: victim.stats.gdp * share * 0.65, share, dir: w.region?.dir, region: w.region?.name, pushes: w.pushes || 0 });
          this.shrinkNation(victim, share);
          this.mapChanges.push({ type: 'territory', iso: victim.iso, by: me, f: share, dir: w.region?.dir });
          this.worldReaction(victim.iso, 25 * (w.region ? w.region.f / 0.12 : 1) ** 0.5, true);
          victim.base0 -= 30;
          this.myClaimTaken?.(victim.iso, w.region?.dir);
          if (w.exchange && o.groups) {
            const x = this.populationExchange(o, victim);
            return `You took ${w.region ? w.region.name : 'a border region'} from ${def}. In the exchange about ${fmt(x.moved)} of its people moved to ${def}${x.came > 1000 ? `, and about ${fmt(x.came)} of your own people came home` : ''}.`;
          }
          return `You took ${w.region ? w.region.name : 'a border region'} from ${def}, with about ${fmt(pop)} people.`;
        }
        if (w.defender === 'player') {
          this.foreignOccupy({ by: w.attacker, victim: null, kind: 'yours', pop: e.population * f, gdp: e.gdp * f, share: f });
          e.cede(f);
          this.mapChanges.push({ type: 'territory', iso: me, by: w.attacker, f, dir: w.region?.dir });
          if (w.region?.claim) this.claimTaken?.(w.attacker);
          return `${att} took a region of your country: ${Math.round(f * 100)}% of your people now live under its control.`;
        }
        this.foreignOccupy({ by: taker.iso, victim, kind: 'territory', pop: victim.stats.population * f, gdp: victim.stats.gdp * f, share: f });
        this.shrinkNation(victim, f);
        this.growNation(taker, victim, f);
        this.mapChanges.push({ type: 'territory', iso: victim.iso, by: taker.iso, f });
        return `${att} seized part of ${def}.`;
      }
      case 'regime': {
        if (w.defender === 'player') {
          this.over = true;
          this.prompts.push({ type: 'gameover', reason: `${att}'s forces took the capital and removed you from power. A government friendly to ${att} has been installed.` });
          return `${att} overthrew your government.`;
        }
        const leader = d.newLeader(victim.iso);
        if (w.attacker === 'player') {
          victim.puppet = { since: this.month, unrest: 1 };
          markOther(this, { kind: 'occupation', icon: '🪖', title: `The Occupation of ${victim.name} began`, iso: victim.iso, imp: 3,
            detail: `Your forces toppled its government and hold the country while ${leader.title} ${leader.name}, installed by you, takes charge.` });
          victim.base0 = Math.max(victim.base0, 0) + 60;
          victim.sanctioned = false; victim.sanctionsUs = false; victim.deal = true;
          for (const b of d.blocs.filter((x) => x.custom && !x.members.includes(victim.iso))) b.members.push(victim.iso);
          d.refreshBases();
          victim.relation = Math.max(victim.relation, 60);
          this.worldReaction(victim.iso, 15, false);
          return `${def}'s government fell. ${leader.title} ${leader.name}, installed by you, now runs the country. Insurgents may keep fighting.`;
        }
        // Someone else's client now: it tends to share their view of you.
        victim.base0 = (victim.base0 + (taker.base0 ?? 0)) / 2;
        d.refreshBases();
        return `${att} toppled the government of ${def}. ${leader.title} ${leader.name} now leads it.`;
      }
      case 'annex': {
        if (w.defender === 'player') {
          this.over = true;
          this.prompts.push({ type: 'gameover', reason: `${att} conquered your country and annexed it.` });
          return `${att} annexed your country.`;
        }
        if (w.attacker === 'player') {
          e.absorb(victim.stats.population, victim.stats.gdp, 0.3);
          this.occupy({ kind: 'annex', nation: victim, pop: victim.stats.population, gdp: victim.stats.gdp * 0.7 });
        }
        else {
          this.foreignOccupy({ by: taker.iso, victim, kind: 'annex', pop: victim.stats.population, gdp: victim.stats.gdp });
          this.growNation(taker, victim, 1);
        }
        this.annexed[victim.iso] = w.attacker === 'player' ? me : taker.iso;
        this.mapChanges.push({ type: 'annex', iso: victim.iso, by: w.attacker === 'player' ? me : taker.iso, f: 1 });
        if (w.attacker === 'player') this.worldReaction(victim.iso, 40, true);
        this.removeNation(victim.iso);
        return `${att} annexed ${def}. It no longer exists as a country.`;
      }
      case 'liberate': return this.liberate(w);
      default: return `${att} won the war against ${def}.`;
    }
  },
  nationForcesOf(n) { return nationForces(n); },
  shrinkNation(n, f) {
    n.stats = { ...n.stats, population: n.stats.population * (1 - f), gdp: n.stats.gdp * (1 - f) };
    n.gdp = n.stats.gdp;
    n.forces = nationForces(n);
  },
  growNation(n, from, f) {
    n.stats = { ...n.stats, population: n.stats.population + from.stats.population * f, gdp: n.stats.gdp + from.stats.gdp * f * 0.7 };
    n.gdp = n.stats.gdp;
    n.forces = nationForces(n);
  },
  removeNation(iso) {
    const d = this.diplomacy;
    delete d.nations[iso];
    for (const b of d.blocs) b.members = b.members.filter((m) => m !== iso);
    for (const w of this.activeWars) if (w.attacker === iso || w.defender === iso) { w.over = true; w.result = 'peace'; }
  },

  /** Client states: insurgents may topple your government there. */
  stepPuppets() {
    for (const n of Object.values(this.diplomacy.nations)) if (n.puppet) n.relation = Math.max(n.relation, n.puppet.autonomy ? 30 : 50);
  },

  /** Hostile, stronger countries may mass troops and attack; other countries may go to war. */
  stepWarThreats() {
    const d = this.diplomacy;
    const e = this.economy;
    const m = this.month;
    const mine = this.deterrence() * this.occupationDeterrent(); // forces, reserves, foreign bases, stay-behind networks (defence.js)
    // Against you.
    if (m >= 6 && !this.activeWars.some((w) => w.defender === 'player')) {
      for (const n of Object.values(d.nations)) {
        if (n.territory || n.puppet || this.military.bases.includes(n.iso)) continue;
        const proj = this.aiStaging(n.iso, 'player').proj;
        const ratio = (n.forces.power * proj) / (mine * 1.4);
        const claim = this.claimBy?.(n.iso);
        const K = POP.kin;
        const angry = claim ? n.relation < K.aiAngry && ratio > K.aiRatio : n.relation < -60 && ratio > 1.3;
        if (this.tension[n.iso] !== undefined) {
          if (!angry && m - this.tension[n.iso] > 2) { delete this.tension[n.iso]; this.log(`${n.name}'s troops have pulled back from the border.`, 'good'); continue; }
          if (m - this.tension[n.iso] >= 3 && rand() < 0.35) {
            delete this.tension[n.iso];
            this.aiAttack(n, ratio);
            return;
          }
          continue;
        }
        if (angry && rand() < 0.0006 * (n.neighbor ? 2.5 : 1) * Math.min(3, ratio) * (claim ? K.aiChance : 1)) {
          this.tension[n.iso] = m;
          this.eventState.followUps.push({ id: 'troopsMassing', at: m, data: { iso: n.iso } });
        }
      }
    }
    // Between other countries (rare).
    if (m >= this.worldWarCalm && this.activeWars.filter((w) => !w.playerSide).length < 2 && rand() < 0.012) {
      const list = Object.values(d.nations).filter((n) => !n.territory && !n.puppet && n.forces.power > 1);
      const peaceful = new Set(BLOCS.find((b) => b.id === 'EU')?.members || []); // EU members don't start wars
      for (let tries = 0; tries < 40; tries++) {
        const a = list[Math.floor(rand() * list.length)];
        const b = list[Math.floor(rand() * list.length)];
        if (!a || !b || a === b || peaceful.has(a.iso) || d.between(a.iso, b.iso) > -40) continue;
        if (this.activeWars.some((w) => [w.attacker, w.defender].includes(a.iso) || [w.attacker, w.defender].includes(b.iso))) continue;
        const st = this.aiStaging(a.iso, b.iso);
        if (a.forces.power * st.proj < b.forces.power * 1.3) continue;
        const goal = st.overland ? (b.stats.population < 0.1 * a.stats.population && a.forces.power > 6 * b.forces.power ? 'annex' : 'territory') : NUCLEAR.includes(b.iso) ? 'punitive' : 'regime';
        const w = this.newWar({ attacker: a.iso, defender: b.iso, goal });
        this.worldWarCalm = m + 24;
        this.log(`War! ${a.name} attacked ${b.name}.`, 'bad');
        this.eventState.followUps.push({ id: 'foreignWar', at: m, data: { war: w.id } });
        break;
      }
    }
  },
  aiAttack(n, ratio) {
    const e = this.economy;
    const theirs = this.insurgencies().some((x) => x.kind !== 'puppet' && x.iso === n.iso);
    const goal = theirs ? 'liberate' : n.neighbor || this.aiStaging(n.iso, 'player').overland
      ? (e.population < 0.1 * n.stats.population && ratio > 5 && !this.military.nuclear && !this.military.stayBehind ? 'annex' : 'territory')
      : (ratio > 4 * this.occupationDeterrent() && !this.military.nuclear ? 'regime' : 'punitive'); // stay-behind networks make holding you a nightmare
    const w = this.newWar({ attacker: n.iso, defender: 'player', goal });
    if (goal === 'territory' && this.claimBy?.(n.iso)) w.region = this.claimRegion(n.iso); // the land it claims
    w.rally = 12;
    // Spies inside their government warned you: your defences were ready.
    const forewarned = (n.intel ?? 0) >= 50;
    if (forewarned) w.progress = -12;
    this.callAllies(w);
    this.log(`${n.name} attacked your country!`, 'bad');
    this.prompts.push({ type: 'info', urgent: true, title: `${n.name} has attacked!`, text: `${n.name} has launched ${goal === 'punitive' ? 'missile and air strikes against' : 'an invasion of'} your country. Its aim: ${{ punitive: 'to punish your government', trade: 'to force open your markets', territory: w.region?.claim ? `to seize ${w.region.name}, which it claims` : 'to seize a border region', liberate: 'to take back the land you took from it', regime: 'to overthrow your government', annex: 'to conquer and annex your whole country' }[goal]}. ${forewarned ? 'Your spies warned you weeks ago, and your defences were ready. ' : ''}Your generals are organising the defence; check the Military tab to choose who leads it.${w.allies.defender.length ? ` ${w.allies.defender.map((x) => this.diplomacy.nations[x.iso]?.name).join(', ')} came to your aid.` : ''}` });
  },
  // ---------- Building your forces ----------
  protectorPower() {
    return this.military.bases.reduce((a, iso) => a + (this.diplomacy.nations[iso]?.forces.power ?? 0), 0);
  },
  draftLean(level) {
    const up = DRAFT[level].size > DRAFT[this.military.draft].size;
    const threat = this.activeWars.some((w) => w.defender === 'player') || Object.keys(this.tension).length ? 0.45 : 0;
    const sign = up ? 1 : -1;
    return { national: sign * 0.3 + threat, centre: sign * -0.05 + threat, liberty: sign * -0.35 + threat, workers: sign * -0.15 + threat, green: sign * -0.3 + threat };
  },
  draftVoteEstimate(level) {
    const lean = this.draftLean(level);
    return this.members.filter((m) => (lean[partyBase(m.party)] ?? 0) + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0) > 0).length;
  },
  setDraft(level) {
    const mil = this.military;
    if (!DRAFT[level] || level === mil.draft || this.capital < MIL_COSTS.draft) return null;
    this.capital -= MIL_COSTS.draft;
    const lean = this.draftLean(level);
    const result = tally(this.members, (m) => (lean[partyBase(m.party)] ?? 0) + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0) + (rand() - 0.5) * 0.4);
    const passed = result.yes > SEATS / 2;
    this.prompts.push({ type: 'vote', title: passed ? 'Draft law passed' : 'Draft law failed', passed, result, lines: [`Military service: ${DRAFT[mil.draft].label} → ${DRAFT[level].label}`], needed: 51 });
    if (!passed) { this.log(`The legislature rejected your draft law ${result.yes}–${result.no}.`, 'bad'); return null; }
    const up = DRAFT[level].size > DRAFT[mil.draft].size;
    mil.draft = level;
    if (up) this.economy.addScandal(1.5);
    const msg = `Military service is now: ${DRAFT[level].label.toLowerCase()}.`;
    this.log(msg);
    return msg;
  },
  setSplit(split) {
    const total = split.personnel + split.equipment + split.training;
    if (!(total > 0) || this.capital < MIL_COSTS.split) return null;
    this.capital -= MIL_COSTS.split;
    const mil = this.military;
    mil.split = { personnel: split.personnel / total, equipment: split.equipment / total, training: split.training / total };
    const msg = `New defence spending plan: ${Math.round(mil.split.personnel * 100)}% people, ${Math.round(mil.split.equipment * 100)}% equipment, ${Math.round(mil.split.training * 100)}% training.`;
    this.log(msg);
    return msg;
  },
  setDoctrine(key) {
    const mil = this.military;
    if (!DOCTRINES[key] || key === mil.doctrine || this.capital < MIL_COSTS.doctrine) return null;
    this.capital -= MIL_COSTS.doctrine;
    mil.doctrineChange = { to: key, at: this.month + 18 };
    const msg = `Your forces begin retraining for ${DOCTRINES[key].label.toLowerCase()}. It takes 18 months.`;
    this.log(msg);
    return msg;
  },
  industryCost() { return 0.01 * this.economy.gdp; },
  canBuildIndustry() {
    const mil = this.military;
    if (mil.industry >= 3) return { ok: false, why: 'Your arms industry is fully built.' };
    if (mil.industryBuild) return { ok: false, why: 'Already building.' };
    const partner = this.licencePartner();
    const pc = this.economy.gdp / this.economy.population;
    if (pc < (partner ? DEFENCE.industry.licenceWealth : 4000)) return { ok: false, why: partner || pc < DEFENCE.industry.licenceWealth ? 'Your economy is too poor to support an arms industry.' : 'Your economy is too poor to build one alone: become close friends with an arms seller to build under licence.' };
    if (this.capital < MIL_COSTS.industry) return { ok: false, why: 'Not enough political capital.' };
    return { ok: true };
  },
  buildIndustry() {
    if (!this.canBuildIndustry().ok) return null;
    this.capital -= MIL_COSTS.industry;
    const mil = this.military;
    // With a friendly arms maker it's built under licence: their designs and help, at half the price.
    const partner = this.licencePartner();
    const cost = this.industryCost() * (partner ? DEFENCE.industry.licenceDiscount : 1);
    mil.industryBuild = { level: mil.industry + 1, at: this.month + 24, perMonth: cost / 24, partner: partner?.iso ?? null };
    if (partner) this.diplomacy.nudge(partner.iso, 5);
    const msg = `You launched a programme to build up the arms industry (level ${mil.industry + 1})${partner ? `, under licence from ${partner.name}` : ''}: ${(cost / 1e9).toFixed(1)} billion dollars over two years.`;
    this.log(msg);
    return msg;
  },
  /** Can you buy weapons from this country? { ok, why } */
  sellerCheck(iso) {
    const n = this.diplomacy.nations[iso];
    const s = SELLERS[iso];
    if (!n || !s) return { ok: false, why: 'Not an arms seller.' };
    if (n.sanctioned || n.sanctionsUs) return { ok: false, why: 'Not while there are sanctions between you.' };
    if (this.activeWars.some((w) => w.playerSide && (w.attacker === iso || w.defender === iso))) return { ok: false, why: 'You are at war with them.' };
    if (n.relation < s.min) return { ok: false, why: `They only sell to friends (relations ${s.min}+).` };
    return { ok: true };
  },
  buyArms(iso, key) {
    const pkg = ARMS_PACKAGES.find((p) => p.key === key);
    if (!pkg || !this.sellerCheck(iso).ok || this.capital < MIL_COSTS.buy) return null;
    this.capital -= MIL_COSTS.buy;
    const e = this.economy;
    const d = this.diplomacy;
    const cost = (pkg.pct / 100) * e.gdp;
    e.debt += cost;
    // Imported kit is worth more to a country whose own technology lags behind the seller's.
    const edge = clamp(SELLERS[iso].quality / quality(e.gdp / e.population), 0.8, 2.5);
    this.military.deliveries.push({ from: iso, perMonth: (cost * edge) / pkg.months, monthsLeft: pkg.months, cost });
    d.nudge(iso, 4 + pkg.pct * 4);
    for (const n of Object.values(d.nations)) if (n.iso !== iso && d.between(n.iso, iso) <= -40) d.nudge(n.iso, -3 - pkg.pct * 2);
    const msg = `You ordered ${(cost / 1e9).toFixed(1)} billion dollars of weapons from ${d.nations[iso].name}. Deliveries over ${pkg.months} months.`;
    this.log(msg);
    return msg;
  },
  /** Will they station troops with you? { ok, why, chance } */
  baseCheck(iso) {
    const n = this.diplomacy.nations[iso];
    if (!n || !PROTECTORS.includes(iso)) return { ok: false, why: 'Only great powers station troops abroad.' };
    if (this.military.bases.includes(iso)) return { ok: false, why: 'Their troops are already here.' };
    if (n.relation < 50) return { ok: false, why: 'Only close friends (relations 50+).' };
    if (this.military.bases.some((b) => this.diplomacy.between(b, iso) <= -30)) return { ok: false, why: 'A rival of theirs already has troops here.' };
    if (this.capital < MIL_COSTS.base) return { ok: false, why: 'Not enough political capital.' };
    const shared = this.diplomacy.blocs.some((b) => b.benefits?.defence && b.members.includes(iso));
    return { ok: true, chance: clamp(0.25 + (n.relation - 50) / 60 + (shared ? 0.2 : 0), 0.1, 0.9) };
  },
  inviteBase(iso) {
    const c = this.baseCheck(iso);
    if (!c.ok) return null;
    this.capital -= MIL_COSTS.base;
    const d = this.diplomacy;
    const n = d.nations[iso];
    if (rand() > c.chance) {
      d.nudge(iso, 3);
      const msg = `${n.name} declined to station troops in your country, for now.`;
      this.log(msg, 'bad');
      return msg;
    }
    this.military.bases.push(iso);
    n.base0 += 15;
    for (const x of Object.values(d.nations)) if (x.iso !== iso && d.between(x.iso, iso) <= -30) { d.nudge(x.iso, -20); x.base0 -= 8; }
    d.refreshBases();
    const msg = `${n.name} will base troops in your country. Its rivals are furious, and some of your people protest.`;
    this.log(msg, 'good');
    return msg;
  },
  closeBase(iso) {
    const mil = this.military;
    if (!mil.bases.includes(iso) || this.capital < MIL_COSTS.closeBase) return null;
    this.capital -= MIL_COSTS.closeBase;
    mil.bases = mil.bases.filter((b) => b !== iso);
    const n = this.diplomacy.nations[iso];
    if (n) { n.base0 -= 15; this.diplomacy.nudge(iso, -25); this.diplomacy.refreshBases(); }
    const msg = `You told ${n?.name ?? iso} to withdraw its troops.`;
    this.log(msg);
    return msg;
  },
  // ---------- Your bases abroad ----------
  abroadCheck(iso) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    if (!n || n.territory) return { ok: false, why: 'Not an independent country.' };
    if (this.military.abroad.some((b) => b.iso === iso)) return { ok: false, why: 'You already have a base there.' };
    if (this.activeWars.some((w) => w.playerSide && (w.attacker === iso || w.defender === iso))) return { ok: false, why: 'You are at war with them.' };
    const shared = d.blocs.some((b) => b.benefits?.defence && b.members.includes(iso));
    if (!n.puppet && n.relation < (shared ? 30 : 50)) return { ok: false, why: shared ? 'Relations must be 30+ even with an ally.' : 'Only close friends (relations 50+, or 30+ for allies) let you in.' };
    if (this.capital < MIL_COSTS.baseAbroad) return { ok: false, why: 'Not enough political capital.' };
    return { ok: true, chance: n.puppet ? 1 : clamp(0.3 + (n.relation - 50) / 50 + (shared ? 0.25 : 0), 0.15, 0.95), shared };
  },
  baseUpkeep() { return (BASE_UPKEEP / 100) * this.economy.gdp; },
  updateBaseUpkeep() { this.economy.basesPct = BASE_UPKEEP * this.military.abroad.filter((b) => b.paid).length; },
  openBaseAbroad(iso) {
    const c = this.abroadCheck(iso);
    if (!c.ok) return null;
    this.capital -= MIL_COSTS.baseAbroad;
    const d = this.diplomacy;
    const n = d.nations[iso];
    if (rand() > c.chance) {
      d.nudge(iso, -2);
      const msg = `${n.name} turned down your request for a military base.`;
      this.log(msg, 'bad');
      return msg;
    }
    this.military.abroad.push({ iso, ready: this.month + 6, paid: true });
    this.updateBaseUpkeep();
    d.nudge(iso, 4);
    for (const x of Object.values(d.nations)) if (x.iso !== iso && d.between(x.iso, iso) <= -30) d.nudge(x.iso, -6);
    const msg = `${n.name} agreed to host a base for your forces. It will be ready in 6 months.`;
    this.log(msg, 'good');
    return msg;
  },
  closeBaseAbroad(iso) {
    const mil = this.military;
    if (!mil.abroad.some((b) => b.iso === iso) || this.capital < MIL_COSTS.leaveBase) return null;
    this.capital -= MIL_COSTS.leaveBase;
    mil.abroad = mil.abroad.filter((b) => b.iso !== iso);
    this.updateBaseUpkeep();
    const n = this.diplomacy.nations[iso];
    if (n) this.diplomacy.nudge(iso, -6);
    const msg = `You closed your base in ${n?.name ?? iso}.`;
    this.log(msg);
    return msg;
  },
  /** Hosts that turn against you send your troops home. */
  stepBasesAbroad() {
    const d = this.diplomacy;
    for (const b of [...this.military.abroad]) {
      const n = d.nations[b.iso];
      if (!n) { this.military.abroad = this.military.abroad.filter((x) => x !== b); continue; }
      if (b.ready === this.month) this.log(`Your new base in ${n.name} is ready.`, 'good');
      if (!n.puppet && n.relation < -10) {
        this.military.abroad = this.military.abroad.filter((x) => x !== b);
        this.prompts.push({ type: 'info', title: `Expelled from ${n.name}`, text: `Relations have collapsed, and ${n.name} has ordered your troops out. Your base there is closed.` });
        this.log(`${n.name} expelled your troops and closed your base.`, 'bad');
      }
    }
    this.updateBaseUpkeep();
  },
  /** Monthly upkeep of the force-building choices. */
  stepBuild() {
    this.stepBasesAbroad();
    const mil = this.military;
    const e = this.economy;
    const d = this.diplomacy;
    // Being forced to serve is unpopular, less so in wartime; so are foreign troops.
    const defending = this.activeWars.some((w) => w.defender === 'player');
    const draft = Math.min(0, DRAFT[mil.draft].mood - DRAFT[mil.draft0].mood) * (defending ? 0.3 : 1);
    e.draftMood = draft - 0.8 * mil.bases.length;
    if (mil.doctrineChange && this.month >= mil.doctrineChange.at) {
      mil.doctrine = mil.doctrineChange.to;
      mil.doctrineChange = null;
      this.log(`Your forces now follow a ${DOCTRINES[mil.doctrine].label.toLowerCase()} doctrine.`, 'good');
    }
    const b = mil.industryBuild;
    if (b) {
      e.debt += b.perMonth;
      if (this.month >= b.at) {
        mil.industry = b.level;
        mil.industryBuild = null;
        this.log(`Your arms industry has grown (level ${mil.industry}): equipment costs less, and you sell weapons abroad.`, 'good');
      }
    }
    if (mil.industry) e.debt -= (mil.industry * 0.0006 * e.gdp) / 12; // arms exports
    // Sellers who fall out with you stop delivering.
    for (const del of mil.deliveries) {
      const n = d.nations[del.from];
      if (n && (n.relation < 0 || n.sanctioned || n.sanctionsUs)) {
        del.monthsLeft = 0;
        this.log(`${n.name} halted its weapons deliveries.`, 'bad');
      }
    }
    mil.deliveries = mil.deliveries.filter((x) => x.monthsLeft > 0);
    // Base hosts who become hostile pull out.
    for (const iso of [...mil.bases]) {
      if (!d.nations[iso] || d.nations[iso].relation < 10) {
        mil.bases = mil.bases.filter((x) => x !== iso);
        this.log(`${d.nations[iso]?.name ?? iso} withdrew its troops from your country.`, 'bad');
      }
    }
  },
  /** Weapons sent from an event (no political capital). */
  sendArmsFree(w, side) {
    const e = this.economy;
    this.fx.push({ type: 'shipment', from: this.country.stats.iso3, to: w[side] });
    e.debt += 0.001 * e.gdp;
    w.aid[side] += 0.05 * this.military.power(e) + 2;
    this.diplomacy.nudge(w[side], 10);
    this.diplomacy.nudge(w[side === 'attacker' ? 'defender' : 'attacker'], -15);
  },
  /** Send weapons to one side of someone else's war. */
  sendArms(warId, side) {
    const w = this.wars.find((x) => x.id === warId);
    if (!w || w.over || w.playerSide || this.capital < MIL_COSTS.arms) return null;
    this.capital -= MIL_COSTS.arms;
    const e = this.economy;
    e.debt += 0.001 * e.gdp;
    w.aid[side] += 0.05 * this.military.power(e) + 2;
    this.fx.push({ type: 'shipment', from: this.country.stats.iso3, to: w[side] });
    const d = this.diplomacy;
    const friend = w[side];
    const foe = w[side === 'attacker' ? 'defender' : 'attacker'];
    d.nudge(friend, 10);
    d.nudge(foe, -15);
    const msg = `You sent ${Math.round(0.001 * e.gdp / 1e9 * 10) / 10} billion dollars of weapons to ${this.sideName(friend)}.`;
    this.log(msg);
    return msg;
  },
};
export { WAR_GOALS, COMMIT_LEVELS, COMMANDS, gstat };
