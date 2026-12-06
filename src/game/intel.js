// Intelligence: your spy agency, its chief, and covert operations abroad, plus foreign agencies
// working against you at home. Operations take months; each month they can be exposed, which
// costs relations abroad and, for the dirtier ones, trust at home.
import { rand } from './rng.js';
import { quality, NUCLEAR } from './military.js';
import { leaderTitle } from './worldData.js';
import { PEOPLES } from './peoplesData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (list) => list[Math.floor(rand() * list.length)];

export const FUNDING = {
  lean: { label: 'Lean', pct: 0.03, slots: 1, bonus: -0.06 },
  standard: { label: 'Standard', pct: 0.08, slots: 2, bonus: 0 },
  expanded: { label: 'Expanded', pct: 0.2, slots: 3, bonus: 0.05 },
  massive: { label: 'Massive', pct: 0.4, slots: 5, bonus: 0.1 },
};
export const FOCUS = {
  abroad: { label: 'Operations abroad', offence: 1.15, defence: 0.6 },
  balanced: { label: 'Balanced', offence: 1, defence: 1 },
  home: { label: 'Counter-intelligence', offence: 0.8, defence: 1.6 },
};
export const SPY_TRAITS = {
  oldSpook: { label: 'Old spook', blurb: 'Decades in the field: everything works a little better.', tradecraft: 1, analysis: 1 },
  ruthless: { label: 'Ruthless', blurb: 'Coups and sabotage go better; scandals are worse when they come out.', dirty: 1.2, blowback: 1.4 },
  analyst: { label: 'Analyst', blurb: 'Reads the world well: better networks and forecasts.', analysis: 2 },
  cowboy: { label: 'Cowboy', blurb: 'Bold and fast, but careless.', pace: 1.3, discretion: -3 },
  ghost: { label: 'Ghost', blurb: 'Leaves no fingerprints.', discretion: 3 },
  hunter: { label: 'Spy hunter', blurb: 'Brilliant at catching foreign agents.', counter: 1.6 },
  hoarder: { label: 'Keeper of files', blurb: 'Knows everyone\'s secrets, yours included. Dangerous to fire.', blackmail: true },
  idealist: { label: 'Idealist', blurb: 'Refuses the dirtiest work half-heartedly.', dirty: 0.8, discretion: 1 },
};
const TRAIT_KEYS = Object.keys(SPY_TRAITS);

/** Leaders who aren't chosen in real elections: meddling in their "elections" achieves nothing. */
export const NO_ELECTIONS = ['CHN', 'RUS', 'PRK', 'IRN', 'SAU', 'ARE', 'QAT', 'KWT', 'OMN', 'BHR', 'BRN', 'VNM', 'LAO', 'CUB', 'AFG', 'BLR', 'TKM', 'TJK', 'UZB', 'AZE', 'ERI', 'SYR', 'EGY', 'NIC', 'MMR', 'TCD', 'RWA', 'KAZ', 'SWZ', 'ESW', 'VAT', 'SDN', 'GNQ', 'LBY', 'YEM', 'VEN', 'MAR', 'JOR', 'MCO', 'LIE'];
/** Agencies that are hard to beat at home. */
const HARD_TARGETS = ['USA', 'RUS', 'CHN', 'GBR', 'ISR', 'FRA', 'PRK', 'IRN'];

/**
 * Operations. months: how long; need: network needed in the target (0-100); base: chance of
 * success; risk: chance a month of being exposed; outrage: how much exposure hurts relations;
 * scandal: how much voters at home mind (halved against enemies).
 */
