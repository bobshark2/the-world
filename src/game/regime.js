// Ruling a totalitarian or one-party state (regimes.js has the data, econConfig.js REGIME the tunables).
//
// No elections: the Central Committee's factions stand in for parties. You fall when the Committee purges
// you, the army moves against you (events.js coupPlot), or the streets rise. Public mood can't be polled, so
// the game shows only an estimate, which fear makes rosier than the truth.

import { rand } from './rng.js';
import { REGIME } from './econConfig.js';
import { regimeOf, REGIME_TYPES } from './regimes.js';
import { PARTY, PARTIES } from './policies.js';
import { makeNoise, createLegislator } from './legislature.js';
import { markOther } from './timeline.js';
import { PLANS } from './regimeEcon.js';
import { the } from './worldData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const POLICE_LEVELS = ['Disbanded', 'Small', 'Large', 'Everywhere'];
export const POLICE_BLURBS = ['No political police: ordinary police only.', 'A small political police watches known dissidents.', 'Informants in every workplace; plots are often found early.', 'One in fifty people informs. Nobody trusts anybody. Its faction grows fast on the Committee.'];
export const CENSOR_LEVELS = ['Open internet', 'Filtered', 'Great firewall', 'Sealed off'];
export const CENSOR_BLURBS = ['Foreign news and sites are open. Growth isn\u2019t held back.', 'Opposition sites and some foreign news are blocked.', 'Most foreign sites are blocked; state platforms replace them.', 'No internet for ordinary people, no foreign broadcasts. Growth suffers, and you hear less of the truth too.'];

