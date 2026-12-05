// Ruling a totalitarian or one-party state (regimes.js has the data, econConfig.js REGIME the tunables).
//
// No elections: the Central Committee's factions stand in for parties. You fall when the Committee purges
// you, the army moves against you (events.js coupPlot), or the streets rise. Public mood can't be polled, so
// the game shows only an estimate, which fear makes rosier than the truth.

import { rand } from './rng.js';
import { REGIME } from './econConfig.js';
import { regimeOf, REGIME_TYPES } from './regimes.js';
import { PARTY, PARTIES } from './policies.js';
import { makeNoise } from './legislature.js';
import { markOther } from './timeline.js';
import { NO_ELECTIONS } from './intel.js';
import { the } from './worldData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const RegimeMethods = {
  /** The regime you lead, or null in a country with real elections. */
  get regime() { return regimeOf(this.country.stats.iso3); },
  get regimeType() { return this.regime ? REGIME_TYPES[this.regime.type] : null; },
  /** "General Secretary", "President"... */
  get regimeTitle() { return this.regime?.title || 'Leader'; },

  initRegime() {
    this.unrest = 0; // 0–100: at 100 the streets rise
    this.unrestWarned = false;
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
    return clamp(((p.surveillance ?? 0) / 3 + (p.pressFreedom ?? 0) / 3 + Math.max(0, (p.policeSize ?? 2) - 2) / 2) / 3, 0, 1);
  },

  /** What your officials report about the public mood: a range, flattering where people are afraid. */
  get moodEstimate() {
    const E = REGIME.estimate;
    const spread = Math.max(E.min, E.spread - E.perLevel * (this.policy.surveillance ?? 0));
    const mid = clamp(this.approval + E.flattery * this.fear, 0, 100);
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
    return s + (noise?.[m.id] ?? 0);
  },

  /** The faction least happy with you: it leads any move against you. */
  get unhappiestFaction() {
    return PARTIES.filter((p) => p.id !== this.leaderParty).sort((a, b) => this.factionLoyalty(a.id) - this.factionLoyalty(b.id))[0] || PARTIES[0];
  },

  /** Monthly: the streets, and plots in the Committee. Call where democracies check for no-confidence. */
  stepRegime() {
    const m = this.month;
    const p = this.policy;
    const U = REGIME.unrest;
    // Unrest builds while people are miserable; cameras and police slow it, they don't stop it.
    const thick = Math.max(0, (p.surveillance ?? 0) - 1) + Math.max(0, (p.policeSize ?? 2) - 2);
    if (this.approval < U.below) this.unrest = Math.min(100, (this.unrest || 0) + (U.below - this.approval) * U.rise * Math.max(0.2, 1 - U.fear * thick));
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
    if (rand() >= P.chance) return;
    this.noConfidence = { voteAt: m + 1, noise: makeNoise(this.members, 0.25), purge: true };
    const f = this.unhappiestFaction;
    this.log(`${the(f, 'name')[0].toUpperCase() + the(f, 'name').slice(1)} is gathering votes to remove you. The Central Committee meets next month.`, 'bad');
    this.prompts.push({ type: 'info', urgent: true, title: 'A plot in the Central Committee', text: `Members of ${the(f, 'name')} are quietly gathering votes to strip you of your posts. A plenum of the Central Committee meets next month; removing you takes ${this.ousterVotes} of 100 votes. Meet, promise or lean on members to survive.` });
  },

  /** The country rises: crush it, give ground, or flee. */
  uprising() {
    const C = REGIME.crush;
    const p = this.policy;
    const lo = (fid) => (PARTY[fid] ? (this.factionLoyalty(fid) + 1) / 2 : 0.5);
    const chance = Math.min(C.max, C.base + C.security * lo('security') + C.army * lo('army') + C.arms * (p.policeArms ?? 2));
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
            e.groupBoost.low -= 4; e.groupBoost.middle -= 3;
            for (const n of Object.values(this.diplomacy.nations)) if (!n.territory && !NO_ELECTIONS.includes(n.iso)) this.diplomacy.nudge(n.iso, -8);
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
        { label: 'Flee abroad', run: () => {
          this.over = true;
          this.prompts.push({ type: 'gameover', reason: 'You fled abroad with what you could carry as the crowds stormed the palace.' });
          return 'Your plane takes off as the crowds reach the gates.';
        } },
      ],
    });
  },
};
