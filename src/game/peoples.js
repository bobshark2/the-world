// Peoples: who lives in the country, how newcomers settle in, and what happens when they don't.
//
// Each country has a majority and a few groups (peoplesData.js): old minorities with their own region,
// indigenous peoples, and immigrants and their children. Every group has a share of the population,
// how integrated it is (0–100), how aggrieved (0–100), a mix of incomes (`skill`: the share in middle or
// higher incomes), and how the state treats it (protected … persecuted).
//
// New arrivals come in through the Immigration, Skilled work visas and Refugee intake laws. Skilled
// arrivals earn more, find work and integrate fast; low-income arrivals and refugees take longer. Integration
// speeds up with jobs, language and job programs, a path to citizenship and fair treatment, and slows when
// arrivals outrun what the country can absorb, when a group is large and concentrated, or culturally far
// from the majority. People who don't integrate, and are poor and out of work, raise crime and social
// tension; tension feeds nationalist parties. Every effect is measured against 2026, so a new game starts
// where it always did. Tunables: econConfig.js POP.
import { POP } from './econConfig.js';
import { PEOPLES, IMMIGRANT_NATIONS, defaultMajority } from './peoplesData.js';
export { peopleLaws } from './peoplesData.js';
import { partyBase } from './policies.js';
import { markOther } from './timeline.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const STATUSES = ['protected', 'equal', 'tolerated', 'discriminated', 'persecuted'];
export const STATUS_LABEL = { protected: 'Protected', equal: 'Equal', tolerated: 'Tolerated', discriminated: 'Discriminated', persecuted: 'Persecuted' };
export const STATUS_BLURB = {
  protected: 'Its language, schools and culture are funded; seats or quotas guarantee it a voice; its region may run its own affairs. Grievance falls, but it costs money and nationalists object.',
  equal: 'The same rights and duties as everyone else.',
  tolerated: 'Equal on paper, second-class in practice: few state jobs, little say, police suspicion.',
  discriminated: 'Barred from jobs, its language restricted, watched and profiled. Nationalists cheer; the group seethes, emigrates or radicalises, and other countries take note.',
  persecuted: 'Mass arrests, camps, forced assimilation. Only a dictatorship can do this, and the world will not forget it.',
};
export const KIND_LABEL = { native: 'Old minority', indig: 'Indigenous people', imm: 'Immigrants and their children' };

const RELATED = [['west', 'slav', 'latin', 'jewish'], ['arab', 'iran', 'turkic'], ['easia', 'seasia'], ['sasia', 'iran']];
/** How far apart two cultures are (0 = the same, 1 = very far): language family, then religion. */
export function culturalDistance(a, b) {
  let d = a.c === b.c ? 0.1 : RELATED.some((s) => s.includes(a.c) && s.includes(b.c)) ? 0.35 : a.c === 'mixed' || b.c === 'mixed' ? 0.5 : 0.65;
  if (a.r !== b.r) d += ['secular', 'christian'].includes(a.r) && ['secular', 'christian'].includes(b.r) ? 0.05 : 0.25;
  return clamp(d, 0, 1);
}

