// Spying at home: watching the press and your political rivals, planting stories, and worse.
// Your intelligence agency runs these alongside its work abroad (they share its slots). Anything
// it does can be exposed while it runs, and everything it has done stays a secret that can leak
// later: through a whistleblower, a journalist, or a spy chief you fired. Getting caught spying
// on your own people is far worse than getting caught abroad.
import { rand } from './rng.js';
import { PARTIES, PARTY } from './policies.js';
import { the } from './worldData.js';
import { sstat, smul, FUNDING, NO_ELECTIONS } from './intel.js';
import { markOther } from './timeline.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (list) => list[Math.floor(rand() * list.length)];

/**
 * months; base: chance of success; risk: chance a month of being exposed; scandal: how much
 * voters mind if it comes out; weight: how dangerous the secret stays afterwards.
 * target: 'outlet' | 'rival' | 'self'.
 */
export const HOME_OPS = {
  tapPress: { label: 'Spy on journalists', icon: '🎧', target: 'outlet', months: 3, base: 0.8, risk: 0.03, scandal: 14, weight: 2, cost: 10,
    blurb: 'Tap their editors\' and reporters\' phones. For a year you hear about damaging stories before they run (scandals hurt less), you see who their sources are, and you may find something to lean on them with.' },
  digDirt: { label: 'Dig up dirt', icon: '🔎', target: 'rival', months: 4, base: 0.75, risk: 0.03, scandal: 16, weight: 2, cost: 10,
    blurb: 'Watch their calls, money and friends. Some rivals have plenty to hide; some are clean.' },
  smear: { label: 'Plant a story', icon: '📰', target: 'rival', months: 2, base: 0.6, risk: 0.045, scandal: 12, weight: 2, cost: 12,
    blurb: 'Feed a damaging story to a friendly outlet. With real dirt it hits hard and is hard to trace; made up, it does less and can be debunked.' },
  puff: { label: 'Plant glowing coverage', icon: '✨', target: 'self', months: 2, base: 0.7, risk: 0.035, scandal: 8, weight: 1, cost: 8,
    blurb: 'Paid "independent" experts, fake grassroots accounts and friendly columns. Your approval rises for a while.' },
  watchGroup: { label: 'Watch a community', icon: '👁️', target: 'group', months: 4, base: 0.7, risk: 0.03, scandal: 10, weight: 2, cost: 10,
    blurb: 'Informants in mosques, temples, clubs and chat groups. For two years the agency catches radicals and plots early (less crime from the aggrieved, attacks foiled). If it leaks, the whole community feels treated as suspects.' },
  smugglers: { label: 'Break a smuggling ring', icon: '🚤', target: 'self', months: 3, base: 0.65, risk: 0.02, scandal: 4, weight: 1, cost: 8,
    blurb: 'Wiretaps, informants and raids on the gangs that move people across the border. Fewer people arrive without papers for a year and a half. Corrupt officials may be named, and some methods are not pretty.' },
  kill: { label: 'Have them killed', icon: '🗡️', target: 'rival', months: 2, base: 0.45, risk: 0.07, scandal: 45, weight: 5, cost: 25,
    blurb: 'Made to look like an accident. If it ever comes out, it could end your government, and the world will shun you.' },
};

const OUTLETS = [
  ['The National Herald', 'Newspaper'], ['The Morning Post', 'Newspaper'], ['The Daily Ledger', 'Newspaper'],
  ['Channel One News', 'TV'], ['Nightly Report', 'TV'], ['NewsNet 24', 'TV'],
  ['The Daily Leak', 'Online'], ['Open Source', 'Online'], ['The Undercurrent', 'Online'],
];
const ACCIDENTS = ['a car crash', 'a heart attack', 'a fall from a hotel window', 'a light-aircraft crash', 'a sudden illness', 'a boating accident', 'a botched robbery'];
/** By press freedom (free → state-run): how likely exposure is, and how much it hurts. */
const PRESS_RISK = [1.2, 1, 0.65, 0.4];
const PRESS_HURT = [1, 0.85, 0.6, 0.4];

const ROLE = {
  challenger: { label: 'Leader of the opposition', blurb: 'Your main opponent: leads the biggest opposition party and would face you at the polls.' },
  star: { label: 'Rising star', blurb: 'A popular younger figure in another opposition party.' },
  insider: { label: 'Rival in your own party', blurb: 'Wants your job. Their pull makes your own legislators less loyal.' },
};

