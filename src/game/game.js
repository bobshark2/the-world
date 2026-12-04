// Ties the economy and the legislature together and runs the monthly clock.
import { GROUP_KEYS } from './society.js';
import { Economy } from '../economy.js';
import { PARTIES, PARTY, POLICY, TAX_KEYS, BUDGET, BUDGET_KEYS, partyIdeals, policyScale, clampPolicy, formatPolicy } from './policies.js';
import { Bank, STANCES, GOVERNOR_TERM } from './bank.js';
import { makeNameGenerator } from './names.js';
import {
  SEATS, createLegislator, billSupport, makeNoise, tally, whipCount,
  allocateSeats, startingPopularity, electionResult, reseat, petPolicy,
} from './legislature.js';

export const COSTS = { meet: 5, promise: 10, decree: 20, campaign: 15, pressure: 15 };
export const DECREE_LIMIT = 2; // max tax change by executive order, in points
export const DEBATE_MONTHS = 2;
export const ELECTION_EVERY = 24;
const FIRST_ELECTION = 22; // November 2027
const ABYSMAL_APPROVAL = 30;
const PROMISE_MONTHS = 12;
const rand = Math.random;

export const LEADER_TERM = 48;
const FIRST_LEADER_ELECTION = 46; // November 2029, alongside the legislative election

export const MODE_OPTIONS = {
  endless: { label: 'Endless', blurb: 'No term limits. You govern until the legislature votes you out.' },
  term: { label: 'Term', blurb: 'Face the voters every 4 years. Lose the leader election and the game is over.' },
};

export const OUSTER_OPTIONS = {
  simple: { votes: 51, label: 'Simple majority (51 of 100)' },
  super: { votes: 67, label: 'Supermajority (67 of 100)' },
};

export function describeChanges(changes, policy) {
  return Object.entries(changes)
    .map(([k, v]) => `${POLICY[k].label}: ${formatPolicy(k, policy[k])} → ${formatPolicy(k, v)}`);
}

export class Game {
  constructor(country, leaderParty, settings) {
    this.country = country;
    this.leaderParty = leaderParty;
    this.settings = settings; // { ouster: 'simple' | 'super', mode: 'endless' | 'term' }
    this.mode = settings.mode; // fixed for the whole game
    this.bankMode = settings.bank; // fixed for the whole game
    this.nameGen = makeNameGenerator(country.stats);
    const r = rand();
    const governor = { name: this.nameGen(), stance: r < 0.25 ? 'hawk' : r < 0.75 ? 'centrist' : 'dove', termEnds: 18 + Math.floor(rand() * 24) };
    this.bank = new Bank(settings.bank, Math.min(country.stats.inflation, 80), governor);
    this.economy = new Economy(country.stats, this.bank.rate);
    this.start = this.economy.start.policy;
    this.startBudget = this.economy.start.budget;
    this.partyIdeals = Object.fromEntries(PARTIES.map((p) => [p.id, partyIdeals(p, this.start)]));

    this.basePopularity = startingPopularity(leaderParty);
    this.popularity = { ...this.basePopularity };
    const seats = allocateSeats(this.basePopularity);
    this.members = [];
    for (const p of PARTIES) {
      for (let i = 0; i < seats[p.id]; i++) {
        const m = createLegislator(p.id, this.nameGen, this.start, this.startBudget);
        m.relationship = p.id === leaderParty ? 0.3 + rand() * 0.2 : -0.2 + rand() * 0.3;
        this.members.push(m);
      }
    }

    this.capital = 40;
    this.bill = null; // your bill in debate
    this.noConfidence = null; // pending motion
    this.lastNoConfidence = -99;
    this.nextInitiative = 4 + Math.floor(rand() * 4);
    this.nextElection = FIRST_ELECTION;
    this.campaign = 0;
    this.nextLeaderElection = this.mode === 'term' ? FIRST_LEADER_ELECTION : null;
    this.opponent = null;
    this.prompts = []; // things the player must see or decide; the clock pauses while any are open
    this.news = [];
    this.over = false;
    this.budgetDebate = null; // { proposal, returnAt }
    this.nomination = null; // governor nomination in progress
    this.history = [];
    this.record();
    this.log(`You took office as leader of ${country.name} for the ${PARTY[leaderParty].name}.`);
    this.prompts.push({ type: 'budget' }); // it's January: set this year's budget
  }

