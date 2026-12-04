// Your legislative fixer: a Chief of Staff (or Chief Whip in parliamentary systems) who works the
// legislature for you when you order it: winning votes for a bill, negotiating the budget, fighting
// a no-confidence motion, or building goodwill. Their skills decide how well it goes.
import { PARTY, partyBase } from './policies.js';
import { petPolicy } from './legislature.js';
import { leaderTitle } from './worldData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rand = () => Math.random();
const pick = (list) => list[Math.floor(rand() * list.length)];
const PROMISE_MONTHS = 12;

export const AIDE_TRAITS = {
  oldHand: { label: 'Old hand', blurb: 'Decades in politics: knows everyone.', connections: 2 },
  partisan: { label: 'Partisan', blurb: 'Great with your own party, distrusted by the others.', own: 1.5, other: 0.6 },
  bridge: { label: 'Bridge-builder', blurb: 'Respected across party lines.', other: 1.4 },
  bulldozer: { label: 'Bulldozer', blurb: 'Twisting arms works better; keeping it quiet does not.', pressure: 1.5, discretion: -2 },
  dealmaker: { label: 'Dealmaker', blurb: 'Better at cutting deals, and makes more of them.', deals: 1.5 },
  wonk: { label: 'Policy wonk', blurb: 'Wins arguments on the merits; fewer friends.', persuasion: 1, connections: -1 },
  leaky: { label: 'Leaky', blurb: 'Talks to journalists. Things get out.', discretion: -3 },
  charmer: { label: 'Charmer', blurb: 'People like them: goodwill comes easily.', goodwill: 1.6 },
};
const TRAIT_KEYS = Object.keys(AIDE_TRAITS);

export const APPROACHES = {
  persuade: { label: 'Persuade', blurb: 'Meetings and arguments. Safe, steady gains.' },
  deals: { label: 'Cut deals', blurb: "Promise legislators the changes they want most. Strong, but you'll be expected to deliver within a year." },
  pressure: { label: 'Twist arms', blurb: 'Threats and favours called in. Works fast on this vote, leaves resentment, and can leak.' },
};
export const TASKS = {
  bill: { label: 'Win votes for your bill', cost: 10 },
  budget: { label: 'Negotiate your budget', cost: 10 },
  confidence: { label: 'Fight the no-confidence motion', cost: 10 },
  goodwill: { label: 'Build goodwill for 6 months', cost: 5 },
};
export const STAFF_COSTS = { appoint: 5, dismiss: 5 };

export function aideTitle(iso) {
  return ['Prime Minister', 'Chancellor', 'Taoiseach', 'Premier'].includes(leaderTitle(iso)) ? 'Chief Whip' : 'Chief of Staff';
}

let nextAideId = 1;
/** After loading a save: new ids start above every id in it. */
export function bumpAideIds(min) { nextAideId = Math.max(nextAideId, min); }
function makeAide(nameGen, parties) {
  const stat = () => clamp(Math.round(5 + (rand() + rand() + rand() - 1.5) * 4), 1, 10);
  const traits = [pick(TRAIT_KEYS)];
  if (rand() < 0.4) { const t = pick(TRAIT_KEYS); if (!traits.includes(t) && !(t === 'partisan' && traits.includes('bridge')) && !(t === 'bridge' && traits.includes('partisan'))) traits.push(t); }
  return {
    id: nextAideId++,
    name: nameGen(),
    party: pick(parties),
    persuasion: stat(), connections: stat(), discretion: stat(),
    loyalty: clamp(Math.round(6 + (rand() - 0.4) * 6), 1, 10),
    traits,
  };
}
/** An aide's stat including traits (1-12). */
export function astat(a, key) {
  if (!a) return 0;
  return clamp(a[key] + a.traits.reduce((s, t) => s + (AIDE_TRAITS[t][key] || 0), 0), 1, 12);
}
const amul = (a, key) => (a ? a.traits.reduce((s, t) => s * (AIDE_TRAITS[t][key] ?? 1), 1) : 1);