export const PeoplesMethods = {
  /** The groups a country starts with (from the data, or a simple majority and immigrants). */
  initPeoples() {
    const stats = this.country.stats;
    const data = PEOPLES[stats.iso3];
    const majority = { name: data?.m.n || `${this.country.name} majority`, ...defaultMajority(stats), ...(data ? { c: data.m.c, r: data.m.r } : {}) };
    const perHead = stats.gdp / Math.max(1, stats.population);
    const list = data ? data.g : [{ n: 'Immigrants', s: perHead > 30000 ? 10 : perHead > 8000 ? 3 : 1.5, k: 'imm', c: 'mixed', r: 'mixed', d: 'S', st: 'equal', a: 100, sk: 0.4, g: 25, i: 50 }];
    this.peoples = { majority, groups: [], seq: 0, rate: 0, habit: 0, tension: 0, tension0: 0, unint0: 0, aggr0: 0, unint: 0, aggr: 0, backlash: 0, gu0: {} };
    const p = this.peoples;
    for (const x of list) {
      this.addGroup({ name: x.n, kind: x.k, c: x.c, r: x.r, dir: x.d || null, home: x.h || null, status: x.st || 'equal',
        share: x.s / 100, integ: x.i ?? (x.k === 'imm' ? 50 : 85), griev: x.g ?? 25, skill: x.sk ?? 0.4, arrive: x.a || 0, part: x.part || null });
    }
    const rates = this.arrivalRates();
    // Arrivals need somewhere to go: a country with no immigrant groups gets one, as if it had taken in
    // people at today's pace for some years.
    if (rates.total > 0 && !this.receivers().length) {
      this.addGroup({ name: 'Recent immigrants', kind: 'imm', c: 'mixed', r: 'mixed', share: Math.max(0.003, rates.total * 8), integ: 45, griev: 22, skill: 0.35, arrive: 100 });
    }
    p.rate = p.habit = rates.total;
    // 2026 is the steady state: today's arrivals, integration and children joining the majority balance
    // out, so only a change from today's laws and conditions moves things.
    const ctx = this.integContext(rates);
    const flows = this.arrivalFlows(rates);
    for (const g of p.groups) {
      g.gu = this.groupUnemployment(g);
      p.gu0[g.id] = g.gu;
      g.jf0 = g.gu / Math.max(0.1, this.economy.unemployment);
      g.f0 = this.integFactor(g, ctx);
      const fl = flows.get(g);
      if (g.kind === 'imm' && fl && fl.amount > 0 && g.share > 0) {
        const a = fl.amount;
        g.mrate = a / g.share; // children and the well settled who stop counting as immigrants (a year)
        const k = (a * (95 - fl.integ)) / (g.share * Math.max(1, 100 - g.integ));
        g.cal = clamp((k * 100) / (POP.rate.imm * Math.max(0.01, g.f0)), 0.05, 40);
        g.skillRate = Math.max(0, (a * (g.skill - fl.skill)) / (g.share * Math.max(0.05, 0.95 - g.skill)));
      }
    }
    this.initMigration(); // routes, today's undocumented, emigration (migration.js)
    const ix = this.peopleIndex();
    p.unint0 = p.unint = ix.unint;
    p.aggr0 = p.aggr = ix.aggr;
    p.tension0 = p.tension = clamp(10 + 0.8 * (POP.tension.unint * ix.unint + POP.tension.aggrieved * ix.aggr), 5, 70);
    this.applyPeopleFx();
  },
  addGroup(x) {
    const p = this.peoples;
    const g = { id: ++p.seq, dir: null, home: null, status: 'equal', arrive: 0, ...x };
    g.dist = culturalDistance(g, p.majority);
    g.status0 = g.status; g.integ0 = g.integ; g.griev0 = g.griev; g.skill0 = g.skill; g.share0 = g.share;
    g.f0 = g.f0 ?? 1; g.cal = g.cal ?? null; g.mrate = g.mrate ?? 0; g.skillRate = g.skillRate ?? 0;
    p.groups.push(g);
    return g;
  },
  /** Immigrant groups that new arrivals join. */
  receivers() { return this.peoples.groups.filter((g) => g.kind === 'imm' && g.arrive > 0 && g.status !== 'persecuted'); },
  /** Where this year's arrivals go: Map(group → { amount (share of population a year), integ, skill }). */
  arrivalFlows(rates) {
    const out = new Map();
    let recv = this.receivers();
    if (!recv.length && rates.total > 0) recv = [this.newcomerGroup()];
    const w = recv.reduce((a, g) => a + (g.arrive || 1), 0);
    for (const g of recv) {
      const share = (g.arrive || 1) / w;
      let amount = 0; let integ = 0; let skill = 0;
      for (const kind of ['low', 'skilled', 'refugee']) {
        const a = rates[kind] * share;
        amount += a;
        integ += a * POP.startInteg[kind] * (1 - 0.5 * g.dist);
        skill += a * POP.startSkill[kind];
      }
      if (amount > 0) out.set(g, { amount, integ: integ / amount, skill: skill / amount });
    }
    return out;
  },
  /** What integration depends on this month (shared by every group). */
  integContext(rates = this.arrivalRates()) {
    const cap = this.absorbCapacity();
    return { pol: this.economy.policy, u: this.economy.unemployment, u0: this.economy.start.unemployment, overload: 1 / (1 + POP.overload * Math.max(0, rates.total / Math.max(1e-5, cap) - 1)) };
  },
  /** How fast a group integrates, before its own pace (laws, jobs, treatment, culture, size, crowding). */
  integFactor(g, { pol, u, u0, overload }) {
    const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
    const native = g.kind !== 'imm';
    // Jobs: when work is scarce (national unemployment above 2026), the least settled feel it most.
    const jobs = clamp(1 - (u - u0) * (g.jf0 ?? 1) / 15, 0.4, 1.2);
    const conc = 1 / (1 + POP.concentration * Math.max(0, g.share - 0.03));
    return at(POP.programs, pol.integration) * at(POP.citizenship, pol.citizenship) * at(POP.model, pol.integrationModel)
      * at(POP.benefits, pol.migrantBenefits) * POP.status[g.status] * (1 - POP.distance * g.dist)
      * (1 + POP.skillSpeed * g.skill) * jobs * conc * (native ? 1 : overload) * (1 - Math.max(0, g.griev - 40) / 100);
  },

  /** Arrivals a year, as shares of the population: { low, skilled, refugee, total }. */
  arrivalRates() {
    const e = this.economy;
    const p = e.policy;
    const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
    const perHead = e.gdp / Math.max(1, e.population);
    let pull = clamp((Math.log10(Math.max(100, perHead)) - POP.pullFrom) / POP.pullSpan, 0.05, POP.pullMax);
    if (this.regime) pull *= POP.regimePull;
    const low = at(POP.arrive.low, p.immigration) * pull * (1 + POP.benefitPull * (p.migrantBenefits ?? 1));
    const skilled = at(POP.arrive.skilled, p.skilledVisas) * pull;
    const refugee = at(POP.arrive.refugee, p.refugees);
    return { low, skilled, refugee, total: low + skilled + refugee };
  },
  /** What the country can absorb in a year without strain (share of the population). */
  absorbCapacity() {
    const e = this.economy;
    const C = POP.capacity;
    const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
    let cap = (C.base + (IMMIGRANT_NATIONS.includes(this.country.stats.iso3) ? C.nation : 0)) * at(C.programs, e.policy.integration);
    if (e.unemployment > e.start.unemployment + 2) cap *= C.slump;
    return cap;
  },
  groupUnemployment(g) {
    const u = this.economy.unemployment;
    return u * (1 + POP.jobGap * (1 - g.skill) * (1 - g.integ / 100));
  },
  /** Unintegrated low-income people, and aggrieved people, as points of the population. */
  peopleIndex() {
    const u = this.economy.unemployment;
    let unint = 0;
    let aggr = 0;
    for (const g of this.peoples.groups) {
      if (g.occ) continue; // people in occupied land weigh on the occupation, not on your streets (occupation.js)
      const s = g.share * 100 * (g.annexed ? 0.5 : 1); // annexed land's people: a minority in its own homeland
      unint += s * (1 - g.integ / 100) * (1 - 0.75 * g.skill) * (1 + Math.max(0, (g.gu ?? u) - u) / 10);
      aggr += s * Math.max(0, g.griev - 30) / 70;
    }
    // People without papers: no legal work, no help, no way to settle in.
    const undoc = this.undocShare * 100;
    unint += undoc * POP.illegal.crime;
    aggr += undoc * Math.max(0, POP.illegal.griev - 30) / 70;
    return { unint, aggr };
  },
  /** Immigrants and their children, as a share of the population. */
  get immigrantShare() { return (this.peoples?.groups || []).filter((g) => g.kind === 'imm').reduce((a, g) => a + g.share, 0); },
  peopleGroup(id) { return this.peoples?.groups.find((g) => g.id === id); },
  /** A group that takes in arrivals with nowhere else to go (after its old immigrants were driven out). */
  newcomerGroup() {
    const p = this.peoples;
    return p.groups.find((x) => x.name === 'Recent immigrants' && x.kind === 'imm')
      || this.addGroup({ name: 'Recent immigrants', kind: 'imm', c: 'mixed', r: 'mixed', share: 0, integ: 20, griev: 25, skill: 0.3, arrive: 100 });
  },
  /** Monthly: arrivals, integration, grievance, leaving, and what it all does. */
  stepPeoples() {
    const p = this.peoples;
    if (!p) return;
    const e = this.economy;
    const pol = e.policy;
    const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
    this.stepMigration(); // undocumented people, refugee crises, emigration (migration.js)
    // ---- Arrivals ----
    const rates = this.arrivalRates();
    p.rate = rates.total + (p.crisisRate || 0); // refugees from a crisis next door count towards the pace people notice
    p.habit += (p.rate - p.habit) * POP.habit;
    const flows = this.arrivalFlows(rates);
    for (const [g, fl] of flows) {
      const amount = fl.amount / 12;
      const tot = g.share + amount;
      g.integ = (g.integ * g.share + fl.integ * amount) / tot;
      g.skill = (g.skill * g.share + fl.skill * amount) / tot;
      g.share = tot;
    }

    // ---- Integration and grievance ----
    const ctx = this.integContext(rates);
    const st0 = e.start.policy;
    const G = POP.griev;
    for (const g of p.groups) {
      if (g.share <= 0 || g.occ) continue; // occupied land is ruled by its own policy (occupation.js)
      g.gu = this.groupUnemployment(g);
      const native = g.kind !== 'imm';
      const f = this.integFactor(g, ctx);
      if (g.cal != null) {
        // Immigrant groups with arrivals: newcomers settle in at a pace set by the factors above.
        g.integ = clamp(g.integ + POP.rate.imm * g.cal * f * (100 - g.integ) / 100 / 12, 0, 99);
        // Their children, and the well settled, stop counting as immigrants (faster the better they've done).
        const m = g.share * g.mrate * clamp(g.integ / Math.max(1, g.integ0), 0.3, 1.5) / 12;
        if (m > 0 && m < g.share) {
          g.integ = clamp((g.integ * g.share - 95 * m) / (g.share - m), 0, 99);
          g.share -= m;
        }
        g.skill = clamp(g.skill + g.skillRate * (f / Math.max(0.01, g.f0)) * (0.95 - g.skill) / 12, 0, 0.95);
      } else {
        // Everyone else holds steady unless conditions change from 2026.
        const speed = native ? POP.rate.native : POP.rate.imm;
        g.integ = clamp(g.integ + speed * (f / Math.max(0.01, g.f0) - 1) * (100 - g.integ) / 100 / 12, 0, 99);
      }
      // Grievance: how the group is treated, compared with 2026.
      const modelG = (i) => at(G.model, i) * g.dist * (native ? 1.5 : 1);
      const visible = g.dist > 0.3 ? 1 : 0.3;
      const target = clamp(g.griev0
        + G.status[g.status] - G.status[g.status0]
        + modelG(pol.integrationModel) - modelG(st0.integrationModel)
        + G.profiling * visible * ((pol.profiling ?? 1) - (st0.profiling ?? 1))
        + G.jobs * Math.max(-5, (e.unemployment - e.start.unemployment) * (g.jf0 ?? 1))
        + (native ? 0 : G.noCitizenship * ((pol.citizenship === 0 ? 1 : 0) - (st0.citizenship === 0 ? 1 : 0)))
        + (native ? 0 : G.deport * ((pol.deportations ?? 1) - (st0.deportations ?? 1)))
        + (g.status === 'protected' ? 0 : p.backlash * visible), 0, 100);
      g.griev += (target - g.griev) * G.speed;
      // Leaving: the persecuted and discriminated emigrate; well-integrated immigrants join the majority.
      const leave = POP.leave[g.status] || 0;
      if (leave) {
        const gone = g.share * leave / 12;
        g.share -= gone;
        e.population *= 1 - gone;
      }
    }
    p.backlash *= 0.92;
    this.stepHomelands?.(); // minorities with a homeland may demand a vote on independence (occupation.js)

    // ---- What it does ----
    const ix = this.peopleIndex();
    p.unint = ix.unint;
    p.aggr = ix.aggr;
    const T = POP.tension;
    const pace = Math.max(0, p.rate - p.habit) * 100; // points of the population a year above what people are used to
    const undocUp = (this.undocShare - (p.undoc0 || 0)) * 100; // native anxiety about people without papers
    const raw = T.unint * (ix.unint - p.unint0) + T.aggrieved * (ix.aggr - p.aggr0) + T.pace * pace + T.crime * (e.crime - 100) + POP.illegal.tension * undocUp;
    p.tension += (clamp(p.tension0 + raw, 0, 100) - p.tension) * T.speed;
    this.applyPeopleFx();
  },

  /** Hand the economy what peoples do to crime, jobs, approval and the budget (all relative to 2026). */
  applyPeopleFx() {
    const p = this.peoples;
    const e = this.economy;
    if (!p || !e) return;
    let minority = 0;
    for (const g of p.groups) {
      if (g.occ) continue;
      const voters = g.kind === 'imm' ? clamp(g.integ / 100, 0, 1) * [0.1, 0.5, 0.8, 1][e.policy.citizenship ?? 2] : 1;
      minority -= g.share * voters * (g.griev - g.griev0) * POP.mood.minority;
    }
    const dT = p.tension - p.tension0;
    // Communities your agency watches: radicals are caught early, so their grievance turns to crime less.
    const watched = p.groups.reduce((a, g) => a + (this.month < (g.watchedUntil ?? -1) ? 0.5 * g.share * 100 * Math.max(0, g.griev - 30) / 70 : 0), 0);
    const protectedShare = p.groups.reduce((a, g) => a + g.share * ((g.status === 'protected' ? 1 : 0) - (g.status0 === 'protected' ? 1 : 0)), 0);
    e.peopleFx = {
      crime: clamp(POP.crime.unintegrated * (p.unint - p.unint0) + POP.crime.aggrieved * (p.aggr - watched - p.aggr0), -POP.crime.maxCut, POP.crime.maxAdd),
      jobs: POP.jobs * (p.unint - p.unint0),
      mood: minority - POP.mood.tension * Math.max(0, dT),
      low: -POP.mood.lowTension * Math.max(0, dT),
      immShare: this.immigrantShare,
      cost: e.gdp * POP.cost.protected * protectedShare * 10 / 100 + this.dealCost,
    };
    this.applyMigrationFx();
  },

  /** National parties gain at the polls as tension rises above 2026. */
  tensionVote(partyId) {
    const p = this.peoples;
    if (!p || partyBase(partyId) !== 'national') return 1;
    return clamp(1 + POP.nationalVote * (p.tension - p.tension0), 0.6, 1.8);
  },

  // ---------- The player's choices ----------
  /** Can this group's treatment change to `status`? { ok, why, cost } */
  statusCheck(id, status) {
    const g = this.peopleGroup(id);
    if (!g || !STATUSES.includes(status) || g.status === status) return { ok: false, why: '' };
    if (g.occ) return { ok: false, why: 'They live under your occupation: set how you rule them on the Military tab.' };
    if (status === 'persecuted' && !this.regime) return { ok: false, why: 'Only a dictatorship can persecute a people.' };
    const harsher = STATUSES.indexOf(status) > STATUSES.indexOf(g.status);
    const cost = Math.round((harsher ? POP.statusCapital.down : POP.statusCapital.up) * (this.regime ? 0.5 : 1) * (1 + Math.min(2, g.share * 10)));
    if (this.capital < cost) return { ok: false, why: `Needs ${cost} political capital.`, cost };
    return { ok: true, cost, harsher };
  },
  setGroupStatus(id, status) {
    const chk = this.statusCheck(id, status);
    if (!chk.ok) return chk.why;
    const g = this.peopleGroup(id);
    const steps = STATUSES.indexOf(status) - STATUSES.indexOf(g.status);
    const size = 0.5 + Math.min(1.5, g.share * 10);
    this.capital -= chk.cost;
    g.status = status;
    // Parties: nationalists like a harder line, liberals and the left a softer one.
    for (const m of this.members || []) {
      const b = partyBase(m.party);
      const d = b === 'national' ? 0.06 : b === 'liberty' || b === 'green' || b === 'workers' ? -0.05 : 0;
      if (d) m.relationship = clamp(m.relationship + d * steps * size, -1, 1);
    }
    // Abroad: the group's kin state, and free countries.
    const d = this.diplomacy;
    if (g.home && d.nations[g.home]) d.nudge(g.home, -10 * steps);
    if (steps > 0 && STATUSES.indexOf(status) >= 3) {
      for (const n of Object.values(d.nations)) if (!n.autocracy && !n.territory) d.nudge(n.iso, -2 * size * (status === 'persecuted' ? 2 : 1));
    }
    if (status === 'persecuted' && this.ctrl) this.ctrl.prisoners += Math.round(this.economy.population * g.share * 0.01);
    const verb = steps > 0 ? (status === 'persecuted' ? 'persecute' : status === 'discriminated' ? 'discriminate against' : 'restrict') : status === 'protected' ? 'protect' : 'give equal rights to';
    const text = `You ${verb} ${g.name}. They are now ${STATUS_LABEL[status].toLowerCase()}.`;
    this.log(text, steps > 0 ? 'bad' : 'good');
    markOther(this, { kind: 'people', icon: steps > 0 ? '⛓️' : '🤝', title: `${g.name}: ${STATUS_LABEL[status].toLowerCase()}`, imp: Math.abs(steps) >= 2 || status === 'persecuted' ? 2 : 1, good: steps < 0 });
    this.applyPeopleFx();
    return text;
  },
  /** Backlash attacks on minorities (events): grievance rises for visible groups for a while. */
  addBacklash(pts) { if (this.peoples) this.peoples.backlash += pts; },
  /** The group most likely to be in the news: largest share of unintegrated or aggrieved people. */
  newsGroup(kind = 'unint') {
    const gs = (this.peoples?.groups || []).filter((g) => g.share > 0.002 && !g.occ);
    const score = (g) => (kind === 'griev' ? g.share * g.griev : g.share * (100 - g.integ) * (1 - g.skill) * (g.kind === 'imm' ? 1 : 0.4));
    return gs.sort((a, b) => score(b) - score(a))[0] || null;
  },
};