  get month() { return this.economy.month; }
  get date() { return this.economy.date; }
  get policy() { return this.economy.policy; }
  get approval() { return this.economy.approval; }
  get ousterVotes() { return OUSTER_OPTIONS[this.settings.ouster].votes; }
  get seats() {
    const s = Object.fromEntries(PARTIES.map((p) => [p.id, 0]));
    for (const m of this.members) s[m.party]++;
    return s;
  }
  get monthsToElection() { return this.nextElection - this.month; }
  get monthsToLeaderElection() { return this.nextLeaderElection === null ? Infinity : this.nextLeaderElection - this.month; }
  get campaignOpen() { return Math.min(this.monthsToElection, this.monthsToLeaderElection) <= 6; }
  get gdpPerPerson() { return this.economy.gdp / Math.max(1, this.economy.population); }
  get bribeCost() { return Math.round(Math.max(25_000, this.gdpPerPerson * 40) / 1000) * 1000; }

  log(text, tone = '') {
    this.news.unshift({ month: this.month, text, tone });
    if (this.news.length > 40) this.news.pop();
  }

  ctx(byLeader, noise) {
    return { policy: this.policy, start: this.start, partyIdeals: this.partyIdeals, approval: this.approval, month: this.month, leaderParty: this.leaderParty, byLeader, noise };
  }

  support(leg, changes, byLeader = true, noise) {
    return billSupport(leg, changes, this.ctx(byLeader, noise));
  }

  whip(changes, noise) {
    return whipCount(this.members, (m) => this.support(m, changes, true, noise));
  }

  // ---------- Your bills ----------
  introduceBill(changes) {
    if (this.bill || !Object.keys(changes).length) return false;
    this.bill = { changes, introduced: this.month, voteAt: this.month + DEBATE_MONTHS, noise: makeNoise(this.members) };
    this.log(`You introduced a bill: ${describeChanges(changes, this.policy).join('; ')}.`);
    return true;
  }

  withdrawBill() {
    if (!this.bill) return;
    this.log('You withdrew your bill.');
    this.bill = null;
  }

  callVote() {
    const b = this.bill;
    if (!b) return;
    this.bill = null;
    const result = tally(this.members, (m) => this.support(m, b.changes, true, b.noise));
    const passed = result.yes > SEATS / 2;
    const lines = describeChanges(b.changes, this.policy);
    if (passed) this.economy.setPolicy(b.changes);
    this.log(`Your bill ${passed ? 'passed' : 'failed'} ${result.yes}–${result.no}.`, passed ? 'good' : 'bad');
    this.prompts.push({ type: 'vote', title: passed ? 'Your bill passed' : 'Your bill failed', passed, result, lines, needed: 51 });
  }

  // ---------- Executive powers ----------
  canDecree(changes) {
    const keys = Object.keys(changes);
    return keys.length === 1 && TAX_KEYS.includes(keys[0])
      && Math.abs(changes[keys[0]] - this.policy[keys[0]]) <= DECREE_LIMIT
      && this.capital >= COSTS.decree;
  }

  decree(changes) {
    if (!this.canDecree(changes)) return false;
    const line = describeChanges(changes, this.policy)[0];
    this.capital -= COSTS.decree;
    this.economy.setPolicy(changes);
    for (const m of this.members) m.relationship = Math.max(-1, m.relationship - 0.03);
    this.economy.addScandal(1.5);
    this.log(`Executive order: ${line}. Legislators grumble about overreach.`);
    return true;
  }

