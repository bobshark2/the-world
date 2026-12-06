// Kin and claims (Peoples, phase 4): your people living in other countries, the land you might claim
// because they live there, other countries' claims on your land because their kin live in it, and
// population exchanges in peace deals.
//
// Your kin abroad are minorities in the peoples data whose homeland is your country (Russians in the
// Baltics, Hungarians in Romania...). Their host treats them well or badly; you can speak up for them, fund
// their community, hand out passports, or claim the land they live on. A claim makes a war for that land
// easier to sell at home and less outrageous abroad, and their host hates it. Nationalists press you when
// they're mistreated and you do nothing.
//
// The other way round: a minority in your country whose kin state is next door builds that state's claim
// on your land, faster the worse you treat them and the worse relations are. A declared claim sours
// relations, brings passports for your minority, and makes that country readier to go to war for exactly
// that region. Treat them well and sign a border treaty to end it.
// Tunables: econConfig.js POP.kin.
import { rand } from './rng.js';
import { POP } from './econConfig.js';
import { PEOPLES, NO_HOMELAND } from './peoplesData.js';
import { partyBase } from './policies.js';
import { markOther } from './timeline.js';
import { sideName } from './regions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Claims that already stand in 2026 (claimant>holder), whatever the numbers say. */
const CLAIMS_2026 = new Set(['RUS>UKR', 'RUS>MDA', 'RUS>GEO', 'PAK>IND']);
export const KIN_STATUSES = ['protected', 'equal', 'tolerated', 'discriminated', 'persecuted'];
const STATUS_GRIEV = { protected: 20, equal: 25, tolerated: 40, discriminated: 60, persecuted: 80 };
export const KIN_STATUS_LABEL = { protected: 'protected', equal: 'equal citizens', tolerated: 'tolerated', discriminated: 'discriminated against', persecuted: 'persecuted' };

/** What you can do for your people abroad. */
export const KIN_ACTIONS = {
  speak: { label: 'Speak up for them', capital: 5, blurb: 'Raise their treatment with their government, in public. It may listen; it will resent being lectured.' },
  fund: { label: 'Fund their community', capital: 8, blurb: 'Schools, newspapers and cultural centres in your language for two years. They feel less alone; their government sees a fifth column.' },
  passports: { label: 'Hand out passports', capital: 12, blurb: 'Offer them your citizenship. They become your citizens abroad, and you gain a reason to "protect" them. Their government is furious and the world worried.' },
  claim: { label: 'Claim the land', capital: 15, blurb: 'Declare that the land they live on is rightfully yours. Nationalists cheer; a war for it becomes easier to win at home and less outrageous abroad. Their country becomes your enemy and arms itself.' },
  renounce: { label: 'Renounce the claim', capital: 5, blurb: 'Accept the border as it is. Their country is relieved; nationalists call it betrayal.' },
};
/** Your answers to a claim on your land. */
export const CLAIM_ANSWERS = {
  reject: { label: 'Reject it firmly', capital: 5, blurb: 'Say the border is not up for discussion. Nationalists approve; relations sour further.' },
  treaty: { label: 'Sign a border treaty', capital: 15, blurb: 'Both sides recognise the border for good. Needs decent relations and the minority treated as equals or better. Ends the claim.' },
};

