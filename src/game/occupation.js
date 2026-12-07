// Occupation (Peoples, phase 3): the people who live in land you take, how you rule them, and what
// they do about it.
//
// Taken regions and annexed countries come with their people: the majority there and any minorities
// with a homeland in that part of the country. They start aggrieved (more after a hostile war, across a
// wide cultural gap, or in land you pushed to take beyond your first goal; less if they were an oppressed
// minority or are your own kin). You choose an occupation policy for each territory: military rule, equal
// rights, autonomy, assimilation, or, catastrophically, settling your own people there or expelling theirs
// (in a democracy those two are laws the legislature must pass). The insurgency recruits from their
// grievance; people flee harsh rule and come back when it's calm or the land is freed. Under self-rule a
// demand for independence builds, and only you can allow the vote, which the people there decide. Land held
// long enough, and calm enough, can be made part of your country by a vote of the legislature, after which
// its people are your own minority. Your own homeland minorities can demand a vote on independence too.
// Tunables: econConfig.js POP.occ.
import { rand } from './rng.js';
import { POP } from './econConfig.js';
import { PEOPLES, NO_HOMELAND, RESISTANCE, GROUP_RESISTANCE } from './peoplesData.js';
import { cultureOf } from './migration.js';
import { culturalDistance } from './peoples.js';
import { partyBase } from './policies.js';
import { tally, SEATS } from './legislature.js';
import { markOther } from './timeline.js';
import { breakawayNames, compassFrom, sideName } from './regions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/**
 * How you rule an occupied territory. griev: where grievance heads (points from where it started);
 * integ: integration a year; cost: share of the territory's output a year; flee: how fast people leave;
 * world: relations a month with free countries; vote: a law the legislature must pass (democracies).
 */
export const OCC_POLICIES = {
  martial: { label: 'Military rule', blurb: 'Curfews, checkpoints and military courts. Nothing gets better or worse on its own; the army keeps order.', griev: 0, integ: 0, cost: 0, flee: 1 },
  equal: { label: 'Equal rights', blurb: 'Citizenship, the vote, the same schools and pensions as everyone else. Costs money; grievance slowly falls and old wounds heal. Nationalists grumble.', griev: -20, integ: 3, cost: 0.03, flee: 0.7, heal: true },
  autonomy: { label: 'Autonomy', blurb: 'They run their own affairs under your flag. Grievance and the insurgency fall fast, but a demand for independence builds, and only you can allow the vote.', griev: -28, integ: 1, cost: 0.01, flee: 0.6, heal: true },
  assimilate: { label: 'Assimilate', blurb: 'Your language in schools and offices, their culture pushed out. They integrate faster, but grievance rises sharply, more flee, and the world notices.', griev: 22, integ: 7, cost: 0.02, flee: 1.4, world: -0.15 },
  settle: { label: 'Settle your people there', blurb: 'Subsidised homes and land for your own people. They change the balance of the population, and any future vote. Grievance explodes, the insurgency gets a cause, their old country hates you for decades and free countries impose sanctions.', griev: 40, integ: 0, cost: 0.05, flee: 1.8, world: -0.5, vote: true, settle: 0.03 },
  expel: { label: 'Expel them', blurb: 'Drive them out. Within months the land is quiet and empty. It is a crime against humanity: the world turns on you, sanctions follow, and the refugees and their children will not forget.', griev: 45, integ: 0, cost: 0.02, flee: 0, world: -1, vote: true, expel: 0.15 },
};

