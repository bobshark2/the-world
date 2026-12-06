// How a dictatorship ends, and dictatorships elsewhere (econConfig.js REGIME.end has the tunables).
//
// - Succession: the leader ages and falls ill. Name an heir (your son or daughter, or a protégé from your
//   faction) and play on as them when you die, or retire and hand over power. Die without an heir and the
//   Committee fights over what you leave.
// - The way out: open up (a freer press, a looser internet), legalise opposition parties, and hold free
//   elections. Hardliners may try a coup on the way. If you get there, the country becomes a democracy with
//   ordinary parties, and you face the voters.
// - The world: other countries' dictatorships have coups and uprisings, and some become democracies;
//   some poorer democracies slide into dictatorship.
import { rand, useStream, makeStream } from './rng.js';
import { REGIME } from './econConfig.js';
import { PARTIES, PARTY, setPartySystem, partySystem, partyIdeals } from './policies.js';
import { createLegislator, allocateSeats, startingPopularity, electionResult } from './legislature.js';
import { NO_ELECTIONS } from './intel.js';
import { markOther } from './timeline.js';
import { FACTION_BASE } from './regimes.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LEADER_TERM = 48;

/** A random number for the world's own events that doesn't draw on the game's stream: (seed, month, country, salt). */
export function worldRoll(seed, month, iso, salt) {
  let h = (seed ^ Math.imul(month + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b)) >>> 0;
  for (let i = 0; i < iso.length; i++) h = Math.imul(h ^ iso.charCodeAt(i), 0x27d4eb2d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

export const HEIRS = {
  family: { label: 'Your son or daughter', blurb: 'A dynasty: the cult passes on mostly intact, and hardliners and the army like the continuity. Reformers and technocrats don’t.' },
  protege: { label: 'A protégé from your faction', blurb: 'An experienced official your faction trusts. The cult doesn’t carry over as well.' },
};

export const RegimeEndMethods = {
  // ---------- Succession ----------
  initSuccession() {
    if (!this.regime) { this.ruler = null; return; }
    this.ruler = { age: this.regime.age ?? 60, health: 1, heir: null, generation: 1, illAt: -99 };
  },
  get rulerHealthLabel() {
    const h = this.ruler?.health ?? 1;
    return h > 0.8 ? 'Good' : h > 0.5 ? 'Failing' : h > 0.25 ? 'Poor' : 'Gravely ill';
  },

  stepSuccession() {
    const r = this.ruler;
    if (!r) return;
    const H = REGIME.end.health;
    if (this.month % 12 === 0) r.age += 1;
    r.health = Math.min(1, r.health + H.heal);
    // Dying suddenly gets likelier with age (roughly real mortality), and with poor health.
    if (rand() < H.mortality * Math.exp(H.ageing * (r.age - 40)) * (2 - Math.max(0, r.health))) { this.rulerDies(); return; }
    if (rand() < Math.max(0, r.age - H.from) * H.per) {
      r.health -= H.hit * (0.6 + 0.8 * rand());
      r.illAt = this.month;
      if (r.health <= 0) { this.rulerDies(); return; }
      this.healthScare();
    }
  },

  healthScare() {
    const r = this.ruler;
    const choices = [];
    if (!r.heir) {
      for (const [k, h] of Object.entries(HEIRS)) choices.push({ label: `Name an heir: ${h.label.toLowerCase()}`, run: () => this.nameHeir(k, true) || 'Not now.' });
    }
    choices.push({ label: 'Hide it: stage a public appearance', run: () => {
      if (rand() < 0.35) {
        if (!this.noConfidence && this.eliteLoyalty < 0.1) { this.startPlot(this.unhappiestFaction, 'Word of your illness has spread.'); return 'A double stands in at the parade, but the Committee has heard the truth.'; }
        this.ctrl.cult = Math.max(0, this.ctrl.cult - 3);
        return 'Foreign papers say a double stood in for you at the parade. Rumours spread.';
      }
      return 'You appear at a parade, smiling and waving. Nobody suspects.';
    } });
    choices.push({ label: 'Rest, and let a deputy run things for a while', run: () => {
      r.health = Math.min(1, r.health + 0.15);
      this.capital = Math.max(0, this.capital - 10);
      this.nudgeFactions({ [this.unhappiestFaction.id]: -0.05 });
      return 'Doctors order months of rest. Your health improves; ambitious men in the Committee use the time.';
    } });
    this.prompts.push({ type: 'event', id: 'healthScare', tone: 'bad', icon: '🏥', title: 'Your health fails',
      text: `At ${r.age}, you collapsed during a meeting. The doctors speak of your heart. ${r.heir ? `Your heir, ${r.heir.name}, is ready.` : 'You have named no heir, and the Committee knows it.'}`, choices });
  },

  /** Choose who takes over when you die or retire. */
  nameHeir(type, free = false) {
    const r = this.ruler;
    const K = REGIME.end.heir;
    if (!r || !HEIRS[type] || (!free && this.capital < K.capital)) return null;
    if (!free) this.capital -= K.capital;
    r.heir = { type, name: this.nameGen(), age: type === 'family' ? K.familyAge : K.protegeAge, since: this.month };
    if (type === 'family') this.nudgeFactions({ hard: 0.03, army: 0.02, reform: -0.08, tech: -0.05 });
    else this.nudgeFactions(Object.fromEntries(PARTIES.map((p) => [p.id, p.id === this.leaderParty ? 0.08 : -0.03])));
    markOther(this, { kind: 'election', icon: '👑', title: `Named an heir: ${r.heir.name} (${type === 'family' ? 'your child' : 'a protégé'})`, imp: 2 });
    const msg = `${r.heir.name}, ${type === 'family' ? 'your child' : 'a protégé from your faction'}, is your chosen successor. State TV begins to show them at your side.`;
    this.log(msg, '');
    return msg;
  },

  rulerDies() {
    const r = this.ruler;
    const c = this.ctrl;
    const K = REGIME.end.heir;
    markOther(this, { kind: 'election', icon: '⚱️', title: `${this.regimeTitle} died in office, aged ${r.age}`, imp: 3 });
    if (r.heir) {
      const h = r.heir;
      const was = r.generation;
      const diedAt = r.age;
      Object.assign(r, { age: h.age + Math.floor((this.month - h.since) / 12), health: 1, heir: null, generation: was + 1, illAt: -99 });
      c.cult *= h.type === 'family' ? K.familyCult : K.protegeCult;
      c.terror *= 0.5;
      this.capital = Math.max(this.capital, 30);
      let msg = `You died at ${diedAt}, mourned in staged scenes of grief across the country. ${h.name} takes power: you play on as ${h.name}.`;
      if (this.eliteLoyalty < 0 || (h.type === 'family' && c.cult < 30)) { this.startPlot(this.unhappiestFaction, `The Committee doubts ${h.name}.`); msg += ' The Committee is restless.'; }
      markOther(this, { kind: 'election', icon: '👑', title: `${h.name} took power`, imp: 3 });
      this.prompts.push({ type: 'info', urgent: true, title: 'The leader is dead. Long live the leader.', text: msg });
      this.log(msg, '');
      return;
    }
    // No heir: the factions fight it out.
    const top = [...PARTIES].sort((a, b) => (this.seats[b.id] ?? 0) - (this.seats[a.id] ?? 0))[0];
    if (top?.id === this.leaderParty || rand() < 0.3) {
      Object.assign(r, { age: 60, health: 1, heir: null, generation: r.generation + 1, illAt: -99 });
      c.cult *= 0.2;
      this.startPlot(this.unhappiestFaction, 'The succession is still contested.');
      const msg = `You died without naming an heir. After weeks of struggle your faction kept power, and one of its leaders took your place. You play on as them, with rivals circling.`;
      this.prompts.push({ type: 'info', urgent: true, title: 'A succession struggle', text: msg });
      this.log(msg, 'bad');
      return;
    }
    this.over = true;
    this.prompts.push({ type: 'gameover', reason: `You died in office at ${r.age} without naming an heir. After a power struggle ${top.name.toLowerCase()} took over, and your portraits quietly came down.` });
  },

  /** Retire and hand power to your heir: an ending. */
  stepDown() {
    const r = this.ruler;
    if (!r?.heir || this.capital < REGIME.end.heir.capital) return null;
    this.over = true;
    markOther(this, { kind: 'election', icon: '🌅', title: `Retired and handed power to ${r.heir.name}`, imp: 3, good: true });
    this.prompts.push({ type: 'gameover', reason: `You retired at ${r.age} and handed power to ${r.heir.name}. Few dictators get to leave on their own terms. Your portrait still hangs in every office.` });
    return 'You step down.';
  },

  // ---------- The way out: from dictatorship to democracy ----------
  /** Step 1: open up. A freer press and internet, and people start to speak. */
  reformOpen() {
    const K = REGIME.end.reform;
    if (!this.regime || this.transition || this.capital < K.openCapital) return null;
    this.capital -= K.openCapital;
    this.transition = { stage: 1, since: this.month, electionAt: null, coupAt: -99 };
    const c = this.ctrl;
    c.censor = Math.min(c.censor, 1);
    const p = this.policy;
    if ((p.pressFreedom ?? 0) > 1) { this.economy.setPolicy({ pressFreedom: 1 }); if (this.lawSnapshot) this.lawSnapshot.pressFreedom = 1; }
    this.unrest = Math.min(99, this.unrest + K.openUnrest);
    this.nudgeFactions({ reform: 0.15, tech: 0.05, hard: -0.15, security: -0.1, army: -0.05 });
    this.nudgeFree(5);
    this.applyControl();
    markOther(this, { kind: 'bill', icon: '🗞️', title: 'Openness: censorship eased and the press freed', imp: 3, good: true });
    const msg = 'You announce a new openness: censors are sent home, newspapers may criticise the government, and foreign websites are unblocked. People begin to say what they think, loudly.';
    this.log(msg, 'good');
    return msg;
  },
  /** Step 2: legalise opposition parties and set a date for free elections. */
  reformParties() {
    const K = REGIME.end.reform;
    const t = this.transition;
    if (!t || t.stage !== 1 || this.month - t.since < K.gap || this.capital < K.partiesCapital) return null;
    this.capital -= K.partiesCapital;
    t.stage = 2; t.electionAt = this.month + K.electionIn;
    this.unrest = Math.max(0, this.unrest - 15);
    this.nudgeFactions({ reform: 0.1, hard: -0.2, security: -0.15, army: -0.1 });
    this.nudgeFree(5);
    markOther(this, { kind: 'bill', icon: '🗳️', title: 'Opposition parties made legal', imp: 3, good: true });
    const msg = `Opposition parties are legal, and free elections will be held in ${K.electionIn} months. Hardliners call it the end of everything they fought for.`;
    this.log(msg, 'good');
    return msg;
  },
  /** From an uprising: talks with the opposition, and elections in six months. */
  roundTable() {
    this.transition = { stage: 2, since: this.month, electionAt: this.month + 6, coupAt: -99 };
    const c = this.ctrl;
    c.censor = Math.min(c.censor, 1);
    if ((this.policy.pressFreedom ?? 0) > 1) { this.economy.setPolicy({ pressFreedom: 1 }); if (this.lawSnapshot) this.lawSnapshot.pressFreedom = 1; }
    this.unrest = Math.max(0, this.unrest - 60);
    this.nudgeFactions({ reform: 0.15, hard: -0.2, security: -0.15, army: -0.05 });
    this.nudgeFree(8);
    this.applyControl();
    markOther(this, { kind: 'bill', icon: '🤝', title: 'Round-table talks: free elections in six months', imp: 3, good: true });
    return 'You sit down with the opposition at a round table. The crowds go home to wait for free elections in six months.';
  },

  /** Monthly while reforming: hardliners may strike; then the elections come. */
  stepTransition() {
    const t = this.transition;
    if (!t || this.freed) return;
    const K = REGIME.end.reform;
    const angry = ['hard', 'security', 'army'].filter((f) => PARTY[f]).map((f) => this.factionLoyalty(f));
    const mood = angry.length ? angry.reduce((a, b) => a + b, 0) / angry.length : 0;
    if (mood < K.coupLoyalty && this.month - t.coupAt >= 12 && rand() < K.coup) { t.coupAt = this.month; this.hardlineCoup(); return; }
    if (t.stage === 2 && this.month >= t.electionAt) this.foundingElection();
  },

  hardlineCoup() {
    const reform = PARTY.reform ? (this.factionLoyalty('reform') + 1) / 2 : 0.5;
    const chance = clamp(0.15 + (this.approval / 100) * 0.6 + 0.2 * reform, 0.1, 0.9);
    this.prompts.push({
      type: 'event', id: 'hardlineCoup', tone: 'bad', icon: '🪖', title: 'A hardliner coup',
      text: `Tanks are in the capital. Hardliners, the secret police and some generals have declared a state of emergency, cut your phone lines and say you are "ill". Crowds are gathering outside parliament. Your advisers think there is about a ${Math.round(chance * 100)}% chance the people and the soldiers would stand with you.`,
      choices: [
        { label: 'Call the people into the streets', run: () => {
          if (rand() < chance) {
            for (let i = 0; i < this.members.length; i++) {
              const m = this.members[i];
              if (['hard', 'security'].includes(m.party) && m.relationship < 0 && PARTY.reform) { const f = createLegislator('reform', this.nameGen, this.start, this.startBudget); f.relationship = 0.4; this.members[i] = f; }
            }
            this.ctrl.cult = Math.min(100, this.ctrl.cult + 10);
            this.unrest = Math.max(0, this.unrest - 20);
            const t = this.transition;
            if (t.stage === 1) { t.stage = 2; t.electionAt = this.month + 9; } else t.electionAt = Math.min(t.electionAt, this.month + 6);
            markOther(this, { kind: 'election', icon: '🛡️', title: 'Defeated a hardliner coup', imp: 3, good: true });
            return 'Hundreds of thousands surround the plotters. The soldiers will not fire, and the coup collapses in three days. The plotters are arrested, and the road to free elections is open.';
          }
          this.over = true;
          this.prompts.push({ type: 'gameover', reason: 'The soldiers obeyed the plotters. You were held under house arrest, and the reforms died with your government.' });
          return 'The crowds are dispersed with tear gas and bullets.';
        } },
        { label: 'Give in: end the reforms', run: () => {
          this.transition = null;
          this.ctrl.censor = Math.max(this.ctrl.censor, 2);
          this.unrest = Math.min(99, this.unrest + 25);
          this.nudgeFactions({ reform: -0.3, hard: 0.2, security: 0.15, army: 0.1 });
          this.applyControl();
          return 'You go on television to announce that the reforms are "paused". The plotters let you keep your title. Nobody believes in anything any more.';
        } },
      ],
    });
  },

  /** The first free elections: the Committee's factions become ordinary parties, and you face the voters. */
  foundingElection() {
    const iso = this.country.stats.iso3;
    const m = this.month;
    const old = this.regime;
    const base = (fid) => FACTION_BASE[fid] || fid;
    const myParty = base(this.leaderParty);
    this.freed = true;
    this.transition.stage = 3;
    setPartySystem(iso, { free: true });
    this.electionEvery = partySystem.electionEvery;
    this.threshold = partySystem.threshold;
    this.leaderParty = myParty;
    this.partyIdeals = Object.fromEntries(PARTIES.map((p) => [p.id, partyIdeals(p, this.start)]));
    for (const r of this.home?.rivals || []) r.party = base(r.party);
    // The old ruling party starts strong; new parties start from nothing.
    this.basePopularity = startingPopularity(myParty);
    const shares = electionResult(this.basePopularity, myParty, this.economy.groupApproval, this.campaign);
    const seats = allocateSeats(shares);
    this.members = [];
    for (const p of PARTIES) for (let i = 0; i < (seats[p.id] || 0); i++) {
      const leg = createLegislator(p.id, this.nameGen, this.start, this.startBudget);
      leg.relationship = p.id === myParty ? 0.3 + rand() * 0.2 : -0.2 + rand() * 0.3;
      this.members.push(leg);
    }
    this.popularity = shares;
    this.nextElection = m + this.electionEvery;
    this.noConfidence = null; this.lastNoConfidence = m;
    this.unrest = 0;
    this.ctrl = null;
    // Free countries welcome a new democracy.
    for (const n of Object.values(this.diplomacy.nations)) {
      if (n.territory || !this.isFree(n.iso)) continue;
      if (n.sanctionsUs) n.sanctionsUs = false;
      this.diplomacy.nudge(n.iso, 15);
      n.base0 = (n.base0 || 0) + 10;
    }
    this.applyControl();
    markOther(this, { kind: 'election', icon: '🗳️', title: `First free elections: your party won ${seats[myParty]} of 100 seats`, imp: 3, good: true });
    this.log(`${this.country.name} held its first free elections. Your party won ${seats[myParty]} seats.`, 'good');
    // You face the voters too.
    this.nextLeaderElection = m;
    this.leaderElection();
    if (this.over) {
      const g = this.prompts.findLast((p) => p.type === 'gameover');
      if (g) g.reason = `You lost the first free election. You leave office as the ${old.title.toLowerCase()} who gave ${this.country.name} its freedom: history will be kinder to you than to most.`;
      return;
    }
    this.nextLeaderElection = this.mode === 'term' ? m + LEADER_TERM : null;
    const won = this.timeline.findLast((x) => x.title.startsWith('Re-elected leader'));
    if (won) won.title = won.title.replace('Re-elected leader', 'Won the first free leader election');
    const p = this.prompts.findLast((x) => x.type === 'leaderElection');
    if (p) p.founding = true;
    this.prompts.push({ type: 'info', title: `${this.country.name} is a democracy`, text: `You won the first free election and lead a democracy now. The Central Committee is gone: your party holds ${seats[myParty]} of 100 seats in a freely elected legislature, and the next election is in ${this.electionEvery / 12} years. The secret police is disbanded and the camps are closed.` });
  },

  // ---------- Dictatorships elsewhere ----------
  /** Whether a country holds free elections (it can change during the game). */
  isFree(iso) {
    const n = this.diplomacy.nations[iso];
    return n ? !n.autocracy : !NO_ELECTIONS.includes(iso);
  },
  initWorldRegimes() {
    for (const n of Object.values(this.diplomacy.nations)) n.autocracy ??= NO_ELECTIONS.includes(n.iso);
  },
  /** Monthly: coups, uprisings, deaths and democratic openings around the world. */
  stepWorldRegimes() {
    const W = REGIME.end.world;
    const seed = this.rng?.seed ?? 1;
    const me = this.country.stats.iso3;
    const iAmFree = !this.regime;
    const d0 = this.diplomacy;
    // New rulers' names come from their own throwaway stream, so world events never shift the game's dice.
    const d = { nudge: (iso, v) => d0.nudge(iso, v), newLeader: (iso) => {
      const old = useStream(makeStream(Math.floor(worldRoll(seed, this.month, iso, 9) * 0xffffffff)));
      try { return d0.newLeader(iso); } finally { useStream(old); }
    } };
    for (const n of Object.values(d0.nations)) {
      if (n.territory || n.puppet || n.iso === me) continue;
      const r = worldRoll(seed, this.month, n.iso, 1);
      const big = n.gdp > W.bigGdp;
      if (n.autocracy) {
        if (r < W.fall) {
          const k = worldRoll(seed, this.month, n.iso, 2);
          if (k < 0.4) {
            const l = d.newLeader(n.iso);
            this.worldNews(n, '🪖', `Coup in ${n.name}`, `The army seized power in ${n.name}. ${l.title} ${l.name} now rules.`, big);
            if (this.peoples?.crises && worldRoll(seed, this.month, n.iso, 3) < 0.5) this.startCrisis(n.iso, 'collapse');
          } else if (k < 0.75) {
            this.log(`Protests in ${n.name} were crushed by the security forces.`, '');
            if (this.peoples?.crises) this.startCrisis(n.iso, 'crackdown');
          } else {
            n.autocracy = false;
            const l = d.newLeader(n.iso);
            if (iAmFree) { d.nudge(n.iso, 10); n.base0 = (n.base0 || 0) + 5; } else d.nudge(n.iso, -5);
            this.worldNews(n, '🗳️', `${n.name} becomes a democracy`, `After mass protests, ${n.name} held its first free elections. ${l.title} ${l.name} won.`, true, true);
          }
        } else if (r < W.fall + W.die) {
          const l = d.newLeader(n.iso);
          this.log(`${n.name}'s ruler has died. ${l.title} ${l.name} takes over.`, '');
        }
      } else if (r < W.slide && n.gdp / Math.max(1, n.stats.population) < W.slideGdp) {
        n.autocracy = true;
        const l = d.newLeader(n.iso);
        if (iAmFree) d.nudge(n.iso, -8);
        this.worldNews(n, '⛓️', `${n.name} slides into dictatorship`, `${l.title} ${l.name} suspended parliament and the courts in ${n.name}, and arrested opposition leaders.`, big);
        if (this.peoples?.crises) this.startCrisis(n.iso, 'crackdown');
      }
    }
  },
  worldNews(n, icon, title, text, mark, good = false) {
    this.log(text, good ? 'good' : '');
    if (mark) markOther(this, { kind: 'world', icon, title, imp: 2, iso: n.iso, good, detail: text });
  },
};