export const StaffMethods = {
  initStaff() {
    this.aideTitle = aideTitle(this.country.stats.iso3);
    const mine = [this.leaderParty];
    this.staff = { chief: makeAide(this.nameGen, mine), pool: [], task: null, reports: [] };
    this.refreshAidePool();
  },
  refreshAidePool() {
    const near = Object.keys(this.seats).filter((p) => p === this.leaderParty || partyBase(p) === partyBase(this.leaderParty));
    this.staff.pool = Array.from({ length: 3 }, () => makeAide(this.nameGen, near.length ? near : [this.leaderParty]));
  },
  get chief() { return this.staff.chief; },

  appointAide(id) {
    const s = this.staff;
    const a = s.pool.find((x) => x.id === id);
    if (!a || this.capital < STAFF_COSTS.appoint) return null;
    this.capital -= STAFF_COSTS.appoint;
    s.pool = s.pool.filter((x) => x !== a);
    if (s.chief) { s.chief.loyalty = Math.max(1, s.chief.loyalty - 3); s.pool.push(s.chief); }
    s.chief = a;
    s.task = null;
    const msg = `${a.name} is your new ${this.aideTitle}.`;
    this.log(msg);
    return msg;
  },
  dismissAide() {
    const s = this.staff;
    if (!s.chief || this.capital < STAFF_COSTS.dismiss) return null;
    this.capital -= STAFF_COSTS.dismiss;
    const a = s.chief;
    s.chief = null;
    s.task = null;
    if (a.loyalty <= 3 && rand() < 0.4) this.scandal(`Your former ${this.aideTitle}, ${a.name}, gave a damaging interview about life inside your office.`, 5);
    const msg = `You let ${a.name} go.`;
    this.log(msg);
    return msg;
  },

  /** Can you give this order now? { ok, why } */
  canOrder(kind) {
    const s = this.staff;
    if (!s.chief) return { ok: false, why: `You have no ${this.aideTitle}.` };
    if (this.capital < TASKS[kind].cost) return { ok: false, why: 'Not enough political capital.' };
    if (s.task?.kind === kind) return { ok: false, why: 'Already doing it.' };
    if (kind === 'bill' && !this.bill) return { ok: false, why: 'You have no bill in debate.' };
    if (kind === 'confidence' && !this.noConfidence) return { ok: false, why: 'There is no motion against you.' };
    if (kind === 'budget' && !this.budgetDebate) return { ok: false, why: 'Order this when you send a budget.' };
    return { ok: true };
  },
  orderAide(kind, approach = 'persuade') {
    if (!this.canOrder(kind).ok) return null;
    this.capital -= TASKS[kind].cost;
    const s = this.staff;
    if (s.task && s.task.kind !== kind) this.log(`${s.chief.name} stopped working on: ${TASKS[s.task.kind].label.toLowerCase()}.`);
    s.task = { kind, approach, since: this.month, until: kind === 'goodwill' ? this.month + 6 : null, won: 0 };
    if (kind === 'budget') this.budgetDebate.aide = { approach, power: this.aideBudgetPower(approach) };
    const msg = `${s.chief.name} is on it: ${TASKS[kind].label.toLowerCase()}${kind === 'goodwill' ? '' : ` (${APPROACHES[approach].label.toLowerCase()})`}.`;
    this.log(msg);
    return msg;
  },

  // ---------- How well they work ----------
  /** How many legislators they can work on in a month. */
  aideReach() { return 3 + Math.floor(astat(this.chief, 'connections') / 2.5); },
  /** Effect on one legislator, by party. */
  aidePull(m) {
    const a = this.chief;
    const own = m.party === this.leaderParty;
    const party = own ? amul(a, 'own') : amul(a, 'other') * (partyBase(m.party) === partyBase(this.leaderParty) ? 0.9 : 0.7);
    return (0.1 + 0.03 * astat(a, 'persuasion')) * party * (0.6 + rand() * 0.8);
  },
  /** How much wider the legislature's acceptable range gets when they negotiate the budget. */
  aideBudgetPower(approach) {
    const a = this.chief;
    if (!a) return 0;
    const base = 0.2 + 0.07 * astat(a, 'persuasion') + 0.04 * astat(a, 'connections');
    return base * { persuade: 1, deals: 1.35 * amul(a, 'deals'), pressure: 1.2 * amul(a, 'pressure') }[approach];
  },
  /** Chance that something leaks this month (arm-twisting and deals). */
  leakChance(approach) {
    const d = astat(this.chief, 'discretion');
    return { persuade: 0, deals: 0.008, pressure: 0.02 }[approach] * (12 - d) / 6;
  },

  /** Monthly work. */
  stepStaff() {
    const s = this.staff;
    const a = s.chief;
    if (m12(this.month)) this.refreshAidePool();
    if (!a) return;
    // A disloyal aide in an unpopular government may walk out.
    if (a.loyalty <= 3 && this.approval < 35 && rand() < 0.015) {
      s.chief = null;
      s.task = null;
      this.scandal(`Your ${this.aideTitle}, ${a.name}, resigned and is writing a tell-all book.`, 6);
      return;
    }
    const t = s.task;
    if (!t) return;
    let targets = [];
    let score;
    if (t.kind === 'bill') {
      if (!this.bill) return this.endTask('Your bill has gone to a vote.');
      score = (m) => this.support(m, this.bill.changes, true, this.bill.noise);
    } else if (t.kind === 'confidence') {
      if (!this.noConfidence) return this.endTask('The no-confidence vote is over.');
      score = (m) => this.stayScore(m, this.noConfidence.noise);
    } else if (t.kind === 'budget') {
      if (!this.budgetDebate) return this.endTask('The budget is back from the legislature.');
      return;
    } else if (t.kind === 'goodwill') {
      if (this.month >= t.until) return this.endTask('Six months of goodwill work are done.');
      targets = [...this.members].filter((m) => !m.betrayed).sort((x, y) => x.relationship - y.relationship).slice(20).slice(0, this.aideReach());
      for (const m of targets) { m.relationship = Math.min(1, m.relationship + this.aidePull(m) * 0.6 * amul(a, 'goodwill')); m.known = true; }
      return;
    }
    // Swing votes first: those closest to switching to your side.
    targets = this.members.map((m) => ({ m, s: score(m) })).filter((x) => x.s <= 0.02 && x.s > -0.6).sort((x, y) => y.s - x.s).slice(0, this.aideReach());
    const before = targets.filter((x) => x.s > 0).length;
    for (const { m } of targets) this.workOn(m, t);
    const after = targets.filter((x) => score(x.m) > 0).length;
    t.won += Math.max(0, after - before);
    if (t.approach !== 'persuade' && rand() < this.leakChance(t.approach) * targets.length) {
      this.scandal(t.approach === 'pressure'
        ? `Leaked: ${a.name} threatened legislators to win votes for you.`
        : `Leaked: ${a.name} has been handing out promises to buy votes.`, t.approach === 'pressure' ? 6 : 4);
    }
  },
  workOn(m, t) {
    const a = this.chief;
    m.known = true;
    if (t.approach === 'persuade') {
      m.relationship = Math.min(1, m.relationship + this.aidePull(m));
    } else if (t.approach === 'deals') {
      m.pet = petPolicy(m, this.policy, this.start);
      if (m.pet && !m.promise && !m.betrayed && rand() < 0.5 * amul(a, 'deals') + 0.03 * astat(a, 'persuasion')) {
        m.promise = { ...m.pet, from: this.policy[m.pet.key], deadline: this.month + PROMISE_MONTHS, byAide: true };
        m.relationship = Math.min(1, m.relationship + 0.3);
        t.deals = (t.deals || 0) + 1;
      } else m.relationship = Math.min(1, m.relationship + this.aidePull(m) * 0.7);
    } else if (t.approach === 'pressure') {
      const until = t.kind === 'bill' ? this.bill.voteAt : this.noConfidence.voteAt;
      m.pressured = { until, bonus: (0.2 + 0.025 * astat(a, 'persuasion')) * amul(a, 'pressure') * (m.party === this.leaderParty ? 1.3 : 0.8) };
      m.relationship = Math.max(-1, m.relationship - 0.04);
    }
  },
  endTask(text) {
    const s = this.staff;
    const t = s.task;
    s.task = null;
    const won = t.won ? ` They brought ${t.won} legislator${t.won === 1 ? '' : 's'} over to your side.` : '';
    const deals = t.deals ? ` They promised ${t.deals} legislator${t.deals === 1 ? '' : 's'} changes on your behalf, due within a year.` : '';
    this.log(`${s.chief?.name ?? 'Your aide'}: ${text}${won}${deals}`);
  },
};
const m12 = (m) => m > 0 && m % 12 === 0;