export const OPS = {
  network: { label: 'Build a spy network', blurb: 'Recruit officials and plant agents. Every other operation needs a network, and it shows you what they are really up to.', months: 6, need: 0, base: 0.85, risk: 0.012, outrage: 12, scandal: 0 },
  propaganda: { label: 'Influence campaign', blurb: 'Media, social networks and friendly voices. Their people warm to you.', months: 6, need: 10, base: 0.75, risk: 0.015, outrage: 12, scandal: 1 },
  secrets: { label: 'Steal secrets', blurb: 'Military plans and technology. Your forces and industries gain, more so from a richer country.', months: 4, need: 25, base: 0.65, risk: 0.03, outrage: 20, scandal: 0 },
  sabotage: { label: 'Sabotage', blurb: 'Damage their factories, power grid or arms depots. Weakens their economy and forces.', months: 3, need: 30, base: 0.6, risk: 0.05, outrage: 35, scandal: 3 },
  election: { label: 'Meddle in their election', blurb: 'Money, leaks and fake news to help a friendlier candidate win.', months: 6, need: 30, base: 0.45, risk: 0.035, outrage: 40, scandal: 6 },
  rebels: { label: 'Fund rebels', blurb: 'Arm and pay opponents of their government. Weakens them; may bring down the government, or start a civil war.', months: 12, need: 25, base: 0.5, risk: 0.03, outrage: 45, scandal: 5 },
  diaspora: { label: 'Recruit from your diaspora', blurb: 'Your own emigrants living there: cheap, eager and well placed. A quicker way to build a network, but if it comes out, the whole community there is treated as suspects.', months: 4, need: 0, base: 0.8, risk: 0.02, outrage: 10, scandal: 0 },
  division: { label: 'Stoke division', blurb: 'Fake accounts and paid agitators fan fear of immigrants and minorities. Their streets grow tense, nationalists rise, and their government is distracted.', months: 5, need: 15, base: 0.65, risk: 0.03, outrage: 25, scandal: 2 },
  migrants: { label: 'Push migrants at their border', blurb: 'Fly people in, bus them to the border and let them through. A surge of desperate people at their border, chaos, and a government under pressure. Ugly if it comes out.', months: 4, need: 20, base: 0.6, risk: 0.04, outrage: 35, scandal: 3 },
  smuggling: { label: 'Infiltrate smuggling rings', blurb: 'Agents inside the gangs that move people towards your border: arrests, sunk boats and turned smugglers. Fewer arrive from there for two years, but your agents get their hands dirty.', months: 4, need: 15, base: 0.65, risk: 0.035, outrage: 15, scandal: 6 },
  minority: { label: 'Back a minority', blurb: 'Money, arms and a voice abroad for one of their minorities. Unrest and separatism grow; the region may one day try to break away.', months: 10, need: 25, base: 0.5, risk: 0.03, outrage: 45, scandal: 4 },
  coup: { label: 'Back a coup', blurb: 'Help their generals seize power and install a friendly government. High stakes.', months: 4, need: 60, base: 0.35, risk: 0.06, outrage: 60, scandal: 8 },
};

let nextSpyId = 1;
/** After loading a save: new ids start above every id in it. */
export function bumpSpyIds(min) { nextSpyId = Math.max(nextSpyId, min); }
function makeSpymaster(nameGen) {
  const stat = () => clamp(Math.round(5 + (rand() + rand() + rand() - 1.5) * 4), 1, 10);
  const traits = [pick(TRAIT_KEYS)];
  if (rand() < 0.35) { const t = pick(TRAIT_KEYS); if (!traits.includes(t) && !(t === 'cowboy' && traits.includes('ghost')) && !(t === 'ghost' && traits.includes('cowboy'))) traits.push(t); }
  return { id: nextSpyId++, name: nameGen(), age: 48 + Math.floor(rand() * 16), tradecraft: stat(), analysis: stat(), discretion: stat(), loyalty: clamp(Math.round(6 + (rand() - 0.4) * 6), 1, 10), traits };
}
export function sstat(s, key) {
  if (!s) return 3;
  return clamp(s[key] + s.traits.reduce((a, t) => a + (SPY_TRAITS[t][key] || 0), 0), 1, 12);
}
export const smul = (s, key) => (s ? s.traits.reduce((a, t) => a * (SPY_TRAITS[t][key] ?? 1), 1) : 1);
export const DIRTY = ['sabotage', 'election', 'rebels', 'coup', 'division', 'migrants', 'minority'];