  campaignRally() {
    if (!this.campaignOpen || this.capital < COSTS.campaign || this.campaign >= 0.06) return false;
    this.capital -= COSTS.campaign;
    this.campaign += 0.015;
    this.log(`You campaigned for the ${PARTY[this.leaderParty].name}.`);
    return true;
  }

  // ---------- Lobbying ----------
  canMeet(m) { return this.capital >= COSTS.meet && this.month - m.lastMet >= 3; }

  meet(m) {
    if (!this.canMeet(m)) return null;
    this.capital -= COSTS.meet;
    m.lastMet = this.month;
    m.known = true;
    m.pet = petPolicy(m, this.policy, this.start);
    const gainRel = 0.12 + rand() * 0.1;
    m.relationship = Math.min(1, m.relationship + gainRel);
    this.log(`You met ${m.name} (${PARTY[m.party].short}).`);
    return gainRel;
  }

  canPromise(m) { return m.known && m.pet && !m.promise && !m.betrayed && this.capital >= COSTS.promise; }

  promise(m) {
    if (!this.canPromise(m)) return false;
    this.capital -= COSTS.promise;
    m.promise = { ...m.pet, from: this.policy[m.pet.key], deadline: this.month + PROMISE_MONTHS };
    m.relationship = Math.min(1, m.relationship + 0.35);
    this.log(`You promised ${m.name} to ${m.pet.dir > 0 ? 'raise' : 'lower'} ${POLICY[m.pet.key].label.toLowerCase()} within a year.`);
    return true;
  }

  canBribe(m) { return this.economy.treasury + this.economy.gdp * 0.05 > this.bribeCost && m.bribedUntil < this.month; }

  /** Returns 'accepted' | 'refused' | 'exposed'. */
  bribe(m) {
    if (!this.canBribe(m)) return null;
    if (rand() < m.corruptibility) {
      this.economy.treasury -= this.bribeCost;
      m.bribedUntil = this.month + 12;
      m.relationship = Math.min(1, m.relationship + 0.3);
      this.log(`${m.name} quietly accepted your "gift".`);
      return 'accepted';
    }
    m.relationship = Math.max(-1, m.relationship - 0.4);
    if (rand() < 0.4) {
      this.scandal(`${m.name} went to the press: the leader tried to bribe them!`, 8);
      return 'exposed';
    }
    this.log(`${m.name} refused your offer and is offended.`, 'bad');
    return 'refused';
  }

  scandal(text, points) {
    this.economy.addScandal(points);
    for (const m of this.members) if (m.party !== this.leaderParty) m.relationship = Math.max(-1, m.relationship - 0.05);
    this.log(text, 'bad');
    this.prompts.push({ type: 'info', title: 'Scandal!', text });
  }

  // ---------- Bills from the legislature ----------
  legislatureInitiative() {
    // A party (weighted by seats) pushes the policy it most wants to change.
    const seats = this.seats;
    let r = rand() * SEATS;
    const sponsor = PARTIES.find((p) => (r -= seats[p.id]) < 0) || PARTIES[0];
    const ideals = this.partyIdeals[sponsor.id];
    let best = null;
    let bestGap = 0;
    for (const key of Object.keys(POLICY)) {
      const gap = (ideals[key] - this.policy[key]) / policyScale(key, this.start);
      if (Math.abs(gap) > Math.abs(bestGap)) { best = key; bestGap = gap; }
    }
    if (!best || Math.abs(bestGap) < 0.3) return;
    const p = POLICY[best];
    const stepSize = p.kind === 'level' ? Math.sign(bestGap) : Math.sign(bestGap) * Math.min(Math.abs(bestGap), 1) * policyScale(best, this.start);
    const value = clampPolicy(best, this.policy[best] + stepSize);
    if (value === this.policy[best]) return;
    const changes = { [best]: value };
    const noise = makeNoise(this.members);
    const result = tally(this.members, (m) => this.support(m, changes, false, noise));
    const line = describeChanges(changes, this.policy)[0];
    if (result.yes > SEATS / 2) {
      this.log(`The legislature passed a ${sponsor.short} bill (${line}). It's on your desk.`);
      this.prompts.push({ type: 'desk', sponsor: sponsor.id, changes, result, line });
    } else {
      this.log(`A ${sponsor.short} bill (${line}) failed in the legislature ${result.yes}–${result.no}.`);
    }
  }