export const RegimeMethods = {
  /** The regime you lead, or null in a country with real elections. */
  get regime() { return this.freed ? null : regimeOf(this.country.stats.iso3); },
  get regimeType() { return this.regime ? REGIME_TYPES[this.regime.type] : null; },
  /** "General Secretary", "President"... */
  get regimeTitle() { return this.regime?.title || 'Leader'; },

  initRegime() {
    this.unrest = 0; // 0–100: at 100 the streets rise
    this.unrestWarned = false;
    this.transition = null; // the way out: { stage 1 (open) | 2 (elections set) | 3 (done), since, electionAt, coupAt }
    this.freed = false; // a former dictatorship that held free elections
    this.initControl();
    this.initSuccession();
  },

  // ---------- The tools of control ----------

  /** Secret police and censorship (0–3), the cult (0–100), prisoners, and the elite's fear (terror, 0..1). */
  initControl() {
    const c = this.regime?.control;
    this.ctrl = c ? { police: c.police, censor: c.censor, cult: c.cult, prisoners: c.prisoners, terror: 0, lastPurge: -99, purged: 0, trials: 0, arrests: 0, grewAt: this.month, leakAt: -99 } : null;
    this.initRegimeEcon();
    this.applyControl();
  },
  /** What the regime's tools cost and do to the economy (read by the economy next month). */
  applyControl() {
    const e = this.economy;
    const c = this.ctrl;
    if (!c) { e.regimeCost = 0; e.regimeMood = 0; e.regimeDrag = 0; return; }
    const perHead = e.gdp / Math.max(1, e.population);
    const fx = this.regimeEconFx();
    e.regimeCost = (e.gdp * (REGIME.police.cost[c.police] + fx.cost)) / 100 + c.prisoners * REGIME.camps.perPrisoner * perHead;
    e.regimeMood = c.cult * REGIME.cult.mood + fx.mood;
    e.regimeDrag = c.censor * REGIME.censor.growth + fx.drag;
  },
  /** Free countries' governments react to what you do. */
  nudgeFree(v) {
    for (const n of Object.values(this.diplomacy.nations)) if (!n.territory && this.isFree(n.iso)) this.diplomacy.nudge(n.iso, v);
  },
  nudgeFactions(map) {
    for (const m of this.members) if (map[m.party]) m.relationship = clamp(m.relationship + map[m.party], -1, 1);
  },
  /** Unrest builds this much slower (0..1 multiplier) thanks to the secret police, censorship and the cult. */
  get controlDamp() {
    const c = this.ctrl;
    if (!c) return 1;
    return Math.max(0.15, 1 - REGIME.police.unrest * c.police - REGIME.censor.unrest * c.censor - REGIME.cult.unrest * c.cult);
  },

  /** Monthly: the cult fades, fear fades, the secret police grows, and the camps may be exposed. */
  stepControl() {
    const c = this.ctrl;
    const m = this.month;
    c.cult = Math.max(0, c.cult - REGIME.cult.decay);
    c.terror *= REGIME.terror.decay;
    // A big secret police grows its own faction: officers win promotion into the Committee.
    const every = c.police >= 3 ? REGIME.police.grow / 2 : REGIME.police.grow;
    if (c.police >= 2 && PARTY.security && m - c.grewAt >= every) {
      c.grewAt = m;
      const pool = this.members.filter((x) => x.party !== 'security' && x.party !== this.leaderParty);
      if (pool.length) {
        const old = pool[Math.floor(rand() * pool.length)];
        const fresh = createLegislator('security', this.nameGen, this.start, this.startBudget);
        fresh.relationship = this.factionLoyalty('security');
        this.members[this.members.indexOf(old)] = fresh;
        if (this.seats.security % 5 === 0) this.log(`The security faction now holds ${this.seats.security} seats on the Central Committee.`, '');
      }
    }
    // Survivors' stories get out.
    const C = REGIME.camps;
    if (c.prisoners > 1000 && m - c.leakAt >= 24 && rand() < C.leak * Math.sqrt(c.prisoners / 10000)) {
      c.leakAt = m;
      this.campLeak();
    }
    this.stepRegimeEcon();
    this.applyControl();
  },

  campLeak() {
    const c = this.ctrl;
    const C = REGIME.camps;
    this.prompts.push({
      type: 'event', id: 'campLeak', tone: 'bad', icon: '⛓️', title: 'The camps exposed',
      text: `Satellite photos and survivors' testimony about your prison camps, which hold about ${Math.round(c.prisoners).toLocaleString('en')} people, are all over the foreign press. Free countries are talking about sanctions.`,
      choices: [
        { label: 'Deny everything: they are re-education centres', run: () => { this.nudgeFree(-C.outrage * 2); this.economy.addScandal(2); return 'Your diplomats call it lies. Few abroad believe them, and relations with free countries cool.'; } },
        { label: 'Invite friendly journalists on a guided tour', run: () => { this.capital = Math.max(0, this.capital - 10); if (rand() < 0.5) { this.nudgeFree(-C.outrage * 0.5); return 'A carefully staged tour muddies the story.'; } this.nudgeFree(-C.outrage * 2.5); return 'One journalist slipped away from the tour. The story got bigger.'; } },
        { label: 'Quietly release some prisoners', run: () => { const n = Math.round(c.prisoners * 0.2); c.prisoners -= n; this.nudgeFree(C.outrage); this.nudgeFactions({ security: -0.05, hard: -0.04 }); this.applyControl(); return `About ${n.toLocaleString('en')} prisoners are sent home. Hardliners grumble; the story fades.`; } },
      ],
    });
  },

  /** Change the secret police or censorship level. */
  setControl(kind, level) {
    const c = this.ctrl;
    const K = REGIME[kind];
    if (!c || !K || level === c[kind] || level < 0 || level > 3 || this.capital < K.capital) return null;
    this.capital -= K.capital;
    const up = level > c[kind];
    c[kind] = level;
    if (kind === 'police') this.nudgeFactions(up ? { security: 0.1, reform: -0.05 } : { security: -0.15, reform: 0.05 });
    else { this.nudgeFactions(up ? { hard: 0.05, reform: -0.08, tech: -0.05 } : { hard: -0.06, reform: 0.08, tech: 0.05 }); if (!up) this.nudgeFree(2); }
    this.applyControl();
    const msg = kind === 'police'
      ? `${up ? 'More' : 'Less'} money and men for the secret police: it is now ${POLICE_LEVELS[level].toLowerCase()}.`
      : `Censorship set to: ${CENSOR_LEVELS[level].toLowerCase()}.`;
    this.log(msg, '');
    return msg;
  },

  /** Portraits, statues, songs and anniversaries: the people learn to love you. */
  buildCult() {
    const c = this.ctrl;
    const K = REGIME.cult;
    if (!c || this.capital < K.capital || c.cult >= 100) return null;
    this.capital -= K.capital;
    this.economy.debt += this.economy.gdp * K.cost;
    const gain = K.build * (1 - c.cult / 150);
    c.cult = Math.min(100, c.cult + gain);
    this.nudgeFactions({ reform: -K.irritate, tech: -K.irritate, hard: 0.02 });
    this.applyControl();
    const msg = `New portraits, statues and songs in your honour. Your personality cult is now ${Math.round(c.cult)} of 100.`;
    this.log(msg, '');
    return msg;
  },

  /** Round up the troublemakers: unrest falls at once, the camps fill, and the world notices. */
  massArrests() {
    const c = this.ctrl;
    const C = REGIME.camps;
    if (!c || this.capital < C.capital) return null;
    this.capital -= C.capital;
    const n = Math.round(this.economy.population * C.arrest);
    c.prisoners += n;
    c.arrests++;
    c.terror = Math.min(1, c.terror + C.terror);
    this.unrest = Math.max(0, this.unrest - C.unrestCut);
    const e = this.economy;
    e.groupBoost.low -= 2; e.groupBoost.middle -= 2;
    this.nudgeFree(-C.outrage);
    this.nudgeFactions({ security: 0.05, reform: -0.06 });
    this.applyControl();
    markOther(this, { kind: 'election', icon: '⛓️', title: `Mass arrests: about ${n.toLocaleString('en')} taken`, imp: 2 });
    const msg = `Night raids across the country: about ${n.toLocaleString('en')} people were taken to the camps. The streets go quiet.`;
    this.log(msg, 'bad');
    return msg;
  },

  /** Free most political prisoners. */
  amnesty() {
    const c = this.ctrl;
    const C = REGIME.camps;
    if (!c || this.capital < C.capital || c.prisoners < 10) return null;
    this.capital -= C.capital;
    const n = Math.round(c.prisoners * C.amnesty);
    c.prisoners -= n;
    c.terror *= 0.5;
    const e = this.economy;
    e.groupBoost.low += 3; e.groupBoost.middle += 3;
    this.nudgeFree(C.outrage * 1.5);
    this.nudgeFactions({ reform: 0.1, tech: 0.03, hard: -0.08, security: -0.08 });
    this.applyControl();
    markOther(this, { kind: 'election', icon: '🕊️', title: `Amnesty: ${n.toLocaleString('en')} prisoners freed`, imp: 2, good: true });
    const msg = `An amnesty freed about ${n.toLocaleString('en')} political prisoners. Families celebrate; hardliners and the secret police are uneasy.`;
    this.log(msg, 'good');
    return msg;
  },

  /** Whether a purge can be ordered, and who would carry it out. */
  purgeCheck(fid, scope) {
    const c = this.ctrl;
    const P = REGIME.purge2;
    const s = P[scope];
    if (!c || !s || !PARTY[fid]) return { ok: false, why: 'Not available.' };
    if (fid === this.leaderParty && scope !== 'member') return { ok: false, why: 'Your own faction: purge one member at a time.' };
    if (!this.members.some((m) => m.party === fid)) return { ok: false, why: 'No members left.' };
    if (this.month - c.lastPurge < P.gap) return { ok: false, why: `Your last purge was too recent (wait ${P.gap - (this.month - c.lastPurge)} months).` };
    if (this.capital < s.capital) return { ok: false, why: `Needs ⚡${s.capital}.` };
    const by = fid === 'security' || !PARTY.security ? 'army' : 'security';
    return { ok: true, by, obeys: this.factionLoyalty(by) >= P.obey };
  },
  /** Purge a Committee member, a faction's leaders, or a whole faction. Loyalists take their seats. */
  purge(fid, scope) {
    const chk = this.purgeCheck(fid, scope);
    if (!chk.ok) return null;
    const c = this.ctrl;
    const P = REGIME.purge2;
    const f = PARTY[fid];
    this.capital -= P[scope].capital;
    c.lastPurge = this.month;
    if (!chk.obeys) {
      this.nudgeFactions({ [fid]: -0.15, [chk.by]: -0.05 });
      const msg = `The ${chk.by === 'army' ? 'army' : 'secret police'} dragged its feet, and word of your plan reached ${the(f, 'name')}. They are gathering votes against you.`;
      if (!this.noConfidence) this.startPlot(PARTY[fid], 'They know you tried to purge them.');
      this.log(msg, 'bad');
      return msg;
    }
    const ms = this.members.filter((m) => m.party === fid).sort((a, b) => a.relationship - b.relationship);
    const n = scope === 'faction' ? ms.length - Math.ceil(ms.length / 3) : Math.min(P[scope].n, ms.length);
    const gone = ms.slice(0, Math.max(1, n));
    for (const old of gone) {
      const fresh = createLegislator(this.leaderParty, this.nameGen, this.start, this.startBudget);
      fresh.relationship = 0.4;
      this.members[this.members.indexOf(old)] = fresh;
    }
    const k = Math.sqrt(gone.length);
    // Smaller purges cow the others; wiping out a whole faction makes everyone wonder who is next.
    const others = scope === 'faction' ? -P.alarm : P.fearGain * k;
    this.nudgeFactions(Object.fromEntries(PARTIES.map((p) => [p.id, p.id === fid ? -P.resent : others])));
    c.terror = Math.min(1, c.terror + 0.04 * k);
    c.purged += gone.length;
    c.prisoners += gone.length * P.prisoners;
    if (scope === 'faction') c.lastPurge = this.month + P.factionGap - P.gap;
    let cost = '';
    if (fid === 'tech') { this.economy.growthShocks.push({ size: P.techGrowth * k, monthsLeft: P.months }); if (scope !== 'member') cost = ' Planners and engineers are gone: the economy will feel it.'; }
    if (fid === 'army' && scope !== 'member') {
      // Like 1937: the officer corps is gutted. Generals who survive are loyal, and worse at their jobs.
      for (const gen of Object.values(this.military.commands)) {
        if (!gen || rand() > (scope === 'faction' ? 0.8 : 0.4)) continue;
        for (const s of ['attack', 'defence', 'logistics', 'leadership']) gen[s] = Math.max(1, gen[s] - 2);
        gen.loyalty = Math.min(10, (gen.loyalty ?? 5) + 2);
      }
      cost = ' The officer corps is gutted: your generals are loyal now, and worse at their jobs.';
    }
    if (fid === 'security' && scope !== 'member' && c.police > 0) { c.police -= 1; cost = ' The secret police is in disarray and shrinks a level.'; }
    if (fid === 'reform' && scope !== 'member') this.nudgeFree(-3);
    // A rival in the purged faction falls with them.
    let rival = '';
    if (scope !== 'member') for (const r of this.home?.rivals || []) if (r.status === 'active' && r.party === fid) { r.status = 'purged'; r.fate = 'was purged'; r.replaceAt = this.month + 8; rival = ` ${r.name} was among them.`; }
    this.applyControl();
    const names = gone.slice(0, 3).map((m) => m.name).join(', ');
    const msg = gone.length === 1
      ? `${names} of ${the(f, 'name')} was arrested and stripped of their posts. A loyalist takes the seat.`
      : `${gone.length} members of ${the(f, 'name')} (${names}${gone.length > 3 ? ' and others' : ''}) were arrested. Your loyalists take their seats.${rival}${cost}`;
    markOther(this, { kind: 'election', icon: '🩸', title: gone.length === 1 ? `Purged ${names}` : `Purged ${gone.length} of ${the(f, 'name')}`, imp: gone.length >= 5 ? 3 : 2 });
    this.log(msg, '');
    return msg;
  },

  /** Put a Committee rival on trial. Success removes them; failure makes them a martyr. */
  showTrial(id) {
    const c = this.ctrl;
    const T = REGIME.trial;
    const r = this.home?.rivals.find((x) => x.id === id && x.status === 'active');
    if (!c || !r || this.capital < T.capital) return null;
    this.capital -= T.capital;
    c.trials++;
    if (rand() < this.trialChance) {
      r.status = 'jailed'; r.fate = 'was jailed after a show trial'; r.replaceAt = this.month + 8;
      c.cult = Math.min(100, c.cult + T.cult);
      c.terror = Math.min(1, c.terror + 0.05);
      c.prisoners += 1;
      this.nudgeFree(-T.outrage);
      this.nudgeFactions({ [r.party]: -0.05 });
      this.applyControl();
      markOther(this, { kind: 'election', icon: '⚖️', title: `${r.name} convicted at a show trial`, imp: 2 });
      const msg = `${r.name} confessed on television to plotting with foreign spies and was sentenced to 15 years.`;
      this.log(msg, '');
      return msg;
    }
    r.clout = Math.min(100, r.clout + 15);
    this.nudgeFactions({ [r.party]: -0.1 });
    this.economy.addScandal(3);
    const msg = `${r.name} refused to confess and denounced you from the dock. Foreign reporters got the story out, and ${r.name} is now a hero to many.`;
    this.log(msg, 'bad');
    return msg;
  },
  get trialChance() { return this.ctrl ? clamp(REGIME.trial.base + REGIME.trial.police * this.ctrl.police, 0.05, 0.95) : 0; },

  /** A faction moves against you: a plenum next month (or later, if the secret police finds out early). */
  startPlot(f, why = '') {
    const m = this.month;
    const early = this.ctrl && rand() < REGIME.police.detect * this.ctrl.police;
    this.noConfidence = { voteAt: m + (early ? 3 : 1), noise: makeNoise(this.members, 0.25), purge: true };
    const name = the(f, 'name');
    this.log(`${name[0].toUpperCase() + name.slice(1)} is gathering votes to remove you.`, 'bad');
    this.prompts.push({ type: 'info', urgent: true, title: 'A plot in the Central Committee', text: `${early ? 'Your secret police found out early: ' : ''}Members of ${name} are quietly gathering votes to strip you of your posts. ${why ? `${why} ` : ''}A plenum of the Central Committee meets ${early ? 'in three months' : 'next month'}; removing you takes ${this.ousterVotes} of 100 votes. Meet, promise, lean on or purge members to survive.` });
  },

  /** Average goodwill (−1..1) toward you of one faction, or of the whole Committee. */
  factionLoyalty(fid = null) {
    const ms = this.members.filter((m) => !fid || m.party === fid);
    return ms.length ? ms.reduce((a, m) => a + m.relationship, 0) / ms.length : 0;
  },
  get eliteLoyalty() { return this.factionLoyalty(null); },

  /** How afraid people are to speak (0..1): cameras, a state-run press and a big police force. */
  get fear() {
    const p = this.policy;
    const c = this.ctrl;
    const extra = c ? REGIME.police.fear * c.police + REGIME.censor.fear * c.censor + c.terror : 0;
    return clamp(((p.surveillance ?? 0) / 3 + (p.pressFreedom ?? 0) / 3 + Math.max(0, (p.policeSize ?? 2) - 2) / 2) / 3 * 0.5 + extra, 0, 1);
  },

  /** What your officials report about the public mood: a range, flattering where people are afraid. */
  get moodEstimate() {
    const E = REGIME.estimate;
    const c = this.ctrl;
    const spread = Math.max(E.min, E.spread - E.perLevel * (this.policy.surveillance ?? 0) + (c ? REGIME.censor.blind * c.censor - 2 * c.police : 0));
    const mid = clamp(this.approval + E.flattery * this.fear * (1 - (c ? REGIME.police.honest * c.police : 0)), 0, 100);
    return { mid, lo: Math.max(0, mid - spread), hi: Math.min(100, mid + spread), spread };
  },

  /** A Committee member's wish to keep you (> 0) in a purge vote. They care about their own standing first. */
  regimeStayScore(m, noise) {
    const P = REGIME.purge;
    let s = 0.9 * m.relationship + (this.approval - P.mood) / P.moodWeight;
    if (m.party === this.leaderParty) s += 0.8;
    if (m.bribedUntil >= this.month) s += 0.7;
    if (m.pressured && m.pressured.until >= this.month) s += m.pressured.bonus;
    if (m.betrayed) s -= 0.5;
    if (this.ctrl) s += REGIME.cult.stay * this.ctrl.cult + 0.5 * this.ctrl.terror; // fear and the cult keep hands down
    return s + (noise?.[m.id] ?? 0);
  },

  /** The faction least happy with you: it leads any move against you. */
  get unhappiestFaction() {
    return PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.factionLoyalty(a.id) - this.factionLoyalty(b.id))[0] || PARTIES[0];
  },

  /** Monthly: the streets, and plots in the Committee. Call where democracies check for no-confidence. */
  stepRegime() {
    const m = this.month;
    if (this.ctrl) this.stepControl();
    this.stepSuccession();
    if (this.over) return;
    this.stepTransition();
    if (this.over || this.freed) return;
    const p = this.policy;
    const U = REGIME.unrest;
    // Unrest builds while people are miserable; cameras and police slow it, they don't stop it.
    const thick = Math.max(0, (p.surveillance ?? 0) - 1) + Math.max(0, (p.policeSize ?? 2) - 2);
    if (this.approval < U.below) this.unrest = Math.min(100, (this.unrest || 0) + (U.below - this.approval) * U.rise * Math.max(0.2, 1 - U.fear * thick) * this.controlDamp);
    else this.unrest = Math.max(0, (this.unrest || 0) - U.fall);
    if (this.unrest >= U.warn && !this.unrestWarned) {
      this.unrestWarned = true;
      this.log('Protests are spreading: crowds defy the police in several cities.', 'bad');
      this.prompts.push({ type: 'info', urgent: true, title: 'Protests are spreading', text: 'Despite the cameras and the informants, crowds are gathering in several cities and chanting against the government. If nothing changes, the country may rise against you. Better lives (approval), or more police and surveillance, calm it.' });
    }
    if (this.unrest < U.warn - 20) this.unrestWarned = false;
    if (this.unrest >= 100) { this.uprising(); return; }

    // The Committee: a plenum to remove you, when its members have turned or the country is in revolt.
    const P = REGIME.purge;
    if (this.noConfidence && m >= this.noConfidence.voteAt) { this.resolveNoConfidence(); return; }
    if (this.noConfidence || m - this.lastNoConfidence < P.every) return;
    if (this.eliteLoyalty >= P.loyalty && this.approval >= P.mood) return;
    const scared = this.ctrl ? Math.min(REGIME.terror.plotCut, this.ctrl.terror + 0.1 * this.ctrl.police) : 0;
    if (rand() >= P.chance * (1 - scared)) return;
    this.startPlot(this.unhappiestFaction);
  },

  /** The country rises: crush it, give ground, or flee. */
  uprising() {
    const C = REGIME.crush;
    const p = this.policy;
    const lo = (fid) => (PARTY[fid] ? (this.factionLoyalty(fid) + 1) / 2 : 0.5);
    const chance = Math.min(C.max, C.base + C.security * lo('security') + C.army * lo('army') + C.arms * (p.policeArms ?? 2) + (PLANS[this.ctrl?.plan]?.crush || 0));
    const e = this.economy;
    this.unrest = 99; // until a choice is made
    this.prompts.push({
      type: 'event', id: 'uprising', tone: 'bad', icon: '🔥', title: 'Uprising',
      text: `Hundreds of thousands are in the streets of the capital, and party offices are burning in the provinces. Your security chiefs await orders. They think there is about a ${Math.round(chance * 100)}% chance that force would restore order, if the soldiers obey.`,
      choices: [
        { label: 'Order the army and police to clear the streets', run: () => {
          if (rand() < chance) {
            this.unrest = 25;
            e.addScandal(15);
            if (this.ctrl) { this.ctrl.cult = Math.max(0, this.ctrl.cult - REGIME.cult.crisis); this.ctrl.terror = Math.min(1, this.ctrl.terror + 0.2); }
            e.groupBoost.low -= 4; e.groupBoost.middle -= 3;
            for (const n of Object.values(this.diplomacy.nations)) if (!n.territory && this.isFree(n.iso)) this.diplomacy.nudge(n.iso, -8);
            markOther(this, { kind: 'election', icon: '🔥', title: 'Crushed an uprising', imp: 3 });
            this.log('The uprising was crushed. The world condemns the killings.', 'bad');
            return 'Tanks clear the squares. Hundreds are dead and thousands arrested. Order returns; the hatred does not go away, and free countries condemn you.';
          }
          this.over = true;
          markOther(this, { kind: 'election', icon: '🔥', title: 'Toppled by an uprising', imp: 3 });
          this.prompts.push({ type: 'gameover', reason: 'The soldiers would not fire on the crowds. Your government collapsed and you fled the capital.' });
          return 'Units refuse their orders and join the crowds.';
        } },
        { label: 'Give ground: loosen the press and the cameras, promise reforms', run: () => {
          this.unrest = Math.max(0, this.unrest - 45);
          this.capital = Math.max(0, this.capital - 20);
          const ch = {};
          if ((p.pressFreedom ?? 0) > 0) ch.pressFreedom = p.pressFreedom - 1;
          if ((p.surveillance ?? 0) > 0) ch.surveillance = p.surveillance - 1;
          if (Object.keys(ch).length) { e.setPolicy(ch); if (this.lawSnapshot) Object.assign(this.lawSnapshot, ch); }
          e.groupBoost.low += 3; e.groupBoost.middle += 3;
          for (const mem of this.members) {
            if (['hard', 'security'].includes(mem.party)) mem.relationship = Math.max(-1, mem.relationship - 0.15);
            if (mem.party === 'reform') mem.relationship = Math.min(1, mem.relationship + 0.1);
          }
          markOther(this, { kind: 'election', icon: '🕊️', title: 'Gave ground to an uprising', imp: 3 });
          return 'The crowds thin as you promise change. Hardliners and the secret police call it weakness.';
        } },
        { label: 'Open round-table talks with the opposition: free elections in six months', run: () => this.roundTable() },
        { label: 'Flee abroad', run: () => {
          this.over = true;
          this.prompts.push({ type: 'gameover', reason: 'You fled abroad with what you could carry as the crowds stormed the palace.' });
          return 'Your plane takes off as the crowds reach the gates.';
        } },
      ],
    });
  },
};