export const OccupationMethods = {
  // ---------- The people there ----------
  /** Groups for land you have just taken. */
  peopleOccupy(o, nation) {
    const p = this.peoples;
    const e = this.economy;
    if (!p || !nation) return;
    const O = POP.occ;
    const me = this.country.stats.iso3;
    const data = PEOPLES[nation.iso];
    const hostility = clamp(-(nation.relation ?? 0) / 100, 0, 1);
    const freed = nation.autocracy && !this.regime;
    const wealth = clamp(Math.log10(Math.max(1, (nation.stats.gdp / Math.max(1, nation.stats.population)) / 1000)) / 2, 0, 1);
    const base = O.griev.base + O.griev.hostility * hostility + O.griev.perPush * (o.pushes || 0) - (freed ? O.griev.freed : 0);
    const list = [];
    let minor = 0;
    for (const x of data?.g || []) {
      if (x.k !== 'native' && x.k !== 'indig') continue;
      let frac;
      if (o.kind === 'annex') frac = x.s / 100;
      else if (x.d && o.dir && x.d === o.dir) frac = Math.min(0.8, (x.s / 100 / Math.max(0.05, o.share || 0.1)) * 0.7);
      else continue;
      if (frac < 0.01) continue;
      const kin = x.h === me;
      const oppressed = Math.max(0, (x.g ?? 25) - 30) * 0.6 + (['discriminated', 'persecuted'].includes(x.st) ? 10 : 0);
      list.push({ name: x.n, c: x.c, r: x.r, frac, dir: x.d, home: x.h || null, kin, griev: kin ? 15 : base - oppressed, integ: kin ? 60 : O.integ + 5, mem: kin ? 0 : (x.g ?? 25) / 100 * 0.6 });
      minor += frac;
    }
    const cult = cultureOf(nation.iso, nation.stats);
    list.unshift({ name: data?.m.n || `People of ${nation.name}`, c: cult.c, r: cult.r, frac: Math.max(0.05, 1 - minor), dir: o.dir, home: nation.iso, griev: base, integ: O.integ, mem: 0.15 + 0.35 * this.resistanceOf(data?.m.n, nation.iso) });
    o.groups = [];
    for (const x of list) {
      const dist = culturalDistance(x, p.majority);
      const resist = x.kin ? 0.1 : this.resistanceOf(x.name, x.home === nation.iso ? nation.iso : null);
      const F = O.prof;
      const g = this.addGroup({ name: x.name, kind: 'native', c: x.c, r: x.r, dir: x.dir || null, home: x.home, status: 'tolerated',
        share: (x.frac * o.pop) / Math.max(1, e.population), integ: x.integ, griev: clamp(x.griev + (x.kin ? 0 : O.griev.distance * dist + F.resistStart * (resist - F.resist0)), 5, 95), skill: 0.15 + 0.5 * wealth, arrive: 0 });
      g.prof = { resist, rural: 1 - wealth, mem: clamp(x.mem, 0, 1) };
      g.occ = o.id;
      g.start = g.griev; // where grievance began under your rule
      o.groups.push(g.id);
    }
    o.policy = 'martial';
    o.fled = 0;
    o.settlers = 0;
    o.pop0 = o.pop;
  },
  occGroups(o) { return (this.peoples?.groups || []).filter((g) => g.occ === o.id && g.share > 0); },
  /** Average grievance of the people there (weighted). */
  occGrievance(o) {
    const gs = this.occGroups(o);
    const t = gs.reduce((a, g) => a + g.share, 0);
    return t ? gs.reduce((a, g) => a + g.share * g.griev, 0) / t : 0;
  },
  /** Land handed back or lost: its people are no longer yours, and those who fled can go home. */
  dropOccupiedPeople(o) {
    for (const g of this.occGroups(o)) g.share = 0;
    if (o.fled) { o.pop += o.fled; o.fled = 0; }
  },

  // ---------- Pacification profiles ----------
  /** How fiercely a people has resisted occupiers (0–1): by name, else by their country, else the default. */
  resistanceOf(name, iso) { return GROUP_RESISTANCE[name] ?? (iso ? RESISTANCE[iso] : undefined) ?? POP.occ.prof.resist0; },
  /** A group's profile; groups from before profiles existed get one from what we know now. */
  occProfile(g, s) {
    if (!g.prof) {
      const n = this.diplomacy.nations[s.iso] || s.nation;
      const st = n?.stats;
      const wealth = st ? clamp(Math.log10(Math.max(1, (st.gdp / Math.max(1, st.population)) / 1000)) / 2, 0, 1) : 0.5;
      const resist = this.resistanceOf(g.name, g.home === s.iso ? s.iso : null);
      g.prof = { resist, rural: 1 - wealth, mem: 0.15 + 0.35 * resist };
    }
    return g.prof;
  },
  /** Is a hostile kin state arming this group? (their old country, or the homeland of a minority, next door and hostile) */
  armedBy(g, s) {
    const d = this.diplomacy;
    const iso = g.home && g.home !== this.country.stats.iso3 ? g.home : null;
    const n = iso && d.nations[iso];
    if (!n || n.territory || n.relation >= -30) return null;
    return s.kind === 'territory' || iso !== s.iso ? n : null;
  },
  /** How hard a group is to pacify: the recruiting multiplier from its profile. */
  occHardness(g, s) {
    const F = POP.occ.prof;
    const p = this.occProfile(g, s);
    return (0.6 + F.resistRecruit * p.resist) * (0.75 + F.rural * p.rural) * (this.armedBy(g, s) ? F.kinArm : 1);
  },
  /** The profile of a territory as a whole, for the player: a rating and the reasons. */
  occProfileSummary(s) {
    const gs = this.occGroups(s);
    const t = gs.reduce((a, g) => a + g.share, 0);
    if (!t) return null;
    const avg = (f) => gs.reduce((a, g) => a + g.share * f(g), 0) / t;
    const hard = avg((g) => this.occHardness(g, s));
    const p = { resist: avg((g) => this.occProfile(g, s).resist), rural: avg((g) => g.prof.rural), mem: avg((g) => g.prof.mem), dist: avg((g) => g.dist || 0) };
    const why = [];
    if (p.resist >= 0.7) why.push('a fierce tradition of resistance'); else if (p.resist <= 0.3) why.push('little tradition of armed resistance');
    if (p.rural >= 0.6) why.push('rugged, rural country that hides fighters'); else if (p.rural <= 0.25) why.push('cities that are easier to police');
    if (p.mem >= 0.5) why.push('long memories of past wrongs'); 
    if (p.dist >= 0.6) why.push('a culture far from yours');
    const armed = gs.map((g) => this.armedBy(g, s)).find(Boolean);
    if (armed) why.push(`weapons and fighters from ${armed.name}`);
    const label = hard < 0.85 ? 'Easier to pacify' : hard < 1.15 ? 'Moderate' : hard < 1.6 ? 'Hard to pacify' : 'Very hard to pacify';
    return { hard, label, why, ...p };
  },

  /** Monthly, for each territory you hold: grievance, integration, recruits, people fleeing and returning. */
  stepOccupation(x) {
    const s = x.s;
    const e = this.economy;
    const d = this.diplomacy;
    const O = POP.occ;
    if (!s.groups) return;
    const P = OCC_POLICIES[s.policy || 'martial'];
    const gs = this.occGroups(s);
    const years = (this.month - (s.policyAt ?? s.since)) / 12;
    const approach = s.approach === 'ironFist' ? 15 : s.approach === 'heartsMinds' ? -8 : 0;
    const killed = Math.min(15, (s.civilians || 0) / 2000);
    const F = O.prof;
    // Memory: killings, the iron fist, settlement and expulsion are not forgotten.
    const civ = (s.civilians || 0) - (s.civSeen ?? s.civilians ?? 0);
    s.civSeen = s.civilians || 0;
    const memAdd = F.memCiv * Math.max(0, civ) / 1000 + (s.approach === 'ironFist' ? F.memIron : 0) + (s.policy === 'settle' ? F.memSettle : 0) + (s.policy === 'expel' ? F.memExpel : 0);
    let pull = 0;
    let all = 0;
    for (const g of gs) {
      const pf = this.occProfile(g, s);
      pf.mem = clamp(pf.mem + memAdd, 0, 1);
      const heal = P.heal ? Math.min(15, years * O.griev.heal) * (1 - F.memHeal * pf.mem) : 0;
      const target = clamp(Math.max(F.memFloor * pf.mem, g.start + P.griev + approach + killed - heal + (s.status === 'commonwealth' ? -10 : 0)), 0, 100);
      g.griev += (target - g.griev) * O.griev.speed;
      g.integ = clamp(g.integ + P.integ * (1 - 0.5 * g.dist) * (0.75 + F.urbanInteg * (1 - pf.rural)) / 12, 0, 95);
      // The insurgency recruits from the aggrieved, faster among peoples who are hard to pacify.
      pull += g.share * Math.max(0, g.griev - 45) / 55 * this.occHardness(g, s);
      all += g.share;
    }
    const griev = this.occGrievance(s);
    const old = d.nations[s.iso];
    const recruit = O.recruit * (all ? pull / all : 0) * (s.status === 'commonwealth' ? 0.5 : 1) * (s.policy === 'expel' ? 0.3 : 1);
    if (recruit > 0 && !s.lost) s.unrest = Math.min(1, s.unrest + recruit);
    // Running costs, and what the world thinks.
    if (P.cost) e.debt += (s.gdp || 0) * P.cost / 12;
    if (P.world) {
      for (const n of Object.values(d.nations)) if (!n.autocracy && !n.territory) d.nudge(n.iso, P.world);
      if (old) d.nudge(old.iso, P.world * 3);
    }
    // People flee harsh rule and fighting; some come back once it's calm.
    const pop = gs.reduce((a, g) => a + g.share, 0) * e.population;
    let flee = (O.flee.base + O.flee.unrest * s.unrest) * P.flee / 12;
    if (P.expel) flee = P.expel;
    s.fleeRate = 0;
    if (flee > 0 && pop > 0) {
      const gone = pop * flee;
      s.fleeRate = gone * 12; // a year, for the Migration map
      for (const g of gs) g.share *= 1 - flee;
      e.population -= gone;
      s.fled = (s.fled || 0) + gone;
      s.gdp = (s.gdp || 0) * (1 - flee * 0.6);
      s.pop = Math.max(0, s.pop - gone);
      if (P.expel) s.unrest *= 0.9;
    }
    if (s.fled > 0 && s.unrest < 0.15 && P.heal && gs.length) {
      const back = s.fled * O.ret / 12;
      const t = gs.reduce((a, g) => a + g.share, 0) || 1;
      for (const g of gs) g.share += (back / e.population) * (g.share / t);
      e.population += back;
      s.fled -= back;
      s.pop += back;
    }
    // Settlers: your own people moving in (from elsewhere in your country, so the total doesn't change).
    if (P.settle) {
      const moved = (s.pop0 || s.pop) * P.settle / 12;
      s.settlers = (s.settlers || 0) + moved;
      s.pop += moved;
    }
    // Self-rule: a demand for independence builds with grievance; only you can allow the vote.
    if (s.policy === 'autonomy' && s.status !== 'commonwealth') {
      s.resent = clamp((s.resent ?? 0.1) + O.resent * Math.max(-10, griev - 25) / 30, 0, 1);
      if (s.resent > 0.55 && this.month - (s.lastVote ?? -99) >= 24) this.referendumPrompt(x);
    }
  },

  /** How the people of a territory would vote on leaving (0–1): grievance for, integration and settlers against. */
  landVote(o) {
    const e = this.economy;
    const gs = this.occGroups(o);
    let yes = 0;
    let all = 0;
    for (const g of gs) {
      const n = g.share * e.population;
      yes += n * clamp(0.1 + 0.8 * g.griev / 100 - 0.3 * g.integ / 100, 0.02, 0.97);
      all += n;
    }
    yes += (o.settlers || 0) * 0.03;
    all += o.settlers || 0;
    return all ? clamp(yes / all + (rand() - 0.5) * 0.08, 0.02, 0.98) : 0.5;
  },

  // ---------- Your choices ----------
  occPolicyCheck(key, pol) {
    const x = this.insurgency(key);
    const P = OCC_POLICIES[pol];
    if (!x || !P || x.kind === 'puppet' || !x.s.groups) return { ok: false, why: 'Not available.' };
    if ((x.s.policy || 'martial') === pol) return { ok: false, why: 'Already in force.' };
    if (x.s.status === 'commonwealth' && pol !== 'equal' && pol !== 'autonomy') return { ok: false, why: 'A self-governing territory runs its own affairs.' };
    if (x.s.policy === 'expel') return { ok: false, why: 'There is almost no one left to rule.' };
    const cost = P.vote ? POP.occ.harshCapital : POP.occ.policyCapital;
    if (this.capital < cost) return { ok: false, why: `Needs ⚡${cost}.`, cost };
    return { ok: true, cost, vote: P.vote && !this.regime };
  },
  /** Votes a harsh occupation law would get (estimate, before the noise). */
  occLawLean(pol) {
    // Few legislators will put their name to this, even out of loyalty.
    const lean = pol === 'settle' ? { national: 0.3, centre: -0.4, liberty: -0.55, workers: -0.55, green: -0.75 } : { national: -0.25, centre: -0.75, liberty: -0.85, workers: -0.85, green: -0.95 };
    return (m) => (lean[partyBase(m.party)] ?? -0.4) + 0.3 * m.relationship + (m.party === this.leaderParty ? 0.12 : 0);
  },
  occLawVotes(pol) { const f = this.occLawLean(pol); return this.members.filter((m) => f(m) > 0).length; },
  setOccPolicy(key, pol) {
    const chk = this.occPolicyCheck(key, pol);
    if (!chk.ok) return chk.why;
    const x = this.insurgency(key);
    const s = x.s;
    const d = this.diplomacy;
    const P = OCC_POLICIES[pol];
    this.capital -= chk.cost;
    const place = this.coinPlace(x);
    if (chk.vote) {
      const f = this.occLawLean(pol);
      const result = tally(this.members, (m) => f(m) + (rand() - 0.5) * 0.4);
      const passed = result.yes > SEATS / 2;
      this.prompts.push({ type: 'vote', title: passed ? 'Law passed' : 'Law defeated', passed, result, lines: [`${P.label}: ${place}`], needed: 51 });
      if (!passed) {
        for (const n of Object.values(d.nations)) if (!n.autocracy && !n.territory) d.nudge(n.iso, -2);
        const msg = `The legislature voted ${result.yes}–${result.no} against: ${P.label.toLowerCase()} in ${place}. The debate alone was reported around the world.`;
        this.log(msg, 'bad');
        return msg;
      }
    }
    s.policy = pol;
    s.policyAt = this.month;
    if (pol === 'autonomy') s.autonomy = true;
    // Parties at home.
    for (const m of this.members || []) {
      const b = partyBase(m.party);
      const dv = { equal: { national: -0.03 }, autonomy: { national: -0.05 }, assimilate: { national: 0.04, green: -0.04, liberty: -0.03 },
        settle: { national: 0.08, green: -0.12, liberty: -0.1, workers: -0.08, centre: -0.05 }, expel: { national: 0.03, green: -0.2, liberty: -0.18, workers: -0.15, centre: -0.12 } }[pol]?.[b];
      if (dv) m.relationship = clamp(m.relationship + dv, -1, 1);
    }
    const old = d.nations[s.iso];
    let msg = `${place}: ${P.label.toLowerCase()}.`;
    if (pol === 'settle') {
      for (const n of Object.values(d.nations)) if (!n.autocracy && !n.territory) { d.nudge(n.iso, -10); if (n.relation < -25 && n.gdp > this.economy.gdp * 0.05) n.sanctionsUs = true; }
      if (old) { d.nudge(old.iso, -30); old.base0 -= 25; d.refreshBases(); }
      s.unrest = Math.min(1, s.unrest + 0.15);
      msg = `The first settlers are moving into ${place}, with subsidised homes and land. Its people are in uproar, and free countries are drawing up sanctions.`;
      markOther(this, { kind: 'occupation', icon: '🏘️', title: `Settlement of ${place} begins`, imp: 3, iso: s.iso });
    }
    if (pol === 'expel') {
      for (const n of Object.values(d.nations)) if (!n.territory) { d.nudge(n.iso, n.autocracy ? -10 : -25); if (!n.autocracy && n.relation < -20) n.sanctionsUs = true; }
      if (old) { d.nudge(old.iso, -60); old.base0 -= 50; d.refreshBases(); }
      if (!this.regime) this.economy.addScandal(10);
      msg = `Your forces have begun driving the people of ${place} from their homes. Columns of refugees are crossing the border. The world calls it ethnic cleansing.`;
      markOther(this, { kind: 'occupation', icon: '⚠️', title: `Expulsion of the people of ${place}`, imp: 3, iso: s.iso });
    }
    this.log(msg, pol === 'settle' || pol === 'expel' || pol === 'assimilate' ? 'bad' : '');
    return msg;
  },

  // ---------- Making it part of your country ----------
  integrateCheck(key) {
    const x = this.insurgency(key);
    const O = POP.occ;
    if (!x || x.kind === 'puppet' || !x.s.groups) return { ok: false, why: 'Not available.' };
    const held = this.month - x.s.since;
    if (held < O.integrateAfter) return { ok: false, why: `You must hold it for ${O.integrateAfter / 12} years first (${Math.ceil((O.integrateAfter - held) / 12)} to go).` };
    if (x.s.unrest > O.integrateUnrest) return { ok: false, why: 'The insurgency there must be put down first.' };
    if ((x.s.resent ?? 0) > 0.55) return { ok: false, why: 'They are demanding a vote on independence.' };
    if (this.capital < O.integrateCapital) return { ok: false, why: `Needs ⚡${O.integrateCapital}.` };
    return { ok: true, vote: !this.regime };
  },
  /** Ask the people there whether they want to join (decided by population). */
  consentCheck(key) {
    const x = this.insurgency(key);
    if (!x || x.kind === 'puppet' || !x.s.groups) return { ok: false, why: 'Not available.' };
    if (this.month - x.s.since < POP.occ.integrateAfter / 2) return { ok: false, why: 'Too soon after the war for a fair vote.' };
    if (x.s.consent && this.month - x.s.consent.month < 36) return { ok: false, why: 'They voted recently.' };
    if (this.capital < POP.occ.consentCapital) return { ok: false, why: `Needs ⚡${POP.occ.consentCapital}.` };
    return { ok: true };
  },
  holdJoinVote(key) {
    const chk = this.consentCheck(key);
    if (!chk.ok) return chk.why;
    const x = this.insurgency(key);
    this.capital -= POP.occ.consentCapital;
    const yes = 1 - this.landVote(x.s);
    x.s.consent = { yes, month: this.month };
    const place = this.coinPlace(x);
    if (yes <= 0.5) for (const g of this.occGroups(x.s)) g.griev = Math.min(100, g.griev + 3);
    const msg = yes > 0.5 ? `${Math.round(yes * 100)}% in ${place} voted to join your country. The legislature and the world will find it easier to accept.` : `Only ${Math.round(yes * 100)}% in ${place} voted to join. Forcing it through now would be hard to justify.`;
    this.log(msg, yes > 0.5 ? 'good' : 'bad');
    return msg;
  },
  integrateVotes(key) {
    const x = this.insurgency(key);
    const f = this.integrateLean(x);
    return this.members.filter((m) => f(m) > 0).length;
  },
  integrateLean(x) {
    const lean = { national: 0.45, centre: 0.15, liberty: -0.05, workers: -0.15, green: -0.35 };
    const griev = this.occGrievance(x.s);
    const c = x.s.consent;
    const consent = c ? (c.yes > 0.5 ? 0.3 : -0.35) : 0;
    return (m) => (lean[partyBase(m.party)] ?? 0) - (griev - 40) / 80 + consent + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0);
  },
  /** Make the land part of your country. */
  integrateLand(key) {
    const chk = this.integrateCheck(key);
    if (!chk.ok) return chk.why;
    const x = this.insurgency(key);
    const s = x.s;
    const d = this.diplomacy;
    this.capital -= POP.occ.integrateCapital;
    const place = this.coinPlace(x);
    if (chk.vote) {
      const f = this.integrateLean(x);
      const result = tally(this.members, (m) => f(m) + (rand() - 0.5) * 0.4);
      const passed = result.yes > SEATS / 2;
      this.prompts.push({ type: 'vote', title: passed ? 'Law passed' : 'Law defeated', passed, result, lines: [`Make ${place} part of the country`], needed: 51 });
      if (!passed) { const msg = `The legislature voted ${result.yes}–${result.no} against making ${place} part of the country. It stays under occupation.`; this.log(msg, 'bad'); return msg; }
    }
    s.integrated = true;
    s.integratedAt = this.month;
    const status = { equal: 'equal', autonomy: 'protected', assimilate: 'tolerated', settle: 'discriminated', expel: 'discriminated', martial: 'tolerated' }[s.policy || 'martial'];
    const ctx = this.integContext();
    for (const g of this.occGroups(s)) {
      // From now on they are one of your own minorities, measured from where they stand today.
      g.occ = null; g.annexed = s.id; g.status = status; g.status0 = status;
      g.griev0 = g.griev; g.integ0 = g.integ; g.skill0 = g.skill; g.jf0 = 1.3;
      g.f0 = Math.max(0.01, this.integFactor(g, ctx));
    }
    const consented = s.consent?.yes > 0.5;
    const old = d.nations[s.iso];
    if (old) { d.nudge(old.iso, consented ? -5 : -25); old.base0 -= consented ? 5 : 20; d.refreshBases(); }
    if (!consented) for (const n of Object.values(d.nations)) if (!n.autocracy && !n.territory) d.nudge(n.iso, -4);
    const name = s.region ? `${s.region[0].toUpperCase()}${s.region.slice(1)}` : s.kind === 'annex' ? s.nation?.name ?? s.name : s.dir ? sideName(s.iso, old?.name ?? s.name, s.dir) : s.name.replace(/ \(.*\)$/, '');
    s.name = name;
    const msg = `${name} is now part of your country.${consented ? ' Its people voted for it, and most of the world accepts it.' : ` ${old ? old.name : 'Much of the world'} refuses to recognise it.`} Its people are now one of your own minorities.`;
    this.log(msg, 'good');
    markOther(this, { kind: 'occupation', icon: '🗺️', title: `${name} made part of the country`, imp: 3, iso: s.iso, good: true });
    this.applyPeopleFx();
    return msg;
  },
  /** Land you have made part of your country. */
  get integratedLand() { return (this.occupied || []).filter((o) => o.integrated && !o.lost); },

  // ---------- Your own homeland minorities ----------
  /** Monthly: a minority with a homeland, aggrieved long enough, demands a vote on independence. */
  stepHomelands() {
    const p = this.peoples;
    const H = POP.occ.homeland;
    for (const g of p.groups) {
      if (g.occ || g.kind === 'imm' || !g.dir || g.share < 0.01 || NO_HOMELAND.has(g.name)) continue;
      g.angry = g.griev >= H.griev ? (g.angry || 0) + 1 : Math.max(0, (g.angry || 0) - 1);
      if (g.angry >= H.months && this.month - (g.lastDemand ?? -999) >= H.every) {
        g.lastDemand = this.month;
        this.eventState.followUps.push({ id: 'independenceDemand', at: this.month, data: { id: g.id } });
      }
    }
  },
  /** How the homeland of one of your minorities would vote (0–1). */
  homelandVote(g) {
    const H = POP.occ.homeland;
    const lean = clamp(0.1 + 0.8 * g.griev / 100 - 0.3 * g.integ / 100, 0.02, 0.97);
    return clamp(H.region * lean + (1 - H.region) * 0.05 + (rand() - 0.5) * 0.08, 0.02, 0.98);
  },
  /** The homeland votes to leave: it becomes a new country. */
  secede(g, name) {
    const e = this.economy;
    const me = this.country.stats.iso3;
    const share = Math.min(0.4, g.share * 1.15); // the homeland: mostly them, with some others living there
    const o = { iso: me, pop: e.population * share, gdp: e.gdp * share * 0.9, share, dir: g.dir, name: g.name };
    name = name || (g.name.split(' ').length <= 2 ? `Republic of the ${g.name}` : breakawayNames(me, this.country.name, compassFrom(this.diplomacy.home, this.splitCentre(o)))[0]);
    e.cede(share);
    for (const x of this.peoples.groups) if (x !== g && x.dir === g.dir && x.kind !== 'imm') x.share *= 0.5;
    g.share = 0;
    const n = this.splitRegion(o, name);
    markOther(this, { kind: 'people', icon: '🏳️', title: `${n.name} becomes independent`, imp: 3, iso: n.iso });
    this.applyPeopleFx();
    return n;
  },

  // ---------- Pushing for more in a war ----------
  /** Can you widen a territory war you're winning? */
  pushCheck(w) {
    const C = POP.occ.push;
    if (!w || w.over || w.attacker !== 'player' || w.goal !== 'territory' || !w.region) return { ok: false, why: '' };
    if (w.progress < C.need) return { ok: false, why: `You must be at least ${C.need}% of the way to your goal.` };
    if ((w.mood ?? 0) <= 0) return { ok: false, why: 'The war is no longer popular at home.' };
    if (w.region.f >= C.maxF - 1e-9) return { ok: false, why: 'You already aim for as much as you could hold.' };
    const cost = C.capital * ((w.pushes || 0) + 1);
    if (this.capital < cost) return { ok: false, why: `Needs ⚡${cost}.`, cost };
    return { ok: true, cost };
  },
  pushForMore(warId) {
    const w = this.wars.find((x) => x.id === warId);
    const chk = this.pushCheck(w);
    if (!chk.ok) return chk.why;
    const C = POP.occ.push;
    this.capital -= chk.cost;
    w.region0 ??= { ...w.region };
    const f0 = w.region.f;
    const sizes = [['border', 0.06], ['province', 0.12], ['large', 0.22]];
    const i = sizes.findIndex(([k]) => k === w.region.size);
    if (i >= 0 && i < sizes.length - 1) { w.region.size = sizes[i + 1][0]; w.region.f = sizes[i + 1][1]; } else w.region.f = Math.min(C.maxF, w.region.f + C.step);
    w.region.difficulty *= 1.12;
    w.pushes = (w.pushes || 0) + 1;
    // Further to go, and they fight harder for land they never expected to lose.
    w.progress = w.progress * f0 / w.region.f;
    const n = this.diplomacy.nations[w.defender];
    this.worldReaction(w.defender, 8 * w.pushes, false);
    if (n?.forces) n.forces.power *= 1.05;
    // The legislature wasn't asked: the opposition, and the left and liberals most, resent it.
    for (const m of this.members || []) {
      const b = partyBase(m.party);
      const dv = m.party === this.leaderParty || b === 'national' ? 0 : (b === 'green' || b === 'liberty' || b === 'workers' ? -0.06 : -0.03) * w.pushes;
      if (dv) m.relationship = clamp(m.relationship + dv, -1, 1);
    }
    const msg = `You widened the war: your forces will now take ${Math.round(w.region.f * 100)}% of ${n?.name ?? 'their country'}. Its people will be harder to rule, the world is alarmed, and many legislators are angry they weren't asked.`;
    this.log(msg, 'bad');
    markOther(this, { kind: 'war', icon: '➕', title: `War widened: ${this.warName(w)}`, imp: 2, iso: w.defender });
    return msg;
  },
};
export { fmt as fmtPeople };