export const KinMethods = {
  /** Your kin abroad and the claims on your land, from the peoples data. */
  initKin() {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const abroad = [];
    for (const [iso, c] of Object.entries(PEOPLES)) {
      if (iso === me || !d.nations[iso]) continue;
      for (const x of c.g) {
        if (x.h !== me || x.k === 'imm' || x.s < 0.3) continue;
        abroad.push({ iso, name: x.n, share: x.s / 100, dir: x.d || null, status: x.st || 'tolerated', status0: x.st || 'tolerated', griev: x.g ?? 30, passports: false, fundedUntil: -1, claim: false, lastAct: -99 });
      }
    }
    this.kin = { abroad, claims: [] };
    for (const g of this.peoples?.groups || []) this.addClaimFor(g, true);
  },
  /** A minority of yours whose kin state could claim the land it lives on. */
  addClaimFor(g, start = false) {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    if (!this.kin || g.kind === 'imm' || !g.home || g.home === me || !g.dir || NO_HOMELAND.has(g.name)) return;
    const n = d.nations[g.home];
    if (!n || n.territory || this.kin.claims.some((c) => c.group === g.id)) return;
    const c = { iso: n.iso, group: g.id, dir: g.dir, heat: 0, declared: false, treaty: false };
    c.heat = this.claimTarget(c, g, n);
    // Claims already live in 2026 stand from the start, without an announcement.
    if (start && (c.heat >= POP.kin.declare || CLAIMS_2026.has(`${n.iso}>${me}`))) { c.declared = true; c.heat = Math.max(c.heat, POP.kin.declare); c.standing = CLAIMS_2026.has(`${n.iso}>${me}`); }
    this.kin.claims.push(c);
  },
  claimTarget(c, g, n) {
    const K = POP.kin;
    const st = { discriminated: 15, persecuted: 30, protected: -10 }[g.status] || 0;
    return clamp(g.griev - 30 + st - n.relation * K.relWeight + (n.autocracy ? K.autocracy : 0) + (c.rejected ? 5 : 0), 0, 100);
  },
  kinAbroad(i) { return this.kin?.abroad[i]; },
  /** Has a country declared a claim on your land? */
  claimBy(iso) { return this.kin?.claims.find((c) => c.iso === iso && c.declared && !c.treaty); },
  /** Do you claim land in this country? */
  myClaimOn(iso) { return this.kin?.abroad.find((a) => a.iso === iso && a.claim); },

  // ---------- Monthly ----------
  stepKin() {
    if (!this.kin) return;
    const d = this.diplomacy;
    const K = POP.kin;
    for (const [i, a] of this.kin.abroad.entries()) {
      const n = d.nations[a.iso];
      if (!n || n.removed || a.share < 0.001) continue;
      const target = STATUS_GRIEV[a.status] + (a.passports ? 10 : 0) - (this.month < a.fundedUntil ? 6 : 0) + (a.claim ? 5 : 0);
      a.griev += (target - a.griev) * 0.05;
      if (a.griev > 60) n.unrest = Math.min(100, (n.unrest || 0) + 0.05);
      // Their government's treatment changes slowly with how it feels about you.
      if (this.month % 12 === 6) {
        const k = KIN_STATUSES.indexOf(a.status);
        const hostile = n.relation < -40 || a.passports || a.claim;
        const worst = n.autocracy ? 4 : 3;
        if (hostile && k < worst && rand() < K.worsen * (a.claim ? 2 : 1)) {
          a.status = KIN_STATUSES[k + 1];
          this.eventState.followUps.push({ id: 'kinMistreated', at: this.month, data: { i } });
        } else if (n.relation > 40 && !a.claim && k > KIN_STATUSES.indexOf(a.status0) && rand() < K.improve) {
          a.status = KIN_STATUSES[k - 1];
          this.log(`${n.name} has eased its treatment of the ${a.name}: they are now ${KIN_STATUS_LABEL[a.status]}.`, 'good');
        }
      }
      // Nationalists don't forgive leaving your people to their fate.
      if ((a.status === 'discriminated' || a.status === 'persecuted') && !a.claim && this.month - a.lastAct > 12) {
        for (const m of this.members || []) if (partyBase(m.party) === 'national') m.relationship = clamp(m.relationship - K.pressure * a.share * 10, -1, 1);
      }
    }
    // Claims on your land.
    for (const c of this.kin.claims) {
      const n = d.nations[c.iso];
      const g = this.peopleGroup(c.group);
      if (!n || n.removed || c.treaty || !g || g.share < 0.002) continue;
      c.heat += ((c.standing ? Math.max(K.declare, this.claimTarget(c, g, n)) : this.claimTarget(c, g, n)) - c.heat) * K.speed; // a standing 2026 claim only ends with a treaty
      if (!c.declared && c.heat >= K.declare) {
        c.declared = true;
        c.since = this.month;
        d.nudge(n.iso, -10);
        g.griev = Math.min(100, g.griev + 5);
        this.eventState.followUps.push({ id: 'kinClaim', at: this.month, data: { iso: n.iso } });
      } else if (c.declared && c.heat < K.drop) {
        c.declared = false;
        this.log(`${n.name} has quietly dropped its claim to ${sideName(this.country.stats.iso3, this.country.name, c.dir)}.`, 'good');
      }
      if (c.declared) {
        d.nudge(n.iso, -K.sour);
        g.integ = Math.max(0, g.integ - 0.05); // passports and broadcasts from across the border
      }
    }
  },

  // ---------- Your kin abroad: what you can do ----------
  kinCheck(i, act) {
    const a = this.kinAbroad(i);
    const A = KIN_ACTIONS[act];
    const n = a && this.diplomacy.nations[a.iso];
    if (!a || !A || !n || n.removed) return { ok: false, why: '' };
    if (act === 'passports' && a.passports) return { ok: false, why: 'Many already hold your passport.' };
    if (act === 'fund' && this.month < a.fundedUntil) return { ok: false, why: 'You already fund them.' };
    if (act === 'claim' && a.claim) return { ok: false, why: 'You already claim it.' };
    if (act === 'claim' && (!a.dir || a.share < POP.kin.claimShare)) return { ok: false, why: 'Too few of them, or too scattered, to claim land for.' };
    if (act === 'renounce' && !a.claim) return { ok: false, why: '' };
    if (act === 'speak' && a.status === 'protected') return { ok: false, why: 'They are already protected.' };
    if (this.capital < A.capital) return { ok: false, why: `Needs ⚡${A.capital}.` };
    return { ok: true };
  },
  kinAction(i, act) {
    const chk = this.kinCheck(i, act);
    if (!chk.ok) return chk.why;
    const a = this.kinAbroad(i);
    const d = this.diplomacy;
    const n = d.nations[a.iso];
    const e = this.economy;
    this.capital -= KIN_ACTIONS[act].capital;
    a.lastAct = this.month;
    const rel = (lean) => { for (const m of this.members || []) { const dv = lean[partyBase(m.party)]; if (dv) m.relationship = clamp(m.relationship + dv, -1, 1); } };
    const free = (v) => { for (const x of Object.values(d.nations)) if (!x.autocracy && !x.territory && x !== n) d.nudge(x.iso, v); };
    let msg = '';
    if (act === 'speak') {
      d.nudge(n.iso, -5);
      rel({ national: 0.02 });
      const k = KIN_STATUSES.indexOf(a.status);
      const odds = clamp(0.25 + (n.autocracy ? -0.15 : 0.1) + n.relation / 200 - (a.claim ? 0.2 : 0), 0.03, 0.7);
      if (rand() < odds && k > 0) { a.status = KIN_STATUSES[k - 1]; msg = `${n.name} agreed to treat the ${a.name} better: they are now ${KIN_STATUS_LABEL[a.status]}.`; } else msg = `${n.name} told you to mind your own business. The ${a.name} noticed that you tried.`;
      a.griev = Math.max(0, a.griev - 3);
    } else if (act === 'fund') {
      a.fundedUntil = this.month + 24;
      e.debt += e.gdp * POP.kin.fundCost;
      d.nudge(n.iso, -3);
      a.griev = Math.max(0, a.griev - 5);
      rel({ national: 0.02 });
      msg = `You are funding schools, newspapers and cultural centres for the ${a.name} in ${n.name}.`;
    } else if (act === 'passports') {
      a.passports = true;
      d.nudge(n.iso, -20);
      free(-1);
      n.unrest = Math.min(100, (n.unrest || 0) + 5);
      rel({ national: 0.04, liberty: -0.02 });
      msg = `Your consulates in ${n.name} are handing out passports to the ${a.name}. ${n.name} calls it the first step to an invasion.`;
    } else if (act === 'claim') {
      a.claim = true;
      a.claimSince = this.month;
      d.nudge(n.iso, -25);
      n.base0 -= 15;
      d.refreshBases();
      if (n.forces) n.forces.power *= 1.05;
      free(-2);
      rel({ national: 0.06, green: -0.03, liberty: -0.03 });
      const where = sideName(n.iso, n.name, a.dir);
      msg = `You declared that ${where}, home to the ${a.name}, is rightfully yours. ${n.name} is arming; the world is alarmed.`;
      markOther(this, { kind: 'people', icon: '📜', title: `You claim ${where}`, imp: 2, iso: n.iso });
    } else if (act === 'renounce') {
      a.claim = false;
      d.nudge(n.iso, 15);
      n.base0 += 10;
      d.refreshBases();
      rel({ national: -0.06, centre: 0.02 });
      msg = `You recognised ${n.name}'s borders. Nationalists call it a betrayal of the ${a.name}.`;
    }
    this.log(msg, act === 'renounce' ? '' : act === 'claim' || act === 'passports' ? 'bad' : '');
    return msg;
  },

  // ---------- Claims on your land: your answer ----------
  claimAnswerCheck(iso, act) {
    const c = this.claimBy(iso);
    const A = CLAIM_ANSWERS[act];
    const n = this.diplomacy.nations[iso];
    if (!c || !A || !n) return { ok: false, why: '' };
    if (act === 'treaty') {
      const g = this.peopleGroup(c.group);
      if (n.relation < POP.kin.treatyRel) return { ok: false, why: `Relations with ${n.name} must be ${POP.kin.treatyRel} or better.` };
      if (!g || !['equal', 'protected'].includes(g.status)) return { ok: false, why: `They want the ${g?.name ?? 'minority'} treated as equals first (People tab).` };
    }
    if (act === 'reject' && c.rejected && this.month - c.rejected < 12) return { ok: false, why: 'You rejected it recently.' };
    if (this.capital < A.capital) return { ok: false, why: `Needs ⚡${A.capital}.` };
    return { ok: true };
  },
  answerClaim(iso, act) {
    const chk = this.claimAnswerCheck(iso, act);
    if (!chk.ok) return chk.why;
    const c = this.claimBy(iso);
    const d = this.diplomacy;
    const n = d.nations[iso];
    this.capital -= CLAIM_ANSWERS[act].capital;
    let msg;
    if (act === 'reject') {
      c.rejected = this.month;
      d.nudge(iso, -5);
      for (const m of this.members || []) if (partyBase(m.party) === 'national') m.relationship = clamp(m.relationship + 0.03, -1, 1);
      msg = `You told ${n.name} the border is not for discussion. Nationalists applaud.`;
    } else {
      c.treaty = true;
      c.declared = false;
      d.nudge(iso, 12);
      n.base0 += 10;
      d.refreshBases();
      for (const m of this.members || []) if (partyBase(m.party) === 'national') m.relationship = clamp(m.relationship - 0.04, -1, 1);
      msg = `You and ${n.name} signed a treaty recognising the border. Its claim is gone for good.`;
      markOther(this, { kind: 'people', icon: '🤝', title: `Border treaty with ${n.name}`, imp: 2, iso, good: true });
    }
    this.log(msg, act === 'treaty' ? 'good' : '');
    return msg;
  },

  // ---------- War ----------
  /** The region a country fights for when it claims your land. */
  claimRegion(iso) {
    const c = this.claimBy(iso);
    if (!c) return null;
    const g = this.peopleGroup(c.group);
    const f = clamp((g?.share || 0.03) * 1.3 + 0.02, 0.04, 0.3);
    return { dir: c.dir, name: sideName(this.country.stats.iso3, this.country.name, c.dir), size: 'province', f, difficulty: 1, claim: true };
  },
  /** A country took the land it claimed: its kin there now live under it. */
  claimTaken(iso) {
    const c = this.claimBy(iso);
    if (!c) return;
    const g = this.peopleGroup(c.group);
    if (g) g.share *= 0.2;
    c.declared = false;
    c.won = true;
  },
  /** You took land you claimed: your kin there are yours now. */
  myClaimTaken(iso, dir) {
    const a = this.myClaimOn(iso);
    if (!a || (dir && a.dir && dir !== a.dir)) return;
    a.claim = false;
    a.share *= 0.25;
    a.won = true;
  },

  // ---------- Population exchange ----------
  /**
   * After taking land in a peace deal: its people (apart from your own kin) move to their country, and
   * your kin in that country move to you. Agreed, so less outrage than expulsion; but no one forgets.
   */
  populationExchange(o, nation) {
    const e = this.economy;
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    let moved = 0;
    for (const g of this.occGroups(o)) {
      if (g.home === me) continue;
      const n = g.share * e.population;
      moved += n;
      g.share = 0;
    }
    const frac = o.pop > 0 ? moved / o.pop : 0;
    e.population -= moved;
    o.pop = Math.max(0, o.pop - moved);
    o.gdp = (o.gdp || 0) * (1 - 0.5 * frac);
    nation.stats.population += moved;
    // Your kin there come the other way.
    let came = 0;
    for (const a of this.kin?.abroad || []) {
      if (a.iso !== nation.iso) continue;
      const n = a.share * nation.stats.population * POP.kin.exchangeShare;
      came += n;
      a.share *= 1 - POP.kin.exchangeShare;
    }
    if (came > 0) {
      nation.stats.population = Math.max(1, nation.stats.population - came);
      e.absorb(came, (came * e.gdp) / Math.max(1, e.population) * 0.5, 0.35);
    }
    o.exchanged = moved;
    o.unrest = Math.min(o.unrest, 0.15);
    d.nudge(nation.iso, -10);
    nation.base0 -= 10;
    d.refreshBases();
    for (const x of Object.values(d.nations)) if (!x.autocracy && !x.territory && x !== nation) d.nudge(x.iso, -POP.kin.exchangeWorld);
    markOther(this, { kind: 'people', icon: '🚚', title: `Population exchange with ${nation.name}`, imp: 3, iso: nation.iso });
    return { moved, came };
  },
};
