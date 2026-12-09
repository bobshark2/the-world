// Ties the economy and the legislature together and runs the monthly clock.
import { dateOf, START_YEAR, setEra, ERA } from './era.js';
import { startState, applyWorld } from './world1990.js';
import './data1990.js'; // the 1990 tables (swapped in by setEra)
import { HistoryMethods } from './history1990.js';
import { JusticeMethods } from './justice.js';
import { BirthMethods } from './births.js';
import { SocialMethods } from './situations.js';
import { LinkMethods } from './links.js';
import { WorldEconMethods } from './worldEcon.js';
import { rand, makeStream, useStream } from './rng.js';
import { CRISIS, BALANCE, COMPLIANCE } from './econConfig.js';
import { GROUP_KEYS } from './society.js';
import { RATINGS, PREMIUM, CCC, DEFAULTED, REVIEW_EVERY, creditRisk, ratingFor, review, outlook, debtCapacity } from './credit.js';
import { Economy } from '../economy.js';
import { PARTIES, PARTY, POLICY, TAX_KEYS, BUDGET, BUDGET_KEYS, partyIdeals, policyScale, clampPolicy, formatPolicy, setPartySystem, partySystem, partyBase } from './policies.js';
import { Bank, STANCES, GOVERNOR_TERM } from './bank.js';
import { makeNameGenerator } from './names.js';
import { money, fxRate } from '../format.js';
const moneyShort = (n) => money(n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
import { FREQUENCY, CRASHES, CURRENCY_EVENTS, drawEvent, buildEvent, helpers } from './events.js';
import { Currency, World, ANCHORS } from './currency.js';
import { Diplomacy, DIPLO_COSTS, TARGETED_LABELS, relationLabel, countryName, describeBenefits } from './diplomacy.js';
import { BLOC, the, The } from './worldData.js';
import { WarMethods } from './warfare.js';
import { StaffMethods } from './staff.js';
import { IntelMethods } from './intel.js';
import { HomeIntelMethods } from './domestic.js';
import { RegimeMethods } from './regime.js';
import { RegimeEconMethods } from './regimeEcon.js';
import { RegimeEndMethods } from './regimeEnd.js';
import { PeoplesMethods } from './peoples.js';
import { MigrationMethods } from './migration.js';
import { OccupationMethods } from './occupation.js';
import { KinMethods } from './kin.js';
import { DefenceMethods } from './defence.js';
import { InsurgencyMethods } from './insurgency.js';
import { ResistanceMethods } from './resistance.js';
import { billName } from './billNames.js';
import { forecastBill } from './forecast.js';
import { markEvent, markLaw, markOther } from './timeline.js';
import {
  SEATS, createLegislator, billSupport, makeNoise, tally, whipCount, ideologyScore, creditCover, MAX_CREDIT,
  allocateSeats, startingPopularity, electionResult, reseat, petPolicy,
} from './legislature.js';

export const COSTS = { meet: 5, promise: 10, decree: 20, campaign: 15, pressure: 15 };
/** Things you can do during a government shutdown. Each can be used once a month. */
export const SHUTDOWN_ACTIONS = {
  speech: { label: 'Give a speech promoting your budget', cost: 10, blurb: 'Works best when your budget was close to what the legislature wanted, and when you are popular.' },
  condemn: { label: 'Condemn the legislature', cost: 5, blurb: 'Usually shifts blame onto them, but can backfire. Every legislator outside your party resents it.' },
  singleOut: { label: 'Blame the biggest opposition party', cost: 10, blurb: 'Points the finger at one party: they lose support with voters and their members turn hostile.' },
  relief: { label: 'Order emergency pay for essential workers', cost: 20, blurb: 'Keeps hospitals and police paid for 3 months, which halves the damage. Legislators call it overreach.' },
  stopgap: { label: 'Call a vote on a stopgap', cost: 5, blurb: "Keeps last year's budget running. Needs 51 votes now; easier when voters blame the legislature." },
};
export const DECREE_LIMIT = 2; // max tax change by executive order, in points
export const DEBATE_MONTHS = 2;
export const FORECAST_KEYS = ['balance', 'debtPct', 'inflation', 'unemployment', 'crime', 'approval'];
/** How far outside the forecast range an outcome can land and still count as right. */
export const FORECAST_TOL = { balance: 0.5, debtPct: 2, inflation: 0.5, unemployment: 0.3, crime: 2, approval: 2 };
const ABYSMAL_APPROVAL = 30;
const PROMISE_MONTHS = 12;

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
    setEra(settings.era || '2026'); // first: every country table depends on it
    this.era = ERA; // '2026' or '1990': which world it started in
    if (ERA === '1990') { this.w90 = startState(); applyWorld(this.w90); } // who is still part of whom, names (world1990.js)
    // Every random draw in the simulation comes from this stream (settings.seed replays a game).
    this.rng = makeStream(settings.seed);
    useStream(this.rng);
    this.country = country;
    this.realParties = setPartySystem(country.stats.iso3); // real parties for some countries
    this.electionEvery = partySystem.electionEvery;
    this.threshold = partySystem.threshold;
    this.leaderParty = leaderParty;
    this.settings = settings; // { ouster: 'simple' | 'super', mode: 'endless' | 'term' }
    this.mode = settings.mode; // fixed for the whole game
    this.bankMode = settings.bank; // fixed for the whole game
    this.namesUsed = new Set();
    this.nameGen = makeNameGenerator(country.stats, this.namesUsed);
    const r = rand();
    const governor = { name: this.nameGen(), stance: r < 0.25 ? 'hawk' : r < 0.75 ? 'centrist' : 'dove', termEnds: 18 + Math.floor(rand() * 24) };
    this.bank = new Bank(settings.bank, Math.min(country.stats.inflation, 80), governor);
    // The currency: pegged and shared currencies follow the anchor's interest rate from day one.
    this.world = new World();
    const currency = new Currency(country.stats);
    currency.initSpread(this.bank.rate, this.world);
    const forced = currency.forcedRate(this.world, { inflation: Math.min(country.stats.inflation, 80) }, 0);
    if (forced !== null) this.bank.rate = Math.round(forced * 4) / 4;
    this.diplomacy = new Diplomacy(country.stats, settings.world || 'realism');
    this.economy = new Economy(country.stats, this.bank.rate, currency, this.diplomacy);
    this.economy.world = this.world;
    this.attackCalmUntil = 6;
    this.plungeCalmUntil = 6;
    this.start = this.economy.start.policy;
    this.startBudget = this.economy.start.budget;
    this.partyIdeals = Object.fromEntries(PARTIES.map((p) => [p.id, partyIdeals(p, this.start)]));

    let seats;
    if (this.realParties) {
      // Real seats in January 2026; future elections follow the polls.
      const total = PARTIES.reduce((a, p) => a + p.poll, 0);
      this.basePopularity = Object.fromEntries(PARTIES.map((p) => [p.id, p.poll / total]));
      seats = allocateSeats(Object.fromEntries(PARTIES.map((p) => [p.id, p.seats])));
    } else {
      this.basePopularity = startingPopularity(leaderParty);
      seats = allocateSeats(this.basePopularity);
    }
    this.popularity = { ...this.basePopularity };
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
    this.nextElection = partySystem.firstElection; // null in a dictatorship: no elections
    this.campaign = 0;
    this.nextLeaderElection = this.mode === 'term' && !partySystem.regime ? FIRST_LEADER_ELECTION : null;
    this.opponent = null;
    this.prompts = []; // things the player must see or decide; the clock pauses while any are open
    this.news = [];
    this.over = false;
    this.budgetDebate = null; // { proposal, returnAt }
    this.nomination = null; // governor nomination in progress
    this.shutdown = null; // { since, blame (0..1: your share), cause, overshoot, used: {action: month}, reliefUntil }
    this.outlook = outlook(this.economy.rating, this.creditRisk);
    this.crisisCalmUntil = 0; // no new debt crisis before this month
    this.defaultUntil = -1;
    this.imfUntil = -1; // an IMF programme's inspectors stay until this month
    this.defaultedAt = null; // month of the last default (caps the rating for years)
    // Random events and the business cycle.
    this.economy.cycle.on = settings.cycles !== false;
    this.eventState = { cooldown: {}, followUps: [], next: 3 + Math.floor(rand() * 3) };
    this.lawSnapshot = { ...this.policy };
    this.recentLaw = null; // last unpopular law change, which may spark protests
    this.lastBribe = -99;
    this.crashCalmUntil = 12; // no crash in the first year
    this.advisor = { name: this.nameGen(), next: 6 };
    this.fx = []; // one-off visual moments for the globe: { type, iso, ... }
    this.initInsurgency();
    this.initResistance();
    this.initMilitary();
    this.initDefence(); // reserves, stay-behind networks, legion, peacekeeping (defence.js)
    this.initStaff();
    this.initIntel();
    this.initHome();
    this.initWorldRegimes();
    this.initRegime();
    this.initPeoples();
    this.initKin(); // kin abroad and claims (kin.js)
    this.history = [];
    this.timeline = []; // laws passed and major events, for the chart markers
    this.forecasts = []; // forecasts made when laws passed, checked a year later
    this.seenWarIds = (this.wars || []).map((w) => w.id); // wars going on at the start aren't news
    this.record();
    const took = this.regime
      ? `Took power as ${this.regimeTitle} of ${country.name}, backed by ${the(PARTY[leaderParty], 'name')} of the ${this.regime.ruling}`
      : `Took office as leader of ${country.name} for ${the(PARTY[leaderParty], 'name')}`;
    this.log(`You ${took[0].toLowerCase()}${took.slice(1)}.`);
    markOther(this, { kind: 'office', icon: '🎖️', title: took, imp: 3 });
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
  get monthsToElection() { return this.nextElection == null ? Infinity : this.nextElection - this.month; }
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
  /** Why a policy can't be changed right now (or null). */
  lockedPolicy(key) {
    if (key === 'tariffs' && this.diplomacy.tradeLocked) return `Set by ${the(this.diplomacy.tradeLocked)} for all its members.`;
    return null;
  }

  introduceBill(changes) {
    if (this.bill || !Object.keys(changes).length) return false;
    if (Object.keys(changes).some((k) => this.lockedPolicy(k))) return false;
    const name = billName(changes, this.policy, this.date.getUTCFullYear());
    this.bill = { name, changes, introduced: this.month, voteAt: this.month + DEBATE_MONTHS, noise: makeNoise(this.members) };
    this.log(`You introduced the ${name}: ${describeChanges(changes, this.policy).join('; ')}.`);
    return true;
  }

  withdrawBill() {
    if (!this.bill) return;
    this.log(`You withdrew the ${this.bill.name || 'bill'}.`);
    this.bill = null;
  }

  callVote() {
    const b = this.bill;
    if (!b) return;
    this.bill = null;
    const result = tally(this.members, (m) => this.support(m, b.changes, true, b.noise));
    const passed = result.yes > SEATS / 2;
    const lines = describeChanges(b.changes, this.policy);
    const name = b.name || 'Your bill';
    const favours = passed ? this.settleFavours(b.changes, result, 1) : null;
    if (passed) { this.lawPassed(name, b.changes, 'bill'); this.economy.setPolicy(b.changes); }
    this.log(`The ${name} ${passed ? 'passed' : 'failed'} ${result.yes}–${result.no}.${favours ? this.favourText(favours) : ''}`, passed ? 'good' : 'bad');
    this.prompts.push({ type: 'vote', title: passed ? 'Your bill passed' : 'Your bill failed', name, passed, result, lines, needed: 51 });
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
    this.lawPassed(`Executive order: ${line}`, changes, 'decree');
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
    this.log(`You campaigned for ${the(PARTY[this.leaderParty], 'name')}.`);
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
      this.lastBribe = this.month;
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
    // Tapping the press warns you of stories before they break: you can get ahead of them.
    if (this.home && this.month < this.home.forewarnedUntil) points *= 0.7;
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
      if (this.lockedPolicy(key)) continue;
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
    const ctx = { ...this.ctx(false, noise), sponsor: sponsor.id };
    const result = tally(this.members, (m) => billSupport(m, changes, ctx));
    const line = describeChanges(changes, this.policy)[0];
    const name = billName(changes, this.policy, this.date.getUTCFullYear());
    if (result.yes > SEATS / 2) {
      this.log(`The legislature passed the ${name} (${sponsor.short}: ${line}). It's on your desk.`);
      this.prompts.push({ type: 'desk', sponsor: sponsor.id, changes, result, line, name });
    } else {
      this.log(`The ${name} (${sponsor.short}: ${line}) failed in the legislature ${result.yes}–${result.no}.`);
    }
  }

  /**
   * A law passed: legislators who wanted it now owe you a favour (your own party most), and
   * those who voted for it against their beliefs used up favours they owed. rate: 1 for your
   * bills, less for signing theirs. Call before the policy changes.
   */
  settleFavours(changes, result, rate = 1) {
    const ctx = this.ctx(true);
    let earned = 0;
    let spent = 0;
    for (const m of this.members) {
      const own = m.party === this.leaderParty;
      const ideo = ideologyScore(m, changes, ctx);
      if (ideo > 0.05) {
        const add = Math.min(MAX_CREDIT - (m.credit || 0), ideo * (own ? 0.6 : 0.35) * rate);
        if (add > 0.01) { m.credit = (m.credit || 0) + add; earned += 1; }
      } else if (ideo < 0 && result && result.votes[m.id] > 0) {
        // Only favours that made the difference are used up: just enough to tip them to yes.
        const cover = creditCover(m, own ? ideo * 0.7 : ideo);
        const without = result.votes[m.id] - cover;
        const used = without > 0 ? 0 : Math.min(cover, -without + 0.05);
        if (used > 0) { m.credit -= used; spent += 1; }
      }
    }
    return { earned, spent };
  }
  /** For a bill preview: votes that only come from favours owed, and who would owe you one if it passed. */
  favourPreview(changes, noise) {
    const ctx = this.ctx(true);
    let tipped = 0;
    let wouldOwe = 0;
    for (const m of this.members) {
      const ideo = ideologyScore(m, changes, ctx);
      if (ideo > 0.05) { if ((m.credit || 0) < MAX_CREDIT - 0.01) wouldOwe += 1; continue; }
      const s = this.support(m, changes, true, noise);
      const cover = creditCover(m, m.party === this.leaderParty ? ideo * 0.7 : ideo);
      if (s > 0 && s - cover <= 0) tipped += 1;
    }
    return { tipped, wouldOwe };
  }
  favourText({ earned, spent }) {
    const parts = [];
    if (earned) parts.push(`${earned} legislator${earned === 1 ? '' : 's'} who wanted it owe${earned === 1 ? 's' : ''} you a favour`);
    if (spent) parts.push(`${spent} called in favour${spent === 1 ? '' : 's'} they owed you to back it`);
    return parts.length ? ` ${parts.join('; ')}.` : '';
  }

  sign(prompt) {
    const favours = this.settleFavours(prompt.changes, null, 0.5);
    if (favours.earned) this.log(`Signing it earned goodwill:${this.favourText(favours)}`);
    this.lawPassed(prompt.name, prompt.changes, 'signed');
    this.economy.setPolicy(prompt.changes);
    this.log(prompt.name ? `You signed the ${prompt.name} into law.` : `You signed a bill from ${the(PARTY[prompt.sponsor], 'name')} into law.`);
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
      this.lawPassed(prompt.name, prompt.changes, 'override');
      this.economy.setPolicy(prompt.changes);
      this.capital = Math.max(0, this.capital - 10);
      this.economy.addScandal(3);
      this.log(`The legislature overrode your veto ${result.yes}–${result.no}${prompt.name ? `: the ${prompt.name} is law` : ''}.`, 'bad');
    } else {
      this.log(`Your veto held: override failed ${result.yes}–${result.no}${prompt.name ? `. The ${prompt.name} is dead` : ''}.`, 'good');
    }
    this.prompts.push({ type: 'vote', title: overridden ? 'Veto overridden' : 'Veto sustained', name: prompt.name, passed: !overridden, result, lines: [prompt.line], needed: 67, override: true });
  }

  // ---------- No confidence ----------
  stayScore(m, noise) {
    if (this.regime) return this.regimeStayScore(m, noise);
    let s = 0.6 * m.relationship + (this.approval - ABYSMAL_APPROVAL) / 20;
    if (m.party === this.leaderParty) s += 1.2;
    if (m.bribedUntil >= this.month) s += 0.7;
    if (m.pressured && m.pressured.until >= this.month) s += m.pressured.bonus;
    if (m.betrayed) s -= 0.5;
    return s + (noise?.[m.id] ?? 0);
  }

  noConfidenceNoise() { return makeNoise(this.members, 0.25); }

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
    if (this.regime) {
      if (remove >= needed) {
        this.over = true;
        this.log(`The Central Committee stripped you of your posts, ${remove}–${stay}.`, 'bad');
        markOther(this, { kind: 'election', icon: '⛔', title: `Purged by the Central Committee, ${remove}–${stay}`, imp: 3 });
        this.prompts.push({ type: 'gameover', reason: `The Central Committee voted ${remove}–${stay} to strip you of all your posts. You are under house arrest, and the papers no longer print your name.` });
      } else {
        this.capital = Math.min(100, this.capital + 10);
        for (const mem of this.members) if (this.stayScore(mem, null) < 0) mem.relationship = Math.max(-1, mem.relationship - 0.1);
        this.log(`The plot against you failed: ${remove} Committee members moved against you (${needed} needed).`, 'good');
        markOther(this, { kind: 'election', icon: '🛡️', title: `Survived a plot in the Central Committee (${remove} of ${needed})`, imp: 2 });
        this.prompts.push({ type: 'info', title: 'The plot failed', text: `${remove} members of the Central Committee moved against you, but ${needed} were needed. You stay in power, and you know who they are.` });
      }
      return;
    }
    if (remove >= needed) {
      this.over = true;
      this.log(`You were removed from office ${remove}–${stay}.`, 'bad');
      markOther(this, { kind: 'election', icon: '⛔', title: `Removed from office by the legislature, ${remove}–${stay}`, imp: 3 });
      this.prompts.push({ type: 'gameover', reason: `The legislature voted ${remove}–${stay} to remove you (${needed} votes were needed).` });
    } else {
      this.capital = Math.min(100, this.capital + 10);
      this.log(`You survived the no-confidence vote: ${remove} voted to remove you (needed ${needed}).`, 'good');
      markOther(this, { kind: 'election', icon: '🛡️', title: `Survived a no-confidence vote (${remove} of ${needed} needed)`, imp: 2 });
      this.prompts.push({ type: 'info', title: 'You survived!', text: `${remove} legislators voted to remove you, but ${needed} were needed. You stay in office.` });
    }
  }

  // ---------- Elections ----------
  election() {
    const before = this.seats;
    // Strong opposition figures lift their parties; fallen ones leave them adrift.
    const pop = { ...this.basePopularity };
    for (const r of this.rivals || []) if (r.role !== 'insider' && pop[r.party] != null) pop[r.party] *= 1 + (r.clout - 50) / 250;
    for (const id in pop) pop[id] *= this.tensionVote(id); // social tension feeds nationalists
    const shares = electionResult(pop, this.leaderParty, this.economy.groupApproval, this.campaign);
    // Some countries require a minimum share of the vote to win any seats.
    const qualified = Object.fromEntries(Object.entries(shares).map(([id, v]) => [id, v * 100 >= this.threshold ? v : 0]));
    const seats = allocateSeats(qualified);
    this.members = reseat(this.members, seats, this.nameGen, this.start, this.startBudget);
    for (const m of this.members) if (m.relationship === 0 && !m.known) m.relationship = m.party === this.leaderParty ? 0.3 : -0.1 + rand() * 0.2;
    this.popularity = shares;
    this.campaign = 0;
    this.nextElection += this.electionEvery;
    const mine = seats[this.leaderParty];
    this.log(`Election: your party won ${mine} seats (${mine - before[this.leaderParty] >= 0 ? '+' : ''}${mine - before[this.leaderParty]}).`, mine >= before[this.leaderParty] ? 'good' : 'bad');
    this.prompts.push({ type: 'election', shares, seats, before });
    const diff = mine - before[this.leaderParty];
    markOther(this, { kind: 'election', icon: '🗳️', title: `Election: your party won ${mine} of ${SEATS} seats (${diff >= 0 ? '+' : ''}${diff})`, imp: 2, good: diff >= 0 });
    if (mine > SEATS / 2) this.capital = Math.min(100, this.capital + 20);
  }

  /** Term mode: the leader faces the voters. Returns your vote share. */
  leaderElection() {
    let opp = PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.seats[b.id] - this.seats[a.id])[0];
    const rival = (this.rivals || []).find((r) => r.role === 'challenger');
    const opponent = rival ? { name: rival.name, party: rival.party } : { name: this.nameGen(), party: opp.id };
    if (rival) opp = PARTIES.find((p) => p.id === rival.party) || opp;
    const share = Math.max(5, Math.min(95, 50 + (this.approval - 50) * 0.7 + this.campaign * 150 - (rival ? (rival.clout - 50) * 0.12 : 0) + (rand() - 0.5) * 8));
    const won = share > 50;
    this.nextLeaderElection += LEADER_TERM;
    if (won) {
      this.capital = Math.min(100, this.capital + 25);
      this.log(`You were re-elected leader with ${share.toFixed(1)}% against ${opponent.name} (${opp.short}).`, 'good');
      markOther(this, { kind: 'election', icon: '🏆', title: `Re-elected leader with ${share.toFixed(1)}% against ${opponent.name}`, imp: 3, good: true });
      this.prompts.push({ type: 'leaderElection', won, share, opponent });
    } else {
      this.over = true;
      this.log(`You lost the leader election to ${opponent.name} (${opp.short}), ${share.toFixed(1)}% to ${(100 - share).toFixed(1)}%.`, 'bad');
      markOther(this, { kind: 'election', icon: '🗳️', title: `Lost the leader election to ${opponent.name}, ${share.toFixed(1)}%`, imp: 3 });
      this.prompts.push({ type: 'leaderElection', won, share, opponent });
      this.prompts.push({ type: 'gameover', reason: `You lost the leader election to ${opponent.name} of ${the(opp, 'name')}, ${share.toFixed(1)}% to ${(100 - share).toFixed(1)}%.` });
    }
  }

  // ---------- Timeline and forecast checks ----------
  /**
   * A law is about to change: note it on the timeline and keep a forecast of the year ahead, to check later.
   * The forecast runs on copies with its own random numbers, so it changes nothing in the game.
   */
  lawPassed(name, changes, how) {
    markLaw(this, name, changes, how);
    let fc = null;
    try { fc = forecastBill(this, changes); } catch { fc = null; }
    if (!fc) return;
    const keep = {};
    for (const k of FORECAST_KEYS) keep[k] = { lo: fc[k].lo, hi: fc[k].hi, mid: fc[k].mid, now: fc[k].now };
    this.forecasts ??= [];
    this.forecasts.push({ name: name || 'New law', how, month: this.month, due: this.month + 12, predicted: keep, actual: null });
    if (this.forecasts.length > 24) this.forecasts.splice(0, this.forecasts.length - 24);
  }

  /** Major events and crises that appeared this month, and wars that started. */
  markNew() {
    for (const p of this.prompts) {
      if (p.marked || (p.type !== 'event' && p.type !== 'debtCrisis')) continue;
      p.marked = true;
      markEvent(this, p);
    }
    this.seenWarIds ??= [];
    for (const w of this.activeWars) {
      if (this.seenWarIds.includes(w.id)) continue;
      this.seenWarIds.push(w.id);
      const me = this.country.stats.iso3;
      const iso = w.defender === 'player' ? me : w.defender;
      const mine = w.attacker === 'player' || w.defender === 'player';
      markOther(this, { kind: 'event', id: 'war', icon: '⚔️', title: this.warName ? this.warName(w) : 'War', imp: mine ? 3 : 2, iso });
      // A war between you and a treaty friend ends the treaty.
      const foe = mine ? (w.attacker === 'player' ? w.defender : w.attacker) : null;
      const fn = foe && this.diplomacy.nations[foe];
      if (fn?.treaty) {
        fn.treaty = false;
        markOther(this, { kind: 'diplo', icon: '💔', title: `Friendship treaty with ${fn.name} broken by war`, imp: 2, iso: foe });
      }
      this.fx.push({ type: 'ripple', iso, kind: 'war', imp: mine ? 3 : 2, contagion: mine, color: '#ff2e2e' });
    }
  }

  /** A year after a law passed, compare what was forecast with what happened. */
  checkForecasts() {
    const e = this.economy;
    const now = { balance: (e.balance / e.gdp) * 100, debtPct: e.debtPct, inflation: e.inflation, unemployment: e.unemployment, crime: e.crime, approval: e.approval };
    for (const f of this.forecasts || []) {
      if (f.actual || this.month < f.due) continue;
      f.actual = { ...now };
      // A hit: the outcome landed in the forecast range, give or take a little.
      const tol = FORECAST_TOL;
      f.hits = FORECAST_KEYS.filter((k) => now[k] >= f.predicted[k].lo - tol[k] && now[k] <= f.predicted[k].hi + tol[k]).length;
      const worst = FORECAST_KEYS.filter((k) => k !== 'crime').map((k) => ({ k, miss: Math.abs(now[k] - f.predicted[k].mid) / (tol[k] * 2) })).sort((a, b) => b.miss - a.miss)[0];
      const label = { balance: 'the budget balance', debtPct: 'debt', inflation: 'inflation', unemployment: 'unemployment', approval: 'approval' }[worst.k];
      this.prompts.push({ type: 'info', title: `A year on: ${f.name}`, forecastCheck: f,
        text: `The forecast got ${f.hits} of ${FORECAST_KEYS.length} measures right. ${worst.miss > 1 ? `It missed most on ${label}.` : 'Close on everything.'} See the Policy tab for predicted vs actual.` });
    }
  }

  // ---------- Charts ----------
  record() {
    const e = this.economy;
    const soc = e.society;
    this.history.push({
      month: this.month, inflation: e.inflation, rate: this.bank.rate, unemployment: e.unemployment,
      growth: e.gdpGrowth, debtPct: e.debtPct, approval: e.approval, balance: (e.balance / e.gdp) * 100, crime: e.crime,
      ...Object.fromEntries(GROUP_KEYS.flatMap((k) => [
        [`inc_${k}`, (100 * soc.takeHome(k, e)) / soc.takeHome0[k]],
        [`appr_${k}`, e.groupApproval[k]],
      ])),
      rating: e.rating, stocks: e.stocks, fx: 100 * e.currency.q, reserves: e.currency.reserveMonths(e), tradeBal: e.currency.tradeBalance, standing: this.diplomacy.standing, trade: 100 * this.diplomacy.tradeVolume(e.policy),
      ...Object.fromEntries(Object.entries(e.sectors.index).map(([k, v]) => [`sec_${k}`, 100 * v * (e.gdp / e.start.gdp)])),
      price: (100 * soc.price) / soc.price0, rent: (100 * soc.rent) / soc.rent0, ownership: soc.ownership,
      oil: this.world.commodities?.oil, food: this.world.commodities?.food, metals: this.world.commodities?.metals,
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

  /**
   * Bond buying (+1) or selling (−1). The government's own bank just does it; an independent governor
   * may refuse, and either way the push costs political capital and a little of the bank's standing.
   */
  bankBonds(direction) {
    const b = this.bank;
    if (b.mode === 'independent') {
      if (this.capital < COSTS.pressure) return 'Not enough political capital.';
      this.capital -= COSTS.pressure;
      b.credibility = Math.max(0.1, b.credibility - 0.02);
      if (rand() > STANCES[b.governor.stance].compliance) {
        this.log(`Governor ${b.governor.name} refused your request to ${direction > 0 ? 'buy' : 'sell'} government bonds.`, 'bad');
        return 'The governor refused.';
      }
    }
    const d = b.bonds(direction);
    if (!d) return direction > 0 ? 'The bank already holds as many bonds as it will.' : 'The bank holds no bonds to sell.';
    this.log(direction > 0
      ? `The national bank is buying government bonds (now ${(b.qe * 100).toFixed(0)}% of GDP): long-term rates ease, credit loosens, and prices may follow.`
      : `The national bank is selling government bonds (now ${(b.qe * 100).toFixed(0)}% of GDP): long-term rates firm up.`);
    return null;
  }

  /** Aim for a share of short-term debt: cheaper now, but it reprices within months when rates rise. */
  setDebtMix(share) {
    const [lo, hi] = BALANCE.shortRange;
    this.economy.shortTarget = Math.min(hi, Math.max(lo, share));
  }

  setFundRule(key, on) { this.economy.fundRule[key] = !!on; }

  setRate(rate) {
    if (this.bankMode !== 'government') return;
    const before = this.bank.rate;
    this.bank.setRate(rate);
    if (this.bank.rate !== before) this.log(`You set the interest rate to ${this.bank.rate.toFixed(2)}%.`);
  }

  /**
   * Nominees for governor: a hawk, a centrist and a dove. When the legislature would reject all three,
   * party leaders put forward a respected cross-party figure it will confirm (with the stance most
   * members can live with, which may not be yours).
   */
  governorCandidates(noise) {
    const list = ['hawk', 'centrist', 'dove'].map((stance) => ({ name: this.nameGen(), stance }));
    const yes = (c) => tally(this.members, (m) => this.governorSupport(m, c, noise)).yes;
    if (list.some((c) => yes(c) > SEATS / 2)) return list;
    const best = list.reduce((a, b) => (yes(b) > yes(a) ? b : a));
    const c = { name: this.nameGen(), stance: best.stance, consensus: 0 };
    while (yes(c) <= SEATS / 2 + 3 && c.consensus < 3) c.consensus = Math.round((c.consensus + 0.1) * 10) / 10;
    list.push(c);
    return list;
  }

  governorSupport(m, candidate, noise) {
    const order = ['hawk', 'centrist', 'dove'];
    const pref = { workers: 'dove', liberty: 'hawk', green: 'dove', national: 'centrist', centre: 'centrist' }[partyBase(m.party)] || 'centrist';
    const dist = Math.abs(order.indexOf(pref) - order.indexOf(candidate.stance));
    let s = [0.5, -0.15, -0.7][dist] + 0.35 * m.relationship + 0.25 * ((this.approval - 50) / 50);
    if (m.party === this.leaderParty) s += 0.35;
    if (m.bribedUntil >= this.month) s += 0.5;
    s += candidate.consensus || 0; // a cross-party pick: respected on all sides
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
      this.bank.governor = { name: candidate.name, stance: candidate.stance, termEnds: this.month + GOVERNOR_TERM };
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
  /** What the legislature will accept for one budget area. aide: extra room your Chief of Staff wins (0 = none). */
  chamberBudget(key, aide = 0) {
    const ideals = this.members.map((m) => m.budgetIdeals[key]).sort((a, b) => a - b);
    const median = ideals[Math.floor(ideals.length / 2)];
    const avgRel = this.members.reduce((a, m) => a + m.relationship, 0) / this.members.length;
    const give = Math.max(0.5, Math.min(2, 1 + avgRel + (this.approval - 50) / 100));
    const tolerance = Math.max(0.05, this.startBudget[key] * 0.2 * give) * (1 + aide);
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
    const { proposal, aide } = this.budgetDebate;
    this.budgetDebate = null;
    // Your Chief of Staff's negotiating: more room, and some votes. Results vary.
    const room = aide ? aide.power * (0.7 + rand() * 0.6) : 0;
    if (aide && aide.approach !== 'persuade' && rand() < this.leakChance(aide.approach) * 5) {
      this.scandal(aide.approach === 'pressure' ? `Leaked: your ${this.aideTitle} threatened legislators over the budget.` : `Leaked: your ${this.aideTitle} traded favours for budget votes.`, 4);
    }
    const amended = {};
    const changes = [];
    for (const b of BUDGET) {
      const { lo, hi } = this.chamberBudget(b.key, room);
      const v = Math.round(Math.min(hi, Math.max(lo, proposal[b.key])) * 100) / 100;
      amended[b.key] = v;
      if (Math.abs(v - proposal[b.key]) >= 0.01) changes.push({ key: b.key, label: b.label, from: proposal[b.key], to: v });
    }
    const current = this.economy.budget;
    const dist = (m, bud) => BUDGET_KEYS.reduce((a, k) => a + Math.abs(bud[k] - m.budgetIdeals[k]) / Math.max(0.1, this.startBudget[k]), 0);
    const pressure = this.shutdownPressure;
    // Budgets are partisan: your party backs it, parties close to yours mostly do, the opposition mostly doesn't.
    const side = (m) => (m.party === this.leaderParty ? 0.5 : partyBase(m.party) === partyBase(this.leaderParty) ? 0.2 : -0.12);
    const result = tally(this.members, (m) => dist(m, current) - dist(m, amended) + 0.12 + side(m) + 0.4 * m.relationship + (rand() - 0.5) * 0.4 + pressure + (aide ? 0.1 + room * 0.1 : 0));
    if (result.yes <= SEATS / 2) {
      this.log(`The legislature voted down the budget ${result.yes}–${result.no}.`, 'bad');
      this.prompts.push({ type: 'vote', title: 'Budget rejected', passed: false, result, lines: [this.shutdown ? 'The shutdown goes on.' : 'Without a budget, the government shuts down.'], needed: 51 });
      this.startShutdown('rejected', proposal);
      return;
    }
    this.log(`The legislature passed the budget ${result.yes}–${result.no}${changes.length ? ` with ${changes.length} change${changes.length > 1 ? 's' : ''}` : ' unchanged'}.`);
    this.prompts.push({ type: 'budgetReturn', proposal, amended, changes, result });
  }

  signBudget(prompt) {
    this.economy.setBudget(prompt.amended);
    this.log(`You signed the ${this.date.getUTCFullYear()} budget.`, 'good');
    if (this.shutdown) this.endShutdown();
  }

  vetoBudget(prompt) {
    for (const m of this.members) m.relationship = Math.max(-1, m.relationship - 0.05);
    this.log('You vetoed the budget.', 'bad');
    this.startShutdown('veto', prompt?.fromLegislature ? prompt.amended : prompt?.proposal || this.economy.budget, prompt?.fromLegislature);
  }

  /** Ask to write a new budget (during a shutdown). */
  requestNewBudget() {
    if (this.budgetDebate || this.prompts.some((p) => p.type === 'budget')) return false;
    this.prompts.push({ type: 'budget' });
    return true;
  }

  // ---------- Government shutdown ----------
  /** How far a budget sits outside what the legislature will accept, in units of its tolerance (0 = reasonable). */
  budgetOvershoot(budget) {
    let d = 0;
    for (const k of BUDGET_KEYS) {
      const { lo, hi, tolerance } = this.chamberBudget(k);
      d += Math.max(0, lo - budget[k], budget[k] - hi) / tolerance;
    }
    return d / 2;
  }

  get shutdownMonths() { return this.shutdown ? this.month - this.shutdown.since : 0; }

  /** Legislators feel pressure to end a shutdown voters blame them for, and dig in when voters blame you. */
  get shutdownPressure() {
    if (!this.shutdown) return 0;
    return (0.5 - this.shutdown.blame) * 1.2 * Math.min(1, (this.shutdownMonths + 1) / 3);
  }

  startShutdown(cause, budget, legislatureBudget = false) {
    const clampB = (v) => Math.max(0.05, Math.min(0.95, v));
    if (this.shutdown) {
      // Vetoing again, or another failed budget, moves the blame.
      if (cause === 'veto') this.shutdown.blame = clampB(this.shutdown.blame + (legislatureBudget ? 0.15 : 0.1));
      else this.shutdown.blame = clampB(0.5 * this.shutdown.blame + 0.5 * (0.3 + 0.15 * this.budgetOvershoot(budget)));
      return;
    }
    // Voters judge how reasonable your budget was: far outside what the legislature would accept
    // puts more of the blame on you. Vetoing makes it look like your choice.
    const overshoot = this.budgetOvershoot(budget);
    const blame = clampB((cause === 'veto' ? 0.5 : 0.3) + 0.15 * overshoot);
    this.shutdown = { since: this.month, blame, cause, overshoot, used: {}, uses: {}, reliefUntil: -1 };
    this.economy.shutdown = { factor: 0.8, penalty: 0 };
    this.log('The government has shut down: there is no budget. Non-essential services have stopped.', 'bad');
    this.prompts.push({ type: 'shutdown', cause, blame });
  }

  endShutdown(how = 'budget') {
    const months = this.shutdownMonths;
    this.shutdown = null;
    this.economy.shutdown = null;
    this.log(`The shutdown is over after ${months} month${months === 1 ? '' : 's'}${how === 'stopgap' ? ": a stopgap keeps last year's budget running" : ''}.`, 'good');
  }

  updateShutdown() {
    const sd = this.shutdown;
    const months = this.shutdownMonths + 1;
    const relief = this.month < sd.reliefUntil;
    this.economy.shutdown = {
      factor: relief ? 0.92 : 0.8,
      penalty: Math.min(18, 1.6 * months) * (0.3 + 1.4 * sd.blame) / 1.0 * (relief ? 0.5 : 1) * 0.6,
    };
    // Voters punish whichever side they blame.
    const lp = this.leaderParty;
    this.basePopularity[lp] = Math.max(0.03, this.basePopularity[lp] + 0.002 * (0.5 - sd.blame));
    const total = Object.values(this.basePopularity).reduce((a, v) => a + v, 0);
    for (const id in this.basePopularity) this.basePopularity[id] /= total;
    // After a while the legislature passes its own budget and sends it to you.
    if (months >= 2 && !this.budgetDebate && !this.prompts.some((p) => p.type === 'budgetReturn')
        && rand() < 0.2 + 0.1 * (months - 2) + 0.3 * (0.5 - sd.blame)) {
      this.legislatureBudget();
    }
  }

  /** The legislature's own budget: its middle ground on every area. */
  legislatureBudget() {
    const proposal = { ...this.economy.budget };
    const amended = {};
    const changes = [];
    for (const b of BUDGET) {
      amended[b.key] = Math.round(this.chamberBudget(b.key).median * 100) / 100;
      if (Math.abs(amended[b.key] - proposal[b.key]) >= 0.01) changes.push({ key: b.key, label: b.label, from: proposal[b.key], to: amended[b.key] });
    }
    const result = tally(this.members, (m) => 0.4 + 0.3 * m.relationship * (m.party === this.leaderParty ? 1 : 0.3) + (m.party === this.leaderParty ? -0.3 : 0.2) + this.shutdownPressure * 0.5 + (rand() - 0.5) * 0.4);
    if (result.yes <= SEATS / 2) return;
    this.log(`The legislature passed its own budget ${result.yes}–${result.no} to end the shutdown. It's on your desk.`);
    this.prompts.push({ type: 'budgetReturn', fromLegislature: true, proposal, amended, changes, result });
  }

  canShutdownAct(kind) {
    const a = SHUTDOWN_ACTIONS[kind];
    if (!this.shutdown || this.capital < a.cost) return false;
    if (kind === 'relief') return this.month >= this.shutdown.reliefUntil;
    return this.shutdown.used[kind] !== this.month;
  }

  shutdownAct(kind) {
    if (!this.canShutdownAct(kind)) return null;
    const sd = this.shutdown;
    const a = SHUTDOWN_ACTIONS[kind];
    this.capital -= a.cost;
    sd.used[kind] = this.month;
    // The same message wears thin with repetition.
    const fresh = 1 / (1 + 0.5 * (sd.uses[kind] || 0));
    sd.uses[kind] = (sd.uses[kind] || 0) + 1;
    const shift = (v) => { sd.blame = Math.max(0.05, Math.min(0.95, sd.blame + (v < 0 ? v * fresh : v))); };
    const others = this.members.filter((m) => m.party !== this.leaderParty);
    let msg;
    if (kind === 'speech') {
      const reasonable = Math.max(0, 1 - sd.overshoot / 2);
      const v = (0.025 + 0.05 * reasonable) * (0.6 + this.approval / 125) * (0.7 + rand() * 0.6);
      shift(-v);
      msg = v * fresh > 0.05 ? 'Your speech landed well: more voters now blame the legislature.' : 'Your speech got a lukewarm response.';
    } else if (kind === 'condemn') {
      for (const m of others) m.relationship = Math.max(-1, m.relationship - 0.08);
      if (rand() < 0.7) { shift(-0.07); msg = 'You blasted the legislature. Voters are siding with you.'; }
      else { shift(0.05); msg = 'Your attack on the legislature backfired: it looked petty.'; }
    } else if (kind === 'singleOut') {
      const target = PARTIES.filter((p) => p.id !== this.leaderParty).sort((x, y) => this.seats[y.id] - this.seats[x.id])[0];
      for (const m of this.members) if (m.party === target.id) m.relationship = Math.max(-1, m.relationship - 0.25);
      this.basePopularity[target.id] *= 0.95;
      shift(-0.04 * Math.min(1.5, this.seats[target.id] / 25));
      msg = `You blamed ${the(target, 'name')} for the shutdown. Their voters are wavering, and their members are furious.`;
    } else if (kind === 'relief') {
      sd.reliefUntil = this.month + 3;
      for (const m of this.members) m.relationship = Math.max(-1, m.relationship - 0.05);
      this.economy.shutdown.factor = 0.92;
      msg = 'By emergency order, essential workers will be paid for 3 months.';
    } else if (kind === 'stopgap') {
      const pressure = this.shutdownPressure;
      const result = tally(this.members, (m) => -0.25 + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.35 : 0) + pressure + (rand() - 0.5) * 0.5);
      const passed = result.yes > SEATS / 2;
      this.prompts.push({ type: 'vote', title: passed ? 'Stopgap passed' : 'Stopgap failed', passed, result, lines: ["Keep last year's budget running until a new one passes"], needed: 51 });
      if (passed) { this.endShutdown('stopgap'); return 'The stopgap passed.'; }
      msg = `The stopgap failed ${result.yes}–${result.no}.`;
    }
    this.log(msg, kind === 'relief' ? '' : sd.blame < 0.5 ? 'good' : '');
    return msg;
  }

  // ---------- Credit rating and debt crises ----------
  get creditRisk() {
    const e = this.economy;
    return creditRisk({
      debtPct: e.netDebtPct ?? e.debtPct, deficitPct: Math.max(0, (-e.balance / e.gdp) * 100), inflation: e.inflation,
      growth: e.gdpGrowth, gdpPerPerson: this.gdpPerPerson, room: e.debtRoom,
      // A default or printing spree stains the record; lots of short debt risks a failed rollover.
      defaultPenalty: e.defaultPenalty + (e.creditStain || 0)
        + COMPLIANCE.rating * Math.max(0, COMPLIANCE.start - (e.compliance ?? COMPLIANCE.start)) // taxes going unpaid
        + BALANCE.shortRisk * Math.max(0, (e.shortShare ?? 0.3) - 0.45) * Math.max(0, e.debtPct) / 100
        + BALANCE.qe.ratingRisk * (e.qe || 0), // agencies see a bank financing its government
    });
  }

  get rating() { return RATINGS[this.economy.rating]; }

  reviewCredit() {
    const e = this.economy;
    const risk = this.creditRisk;
    if (e.rating === DEFAULTED) {
      if (this.month < this.defaultUntil) return;
      // Markets stay shut to a government still spending far beyond its means.
      if (-e.balance / e.gdp * 100 > CRISIS.default.reopenDeficit) { this.defaultUntil = this.month + REVIEW_EVERY; return; }
      e.rating = Math.max(ratingFor(risk), CCC - 1, this.ratingCap());
      e.defaulted = false;
      // Lenders come back at the new rating's price plus a surcharge for having been burned, not at the
      // default premium (which would land on the whole debt at once and force another default).
      e.debtPremium = PREMIUM[e.rating] + CRISIS.default.reentry;
      this.outlook = outlook(e.rating, risk);
      this.log(`Your country can borrow again: agencies rate its debt ${RATINGS[e.rating]}.`, 'good');
      return;
    }
    const r = review(e.rating, risk);
    r.rating = Math.max(r.rating, this.ratingCap()); // after a default, agencies stay wary for years
    if (r.rating !== e.rating) markOther(this, { kind: 'rating', icon: r.rating > e.rating ? '🔻' : '🔺', title: `${r.rating > e.rating ? 'Downgraded' : 'Upgraded'} to ${RATINGS[r.rating]}`, imp: r.rating > e.rating ? 2 : 1 });
    if (r.rating > e.rating) {
      this.log(`Downgrade! Ratings agencies cut your debt to ${RATINGS[r.rating]}. Borrowing gets more expensive.`, 'bad');
      e.addScandal(2);
    } else if (r.rating < e.rating) {
      this.log(`Upgrade: ratings agencies raised your debt to ${RATINGS[r.rating]}.`, 'good');
      this.capital = Math.min(100, this.capital + 5);
    }
    e.rating = r.rating;
    this.outlook = r.outlook;
    // Past a point no lender will roll the debt over at any price: a forced default.
    if (!e.defaulted && e.rating >= CCC && e.debtPct > CRISIS.forcedDefault * debtCapacity(this.gdpPerPerson, e.debtRoom)) {
      this.log('Nobody will lend to your government at any price: the debt can no longer be rolled over.', 'bad');
      this.prompts = this.prompts.filter((p) => p.type !== 'debtCrisis');
      this.resolveDebtCrisis('default');
      return;
    }
    const interestBurden = e.interest / Math.max(1, e.income.total);
    if (this.month >= this.crisisCalmUntil && ((r.crisis && e.debtPct > 40) || (interestBurden > 0.5 && e.rating >= 5))) this.startDebtCrisis();
  }

  /** The best rating agencies will give after a default (index into RATINGS; 0 = no cap). */
  ratingCap() {
    // Sanctioned countries outside the IMF (North Korea, Cuba) can't borrow on markets: B at best.
    if (this.regime?.imf === false) return Math.max(5, this.defaultedAt == null ? 0 : this.defaultCap());
    return this.defaultCap();
  }
  defaultCap() {
    if (this.defaultedAt == null) return 0;
    const since = this.month - this.defaultedAt;
    for (const [months, best] of CRISIS.default.ratingCaps) if (since < months) return best;
    return 0;
  }

  startDebtCrisis() {
    const e = this.economy;
    e.debtPremium += 4; // lenders panic
    this.crisisCalmUntil = this.month + 12;
    this.log("Debt crisis! Lenders are refusing to buy your government's debt.", 'bad');
    this.prompts.push({ type: 'debtCrisis' });
  }

  /** Sign up to an IMF programme ('crisis': as the way out of a debt crisis; 'early': before one). */
  imfProgramme(kind = 'crisis') {
    const e = this.economy;
    const c = CRISIS.imf;
    const cutBy = kind === 'early' ? c.earlyCut : c.cut;
    const cut = {};
    for (const k of BUDGET_KEYS) cut[k] = Math.round(e.budget[k] * (1 - cutBy) * 100) / 100;
    e.setBudget(cut);
    e.debtPremium = Math.max(PREMIUM[e.rating], e.debtPremium - c.calm);
    this.bank.credibility = Math.min(0.9, this.bank.credibility + c.credibility);
    if (e.currency.regime !== 'union') e.currency.sentiment += c.sentiment;
    e.growthShocks.push({ size: c.growth, monthsLeft: c.growthMonths });
    e.addScandal(c.scandal);
    this.capital = Math.max(0, this.capital - c.capital);
    this.imfUntil = this.month + c.months;
    if (kind === 'crisis') this.crisisCalmUntil = Math.max(this.crisisCalmUntil, this.month + 24);
    return Math.round(cutBy * 100);
  }

  resolveDebtCrisis(choice) {
    const e = this.economy;
    const m = this.month;
    if (choice === 'imf') {
      const pct = this.imfProgramme('crisis');
      this.log(`You signed up to an IMF programme. The loan and the IMF's backing calm lenders and steady prices, but every budget area is cut by ${pct}% and inspectors will watch your books for three years.`, 'bad');
    } else if (choice === 'austerity') {
      const cut = {};
      for (const k of BUDGET_KEYS) cut[k] = Math.round(e.budget[k] * (1 - CRISIS.austerity.cut) * 100) / 100;
      e.setBudget(cut);
      e.addScandal(CRISIS.austerity.scandal);
      for (const leg of this.members) if (['workers', 'green'].includes(partyBase(leg.party))) leg.relationship = Math.max(-1, leg.relationship - 0.15);
      this.crisisCalmUntil = m + 18;
      e.debtPremium = Math.max(PREMIUM[e.rating], e.debtPremium - CRISIS.austerity.calm);
      e.growthShocks.push({ size: CRISIS.austerity.growth, monthsLeft: CRISIS.austerity.growthMonths });
      this.log('You announced austerity: every budget area is cut by 12%. Lenders calm down; voters are angry.', 'bad');
    } else if (choice === 'rescue') {
      // Euro countries can't print money; partners and the IMF lend, with strings attached.
      const cut = {};
      const c = CRISIS.rescue;
      for (const k of BUDGET_KEYS) cut[k] = Math.round(e.budget[k] * (1 - c.cut) * 100) / 100;
      e.setBudget(cut);
      e.debtPremium = Math.max(PREMIUM[e.rating], e.debtPremium - 4);
      e.debt *= 1 - c.debtCut; // partly restructured on easier terms
      e.growthShocks.push({ size: c.growth, monthsLeft: c.growthMonths });
      e.addScandal(c.scandal);
      this.capital = Math.max(0, this.capital - c.capital);
      this.crisisCalmUntil = m + 24;
      this.log('You accepted a rescue from your euro partners and the IMF. Lenders calm down, but the conditions mean deep cuts and inspectors in your ministries.', 'bad');
    } else if (choice === 'print') {
      // Cheap today, dear for years: prices jump, then people keep expecting inflation, the bank's
      // word counts for less, the currency sags, and lenders remember.
      const c = CRISIS.print;
      e.debt *= 1 - c.debtCut;
      e.shocks.push({ size: c.inflation, monthsLeft: c.months });
      e.shocks.push({ size: c.lingering, monthsLeft: c.lingerMonths });
      e.currency.sentiment += c.currency; // nobody wants a currency being printed
      this.bank.credibility = Math.max(0.1, this.bank.credibility - c.credibility);
      this.bank.scar = (this.bank.scar || 0) + c.scar;
      e.creditStain = (e.creditStain || 0) + c.stain;
      e.addScandal(4);
      this.crisisCalmUntil = m + 12;
      this.log(this.bankMode === 'independent'
        ? 'You forced the national bank to print money and buy government debt. The governor protests; prices are rising fast.'
        : 'The national bank printed money to buy government debt. Prices are rising fast.', 'bad');
    } else {
      const c = CRISIS.default;
      const u = CRISIS.unionDefault;
      e.debt *= 1 - c.haircut;
      // Banks held the bonds: they fail, and the state has to recapitalise them.
      e.crash('banking');
      e.debt += e.gdp * c.bankBailout;
      e.productivity *= 1 - c.scar; // some of the lost output never comes back
      e.defaultMood = (e.defaultMood || 0) + c.mood; // pensions, savings and jobs lost: fades over years
      e.groupBoost.middle += c.savers;
      e.groupBoost.upper += c.savers;
      this.defaultedAt = m;
      e.rating = DEFAULTED;
      e.debtPremium = PREMIUM[DEFAULTED];
      e.defaultPenalty = c.penalty;
      e.creditStain = (e.creditStain || 0) + c.stain; // lenders stay wary for years
      e.defaulted = true; // cut off: deficits are printed until markets reopen
      const union = e.currency.regime === 'union';
      if (union) {
        // No printing press and no devaluation: the budget has to balance now, and people fear their
        // euros will be turned into a new, weaker currency. Deposits flee; banks close; capital controls.
        const cut = {};
        for (const k of BUDGET_KEYS) cut[k] = Math.round(e.budget[k] * (1 - u.cut) * 100) / 100;
        e.setBudget(cut);
        for (const leg of this.members) if (['workers', 'green'].includes(partyBase(leg.party))) leg.relationship = Math.max(-1, leg.relationship - 0.15);
        e.growthShocks.push({ size: u.growth, monthsLeft: u.growthMonths });
        e.productivity *= 1 - u.scar;
        e.defaultMood += u.mood;
        e.groupBoost.middle += u.savers;
        e.groupBoost.upper += u.savers;
        e.addScandal(u.scandal);
      } else if (e.currency.regime === 'peg') {
        e.currency.float(e, this.world, this.currencyCtx); // the peg can't be defended with no one lending
        e.currency.sentiment -= c.currencyCrash * 0.6;
      } else {
        e.currency.sentiment -= c.currencyCrash; // everyone dumps the currency
      }
      e.growthShocks.push({ size: c.growth, monthsLeft: c.growthMonths });
      e.addScandal(c.scandal);
      this.outlook = 'stable';
      this.defaultUntil = m + c.exclusion;
      this.crisisCalmUntil = m + c.exclusion + 18;
      this.log(`You defaulted: lenders get back ${Math.round((1 - c.haircut) * 100)}% of what they are owed. Banks holding the bonds collapse and must be rescued, savers lose, ${union ? 'people pull their euros out of the country, fearing a new currency' : 'the currency crashes'}, and your country is cut off from borrowing for ${Math.round(c.exclusion / 12 * 10) / 10} years, so any deficit must be printed. Ratings agencies won't call your debt safe again for years.`, 'bad');
    }
  }

  // ---------- Events, the business cycle and the economic advisor ----------
  get eventFrequency() { return FREQUENCY[this.settings.events] ?? FREQUENCY.normal; }

  /** Pick the choice the player made on an event; returns the outcome text. */
  chooseEvent(prompt, index) {
    const choice = prompt.choices[index];
    const e = this.economy;
    const debt0 = e.debt;
    let outcome = choice.run() ?? '';
    // One-off spending (or savings) goes straight onto the national debt: say how much.
    const spent = e.debt - debt0;
    if (Math.abs(spent) >= 0.00002 * e.gdp) {
      const share = (Math.abs(spent) / e.gdp) * 100;
      const amt = `${money(Math.abs(spent))} (${share < 0.1 ? share.toFixed(2) : share.toFixed(1)}% of GDP)`;
      outcome = `${outcome}${outcome ? ' ' : ''}${spent > 0 ? `Cost: ${amt}, added to the national debt.` : `Saved: ${amt}, taken off the national debt.`}`;
      const yr = this.date.getUTCFullYear();
      if (this.eventSpend?.year !== yr) this.eventSpend = { year: yr, total: 0 };
      this.eventSpend.total += spent;
    }
    this.log(`${prompt.title}: ${outcome || choice.label}`, prompt.tone ?? '');
    return outcome;
  }

  /** Notice law changes that moved away from what most voters want (or raised taxes). */
  watchLaws() {
    const p = this.policy;
    const ideals = this.economy.publicIdeals;
    let worst = null;
    for (const [key, before] of Object.entries(this.lawSnapshot)) {
      const now = p[key];
      if (now === before || !POLICY[key]) continue;
      const scale = policyScale(key, this.start) || 1;
      let unpopular;
      if (TAX_KEYS.includes(key) || key === 'propertyTax' || key === 'carbonTax') unpopular = (now - before) / scale;
      else if (ideals[key] !== undefined) unpopular = (Math.abs(now - ideals[key]) - Math.abs(before - ideals[key])) / scale;
      else unpopular = 0;
      if (unpopular > 0.15 && (!worst || unpopular > worst.size)) {
        worst = { key, size: unpopular, from: before, to: now, label: POLICY[key].label, fromText: formatPolicy(key, before), toText: formatPolicy(key, now), month: this.month };
      }
    }
    if (worst) this.recentLaw = worst;
    this.lawSnapshot = { ...p };
  }

  /** Change a law outside the legislature (from an event), without it counting as a new change to protest. */
  setLaw(key, value) {
    this.economy.setPolicy({ [key]: value });
    this.lawSnapshot[key] = value;
  }

  revertLaw(law) {
    this.economy.setPolicy({ [law.key]: law.from });
    this.lawSnapshot[law.key] = law.from;
  }

  stepEvents() {
    const m = this.month;
    if (this.prompts.some((p) => p.type === 'event')) return;
    // Follow-ups to earlier choices come first.
    const due = this.eventState.followUps.find((f) => m >= f.at);
    if (due) {
      this.eventState.followUps.splice(this.eventState.followUps.indexOf(due), 1);
      const ev = buildEvent(this, due.id, due.data);
      if (ev) this.prompts.push(ev);
      return;
    }
    if (m < this.eventState.next) return;
    this.eventState.next = m + Math.max(1, Math.round(this.eventFrequency.months * (0.5 + rand())));
    const id = drawEvent(this);
    if (!id) return;
    const ev = buildEvent(this, id);
    if (ev) this.prompts.push(ev);
  }

  stepCycle() {
    const e = this.economy;
    if (!e.cycle.on) return;
    const m = this.month;
    const soc = e.society;
    const homes = soc.priceToIncome / soc.priceToIncome0;
    // Crashes: rare when calm, likelier as booms overheat.
    if (m >= this.crashCalmUntil && rand() < 0.0015 + 0.02 * e.heat ** 2) {
      let kind = 'stock';
      const br = this.economy.mp.bankRules ?? 1;
      const bankRisk = clamp(0.5 - 0.22 * (br - 1), 0.15, 0.85) * (1 - 0.1 * ((this.policy.mortgageRules ?? 1) - (this.start.mortgageRules ?? 1))); // stricter rules, safer banks
      if (homes > 1.2 || (e.cycle.credit > 0.4 && rand() < 0.5)) kind = e.cycle.credit > 0.5 && rand() < bankRisk ? 'banking' : 'housing';
      e.crash(kind);
      this.crashCalmUntil = m + 24;
      const key = { stock: 'stockCrash', housing: 'housingBust', banking: 'bankingCrisis' }[kind];
      this.prompts.push({ type: 'event', id: key, tone: 'bad', ...CRASHES[key](this) });
      return;
    }
    // The economic advisor sometimes notices warning signs (and is sometimes wrong).
    if (m >= this.advisor.next) {
      const worried = e.heat > 0.45 && rand() < 0.15;
      const falseAlarm = !worried && rand() < 0.008;
      const turning = e.cycle.x > 0.4 && e.cycle.v < -0.004 && rand() < 0.1;
      if (worried || falseAlarm || turning) {
        this.advisor.next = m + 10;
        this.prompts.push(this.advisorWarning(turning ? 'turning' : null));
      }
    }
  }

  /**
   * The advisor's one-line view of a bill forecast. Their read leans one way or the other by a fixed,
   * bill-specific amount (no random draw), so it can be a little off — but it doesn't change on a second look.
   */
  advisorTake(fc, changes) {
    const who = this.advisor.name.split(' ')[0];
    let h = 7;
    for (const c of JSON.stringify(changes)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const lean = 0.7 + (h % 61) / 100; // 0.7–1.3: over- or under-states the effect
    const d = { balance: fc.balance.change.mid * lean, inflation: fc.inflation.change.mid * lean, unemployment: fc.unemployment.change.mid * lean, approval: fc.approval.change.mid * lean };
    const pts = (v) => Math.abs(v).toFixed(1);
    const lines = [];
    if (Math.abs(d.balance) >= 0.3) lines.push(d.balance < 0 ? `this adds about ${pts(d.balance)}% of GDP a year to borrowing` : `this should cut borrowing by about ${pts(d.balance)}% of GDP a year`);
    if (Math.abs(d.inflation) >= 0.3) lines.push(d.inflation > 0 ? `prices would run about ${pts(d.inflation)} points hotter` : `it should take some heat out of prices`);
    if (Math.abs(d.unemployment) >= 0.2) lines.push(d.unemployment > 0 ? `I'd expect about ${pts(d.unemployment)} points more unemployment` : `it should create jobs`);
    if (!lines.length) return `${who}: "Hard to see this moving the big numbers much in a year."`;
    const mood = d.approval >= 2 ? ' Voters will like it, at first.' : d.approval <= -2 ? ' Voters won\'t thank you.' : '';
    const said = lines.slice(0, 2).join(', and ');
    return `${who}: "My guess: ${said}.${mood}"`;
  }

  advisorWarning(kind) {
    const e = this.economy;
    const soc = e.society;
    const signs = [];
    if (kind === 'turning') signs.push('Orders for new machinery and buildings have started to fall. Businesses sound less sure of themselves. I think the economy may be heading for a slowdown.');
    if (soc.priceToIncome / soc.priceToIncome0 > 1.1) signs.push('Home prices are rising much faster than incomes. People are stretching to buy, expecting prices to keep climbing.');
    if (e.cycle.credit > 0.3) signs.push('Banks are lending very freely, and households and companies are taking on a lot of debt.');
    if (e.cycle.x > 0.4) signs.push('Share prices look frothy. Investors are paying a lot for companies on the hope of future profits.');
    if (!signs.length) signs.push(['Banks are lending very freely, and households and companies are taking on a lot of debt.', 'Share prices look frothy. Investors are paying a lot for companies on the hope of future profits.', 'Home prices are rising much faster than incomes.'][Math.floor(rand() * 3)]);
    const sign = signs[Math.floor(rand() * signs.length)];
    const H = helpers;
    return {
      type: 'event', id: 'advisor', icon: '🧐', title: 'Your economic advisor is worried',
      text: `${this.advisor.name}, your economic advisor, asks for a word. "${sign} It may be nothing, but I wanted you to know."`,
      choices: [
        { label: 'Thank them and keep an eye on it', run: () => `${this.advisor.name} will keep watching.` },
        { label: 'Tighten rules on bank lending', run: () => { e.cycle.credit *= 0.7; H.confidence(this, -0.08); H.mood(this, { rich: -2, upper: -1 }); return 'New rules make banks hold more capital and lend more carefully. Bankers complain.'; } },
        { label: 'Warn the public in a speech', run: () => { H.confidence(this, -0.12); e.cycle.credit *= 0.9; return 'You tell the country that things can\'t go up forever. Some investors take note.'; } },
      ],
    };
  }

  // ---------- Currency ----------
  get inDebtCrisis() { return this.economy.debtPremium > PREMIUM[this.economy.rating] + 2; }
  get currency() { return this.economy.currency; }
  get currencyCtx() { return { rating: this.economy.rating, crisis: this.inDebtCrisis, month: this.month }; }

  stepCurrency() {
    const cur = this.currency;
    const e = this.economy;
    const m = this.month;
    if (cur.regime === 'peg') {
      const months = cur.reserveMonths(e);
      if (months < 0.5) {
        cur.float(e, this.world, this.currencyCtx);
        e.addScandal(6);
        this.log(`The peg broke: the bank ran out of reserves and ${the(cur, 'name')} is now floating. It is falling fast.`, 'bad');
        this.prompts.push({ type: 'info', urgent: true, title: 'The peg has broken', text: `The national bank ran out of foreign currency to defend the fixed rate. ${The(cur, 'name')} now floats, and it is falling fast. Prices of imported goods will jump.` });
      } else if (months < 1.5 && m >= this.attackCalmUntil) {
        this.attackCalmUntil = m + 12;
        this.prompts.push({ type: 'event', id: 'currencyAttack', tone: 'bad', ...CURRENCY_EVENTS.attack(this) });
      }
    } else if (cur.regime === 'float' && cur.fall12 > 0.22 && m >= this.plungeCalmUntil) {
      this.plungeCalmUntil = m + 18;
      this.prompts.push({ type: 'event', id: 'currencyPlunge', tone: 'bad', ...CURRENCY_EVENTS.plunge(this) });
    }
  }

  /** What the government can do with the currency right now. */
  currencyActions() {
    const cur = this.currency;
    const e = this.economy;
    if (cur.isAnchor) return [];
    const used = cur.lastAction === this.month;
    const list = [];
    if (cur.regime === 'float') {
      list.push({ id: 'buy', label: 'Buy up the currency', blurb: 'Spend a tenth of the reserves buying it, to push its value up for a while.', ok: cur.reserves > 0.01 * e.gdp });
      list.push({ id: 'sell', label: 'Sell the currency', blurb: 'Create money to buy foreign currency: it weakens, reserves grow, prices rise a little.', ok: true });
      for (const a of ['USD', 'EUR']) list.push({ id: `peg${a}`, label: `Peg to the ${ANCHORS[a]}`, blurb: `Fix the rate at today's level. Interest rates must then follow the ${ANCHORS[a]}, and you need reserves to defend it (at least 4 months of imports).`, ok: cur.reserveMonths(e) >= 4 });
    } else if (cur.regime === 'peg') {
      list.push({ id: 'devalue', label: 'Devalue by 15%', blurb: 'A cheaper currency helps exporters and eases pressure, but imports and foreign debt get dearer.', ok: true });
      list.push({ id: 'float', label: 'Let the currency float', blurb: 'Abandon the fixed rate. Markets will decide its value, and you get control of interest rates back.', ok: true });
      if (cur.anchor === 'EUR' && this.diplomacy.member('EU')) {
        const months = this.month - (cur.peggedAt ?? -999);
        const why = months < 24 ? `Hold the peg to the euro for 2 years first (${Math.max(0, 24 - months)} months to go).`
          : e.inflation > 3.5 ? 'Inflation must be below 3.5%.'
          : e.balance / e.gdp < -0.03 ? 'The budget deficit must be under 3% of GDP.'
          : e.debtPct > 90 ? 'Government debt must be under 90% of GDP.' : null;
        list.push({ id: 'euro', label: 'Adopt the euro', blurb: why ? `Not yet: ${why}` : 'Replace the currency with the euro for good. No more currency crises or exchange-rate risk, but interest rates are set by the European Central Bank and you lose the option to devalue.', ok: !why });
      }
    } else if (cur.member && cur.anchor === 'EUR') {
      list.push({ id: 'leave', label: 'Leave the euro', blurb: 'Bring back a national currency. Expect a plunge, bank runs, a recession and fury from your partners, in exchange for control of your money.', ok: true, danger: true });
    }
    return list.map((a) => ({ ...a, ok: a.ok && !used }));
  }

  currencyAct(id) {
    const cur = this.currency;
    const e = this.economy;
    const a = this.currencyActions().find((x) => x.id === id);
    if (!a || !a.ok) return null;
    cur.lastAction = this.month;
    let msg = '';
    if (id === 'buy') {
      const spent = cur.reserves * 0.1;
      cur.reserves -= spent;
      cur.sentiment += Math.min(0.06, (spent / e.gdp) * 4);
      msg = `The national bank spent ${money(spent)} of its reserves buying ${the(cur, 'name')}.`;
    } else if (id === 'sell') {
      const bought = 0.01 * e.gdp;
      cur.reserves += bought;
      cur.sentiment -= 0.03;
      e.shocks.push({ size: 0.3, monthsLeft: 12 });
      msg = `The national bank created money to buy ${money(bought)} of foreign currency. ${The(cur, 'name')} weakened.`;
    } else if (id === 'pegUSD' || id === 'pegEUR') {
      const anchor = id.slice(3);
      cur.pegTo(anchor);
      cur.peggedAt = this.month;
      this.bank.credibility = Math.max(this.bank.credibility, 0.75);
      msg = `You fixed ${the(cur, 'name')} to the ${ANCHORS[anchor]} at ${fxRate(cur.perUsd)} per US dollar. Interest rates now follow the ${ANCHORS[anchor]}.`;
    } else if (id === 'devalue') {
      cur.devalue(0.15);
      e.addScandal(3);
      msg = `You devalued ${the(cur, 'name')} by 15%. Exporters cheer; shoppers and anyone with foreign debts don't.`;
    } else if (id === 'float') {
      cur.float(e, this.world, this.currencyCtx);
      e.addScandal(2);
      msg = `You let ${the(cur, 'name')} float. Interest rates are back in the national bank's hands.`;
    } else if (id === 'euro') {
      const old = cur.name;
      cur.joinEuro(e.gdp);
      for (const x of this.diplomacy.member('EU').members) this.diplomacy.nudge(x, 5);
      msg = `The ${old} is gone: your country now uses the euro.`;
    } else if (id === 'leave') {
      cur.leaveUnion();
      e.addScandal(10);
      e.growthShocks.push({ size: -0.05, monthsLeft: 12 });
      e.sectors.jolt('finance', -0.15);
      e.debtPremium += 2;
      this.setLaw('capitalControls', 2); // to stop money fleeing
      for (const m of this.members) if (['centre', 'liberty', 'green'].includes(partyBase(m.party))) m.relationship = Math.max(-1, m.relationship - 0.3);
      msg = 'You took the country out of the euro. A new national currency is launched; it is plunging, banks have limited withdrawals and capital controls are in place.';
    }
    this.log(msg, id === 'leave' || id === 'devalue' ? 'bad' : '');
    return msg;
  }

  // ---------- Diplomacy ----------
  nation(iso) { return this.diplomacy.nations[iso]; }

  /** What you can do with a country right now. */
  nationActions(iso) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    if (!n || n.territory) return [];
    const m = this.month;
    const cap = (k) => this.capital >= DIPLO_COSTS[k];
    const cu = d.tradeLocked;
    const tradeLock = cu ? `Your trade policy is set by ${the(cu)}.` : null;
    const freeTrade = d.freeTrade(n);
    const theirUnion = d.unionOf(iso);
    const expelled = m < n.expelledUntil;
    const perHead = (st) => st.gdp / Math.max(1, st.population);
    const rich = perHead(n.stats) > Math.min(12000, 0.3 * perHead(this.country.stats));
    const list = [
      { id: 'visit', label: 'State visit', cost: DIPLO_COSTS.visit, ok: cap('visit') && n.relation > -50 && !expelled && !n.sanctioned, why: n.relation <= -50 || expelled ? 'They won\'t receive you.' : n.sanctioned ? 'Not while you sanction them.' : null, blurb: 'Meet their leader. Relations improve, less so if you visited recently.' },
      { id: 'aid', label: `Send aid (${moneyShort(this.aidAmount(iso))})`, cost: 0, ok: !rich && !n.sanctioned && this.economy.gdp > n.gdp * 0.5, why: rich ? 'They don\'t need aid.' : null, blurb: 'Development aid wins friends, more so in poorer countries.' },
      { id: 'condemn', label: 'Condemn them', cost: DIPLO_COSTS.condemn, ok: cap('condemn'), blurb: 'A public statement against their government. Their friends won\'t like it; voters may, if they are rivals.' },
      { id: 'expel', label: 'Expel their ambassador', cost: DIPLO_COSTS.expel, ok: cap('expel') && !expelled, blurb: 'A serious snub. Relations fall sharply and they won\'t receive visits for a year.' },
    ];
    // Warmer ties: cheap words, a state dinner, lasting programmes, and a friendship treaty.
    const atWar = this.activeWars.some((w) => (w.attacker === 'player' && w.defender === iso) || (w.defender === 'player' && w.attacker === iso));
    const ago = (k) => m - (n[k] ?? -99);
    const warm = [
      { id: 'praise', label: 'Praise them in public', cost: DIPLO_COSTS.praise, ok: cap('praise') && n.relation > -60 && ago('lastPraise') >= 3 && !atWar, why: ago('lastPraise') < 3 ? 'You praised them recently: it wears thin.' : null, blurb: 'Kind words in a speech or interview. A small, quick boost; voters may grumble if they are a rival.' },
      { id: 'host', label: `Host ${n.name}'s leader`, cost: DIPLO_COSTS.host, ok: cap('host') && n.relation > -30 && !expelled && !n.sanctioned && !atWar && ago('lastHost') >= 12, why: ago('lastHost') < 12 ? 'Once a year.' : n.relation <= -30 ? 'They would refuse the invitation.' : null, blurb: 'A state visit to your country with a banquet and talks. A big boost, once a year.' },
      { id: 'culture', label: m < (n.exchangeUntil ?? -1) ? 'Cultural exchange running' : `Start a cultural exchange (${moneyShort(this.exchangeCost())})`, cost: DIPLO_COSTS.culture, ok: cap('culture') && m >= (n.exchangeUntil ?? -1) && n.relation > -40 && !n.sanctioned && !atWar, why: m < (n.exchangeUntil ?? -1) ? `Runs until ${this.monthLabel(n.exchangeUntil)}.` : null, blurb: 'Students, artists and sports teams travel both ways for three years. Relations warm steadily while it runs.' },
      { id: 'exercise', label: m < (n.exerciseUntil ?? -1) ? 'Joint exercises agreed' : 'Hold joint military exercises', cost: DIPLO_COSTS.exercise, ok: cap('exercise') && m >= (n.exerciseUntil ?? -1) && n.relation >= 15 && !n.sanctioned && !atWar, why: m < (n.exerciseUntil ?? -1) ? `Ties last until ${this.monthLabel(n.exerciseUntil)}.` : n.relation < 15 ? 'They need to trust you more (relations 15+).' : null, blurb: 'Your forces train together. Warmer ties for two years, but their rivals will be annoyed.' },
    ];
    if (n.treaty) warm.push({ id: 'untreaty', label: 'End the friendship treaty', cost: DIPLO_COSTS.untreaty, ok: cap('untreaty'), danger: true, blurb: 'Tear up the treaty. They will take it badly.' });
    else {
      const chance = this.treatyChance(iso);
      warm.push({ id: 'treaty', label: n.relation >= 35 ? `Propose a friendship treaty (${Math.round(chance * 100)}%)` : 'Propose a friendship treaty', cost: DIPLO_COSTS.treaty, ok: cap('treaty') && n.relation >= 35 && !atWar && !n.sanctioned && !n.sanctionsUs && ago('treatyAsked') >= 6, why: n.relation < 35 ? 'Relations must be good first (35+).' : ago('treatyAsked') < 6 ? 'They turned you down recently.' : null, blurb: `A lasting pledge of friendship and cooperation: relations stay much warmer for as long as it holds. Chance they agree: ${Math.round(chance * 100)}%.` });
    }
    if (n.relation < 10 || expelled) warm.push({ id: 'apologise', label: 'Apologise', cost: DIPLO_COSTS.apologise, ok: cap('apologise') && ago('lastApology') >= 6 && !atWar, why: ago('lastApology') < 6 ? 'You apologised recently.' : null, blurb: `Say sorry for past slights.${expelled ? ' Their ambassador comes back.' : ''} It helps, though some voters see it as weakness.` });
    list.splice(2, 0, ...warm);
    if (n.deal) list.push({ id: 'cancel', label: 'Cancel the trade deal', cost: DIPLO_COSTS.cancel, ok: cap('cancel') && !tradeLock, why: tradeLock, blurb: 'Tear up the deal. Trade falls and so do relations.' });
    else if (!freeTrade) list.push({ id: 'deal', label: theirUnion ? `Propose a trade deal with ${the(theirUnion)}` : 'Propose a trade deal', cost: DIPLO_COSTS.deal, ok: cap('deal') && !tradeLock && !n.sanctioned && !n.sanctionsUs && !n.pendingDeal, why: tradeLock, blurb: `Free trade with ${theirUnion ? `all ${theirUnion.members.length} members` : 'them'}. They decide, then the legislature votes. Chance they agree: ${Math.round(d.dealChance(iso) * 100)}%.` });
    if (!freeTrade) {
      if (n.tariff < 3) list.push({ id: 'tariffUp', label: n.tariff ? `Raise tariffs on them to ${TARGETED_LABELS[n.tariff + 1]}` : `Put ${TARGETED_LABELS[1]} tariffs on them`, cost: DIPLO_COSTS.tariff, ok: cap('tariff') && !tradeLock, why: tradeLock, blurb: 'Tariffs on their goods only. They may hit back.' });
      if (n.tariff > 0) list.push({ id: 'tariffDown', label: n.tariff > 1 ? `Cut tariffs on them to ${TARGETED_LABELS[n.tariff - 1]}` : 'Remove tariffs on them', cost: DIPLO_COSTS.tariff, ok: cap('tariff') && !tradeLock, why: tradeLock, blurb: 'They may lift theirs in return.' });
    }
    for (const b of d.blocs.filter((x) => x.custom)) {
      if (b.members.includes(iso)) list.push({ id: `kick:${b.id}`, label: `Expel from ${the(b)}`, cost: DIPLO_COSTS.expelMember, ok: cap('expelMember'), blurb: `Throw ${n.name} out of ${the(b, 'name')}. They will be furious.`, danger: true });
      else {
        const { chance, why } = d.joinChance(b, iso);
        list.push({ id: `invite:${b.id}`, label: n.invite ? `Invited to ${the(b)}` : why ? `Invite to ${the(b)}` : `Invite to ${the(b)} (${Math.round(chance * 100)}%)`, cost: DIPLO_COSTS.invite, ok: cap('invite') && !why && !n.invite, why, blurb: `Ask ${n.name} to join ${the(b, 'name')}. Chance they say yes: ${Math.round(chance * 100)}%. They answer within a couple of months.` });
      }
    }
    if (n.sanctioned) list.push({ id: 'lift', label: 'Lift sanctions', cost: DIPLO_COSTS.lift, ok: cap('lift'), blurb: 'Trade can resume. They may lift theirs too.' });
    else list.push({ id: 'sanction', label: 'Impose sanctions', cost: DIPLO_COSTS.sanction, ok: cap('sanction') && !d.sharesBloc(iso, ['customs']), why: d.sharesBloc(iso, ['customs']) ? 'You share a customs union.' : null, blurb: 'Cut off trade and freeze assets. Relations collapse and they will likely respond.', danger: true });
    return list;
  }

  /** What a three-year cultural exchange costs. */
  exchangeCost() { return 0.00003 * this.economy.gdp; }
  monthLabel(m) { const dt = dateOf(m); return `${dt.toLocaleString('en', { month: 'short', timeZone: 'UTC' })} ${dt.getUTCFullYear()}`; }
  /** Chance a country accepts a friendship treaty. */
  treatyChance(iso) {
    const n = this.diplomacy.nations[iso];
    return clamp(0.2 + (n.relation - 35) / 50 + (n.deal ? 0.1 : 0) + (this.diplomacy.sharesBloc(iso, ['customs', 'trade', 'defence']) ? 0.1 : 0), 0.05, 0.95);
  }

  aidAmount(iso) {
    const n = this.nation(iso);
    return Math.min(0.0001 * this.economy.gdp, 0.01 * n.gdp);
  }

  nationAct(iso, id) {
    const a = this.nationActions(iso).find((x) => x.id === id);
    if (!a || !a.ok) return null;
    if (id.startsWith('invite:')) return this.inviteToAlliance(id.slice(7), iso);
    if (id.startsWith('kick:')) return this.expelFromAlliance(id.slice(5), iso);
    const d = this.diplomacy;
    const n = d.nations[iso];
    const e = this.economy;
    const m = this.month;
    this.capital -= a.cost;
    const leader = d.leader(iso);
    let msg = '';
    let tone = '';
    if (id === 'visit') {
      const gain = (m - n.lastVisit < 12 ? 3 : 8) + (n.relation < 0 ? 2 : 0);
      d.nudge(iso, gain);
      n.lastVisit = m;
      if (n.gdp > e.gdp) e.addScandal(-0.5); // being seen with big powers
      msg = `You made a state visit to ${n.name} and met ${leader.title} ${leader.name}.`;
      tone = 'good';
    } else if (id === 'praise') {
      d.nudge(iso, n.relation < 0 ? 4 : 3);
      n.lastPraise = m;
      if (n.base <= -30) e.addScandal(0.3);
      msg = `You praised ${n.name} and ${leader.title} ${leader.name} in public.`;
      tone = 'good';
    } else if (id === 'host') {
      d.nudge(iso, 10 + (n.relation < 0 ? 3 : 0));
      n.lastHost = m;
      if (n.gdp > e.gdp) e.addScandal(-0.5);
      msg = `You hosted ${leader.title} ${leader.name} of ${n.name} for a state visit, with a banquet and talks.`;
      tone = 'good';
    } else if (id === 'culture') {
      e.debt += this.exchangeCost();
      n.exchangeUntil = m + 36;
      d.nudge(iso, 3);
      msg = `You started a three-year cultural exchange with ${n.name}.`;
      tone = 'good';
      markOther(this, { kind: 'diplo', icon: '🎭', title: `Cultural exchange with ${n.name}`, imp: 1, iso });
    } else if (id === 'exercise') {
      e.debt += 0.00002 * e.gdp;
      n.exerciseUntil = m + 24;
      d.nudge(iso, 5);
      for (const r of d.rivalsOf(iso, -40)) d.nudge(r.iso, -4);
      msg = `Your forces held joint exercises with ${n.name}'s.`;
      tone = 'good';
      markOther(this, { kind: 'diplo', icon: '🎖️', title: `Joint military exercises with ${n.name}`, imp: 1, iso });
    } else if (id === 'treaty') {
      n.treatyAsked = m;
      if (rand() < this.treatyChance(iso)) {
        n.treaty = true;
        d.nudge(iso, 6);
        e.addScandal(-0.3);
        msg = `You signed a treaty of friendship and cooperation with ${n.name}.`;
        tone = 'good';
        markOther(this, { kind: 'diplo', icon: '🕊️', title: `Friendship treaty with ${n.name}`, imp: 2, iso });
      } else {
        d.nudge(iso, -2);
        msg = `${n.name} turned down your offer of a friendship treaty, for now.`;
        tone = 'bad';
      }
    } else if (id === 'untreaty') {
      n.treaty = false;
      d.nudge(iso, -20);
      msg = `You ended the friendship treaty with ${n.name}.`;
      tone = 'bad';
      markOther(this, { kind: 'diplo', icon: '💔', title: `Friendship treaty with ${n.name} ended`, imp: 2, iso });
    } else if (id === 'apologise') {
      n.lastApology = m;
      const wasExpelled = m < n.expelledUntil;
      d.nudge(iso, 7 + (wasExpelled ? 3 : 0));
      if (wasExpelled) n.expelledUntil = m;
      if (n.base < 0) e.addScandal(0.5);
      msg = `You apologised to ${n.name} for past slights.`;
    } else if (id === 'aid') {
      const amount = this.aidAmount(iso);
      e.debt += amount;
      d.nudge(iso, clamp(4 + (1500 * amount) / n.gdp, 3, 20));
      msg = `You sent ${moneyShort(amount)} in aid to ${n.name}.`;
      tone = 'good';
    } else if (id === 'condemn') {
      d.nudge(iso, -15);
      for (const f of d.friendsOf(iso, 40)) d.nudge(f.iso, -4);
      if (n.base <= -30) e.addScandal(-1); // standing up to a rival plays well at home
      msg = `You publicly condemned the government of ${n.name}.`;
    } else if (id === 'expel') {
      d.nudge(iso, -25);
      n.expelledUntil = m + 12;
      msg = `You expelled ${n.name}'s ambassador.`;
      tone = 'bad';
    } else if (id === 'deal') {
      const members = d.group(iso);
      const who = d.unionOf(iso) ? `the ${d.unionOf(iso).name}` : n.name;
      if (rand() < d.dealChance(iso)) {
        const result = this.ratifyDeal(iso);
        const passed = result.yes > SEATS / 2;
        this.prompts.push({ type: 'vote', title: passed ? 'Trade deal ratified' : 'Trade deal rejected', passed, result, lines: [`Free trade agreement with ${who}`], needed: 51 });
        if (passed) {
          for (const x of members) { d.nations[x].deal = true; d.nudge(x, 8); }
          msg = `You signed a free trade agreement with ${who}, and the legislature ratified it.`;
          markOther(this, { kind: 'diplo', icon: '📝', title: `Free trade agreement with ${who}`, imp: 2, iso });
          tone = 'good';
        } else {
          for (const x of members) d.nudge(x, -5);
          msg = `${who[0].toUpperCase()}${who.slice(1)} agreed to a trade deal, but the legislature voted it down ${result.yes}–${result.no}.`;
          tone = 'bad';
        }
      } else {
        for (const x of members) d.nudge(x, -2);
        msg = `${who[0].toUpperCase()}${who.slice(1)} turned down your offer of a trade deal.`;
        tone = 'bad';
      }
    } else if (id === 'cancel') {
      for (const x of d.group(iso)) { if (d.nations[x].deal) { d.nations[x].deal = false; d.nudge(x, -20); } }
      msg = `You cancelled the trade deal with ${d.unionOf(iso)?.name ?? n.name}.`;
      markOther(this, { kind: 'diplo', icon: '✂️', title: `Trade deal with ${d.unionOf(iso)?.name ?? n.name} cancelled`, imp: 1, iso });
      tone = 'bad';
    } else if (id === 'tariffUp' || id === 'tariffDown') {
      const up = id === 'tariffUp';
      const level = clamp(n.tariff + (up ? 1 : -1), 0, 3);
      for (const x of d.group(iso)) {
        const t = d.nations[x];
        t.tariff = level;
        t.pending = { kind: up ? 'tariff' : 'untariff', at: m + 1 + Math.floor(rand() * 2) };
        if (up) d.nudge(x, -6);
      }
      const prev = up ? level - 1 : level + 1;
      const share = d.group(iso).reduce((a, x) => a + d.shareOf(x, e.policy), 0);
      e.shocks.push({ size: (([0, 10, 25, 50][level] - [0, 10, 25, 50][prev]) * share * (e.currency?.imports ?? 0.3)) * 0.6, monthsLeft: 12 });
      msg = level ? `Tariffs on goods from ${d.unionOf(iso)?.name ?? n.name} are now ${TARGETED_LABELS[level]}.` : `You removed the tariffs on goods from ${d.unionOf(iso)?.name ?? n.name}.`;
    } else if (id === 'sanction') {
      n.sanctioned = true;
      n.deal = false;
      d.nudge(iso, -40);
      n.pending = { kind: 'sanction', at: m + 1 };
      for (const f of d.friendsOf(iso, 40)) d.nudge(f.iso, -6);
      for (const r of d.rivalsOf(iso, -40)) d.nudge(r.iso, 4);
      msg = `You imposed sanctions on ${n.name}.`;
      markOther(this, { kind: 'diplo', icon: '🚫', title: `Sanctions on ${n.name}`, imp: 2, iso });
      tone = 'bad';
    } else if (id === 'lift') {
      n.sanctioned = false;
      d.nudge(iso, 15);
      n.pending = { kind: 'unsanction', at: m + 2 };
      msg = `You lifted sanctions on ${n.name}.`;
      markOther(this, { kind: 'diplo', icon: '🤝', title: `Sanctions on ${n.name} lifted`, imp: 1, iso });
    }
    this.log(msg, tone);
    return msg;
  }

  /** The legislature votes on a trade deal. */
  ratifyDeal(iso) {
    const rel = this.nation(iso).relation;
    const lean = { liberty: 0.35, centre: 0.25, green: 0.05, workers: -0.1, national: -0.15 };
    return tally(this.members, (m) => (lean[partyBase(m.party)] ?? 0) + 0.4 * m.relationship + 0.004 * rel
      + (m.party === this.leaderParty ? 0.3 : 0) + (rand() - 0.5) * 0.4);
  }

  // ---------- Blocs and alliances ----------
  /** How each kind of party feels about a treaty, from its benefits (positive = for joining). */
  treatyLean(k = {}) {
    const lean = { workers: 0, liberty: 0, green: 0, national: 0, centre: 0.05 };
    const add = (o) => { for (const [p, v] of Object.entries(o)) lean[p] += v; };
    add({ centre: 0.05, green: 0.05, national: -0.05 }); // cooperation
    if (k.trade === 'free') add({ liberty: 0.3, centre: 0.2, workers: -0.1, national: -0.1 });
    if (k.trade === 'customs') add({ liberty: 0.15, centre: 0.2, green: 0.05, workers: -0.1, national: -0.3 });
    if (k.defence) add({ national: 0.2, centre: 0.15, liberty: 0.1, green: -0.2, workers: -0.15 });
    if (k.movement) add({ liberty: 0.2, green: 0.25, centre: 0.05, workers: -0.1, national: -0.45 });
    if (k.currency) add({ centre: 0.15, liberty: 0.1, national: -0.4, workers: -0.1 });
    if (k.dues) {
      const net = this.diplomacy.blocBudget(this.economy);
      add(net >= 0 ? { workers: 0.1, green: 0.1, centre: 0.05 } : { national: -0.15, liberty: -0.1 });
    }
    return lean;
  }
  /** Legislature vote on a treaty. sign = +1 to join, -1 to leave. */
  treatyVote(benefits, sign) {
    const lean = this.treatyLean(benefits);
    return tally(this.members, (m) => sign * (lean[partyBase(m.party)] ?? 0) - (sign < 0 ? 0.1 : 0) + 0.4 * m.relationship
      + (m.party === this.leaderParty ? 0.3 : 0) + (rand() - 0.5) * 0.4);
  }
  /** Expected yes votes for a treaty (no surprises). */
  treatyEstimate(benefits, sign) {
    const lean = this.treatyLean(benefits);
    return this.members.filter((m) => sign * (lean[partyBase(m.party)] ?? 0) - (sign < 0 ? 0.1 : 0) + 0.4 * m.relationship + (m.party === this.leaderParty ? 0.3 : 0) > 0).length;
  }
  /** Referendum: voters follow the parties they back, and how they feel about you. */
  referendum(benefits, sign) {
    const lean = this.treatyLean(benefits);
    let support = 50 + (this.approval - 50) * 0.25 + (rand() - 0.5) * 12;
    for (const [id, share] of Object.entries(this.basePopularity)) support += 70 * share * sign * (lean[partyBase(id)] ?? 0);
    support = clamp(support, 5, 95);
    return { support, passed: support > 50 };
  }
  /** Ask the country: by legislature vote or referendum. Returns whether it passed (and shows the result). */
  decideTreaty(title, line, benefits, sign, how) {
    if (how === 'referendum') {
      const r = this.referendum(benefits, sign);
      this.prompts.push({ type: 'info', title: `Referendum: ${r.passed ? 'Yes wins' : 'No wins'}`, text: `${line}? Yes ${r.support.toFixed(1)}%, No ${(100 - r.support).toFixed(1)}%. ${r.passed ? 'The people have backed it.' : 'The people have said no.'}` });
      this.economy.addScandal(r.passed ? -1 : 2);
      return r.passed;
    }
    const result = this.treatyVote(benefits, sign);
    const passed = result.yes > SEATS / 2;
    this.prompts.push({ type: 'vote', title: `${title}: ${passed ? 'passed' : 'rejected'}`, passed, result, lines: [line], needed: 51 });
    return passed;
  }

  /** Status of every real bloc for the World tab. */
  blocStatus() {
    const d = this.diplomacy;
    return Object.values(BLOC).map((b) => {
      const member = d.member(b.id);
      const app = d.applications.find((a) => a.id === b.id);
      const ready = d.ready.find((a) => a.id === b.id);
      const exit = d.exits.find((x) => x.id === b.id);
      const can = d.canApply(b.id, this.country.stats);
      return { b, member: !!member, app, ready, exit, can, objectors: !member ? d.objectors(b.id) : [], blocked: d.blocked(b.id) };
    });
  }

  applyToBloc(id) {
    const d = this.diplomacy;
    if (this.capital < DIPLO_COSTS.apply || !d.canApply(id, this.country.stats).ok) return null;
    this.capital -= DIPLO_COSTS.apply;
    d.apply(id, this.month);
    const b = BLOC[id];
    const msg = `You applied to join ${the(b, 'name')}. Talks will take about ${b.joining.months >= 24 ? `${b.joining.months / 12} years` : `${b.joining.months} months`}.`;
    this.log(msg, 'good');
    return msg;
  }
  withdrawApplication(id) {
    this.diplomacy.withdraw(id);
    const msg = `You withdrew your application to join ${the(BLOC[id], 'name')}.`;
    this.log(msg);
    return msg;
  }
  /** Talks are done: ask the legislature (or the voters) to approve joining. */
  ratifyJoin(id, how) {
    const d = this.diplomacy;
    const b = BLOC[id];
    if (!d.ready.some((a) => a.id === id)) return null;
    d.withdraw(id);
    if (this.decideTreaty(`Joining ${the(b)}`, `Join ${the(b, 'name')}`, b.benefits, 1, how)) {
      const extra = d.join(id);
      for (const x of extra) this.log(x);
      const msg = `Your country joined ${the(b, 'name')}!`;
      markOther(this, { kind: 'diplo', icon: '🌐', title: `Joined ${the(b, 'name')}`, imp: 3 });
      this.log(msg, 'good');
      return msg;
    }
    for (const m of b.members) d.nudge(m, -5);
    const msg = `Your country voted against joining ${the(b, 'name')}.`;
    this.log(msg, 'bad');
    return msg;
  }
  /** Start leaving a bloc (after a vote or referendum). */
  leaveBloc(id, how) {
    const d = this.diplomacy;
    const b = d.member(id);
    if (!b || this.capital < DIPLO_COSTS.leave || d.exits.some((x) => x.id === id)) return null;
    this.capital -= DIPLO_COSTS.leave;
    if (b.custom) {
      d.dissolve(id);
      const msg = `You dissolved ${the(b, 'name')}.`;
      markOther(this, { kind: 'diplo', icon: '🏚️', title: `Dissolved ${the(b, 'name')}`, imp: 2 });
      this.log(msg, 'bad');
      return msg;
    }
    if (!this.decideTreaty(`Leaving ${the(b)}`, `Leave ${the(b, 'name')}`, b.benefits, -1, how)) {
      const msg = `The vote to leave ${the(b, 'name')} failed.`;
      this.log(msg, 'bad');
      return msg;
    }
    const months = id === 'EU' ? 24 : 6;
    d.exits.push({ id, at: this.month + months });
    for (const m of b.members) d.nudge(m, -10);
    if (id === 'EU' && this.currency.member) this.log('You will keep using the euro after leaving, but lose your say at the European Central Bank.');
    const msg = `Your country will leave ${the(b, 'name')} in ${months} months.`;
    markOther(this, { kind: 'diplo', icon: '🚪', title: `Voted to leave ${the(b, 'name')}`, imp: 3 });
    this.log(msg, 'bad');
    return msg;
  }

  /** Found an alliance. The legislature must approve its charter. */
  foundAlliance(spec) {
    const d = this.diplomacy;
    if (this.capital < DIPLO_COSTS.found) return null;
    if (spec.benefits.trade === 'customs' && d.customsUnion) return null;
    this.capital -= DIPLO_COSTS.found;
    if (!this.decideTreaty(`${The(spec)} charter`, `Found ${the(spec, 'name')} (${describeBenefits(spec.benefits).join(', ')})`, spec.benefits, 1, 'vote')) {
      const msg = `The legislature rejected the charter of ${the(spec, 'name')}.`;
      this.log(msg, 'bad');
      return msg;
    }
    const b = d.found(spec);
    const msg = `You founded ${the(b, 'name')}. Now invite countries to join.`;
    markOther(this, { kind: 'diplo', icon: '🏛️', title: `Founded ${the(b, 'name')}`, imp: 3 });
    this.log(msg, 'good');
    return msg;
  }
  inviteToAlliance(id, iso) {
    const d = this.diplomacy;
    const b = d.member(id);
    const n = d.nations[iso];
    if (!b?.custom || !n || n.invite || this.capital < DIPLO_COSTS.invite) return null;
    const { why } = d.joinChance(b, iso);
    if (why) return null;
    this.capital -= DIPLO_COSTS.invite;
    d.invite(id, iso, this.month);
    const msg = `You invited ${n.name} to join ${the(b, 'name')}. They will answer soon.`;
    this.log(msg);
    return msg;
  }
  expelFromAlliance(id, iso) {
    const d = this.diplomacy;
    const b = d.member(id);
    if (!b?.custom || !b.members.includes(iso) || this.capital < DIPLO_COSTS.expelMember) return null;
    this.capital -= DIPLO_COSTS.expelMember;
    d.expelMember(id, iso);
    const msg = `You expelled ${d.nations[iso].name} from ${the(b, 'name')}.`;
    this.log(msg, 'bad');
    return msg;
  }
  /** Change what an alliance does. Needs the legislature; some members may walk out. */
  reformAlliance(id, benefits) {
    const d = this.diplomacy;
    const b = d.member(id);
    if (!b?.custom || this.capital < DIPLO_COSTS.reform) return null;
    if (benefits.trade === 'customs' && d.customsUnion && d.customsUnion !== b) return null;
    this.capital -= DIPLO_COSTS.reform;
    if (!this.decideTreaty(`Changes to ${the(b)}`, `New terms for ${the(b, 'name')}: ${describeBenefits(benefits).join(', ')}`, benefits, 1, 'vote')) {
      const msg = `The legislature rejected the changes to ${the(b, 'name')}.`;
      this.log(msg, 'bad');
      return msg;
    }
    const gone = d.reform(id, benefits);
    const msg = `${The(b, 'name')} has new terms.${gone.length ? ` ${gone.join(', ')} walked out.` : ''}`;
    this.log(msg, gone.length ? 'bad' : 'good');
    return msg;
  }

  /** Host an international summit: neighbours and bloc partners warm to you. */
  hostSummit() {
    const d = this.diplomacy;
    if (this.capital < DIPLO_COSTS.summit || this.month - d.summitAt < 12) return null;
    this.capital -= DIPLO_COSTS.summit;
    d.summitAt = this.month;
    this.economy.debt += 0.0002 * this.economy.gdp;
    let count = 0;
    for (const n of Object.values(d.nations)) {
      const near = n.neighbor || n.stats.subregion === this.country.stats.subregion || d.sharesBloc(n.iso, ['customs', 'trade', 'military', 'political']);
      if (near) { d.nudge(n.iso, 4); count++; }
    }
    this.economy.addScandal(-1);
    const msg = `You hosted a summit. Leaders from ${count} countries attended.`;
    this.log(msg, 'good');
    return msg;
  }

  // ---------- Monthly tick ----------
  step() {
    if (this.fx.length > 30) this.fx.splice(0, this.fx.length - 30); // nobody is watching (tests)
    if (this.over) return;
    const e = this.economy;
    const cur = e.currency;
    this.bank.decide(e.inflation, e.unemployment, e.naturalUnemployment, e.expectedInflation);
    const forced = cur.forcedRate(this.world, e, this.month);
    if (forced !== null) {
      const next = Math.round(forced * 4) / 4;
      this.bank.lastMove = next - this.bank.rate;
      this.bank.rate = next;
    }
    e.step(this.bank.rate, this.bank.credibility, this.bank.qe || 0);
    this.bank.update(e.inflation, e);
    if (cur.regime !== 'float') this.bank.credibility = Math.max(this.bank.credibility, 0.75); // borrowed from the anchor
    cur.step(e, this.world, { rating: e.rating, crisis: this.inDebtCrisis, month: this.month });
    if (cur.isAnchor) this.world.usRate = this.bank.rate;
    this.world.step();
    this.stepWorldEconomy(); // other countries' economies, and what reaches you from them
    this.record();
    const m = this.month;

    if (m % 12 === 0) this.prompts.push({ type: 'budget' });
    this.watchLaws();
    const readyBefore = this.diplomacy.ready.length;
    this.diplomacy.step(e, m);
    for (const item of this.diplomacy.log.splice(0)) this.log(item.text, item.tone);
    for (const a of this.diplomacy.ready.slice(readyBefore)) {
      const b = BLOC[a.id];
      this.log(`Talks to join ${the(b, 'name')} are complete.`, 'good');
      this.prompts.push({ type: 'info', title: `Ready to join ${the(b)}`, text: `Talks to join ${the(b, 'name')} are complete and every member has agreed. Go to the World tab to put membership to a vote in the legislature, or to the people in a referendum.` });
    }
    this.stepMilitary();
    if (this.over) return;
    this.stepDefence();
    this.stepStaff();
    this.stepIntel();
    this.stepHome();
    this.stepWorldRegimes();
    if (this.w90) { this.stepHistory(); if (this.over) return; }
    this.stepPeoples();
    this.stepJusticeEvents(); // courts, prison riots, the world's view of a crackdown
    this.stepBirthEvents(); // record lows, a birth crisis
    this.stepSocialEvents(); // overdoses, young people's mental health, obesity, AI layoffs
    this.stepLinks(); // news when one problem starts feeding another
    this.stepKin();
    this.stepCurrency();
    this.stepCycle();
    this.stepEvents();
    this.markNew();
    this.checkForecasts();
    if (this.shutdown) this.updateShutdown();
    // Lenders' extra charge follows the rating; a default's stain fades.
    e.debtPremium += (PREMIUM[e.rating] - e.debtPremium) / 12;
    e.defaultPenalty *= CRISIS.default.penaltyDecay;
    if (m % REVIEW_EVERY === 3) this.reviewCredit();
    if (this.budgetDebate && m >= this.budgetDebate.returnAt) this.returnBudget();
    if (this.bankMode === 'independent' && m >= this.bank.governor.termEnds && !this.nomination) {
      const noise = makeNoise(this.members);
      this.nomination = { noise, candidates: this.governorCandidates(noise), current: this.bank.governor };
      this.prompts.push({ type: 'nominate' });
    }
    // Donors: the rich fund leaders they like.
    this.capital = Math.max(0, Math.min(100, this.capital + 1 + Math.max(0, this.approval) / 30 + (this.economy.groupApproval.rich - 50) / 100 + 0.8 * this.economy.sectors.businessMood));

    for (const leg of this.members) {
      // Bribes can leak.
      if (leg.bribedUntil >= m && rand() < 0.015) {
        leg.bribedUntil = -1;
        this.scandal(`Leaked: ${leg.name} took money from the leader's office!`, 10);
        // If the government buys votes, why pay taxes? Compliance takes a knock.
        this.economy.compliance = Math.max(COMPLIANCE.range[0], (this.economy.compliance ?? COMPLIANCE.start) - COMPLIANCE.bribeLeak);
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
      if (leg.credit) leg.credit *= 0.985; // favours are remembered for a few years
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
    if (this.nextElection != null && m >= this.nextElection) this.election();

    // Dictatorships: no votes of confidence; plots in the Central Committee, and the streets.
    if (this.regime) { this.stepRegime(); return; }
    if (this.noConfidence && m >= this.noConfidence.voteAt) this.resolveNoConfidence();
    else if (!this.noConfidence && this.approval < ABYSMAL_APPROVAL && m - this.lastNoConfidence >= 6) {
      const chance = 0.1 + ((ABYSMAL_APPROVAL - this.approval) / ABYSMAL_APPROVAL) * 0.6;
      if (rand() < chance) {
        this.noConfidence = { voteAt: m + 1, noise: makeNoise(this.members, 0.25) };
        const sponsor = PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.seats[b.id] - this.seats[a.id])[0];
        this.log(`${The(sponsor, 'name')} filed a motion of no confidence. Vote next month!`, 'bad');
        this.prompts.push({ type: 'info', urgent: true, title: 'Motion of no confidence', text: `Your approval is abysmal and ${the(sponsor, 'name')} has called a vote to remove you. It takes place next month and needs ${this.ousterVotes} of 100 votes. Meet, persuade (or bribe) legislators to survive.` });
      }
    }
  }
}
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(HistoryMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(JusticeMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(BirthMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(SocialMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(LinkMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(WorldEconMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(WarMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(StaffMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(IntelMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(HomeIntelMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(RegimeMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(RegimeEconMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(RegimeEndMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(PeoplesMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(MigrationMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(OccupationMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(KinMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(DefenceMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(InsurgencyMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(ResistanceMethods));