// In a dictatorship the rivals sit in the Central Committee.
const REGIME_ROLE = {
  challenger: { label: 'Rival in the Politburo', blurb: 'Heads the strongest faction that isn\u2019t yours, and would take your place if the Committee turned on you.' },
  star: { label: 'Popular reformer', blurb: 'A younger official the public warms to. Dangerous if the streets ever rise.' },
  insider: { label: 'Rival in your own faction', blurb: 'Wants your job. Their pull makes your own faction less loyal.' },
};

export const HomeIntelMethods = {
  /** A rival role's label and description (Committee rivals in a dictatorship). */
  rivalRole(role) { return (this.regime ? REGIME_ROLE : ROLE)[role]; },
  initHome() {
    const pick3 = [...OUTLETS].sort(() => rand() - 0.5);
    const outlets = ['Newspaper', 'TV', 'Online'].map((kind, i) => {
      const [name] = pick3.find((x) => x[1] === kind);
      const base = clamp((rand() - 0.55) * 0.8, -0.6, 0.4);
      return { id: i + 1, name, kind, reach: { Newspaper: 0.3, TV: 0.45, Online: 0.25 }[kind], stance: base, base, watchedUntil: -1, leverage: false, leaned: 0 };
    });
    this.home = { rivals: [], outlets, ops: [], past: [], forewarnedUntil: -1, suspicion: 0, seq: 1, rivalSeq: 1, dead: 0 };
    for (const role of Object.keys(ROLE)) this.newRival(role, 40 + rand() * 20);
  },
  /** The opposition party a rival in this role belongs to. */
  rivalParty(role) {
    if (role === 'insider') return this.leaderParty;
    const opp = PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => (this.seats[b.id] ?? 0) - (this.seats[a.id] ?? 0));
    if (role === 'challenger') return opp[0]?.id;
    const taken = this.home.rivals.filter((r) => r.status === 'active' && r.role === 'challenger').map((r) => r.party);
    return (opp.find((p) => !taken.includes(p.id)) || opp[1] || opp[0])?.id;
  },
  newRival(role, clout) {
    const party = this.rivalParty(role);
    if (!party) return null;
    const r = { id: this.home.rivalSeq++, name: this.nameGen(), role, party, clout: Math.round(clout), dirt: 0, secrets: Math.round(rand() ** 0.8 * 100), status: 'active', since: this.month, fate: null };
    this.home.rivals.push(r);
    return r;
  },
  get rivals() { return (this.home?.rivals || []).filter((r) => r.status === 'active'); },
  rivalById(id) { return this.home.rivals.find((r) => r.id === id); },
  partyName(id) { const p = PARTY[id] || PARTIES.find((x) => x.id === id); return p ? the(p, 'name') : 'their party'; },
  get homeOps() { return (this.home?.ops || []).filter((o) => !o.done); },
  /** Operations at home and abroad share the agency's slots. */
  get busySlots() { return this.activeOps.length + this.homeOps.length; },
  get pressLevel() { return clamp(Math.round(this.economy.policy.pressFreedom ?? 0), 0, 3); },
  /** How the press as a whole leans (-1 hostile .. 1 friendly). */
  get pressLean() { return this.home ? this.home.outlets.reduce((a, o) => a + o.stance * o.reach, 0) : 0; },

  homeOdds(kind, target) {
    const op = HOME_OPS[kind];
    const s = this.intel.chief;
    const I = this.intel;
    let chance = op.base + (sstat(s, 'tradecraft') - 5) * 0.03 + FUNDING[I.funding].bonus;
    if (kind === 'smear' || kind === 'kill') chance *= smul(s, 'dirty');
    let risk = op.risk * (12 - sstat(s, 'discretion')) / 7 * PRESS_RISK[this.pressLevel] * (1 - 0.06 * (this.economy.policy.surveillance ?? 0));
    if (kind === 'smear') {
      const r = this.rivalById(target);
      const dirt = r?.dirt || 0;
      chance += dirt * 0.003;
      if (dirt >= 30) risk *= 0.5; // a true story protects its source
    }
    if (kind === 'kill') {
      const r = this.rivalById(target);
      if (r) chance -= (r.clout - 50) * 0.003; // the famous have bodyguards
      risk *= 1 + this.home.suspicion / 100;
    }
    const months = Math.max(1, Math.round(op.months / smul(s, 'pace')));
    risk = clamp(risk, 0.003, 0.3);
    return { chance: clamp(chance, 0.05, 0.92), risk, months, exposure: 1 - (1 - risk) ** months };
  },
  homeCheck(kind, target) {
    const op = HOME_OPS[kind];
    if (!op) return { ok: false, why: 'Unknown operation.' };
    if (this.busySlots >= this.spySlots) return { ok: false, why: `Your agency can run ${this.spySlots} operation${this.spySlots === 1 ? '' : 's'} at once. Raise its funding for more.` };
    if (op.target === 'rival') {
      const r = this.rivalById(target);
      if (!r || r.status !== 'active') return { ok: false, why: 'They are no longer in politics.' };
      if (this.homeOps.some((o) => HOME_OPS[o.kind].target === 'rival' && o.target === target)) return { ok: false, why: 'Your agency is already working on them.' };
      if (kind === 'smear' && this.month < (r.smearedUntil ?? -1)) return { ok: false, why: 'A story about them only just ran: another would look like a campaign.' };
    }
    if (op.target === 'outlet') {
      const o = this.home.outlets.find((x) => x.id === target);
      if (!o) return { ok: false, why: 'No such outlet.' };
      if (this.month < o.watchedUntil) return { ok: false, why: 'You are already listening.' };
      if (this.homeOps.some((x) => x.kind === kind && x.target === target)) return { ok: false, why: 'Already under way.' };
    }
    if (kind === 'puff' && this.homeOps.some((x) => x.kind === 'puff')) return { ok: false, why: 'Already under way.' };
    if (op.target === 'group') {
      const g = this.peopleGroup(target);
      if (!g || g.share <= 0) return { ok: false, why: 'No such community.' };
      if (this.month < (g.watchedUntil ?? -1)) return { ok: false, why: 'Your agency is already watching them.' };
      if (this.homeOps.some((x) => x.kind === kind && x.target === target)) return { ok: false, why: 'Already under way.' };
    }
    if (kind === 'smugglers') {
      if (!this.peoples?.undoc || this.undocShare < 0.0005) return { ok: false, why: 'Few people come without papers.' };
      if (this.month < (this.peoples.cuts?.home ?? -1) || this.homeOps.some((x) => x.kind === kind)) return { ok: false, why: 'Already under way.' };
    }
    if (this.capital < op.cost) return { ok: false, why: 'Not enough political capital.' };
    return { ok: true };
  },
  startHomeOp(kind, target = null) {
    if (!this.homeCheck(kind, target).ok) return null;
    const op = HOME_OPS[kind];
    this.capital -= op.cost;
    const odds = this.homeOdds(kind, target);
    const o = { id: this.home.seq++, kind, target, start: this.month, end: this.month + odds.months, done: false, result: null, fake: kind === 'smear' && (this.rivalById(target)?.dirt || 0) < 30 };
    this.home.ops.push(o);
    const msg = `${op.label}: ${this.homeTargetName(o)}. Expected to take ${odds.months} month${odds.months === 1 ? '' : 's'}.`;
    this.log(msg);
    return msg;
  },
  abortHomeOp(id) {
    const o = this.home.ops.find((x) => x.id === id && !x.done);
    if (!o) return null;
    o.done = true;
    o.result = 'aborted';
    const msg = `You called off: ${HOME_OPS[o.kind].label.toLowerCase()} (${this.homeTargetName(o)}).`;
    this.log(msg);
    return msg;
  },
  homeTargetName(o) {
    const op = HOME_OPS[o.kind];
    if (op.target === 'rival') return this.rivalById(o.target)?.name ?? 'a rival';
    if (op.target === 'outlet') return this.home.outlets.find((x) => x.id === o.target)?.name ?? 'the press';
    if (op.target === 'group') return this.peopleGroup(o.target)?.name ?? 'a community';
    if (o.kind === 'smugglers') return 'people smugglers';
    return 'your image';
  },

  /** Lean on an outlet with what your taps found: it softens its coverage, and that is one more secret. */
  leanOnOutlet(id) {
    const o = this.home.outlets.find((x) => x.id === id);
    if (!o || !o.leverage || this.capital < 10) return null;
    this.capital -= 10;
    o.leverage = false;
    o.leaned += 1;
    o.stance = clamp(o.stance + 0.5, -1, 1);
    this.home.past.push({ kind: 'blackmail', target: o.name, month: this.month, weight: 2, leaked: false });
    const msg = `${o.name}'s editor got a quiet visit. Its coverage of you has softened.`;
    this.log(msg);
    return msg;
  },

  // ---------- Monthly ----------
  stepHome() {
    if (!this.home) this.initHome();
    const H = this.home;
    const e = this.economy;
    const m = this.month;
    // Rivals rise when you are unpopular. Fallen ones are replaced.
    for (const r of H.rivals) {
      if (r.status !== 'active') {
        if (!r.replaced && m >= (r.replaceAt ?? Infinity)) { r.replaced = true; const n = this.newRival(r.role, 30 + rand() * 15); if (n) this.log(`${n.name} has emerged as the new ${ROLE[r.role].label.toLowerCase()}.`); }
        continue;
      }
      const target = r.role === 'insider' ? 30 + (50 - this.approval) * 0.9 : 45 + (50 - this.approval) * 0.6;
      r.clout = clamp(r.clout + (target - r.clout) * 0.04 + (rand() - 0.5) * 2, 5, 95);
      if (r.dirt > 0) r.dirt = Math.max(0, r.dirt - 0.3); // old dirt goes stale
      if (r.role === 'insider' && r.clout > 60) {
        for (const leg of this.members) if (leg.party === this.leaderParty) leg.relationship = Math.max(-1, leg.relationship - (r.clout - 60) * 0.0003);
      }
    }
    // The press drifts back toward its usual line, and turns on you when you're unpopular.
    for (const o of H.outlets) {
      const free = this.pressLevel;
      const target = o.base + (this.approval - 50) / 150 + [0, 0.15, 0.4, 0.8][free];
      o.stance = clamp(o.stance + (target - o.stance) * 0.03, -1, 1);
    }
    e.pressMood = clamp(this.pressLean * 3, -3, 3);
    H.suspicion = Math.max(0, H.suspicion - 1.5);

    for (const o of this.homeOps) {
      const odds = this.homeOdds(o.kind, o.target);
      if (rand() < odds.risk) { this.exposeHome(o.kind, this.homeTargetName(o), { during: true, rival: HOME_OPS[o.kind].target === 'rival' ? o.target : null, outlet: o.kind === 'tapPress' ? o.target : null }); o.done = true; o.result = 'exposed'; continue; }
      if (m >= o.end) this.finishHomeOp(o, rand() < odds.chance);
    }

    // Old secrets can leak. A watched press tips you off first.
    for (const p of H.past) {
      if (p.leaked) continue;
      p.weight *= 0.985;
      const chief = this.intel.chief;
      const leaky = chief ? (chief.loyalty <= 3 ? 1.6 : 1) * (chief.traits.includes('hoarder') ? 1.3 : 1) * (12 - sstat(chief, 'discretion')) / 7 : 1.4;
      const chance = p.weight * 0.0035 * PRESS_RISK[this.pressLevel] * leaky * (1 + (p.kind === 'kill' ? H.suspicion / 60 : 0)) * (1 - Math.max(0, this.pressLean) * 0.4);
      if (rand() >= chance) continue;
      p.leaked = true;
      const watched = H.outlets.some((x) => m < x.watchedUntil);
      if (watched && rand() < 0.6) this.eventState.followUps.push({ id: 'leakTipoff', at: m, data: { kind: p.kind, target: p.target, month: p.month } });
      else this.eventState.followUps.push({ id: 'homeExposed', at: m, data: { kind: p.kind, target: p.target, leaked: true, ago: m - p.month } });
      break;
    }
  },

  finishHomeOp(o, success) {
    const H = this.home;
    const op = HOME_OPS[o.kind];
    o.done = true;
    o.result = success ? 'success' : 'failed';
    const name = this.homeTargetName(o);
    const r = op.target === 'rival' ? this.rivalById(o.target) : null;
    if (!success) {
      if (o.kind === 'kill' && r) {
        // A failed attempt: they survive, people talk.
        r.clout = clamp(r.clout + 15, 0, 100);
        H.suspicion = Math.min(100, H.suspicion + 25);
        H.past.push({ kind: 'kill', target: r.name, month: this.month, weight: op.weight * 0.8, leaked: false });
        const text = `${r.name} survived what police call an attempt on their life. Their supporters rally around them, and people are asking who wanted them dead.`;
        this.log(text, 'bad');
        markOther(this, { kind: 'event', icon: '🩸', title: `${r.name} survived an assassination attempt`, imp: 2 });
        this.prompts.push({ type: 'info', title: 'The attempt failed', text });
        return;
      }
      if (o.kind !== 'puff') H.past.push({ kind: o.kind, target: name, month: this.month, weight: op.weight * 0.5, leaked: false });
      this.log(`${op.label} (${name}) came to nothing. Your agents got out unseen.`, 'bad');
      return;
    }
    H.past.push({ kind: o.kind, target: name, month: this.month, weight: op.weight * (o.fake ? 1.4 : 1), leaked: false });
    let text;
    switch (o.kind) {
      case 'tapPress': {
        const out = H.outlets.find((x) => x.id === o.target);
        out.watchedUntil = this.month + 18;
        H.forewarnedUntil = Math.max(H.forewarnedUntil, this.month + 12);
        out.leverage = rand() < 0.55;
        text = `You are listening to ${out.name}'s newsroom. You'll hear about stories against you before they run, so scandals will hurt less.${out.leverage ? ' The taps also turned up something embarrassing about its editor: you could lean on them.' : ''}`;
        break;
      }
      case 'digDirt': {
        const found = Math.round(r.secrets * (0.6 + rand() * 0.4));
        r.dirt = Math.max(r.dirt, found);
        text = found >= 60 ? `Your agents found serious dirt on ${r.name}: hidden money, an affair, and messages they would not want read out in public.`
          : found >= 30 ? `Your agents found some dirt on ${r.name}: enough for an awkward story.`
            : `${r.name} looks clean. Your agents found almost nothing.`;
        break;
      }
      case 'smear': {
        const dirt = r.dirt;
        const hit = o.fake ? 8 + rand() * 8 : 12 + dirt * 0.35;
        r.clout = clamp(r.clout - hit, 0, 100);
        r.smearedUntil = this.month + 6;
        r.dirt = 0;
        if (r.role !== 'insider') {
          const p = r.party;
          this.basePopularity[p] *= 1 - hit * 0.0015;
          const t = Object.values(this.basePopularity).reduce((a, v) => a + v, 0);
          for (const k in this.basePopularity) this.basePopularity[k] /= t;
        }
        if (!o.fake && dirt >= 60 && rand() < 0.6) {
          r.status = 'disgraced';
          r.fate = 'resigned in disgrace';
          r.replaceAt = this.month + 8;
          text = `The story about ${r.name} ran everywhere. Within a week they resigned in disgrace.`;
          markOther(this, { kind: 'event', icon: '📰', title: `${r.name} resigned in disgrace`, imp: 2, good: true });
        } else {
          text = o.fake ? `A story about ${r.name} ran, but it was thin and many doubted it. It dented them a little.` : `The story about ${r.name} ran everywhere. They are badly damaged.`;
        }
        break;
      }
      case 'watchGroup': {
        const g = this.peopleGroup(o.target);
        if (g) g.watchedUntil = this.month + 24;
        // Plots already brewing are caught.
        const foiled = this.eventState.followUps.filter((f) => f.id === 'refugeeAttack').length;
        this.eventState.followUps = this.eventState.followUps.filter((f) => f.id !== 'refugeeAttack');
        text = `Your agency now has eyes inside ${name}: informants, taps and watched chat groups. Radicals will be caught earlier.${foiled ? ' It has already foiled a plot.' : ''}`;
        break;
      }
      case 'smugglers':
        this.peoples.cuts.home = this.month + 18;
        this.economy.addScandal(-1);
        text = 'Dawn raids broke up a people-smuggling ring: boats, safe houses and forged papers seized, and dozens arrested. Fewer people will come without papers for a while.';
        break;
      case 'puff':
        this.economy.addScandal(-4);
        for (const out of H.outlets) out.stance = clamp(out.stance + 0.1, -1, 1);
        text = 'Glowing coverage everywhere: columns, "ordinary people" online and experts on TV all sing your praises.';
        break;
      case 'kill': {
        const how = pick(ACCIDENTS);
        r.status = 'dead';
        r.fate = `died in ${how}`;
        r.replaceAt = this.month + 6;
        H.dead += 1;
        H.suspicion = Math.min(100, H.suspicion + 30 + r.clout * 0.3 + H.dead * 10);
        // Sympathy for their side, for a while.
        if (r.role !== 'insider') this.basePopularity[r.party] *= 1.03;
        if (r.role === 'insider') for (const leg of this.members) if (leg.party === this.leaderParty) leg.relationship = Math.min(1, leg.relationship + 0.05);
        text = `${r.name}, ${ROLE[r.role].label.toLowerCase()}, has died in ${how}. The country is in shock. ${H.suspicion > 60 ? 'Many openly ask whether it was really an accident.' : 'Police say there are no suspicious circumstances.'}`;
        markOther(this, { kind: 'event', icon: '🕯️', title: `${r.name} died in ${how}`, imp: 3 });
        break;
      }
      default: text = 'Done.';
    }
    this.log(text, o.kind === 'kill' ? '' : 'good');
    this.prompts.push({ type: 'info', title: o.kind === 'kill' ? 'A death in politics' : 'Operation at home succeeded', text });
  },

  /**
   * Something your agency did at home has come out. `how` scales the damage (your response).
   * data: { during, rival, outlet, leaked }.
   */
  exposeHome(kind, target, data = {}) {
    this.eventState.followUps.push({ id: 'homeExposed', at: this.month, data: { kind, target, ...data } });
  },
  /** The damage itself, once you have chosen how to respond. */
  homeBlowback(kind, target, mult, data = {}) {
    const H = this.home;
    const e = this.economy;
    const base = kind === 'blackmail' ? 14 : HOME_OPS[kind]?.scandal ?? 10;
    const pts = base * mult * PRESS_HURT[this.pressLevel] * smul(this.intel.chief, 'blowback');
    this.economy.addScandal(pts);
    this.capital = Math.max(0, this.capital - pts * 0.6);
    for (const leg of this.members) leg.relationship = Math.max(-1, leg.relationship - pts * (leg.party === this.leaderParty ? 0.006 : 0.014));
    for (const o of H.outlets) o.stance = clamp(o.stance - (data.outlet === o.id ? 0.6 : 0.25) * Math.min(1.5, mult), -1, 1);
    const r = data.rival ? this.rivalById(data.rival) : H.rivals.find((x) => x.name === target && x.status === 'active');
    if (r) r.clout = clamp(r.clout + pts * 0.8, 0, 100);
    // Free countries cool on a government that spies on or kills its opponents.
    if (kind === 'kill' || pts >= 15) {
      const d = this.diplomacy;
      for (const n of Object.values(d.nations)) if (!n.territory && !NO_ELECTIONS.includes(n.iso) && n.relation > -50) d.nudge(n.iso, kind === 'kill' ? -10 : -3);
    }
    // A watched community learns it was treated as suspects.
    if (kind === 'watchGroup') {
      const g = this.peoples?.groups.find((x) => x.name === target);
      if (g) { g.griev = Math.min(100, g.griev + 15 * Math.min(1.5, mult)); g.watchedUntil = -1; }
    }
    let fallout = '';
    if (kind === 'kill') {
      H.suspicion = 100;
      if (!this.noConfidence && !this.over) {
        this.noConfidence = { voteAt: this.month + 1, noise: this.noConfidenceNoise() };
        fallout = ` The opposition has filed a motion of no confidence: the vote is next month and needs ${this.ousterVotes} of 100.`;
      }
    } else if (pts >= 12 && !this.noConfidence && !this.over && this.approval < 40) {
      this.noConfidence = { voteAt: this.month + 1, noise: this.noConfidenceNoise() };
      fallout = ` With your approval this low, the opposition has called a vote of no confidence for next month (${this.ousterVotes} of 100 needed).`;
    }
    markOther(this, { kind: 'event', icon: kind === 'kill' ? '⚖️' : '🕵️', title: `Exposed: ${{ tapPress: 'spying on journalists', digDirt: `spying on ${target}`, smear: `a planted story about ${target}`, puff: 'paid-for coverage', kill: `ordering the killing of ${target}`, watchGroup: `spying on ${target}`, smugglers: 'dirty tricks against smugglers', blackmail: `blackmailing ${target}` }[kind] ?? 'domestic spying'}`, imp: kind === 'kill' ? 3 : 2 });
    return { pts, fallout };
  },
};

export { ROLE as RIVAL_ROLES };