  sign(prompt) {
    this.economy.setPolicy(prompt.changes);
    this.log(`You signed the ${PARTY[prompt.sponsor].short} bill into law.`);
  }

  veto(prompt) {
    for (const m of this.members) if (m.party === prompt.sponsor) m.relationship = Math.max(-1, m.relationship - 0.1);
    // Override: everyone votes on the bill itself; your party and friends stand by you.
    const noise = makeNoise(this.members);
    const result = tally(this.members, (m) => {
      let s = this.support(m, prompt.changes, false, noise);
      s -= 0.3 * m.relationship;
      if (m.party === this.leaderParty) s -= 0.3;
      if (m.bribedUntil >= this.month) s -= 0.5;
      return s;
    });
    const overridden = result.yes >= 67;
    if (overridden) {
      this.economy.setPolicy(prompt.changes);
      this.capital = Math.max(0, this.capital - 10);
      this.economy.addScandal(3);
      this.log(`The legislature overrode your veto ${result.yes}–${result.no}.`, 'bad');
    } else {
      this.log(`Your veto held: override failed ${result.yes}–${result.no}.`, 'good');
    }
    this.prompts.push({ type: 'vote', title: overridden ? 'Veto overridden' : 'Veto sustained', passed: !overridden, result, lines: [prompt.line], needed: 67, override: true });
  }

  // ---------- No confidence ----------
  stayScore(m, noise) {
    let s = 0.6 * m.relationship + (this.approval - ABYSMAL_APPROVAL) / 20;
    if (m.party === this.leaderParty) s += 1.2;
    if (m.bribedUntil >= this.month) s += 0.7;
    if (m.betrayed) s -= 0.5;
    return s + (noise?.[m.id] ?? 0);
  }

  noConfidenceWhip() {
    const noise = this.noConfidence?.noise;
    let remove = 0;
    for (const m of this.members) if (this.stayScore(m, noise) < 0) remove++;
    return { remove, stay: SEATS - remove, needed: this.ousterVotes };
  }

  resolveNoConfidence() {
    const { remove, stay, needed } = this.noConfidenceWhip();
    this.noConfidence = null;
    this.lastNoConfidence = this.month;
    if (remove >= needed) {
      this.over = true;
      this.log(`You were removed from office ${remove}–${stay}.`, 'bad');
      this.prompts.push({ type: 'gameover', reason: `The legislature voted ${remove}–${stay} to remove you (${needed} votes were needed).` });
    } else {
      this.capital = Math.min(100, this.capital + 10);
      this.log(`You survived the no-confidence vote: ${remove} voted to remove you (needed ${needed}).`, 'good');
      this.prompts.push({ type: 'info', title: 'You survived!', text: `${remove} legislators voted to remove you, but ${needed} were needed. You stay in office.` });
    }
  }