export const SPY_COSTS = { appoint: 5, dismiss: 10, funding: 5, focus: 5, op: { network: 5, propaganda: 5, secrets: 10, sabotage: 15, election: 20, rebels: 20, coup: 25, diaspora: 3, division: 10, migrants: 15, smuggling: 10, minority: 20 }, abort: 0 };

export const IntelMethods = {
  initIntel() {
    this.intel = { chief: makeSpymaster(this.nameGen), pool: [], funding: 'standard', focus: 'balanced', ops: [], seq: 1, foreign: [], caught: 0 };
    this.refreshSpyPool();
    this.economy.agencyPct = FUNDING.standard.pct;
    // Every country starts with some knowledge of the world: more of neighbours, rivals and partners.
    const d = this.diplomacy;
    for (const n of Object.values(d.nations)) {
      n.intel = Math.round(clamp((n.neighbor ? 20 : 5) + (n.relation < -40 ? 10 : 0) + (n.share ?? 0) * 100, 0, 35));
      n.unrest = 0; // rebellion stirred up from outside (0-100)
    }
  },
  refreshSpyPool() { this.intel.pool = Array.from({ length: 3 }, () => makeSpymaster(this.nameGen)); },
  get spymaster() { return this.intel.chief; },

  appointSpymaster(id) {
    const I = this.intel;
    const s = I.pool.find((x) => x.id === id);
    if (!s || this.capital < SPY_COSTS.appoint) return null;
    this.capital -= SPY_COSTS.appoint;
    I.pool = I.pool.filter((x) => x !== s);
    const old = I.chief;
    I.chief = s;
    if (old) this.spymasterLeaves(old);
    const msg = `${s.name} now runs your intelligence agency.`;
    this.log(msg);
    return msg;
  },
  dismissSpymaster() {
    const I = this.intel;
    if (!I.chief || this.capital < SPY_COSTS.dismiss) return null;
    this.capital -= SPY_COSTS.dismiss;
    const old = I.chief;
    I.chief = null;
    this.spymasterLeaves(old);
    const msg = `You fired ${old.name}. Operations continue under deputies, but less well.`;
    this.log(msg);
    return msg;
  },
  spymasterLeaves(old) {
    // A fired chief knows what you did at home.
    const secret = this.home?.past.filter((p) => !p.leaked).sort((a, b) => b.weight - a.weight)[0];
    if (secret && rand() < (old.traits.includes('hoarder') ? 0.6 : old.loyalty <= 3 ? 0.4 : 0.1) * Math.min(1, secret.weight / 2)) {
      secret.leaked = true;
      this.eventState.followUps.push({ id: 'homeExposed', at: this.month, data: { kind: secret.kind, target: secret.target, leaked: true, ago: this.month - secret.month, by: old.name } });
      return;
    }
    if (old.traits.includes('hoarder') && rand() < 0.6) {
      this.scandal(`${old.name}, your former spy chief, leaked files about your government's secrets.`, 8);
    } else if (old.loyalty <= 3 && rand() < 0.35) {
      this.scandal(`${old.name}, your former spy chief, told reporters about operations you ordered.`, 5);
    }
  },
  setFunding(key) {
    if (!FUNDING[key] || key === this.intel.funding || this.capital < SPY_COSTS.funding) return null;
    this.capital -= SPY_COSTS.funding;
    this.intel.funding = key;
    this.economy.agencyPct = FUNDING[key].pct;
    const msg = `Intelligence funding set to ${FUNDING[key].label.toLowerCase()} (${FUNDING[key].pct}% of GDP).`;
    this.log(msg);
    return msg;
  },
  setFocus(key) {
    if (!FOCUS[key] || key === this.intel.focus || this.capital < SPY_COSTS.focus) return null;
    this.capital -= SPY_COSTS.focus;
    this.intel.focus = key;
    const msg = `Your agency's focus: ${FOCUS[key].label.toLowerCase()}.`;
    this.log(msg);
    return msg;
  },
  get spySlots() { return FUNDING[this.intel.funding].slots; },
  get activeOps() { return this.intel.ops.filter((o) => !o.done); },

  // ---------- Odds ----------
  /** How hard a country's own security services are to beat (0-0.6). */
  counterIntel(n) {
    return clamp(0.08 + 0.22 * quality(n.stats.gdp / Math.max(1, n.stats.population)) + (HARD_TARGETS.includes(n.iso) ? 0.18 : 0) + (n.forces?.power > 100 ? 0.05 : 0), 0, 0.6);
  },
  opOdds(kind, iso) {
    const n = this.diplomacy.nations[iso];
    const op = OPS[kind];
    const s = this.intel.chief;
    const I = this.intel;
    const skill = (sstat(s, 'tradecraft') - 5) * 0.03 + (kind === 'network' ? (sstat(s, 'analysis') - 5) * 0.02 : 0);
    const dirty = DIRTY.includes(kind) ? smul(s, 'dirty') : 1;
    const network = kind === 'network' ? 0 : (n.intel - op.need) * 0.004;
    let chance = (op.base + skill + network + FUNDING[I.funding].bonus) * dirty * FOCUS[I.focus].offence ** 0.5 - this.counterIntel(n) * 0.5;
    if (kind === 'coup' && NUCLEAR.includes(iso)) chance *= 0.4;
    if (kind === 'rebels' || kind === 'coup') chance += (n.unrest || 0) * 0.002;
    const disc = sstat(s, 'discretion');
    const risk = op.risk * (1 + this.counterIntel(n) * 2) * (12 - disc) / 7;
    const months = Math.max(2, Math.round(op.months / smul(s, 'pace')));
    return { chance: clamp(chance, 0.03, 0.95), risk: clamp(risk, 0.002, 0.25), months, exposure: 1 - (1 - clamp(risk, 0.002, 0.25)) ** months };
  },
  /** Can you start this operation? { ok, why } */
  opCheck(kind, iso) {
    const n = this.diplomacy.nations[iso];
    const op = OPS[kind];
    if (!n || n.territory) return { ok: false, why: 'Not an independent country.' };
    if ((this.busySlots ?? this.activeOps.length) >= this.spySlots) return { ok: false, why: `Your agency can run ${this.spySlots} operation${this.spySlots === 1 ? '' : 's'} at once. Raise its funding for more.` };
    if (this.activeOps.some((o) => o.iso === iso && o.kind === kind)) return { ok: false, why: 'Already under way.' };
    if (kind === 'network' && n.intel >= 95) return { ok: false, why: 'Your network there is as good as it gets.' };
    if (n.intel < op.need) return { ok: false, why: `Needs a stronger spy network there (${op.need}+, you have ${Math.round(n.intel)}).` };
    if (kind === 'election' && NO_ELECTIONS.includes(iso)) return { ok: false, why: 'Their leaders are not chosen in real elections.' };
    if ((kind === 'coup' || kind === 'rebels' || kind === 'minority') && n.puppet) return { ok: false, why: 'Their government already answers to you.' };
    const why = this.migrationOpWhy(kind, n);
    if (why) return { ok: false, why };
    if (this.capital < SPY_COSTS.op[kind]) return { ok: false, why: 'Not enough political capital.' };
    return { ok: true };
  },
  startOp(kind, iso) {
    if (!this.opCheck(kind, iso).ok) return null;
    this.capital -= SPY_COSTS.op[kind];
    const odds = this.opOdds(kind, iso);
    const o = { id: this.intel.seq++, kind, iso, start: this.month, end: this.month + odds.months, done: false, result: null };
    this.intel.ops.push(o);
    const msg = `Operation started: ${OPS[kind].label.toLowerCase()} in ${this.diplomacy.nations[iso].name}. Expected to take ${odds.months} months.`;
    this.log(msg);
    return msg;
  },
  abortOp(id) {
    const o = this.intel.ops.find((x) => x.id === id && !x.done);
    if (!o) return null;
    o.done = true;
    o.result = 'aborted';
    const msg = `You called off the operation in ${this.diplomacy.nations[o.iso]?.name ?? o.iso}.`;
    this.log(msg);
    return msg;
  },

  // ---------- Monthly ----------
  stepIntel() {
    const I = this.intel;
    const d = this.diplomacy;
    if (this.month > 0 && this.month % 12 === 0) {
      this.refreshSpyPool();
      if (I.chief) I.chief.age += 1;
    }
    // Networks decay slowly without work; stirred-up unrest fades.
    for (const n of Object.values(d.nations)) {
      if (n.intel > 10) n.intel -= 0.15;
      if (n.unrest) n.unrest = Math.max(0, n.unrest - 0.6);
    }
    for (const o of this.activeOps) {
      const n = d.nations[o.iso];
      if (!n) { o.done = true; o.result = 'aborted'; continue; }
      const odds = this.opOdds(o.kind, o.iso);
      if (rand() < odds.risk) { this.exposeOp(o, n); continue; }
      if (o.kind === 'rebels') { n.unrest = Math.min(100, n.unrest + 6); this.economy.debt += 0.00005 * this.economy.gdp; }
      if (o.kind === 'minority') { n.unrest = Math.min(100, n.unrest + 3); this.economy.debt += 0.00003 * this.economy.gdp; }
      if (this.month >= o.end) this.finishOp(o, n, rand() < odds.chance);
    }
    this.stepForeignSpies();
  },
  exposeOp(o, n) {
    const d = this.diplomacy;
    const op = OPS[o.kind];
    const s = this.intel.chief;
    o.done = true;
    o.result = 'exposed';
    n.intel = Math.max(0, n.intel * 0.5 - 5);
    d.nudge(n.iso, -op.outrage);
    n.base0 -= op.outrage * 0.25;
    // Others mind too, especially the victim's friends, for dirty work.
    if (DIRTY.includes(o.kind)) for (const f of d.friendsOf(n.iso, 40)) d.nudge(f.iso, -op.outrage * 0.25);
    d.refreshBases();
    // Your emigrants there pay for it: suspicion, firings, some sent home.
    if (o.kind === 'diaspora' && this.peoples?.drain) { this.peoples.drain.abroad *= 0.985; n.base0 -= 3; }
    const enemy = n.relation < -40;
    const points = op.scandal * (enemy ? 0.5 : 1) * smul(s, 'blowback');
    const text = `Exposed: ${n.name} uncovered your operation (${op.label.toLowerCase()}). Your agents were arrested and ${n.name} is furious.`;
    if (points >= 3) this.scandal(text, points);
    else { if (points) this.economy.addScandal(points); this.log(text, 'bad'); this.prompts.push({ type: 'info', title: 'Operation exposed', text }); }
  },
  finishOp(o, n, success) {
    const d = this.diplomacy;
    const e = this.economy;
    const mil = this.military;
    o.done = true;
    o.result = success ? 'success' : 'failed';
    if (!success) {
      this.log(`Operation failed: ${OPS[o.kind].label.toLowerCase()} in ${n.name}. Your agents got out unseen.`, 'bad');
      if (o.kind === 'network') n.intel = Math.min(100, n.intel + 5);
      return;
    }
    let text;
    switch (o.kind) {
      case 'network': {
        const gain = 18 + sstat(this.intel.chief, 'analysis') * 2 + rand() * 8;
        n.intel = Math.min(100, n.intel + gain);
        text = `Your spy network in ${n.name} has grown. You now see much more of what its government is doing.`;
        break;
      }
      case 'propaganda':
        d.nudge(n.iso, 15);
        n.base0 += 5;
        d.refreshBases();
        text = `Your influence campaign in ${n.name} worked: its people and politicians look on you more kindly.`;
        break;
      case 'secrets': {
        const theirQ = quality(n.stats.gdp / Math.max(1, n.stats.population));
        const mine = quality(e.gdp / e.population);
        const edge = clamp(theirQ / mine, 0.3, 3);
        mil.equipment += Math.min(0.05 * (n.forces?.equipment ?? 0) * edge, mil.equipment * 0.08);
        if (edge > 1.1) e.growthShocks.push({ size: Math.min(0.006, 0.002 * edge), monthsLeft: 12 });
        n.intel = Math.min(100, n.intel + 5);
        text = `Your agents stole military${edge > 1.1 ? ' and industrial' : ''} secrets from ${n.name}.${edge > 1.1 ? ' Your factories and labs will put them to use.' : ''}`;
        break;
      }
      case 'sabotage':
        n.stats = { ...n.stats, gdp: n.stats.gdp * 0.985 };
        n.gdp = n.stats.gdp;
        if (n.forces) { n.forces.power *= 0.88; n.forces.equipment *= 0.9; }
        text = `Sabotage in ${n.name}: explosions at arms depots and a power station. Its economy and forces are weakened, and nobody can prove who did it.`;
        break;
      case 'election': {
        const leader = d.newLeader(n.iso);
        d.nudge(n.iso, 35);
        n.base0 += 25;
        d.refreshBases();
        text = `${n.name}'s election went your way: ${leader.title} ${leader.name}, friendly to you, won.`;
        break;
      }
      case 'rebels': {
        n.unrest = Math.min(100, n.unrest + 25);
        if (n.forces) n.forces.power *= 0.85;
        n.stats = { ...n.stats, gdp: n.stats.gdp * 0.97 };
        n.gdp = n.stats.gdp;
        if (rand() < n.unrest / 150) {
          const leader = d.newLeader(n.iso);
          n.base0 = Math.max(n.base0, 0) + 30;
          d.nudge(n.iso, 50);
          d.refreshBases();
          n.unrest = 20;
          text = `The rebels you backed in ${n.name} brought down its government. ${leader.title} ${leader.name} now leads it, and is grateful.`;
        } else {
          text = `The rebels you fund in ${n.name} are fighting the government. The country is weakened, but the government still stands.`;
        }
        break;
      }
      case 'coup': {
        const leader = d.newLeader(n.iso);
        n.base0 = Math.max(n.base0, 0) + 45;
        d.nudge(n.iso, 70);
        d.refreshBases();
        n.unrest = 30;
        for (const f of d.friendsOf(n.iso, 40)) if (rand() < 0.3) d.nudge(f.iso, -8); // some suspect you
        text = `Coup in ${n.name}! The army seized power, and ${leader.title} ${leader.name} now leads a government friendly to you.`;
        break;
      }
      case 'diaspora': {
        n.intel = Math.min(100, n.intel + 14 + sstat(this.intel.chief, 'analysis') * 1.5 + rand() * 6);
        text = `Emigrants from your country living in ${n.name} now pass you what they hear at work, in ministries and in their communities.`;
        break;
      }
      case 'division': {
        n.unrest = Math.min(100, n.unrest + 12);
        if (n.forces) n.forces.power *= 0.97;
        if (!NO_ELECTIONS.includes(n.iso) && !n.autocracy && rand() < 0.3) {
          const leader = d.newLeader(n.iso);
          text = `The campaign in ${n.name} worked all too well: riots against migrants, a nationalist surge, and the government fell. ${leader.title} ${leader.name} now leads a country turned in on itself.`;
        } else text = `Your campaign in ${n.name} has its streets on edge: protests against migrants, clashes and a government struggling to calm things.`;
        break;
      }
      case 'migrants': {
        n.unrest = Math.min(100, n.unrest + 15);
        n.stats = { ...n.stats, gdp: n.stats.gdp * 0.995 };
        n.gdp = n.stats.gdp;
        d.nudge(n.iso, -5); // they know who is behind it, even without proof
        if (this.peoples && n.neighbor) this.peoples.tension = Math.min(100, this.peoples.tension + 2);
        text = `Thousands of migrants your agency brought in are massing on ${n.name}'s border. Its government is in crisis, its people furious, and everyone suspects you.`;
        break;
      }
      case 'smuggling':
        if (this.peoples?.cuts) this.peoples.cuts[n.iso] = this.month + 24;
        text = `Your agents are inside the smuggling gangs in ${n.name}: leaders arrested, boats seized, routes closed. Fewer people will reach you from there for two years.`;
        break;
      case 'minority': {
        const grp = this.backableMinority(n);
        n.unrest = Math.min(100, n.unrest + 20);
        if (n.forces) n.forces.power *= 0.92;
        n.separatists = { name: grp?.n ?? 'a minority', strength: Math.min(100, (n.separatists?.strength || 0) + 25 + rand() * 15) };
        text = n.separatists.strength >= 60
          ? `${grp?.n ?? 'The minority'} in ${n.name} are in open revolt, with your money and guns. Their leaders talk of independence.`
          : `${grp?.n ?? 'The minority'} in ${n.name} now have money, a voice abroad and the start of an armed movement.`;
        break;
      }
      default: text = `Operation complete in ${n.name}.`;
    }
    this.log(text, 'good');
    if (o.kind === 'sabotage') this.fx.push({ type: 'smoke', iso: n.iso });
    if (o.kind === 'coup' || o.kind === 'election' || (o.kind === 'rebels' && /brought down/.test(text))) this.fx.push({ type: 'pulse', iso: n.iso, color: '#c77dff' });
    if (o.kind !== 'network') this.prompts.push({ type: 'info', title: 'Operation succeeded', text });
  },

  /** Migration operations: why one can't be run against this country ('' if it can). */
  migrationOpWhy(kind, n) {
    const me = this.country.stats.iso3;
    const d = this.diplomacy;
    if (kind === 'diaspora') {
      const mine = this.economy.gdp / Math.max(1, this.economy.population);
      const theirs = n.stats.gdp / Math.max(1, n.stats.population);
      const kin = PEOPLES[n.iso]?.g.some((x) => x.h === me);
      if (!kin && !n.neighbor && theirs < mine * 1.5) return 'Few of your people live there.';
      if (n.intel >= 95) return 'Your network there is as good as it gets.';
    }
    if (kind === 'migrants') {
      const near = n.neighbor || (d.geo(n.iso)?.n || []).some((x) => d.nations[x] && d.nations[x].relation >= 40);
      if (!near) return 'You need a border with them, or a friendly neighbour of theirs to send people through.';
    }
    if (kind === 'smuggling') {
      const p = this.peoples;
      const via = (p?.routes || []).some((r) => r.via === n.iso && (p.undoc || []).some((u) => u.iso === r.iso && u.share > 0.0002));
      if (!(p?.undoc || []).some((u) => u.iso === n.iso && u.share > 0.0002) && !via) return 'Few people reach you illegally from or through there.';
      if (this.month < (p.cuts?.[n.iso] ?? -1)) return 'Your agents are already inside their gangs.';
    }
    if (kind === 'minority' && !this.backableMinority(n)) return 'No minority there with a homeland of its own to back.';
    return '';
  },
  /** The largest minority in a country with a region of its own (from the peoples data). */
  backableMinority(n) {
    return (PEOPLES[n.iso]?.g || []).filter((x) => (x.k === 'native' || x.k === 'indig') && x.d).sort((a, b) => b.s - a.s)[0] || null;
  },

  // ---------- Foreign spies at home ----------
  /** How good you are at catching foreign agents (0-1). */
  counterStrength() {
    const s = this.intel.chief;
    return clamp((0.25 + (sstat(s, 'tradecraft') - 5) * 0.03 + FUNDING[this.intel.funding].bonus * 1.5) * FOCUS[this.intel.focus].defence * smul(s, 'counter'), 0.05, 0.9);
  },
  stepForeignSpies() {
    const d = this.diplomacy;
    const e = this.economy;
    const I = this.intel;
    e.spyMood *= 0.9;
    // Hostile countries with capable agencies sometimes act against you.
    if (I.foreign.length < 2) {
      for (const n of Object.values(d.nations)) {
        if (n.territory || n.relation > -35 || this.counterIntel(n) < 0.2) continue;
        if (rand() > 0.004 * (1 + (-35 - n.relation) / 30)) continue;
        const kinds = ['spying', 'sabotage', 'unrest'];
        if (this.monthsToElection <= 8) kinds.push('meddle', 'meddle');
        if (this.peoples?.undoc) {
          kinds.push('division');
          if ((this.peoples.routes || []).some((r) => r.iso === n.iso && r.kind !== 'sea')) kinds.push('migrants', 'migrants');
        }
        const f = { iso: n.iso, kind: pick(kinds), end: this.month + 3 + Math.floor(rand() * 4), checked: 0 };
        I.foreign.push(f);
        // Pushed migrants show up at once.
        if (f.kind === 'migrants') {
          this.peoples.surges.push({ iso: n.iso, until: f.end, size: 0.003 });
          this.eventState.followUps.push({ id: 'migrantsPushed', at: this.month + 1, data: { iso: n.iso } });
        }
        break;
      }
    }
    for (const f of [...I.foreign]) {
      const n = d.nations[f.iso];
      if (!n) { I.foreign = I.foreign.filter((x) => x !== f); continue; }
      // Each month you may catch them.
      if (rand() < this.counterStrength() * 0.22) {
        I.foreign = I.foreign.filter((x) => x !== f);
        I.caught += 1;
        if (f.kind === 'migrants' && this.peoples?.surges) this.peoples.surges = this.peoples.surges.filter((s) => s.iso !== f.iso);
        this.eventState.followUps.push({ id: f.kind === 'division' ? 'foreignCampaign' : 'spyCaught', at: this.month, data: { iso: f.iso, kind: f.kind } });
        continue;
      }
      if (this.month < f.end) continue;
      I.foreign = I.foreign.filter((x) => x !== f);
      // It worked; you may only find out later.
      if (f.kind === 'spying') this.military.equipment *= 0.99;
      if (f.kind === 'sabotage') { this.fx.push({ type: 'smoke', iso: this.country.stats.iso3 }); e.growthShocks.push({ size: -0.01, monthsLeft: 3 }); e.sectors.addShock('energy', -4, 3); }
      if (f.kind === 'unrest') e.spyMood -= 3;
      if (f.kind === 'meddle') { e.spyMood -= 2; for (const m of this.members) if (m.party !== this.leaderParty) m.relationship = Math.max(-1, m.relationship - 0.03); }
      if (f.kind === 'division' && this.peoples) {
        this.peoples.tension = Math.min(100, this.peoples.tension + 5);
        this.addBacklash(5);
        // Riots follow, and the truth may come out afterwards.
        if (rand() < 0.4) this.eventState.followUps.push({ id: 'foreignCampaign', at: this.month + 2 + Math.floor(rand() * 6), data: { iso: f.iso, kind: f.kind, after: true } });
      }
      if (rand() < 0.3 + this.counterStrength() * 0.4) {
        const what = { spying: 'stole military secrets', sabotage: 'sabotaged power stations and pipelines', unrest: 'stirred up protests with fake news', meddle: 'meddled in your politics with leaks and fake news', division: 'fanned hatred between communities with fake accounts', migrants: 'pushed migrants at your border' }[f.kind];
        this.log(`Your agency believes ${n.name} ${what}.`, 'bad');
        d.nudge(f.iso, -5);
      }
    }
  },
};
export { leaderTitle };