  // ---------- Elections ----------
  election() {
    const before = this.seats;
    const shares = electionResult(this.basePopularity, this.leaderParty, this.economy.groupApproval, this.campaign);
    const seats = allocateSeats(shares);
    this.members = reseat(this.members, seats, this.nameGen, this.start, this.startBudget);
    for (const m of this.members) if (m.relationship === 0 && !m.known) m.relationship = m.party === this.leaderParty ? 0.3 : -0.1 + rand() * 0.2;
    this.popularity = shares;
    this.campaign = 0;
    this.nextElection += ELECTION_EVERY;
    const mine = seats[this.leaderParty];
    this.log(`Election: your party won ${mine} seats (${mine - before[this.leaderParty] >= 0 ? '+' : ''}${mine - before[this.leaderParty]}).`, mine >= before[this.leaderParty] ? 'good' : 'bad');
    this.prompts.push({ type: 'election', shares, seats, before });
    if (mine > SEATS / 2) this.capital = Math.min(100, this.capital + 20);
  }

  /** Term mode: the leader faces the voters. Returns your vote share. */
  leaderElection() {
    const opp = PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.seats[b.id] - this.seats[a.id])[0];
    const opponent = { name: this.nameGen(), party: opp.id };
    const share = Math.max(5, Math.min(95, 50 + (this.approval - 50) * 0.7 + this.campaign * 150 + (rand() - 0.5) * 8));
    const won = share > 50;
    this.nextLeaderElection += LEADER_TERM;
    if (won) {
      this.capital = Math.min(100, this.capital + 25);
      this.log(`You were re-elected leader with ${share.toFixed(1)}% against ${opponent.name} (${opp.short}).`, 'good');
      this.prompts.push({ type: 'leaderElection', won, share, opponent });
    } else {
      this.over = true;
      this.log(`You lost the leader election to ${opponent.name} (${opp.short}), ${share.toFixed(1)}% to ${(100 - share).toFixed(1)}%.`, 'bad');
      this.prompts.push({ type: 'leaderElection', won, share, opponent });
      this.prompts.push({ type: 'gameover', reason: `You lost the leader election to ${opponent.name} of the ${opp.name}, ${share.toFixed(1)}% to ${(100 - share).toFixed(1)}%.` });
    }
  }

  // ---------- Charts ----------
  record() {
    const e = this.economy;
    const soc = e.society;
    this.history.push({
      month: this.month, inflation: e.inflation, rate: this.bank.rate, unemployment: e.unemployment,
      growth: e.gdpGrowth, debtPct: e.debtPct, approval: e.approval,
      ...Object.fromEntries(GROUP_KEYS.flatMap((k) => [
        [`inc_${k}`, (100 * soc.takeHome(k, e)) / soc.takeHome0[k]],
        [`appr_${k}`, e.groupApproval[k]],
      ])),
      price: (100 * soc.price) / soc.price0, rent: (100 * soc.rent) / soc.rent0, ownership: soc.ownership,
    });
  }

  // ---------- National bank ----------
  leanOnBank(direction) {
    if (this.bankMode !== 'independent' || this.capital < COSTS.pressure) return false;
    this.capital -= COSTS.pressure;
    this.bank.lean(direction);
    this.log(`You publicly pressured the national bank to ${direction < 0 ? 'cut' : 'raise'} rates. Markets take note.`);
    return true;
  }

  setRate(rate) {
    if (this.bankMode !== 'government') return;
    const before = this.bank.rate;
    this.bank.setRate(rate);
    if (this.bank.rate !== before) this.log(`You set the interest rate to ${this.bank.rate.toFixed(2)}%.`);
  }

  governorCandidates() {
    return ['hawk', 'centrist', 'dove'].map((stance) => ({ name: this.nameGen(), stance }));
  }

  governorSupport(m, candidate, noise) {
    const order = ['hawk', 'centrist', 'dove'];
    const pref = { workers: 'dove', liberty: 'hawk', green: 'dove', national: 'centrist', centre: 'centrist' }[m.party];
    const dist = Math.abs(order.indexOf(pref) - order.indexOf(candidate.stance));
    let s = [0.5, -0.15, -0.7][dist] + 0.35 * m.relationship + 0.25 * ((this.approval - 50) / 50);
    if (m.party === this.leaderParty) s += 0.35;
    if (m.bribedUntil >= this.month) s += 0.5;
    return s + (noise?.[m.id] ?? 0);
  }

  governorWhip(candidate) {
    const noise = this.nomination?.noise;
    return whipCount(this.members, (m) => this.governorSupport(m, candidate, noise));
  }

  nominate(candidate) {
    const noise = this.nomination?.noise || makeNoise(this.members);
    const result = tally(this.members, (m) => this.governorSupport(m, candidate, noise));
    const confirmed = result.yes > SEATS / 2;
    if (confirmed) {
      this.bank.governor = { ...candidate, termEnds: this.month + GOVERNOR_TERM };
      this.nomination = null;
      this.log(`${candidate.name} (${STANCES[candidate.stance].label.toLowerCase()}) was confirmed as governor of the national bank ${result.yes}–${result.no}.`, 'good');
    } else {
      this.bank.governor.termEnds = this.month + 1; // acting governor stays a month; nominate again
      this.nomination = null;
      this.log(`The legislature rejected ${candidate.name} as governor ${result.yes}–${result.no}.`, 'bad');
    }
    this.prompts.push({ type: 'vote', title: confirmed ? 'Governor confirmed' : 'Nominee rejected', passed: confirmed, result, lines: [`${candidate.name} (${STANCES[candidate.stance].label}) as governor of the national bank`], needed: 51 });
  }

  // ---------- Annual budget ----------
  /** Where the legislature stands on one budget area: its middle ground and how far it will bend. */
  chamberBudget(key) {
    const ideals = this.members.map((m) => m.budgetIdeals[key]).sort((a, b) => a - b);
    const median = ideals[Math.floor(ideals.length / 2)];
    const avgRel = this.members.reduce((a, m) => a + m.relationship, 0) / this.members.length;
    const give = Math.max(0.5, Math.min(2, 1 + avgRel + (this.approval - 50) / 100));
    const tolerance = Math.max(0.05, this.startBudget[key] * 0.2 * give);
    return { median, tolerance, lo: Math.max(0, median - tolerance), hi: median + tolerance };
  }

  submitBudget(proposal) {
    this.budgetDebate = { proposal: { ...proposal }, returnAt: this.month + 1 };
    this.log(`You sent your ${this.date.getUTCFullYear()} budget to the legislature.`);
  }

  keepBudget() {
    this.log(`You kept last year's budget for ${this.date.getUTCFullYear()}.`);
  }

  returnBudget() {
    const { proposal } = this.budgetDebate;
    this.budgetDebate = null;
    const amended = {};
    const changes = [];
    for (const b of BUDGET) {
      const { lo, hi } = this.chamberBudget(b.key);
      const v = Math.round(Math.min(hi, Math.max(lo, proposal[b.key])) * 100) / 100;
      amended[b.key] = v;
      if (Math.abs(v - proposal[b.key]) >= 0.01) changes.push({ key: b.key, label: b.label, from: proposal[b.key], to: v });
    }
    const current = this.economy.budget;
    const dist = (m, bud) => BUDGET_KEYS.reduce((a, k) => a + Math.abs(bud[k] - m.budgetIdeals[k]) / Math.max(0.1, this.startBudget[k]), 0);
    const result = tally(this.members, (m) => dist(m, current) - dist(m, amended) + 0.3 + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0));
    if (result.yes <= SEATS / 2) {
      this.log(`The legislature voted down the budget ${result.yes}–${result.no}. Last year's budget continues.`, 'bad');
      this.prompts.push({ type: 'vote', title: 'Budget rejected', passed: false, result, lines: ["Last year's budget carries on."], needed: 51 });
      return;
    }
    this.log(`The legislature passed the budget ${result.yes}–${result.no}${changes.length ? ` with ${changes.length} change${changes.length > 1 ? 's' : ''}` : ' unchanged'}.`);
    this.prompts.push({ type: 'budgetReturn', proposal, amended, changes, result });
  }

  signBudget(prompt) {
    this.economy.setBudget(prompt.amended);
    this.log(`You signed the ${this.date.getUTCFullYear()} budget.`, 'good');
  }

  vetoBudget() {
    for (const m of this.members) m.relationship = Math.max(-1, m.relationship - 0.05);
    this.log(`You vetoed the budget. Last year's budget continues.`, 'bad');
  }

  // ---------- Monthly tick ----------
  step() {
    if (this.over) return;
    const e = this.economy;
    this.bank.decide(e.inflation, e.unemployment, e.naturalUnemployment);
    e.step(this.bank.rate, this.bank.credibility);
    this.bank.update(e.inflation);
    this.record();
    const m = this.month;

    if (m % 12 === 0) this.prompts.push({ type: 'budget' });
    if (this.budgetDebate && m >= this.budgetDebate.returnAt) this.returnBudget();
    if (this.bankMode === 'independent' && m >= this.bank.governor.termEnds && !this.nomination) {
      this.nomination = { noise: makeNoise(this.members), candidates: this.governorCandidates(), current: this.bank.governor };
      this.prompts.push({ type: 'nominate' });
    }
    // Donors: the rich fund leaders they like.
    this.capital = Math.max(0, Math.min(100, this.capital + 1 + Math.max(0, this.approval) / 30 + (this.economy.groupApproval.rich - 50) / 100));

    for (const leg of this.members) {
      // Bribes can leak.
      if (leg.bribedUntil >= m && rand() < 0.015) {
        leg.bribedUntil = -1;
        this.scandal(`Leaked: ${leg.name} took money from the leader's office!`, 10);
      }
      // Promises come due.
      if (leg.promise && m >= leg.promise.deadline) {
        const moved = Math.sign(this.policy[leg.promise.key] - leg.promise.from) === leg.promise.dir;
        if (moved) {
          leg.relationship = Math.min(1, leg.relationship + 0.2);
          this.log(`${leg.name} thanks you for keeping your promise.`, 'good');
        } else {
          leg.relationship = Math.max(-1, leg.relationship - 0.8);
          leg.betrayed = true;
          this.log(`${leg.name} says you broke your promise.`, 'bad');
        }
        leg.promise = null;
      }
      // Relationships fade slowly toward neutral.
      leg.relationship *= 0.995;
    }

    if (this.bill && m >= this.bill.voteAt) this.callVote();

    if (m >= this.nextInitiative) {
      this.legislatureInitiative();
      this.nextInitiative = m + 5 + Math.floor(rand() * 5);
    }

    // In term mode the leader election comes first (campaigning counts toward both).
    if (this.nextLeaderElection !== null && m >= this.nextLeaderElection) {
      const campaign = this.campaign;
      this.leaderElection();
      this.campaign = campaign;
      if (this.over) return;
    }
    if (m >= this.nextElection) this.election();

    if (this.noConfidence && m >= this.noConfidence.voteAt) this.resolveNoConfidence();
    else if (!this.noConfidence && this.approval < ABYSMAL_APPROVAL && m - this.lastNoConfidence >= 6) {
      const chance = 0.1 + ((ABYSMAL_APPROVAL - this.approval) / ABYSMAL_APPROVAL) * 0.6;
      if (rand() < chance) {
        this.noConfidence = { voteAt: m + 1, noise: makeNoise(this.members, 0.25) };
        const sponsor = PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.seats[b.id] - this.seats[a.id])[0];
        this.log(`The ${sponsor.name} filed a motion of no confidence. Vote next month!`, 'bad');
        this.prompts.push({ type: 'info', title: 'Motion of no confidence', text: `Your approval is abysmal and the ${sponsor.name} has called a vote to remove you. It takes place next month and needs ${this.ousterVotes} of 100 votes. Meet, persuade (or bribe) legislators to survive.` });
      }
    }
  }
}
