// Defence for small countries: ways to be stronger than your size.
//
// - A great power's base: it pays rent, would-be attackers count its forces almost fully, and it will
//   nearly always fight for you. Nationalists resent foreign boots on your soil.
// - Arms industry (warfare.js has the levels): build it under licence with a friendly seller (cheaper, and
//   possible for poorer countries), surge production in wartime, and win friends among your customers.
// - Reserves and total defence: cheap in peacetime; when attacked, reservists are called up within months
//   and the army swells, at the cost of workers. Attackers count them.
// - Stay-behind resistance: secret cells and arms caches. If your land is occupied, the resistance is strong
//   from day one, and attackers know it.
// - A foreign legion: immigrants serve for citizenship. More troops without conscription; immigrants
//   integrate faster; nationalists object.
// - Peacekeeping: UN missions abroad bring combat experience (better troops), UN pay and friends, with
//   some risk of casualties.
// Tunables: econConfig.js DEFENCE.
import { rand } from './rng.js';
import { DEFENCE } from './econConfig.js';
import { SELLERS } from './military.js';
import { partyBase } from './policies.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

export const DefenceMethods = {
  initDefence() {
    const mil = this.military;
    mil.reserves ??= 0; mil.reserveBuild ??= null;
    mil.stayBehind ??= 0; mil.stayBuild ??= null;
    mil.legion ??= false; mil.legionTroops ??= 0;
    mil.missions ??= []; mil.deployed ??= 0; mil.experience ??= 0;
  },
  nationalists(dv) { for (const m of this.members || []) if (partyBase(m.party) === 'national') m.relationship = clamp(m.relationship + dv, -1, 1); },

  // ---------- Great-power bases ----------
  /** Yearly rent a protector pays for its base. */
  baseRent(iso) {
    const n = this.diplomacy.nations[iso];
    const B = DEFENCE.base;
    return n ? Math.min(B.rent * this.economy.gdp, B.rentHost * n.stats.gdp) : 0;
  },
  /** What would-be attackers fear: your forces, your reserves, and the troops based with you. */
  deterrence() {
    const mil = this.military;
    const e = this.economy;
    const R = DEFENCE.reserves;
    return mil.power(e) * mil.doc.def * (1 + R.deter * this.reserveSize()) + this.protectorPower() * DEFENCE.base.deter;
  },

  // ---------- Arms industry under licence ----------
  /** The friendliest arms seller that would build with you, if any. */
  licencePartner() {
    const d = this.diplomacy;
    const I = DEFENCE.industry;
    return Object.entries(SELLERS).map(([iso, s]) => ({ n: d.nations[iso], s })).filter(({ n, s }) => n && !n.sanctioned && !n.sanctionsUs && n.relation >= s.min + I.licenceRel)
      .sort((a, b) => b.n.relation - a.n.relation)[0]?.n || null;
  },

  // ---------- Reserves ----------
  /** Reservists as a share of the standing army, once fully built. */
  reserveSize() {
    const mil = this.military;
    const R = DEFENCE.reserves;
    return (R.levels[mil.reserves || 0]?.size || 0) * (mil.draft === 'none' ? R.volunteerOnly : 1);
  },
  reserveCheck(level) {
    const mil = this.military;
    const R = DEFENCE.reserves;
    if (!R.levels[level] || level === (mil.reserveBuild?.level ?? mil.reserves)) return { ok: false, why: '' };
    if (this.capital < R.capital) return { ok: false, why: `Needs ⚡${R.capital}.` };
    return { ok: true };
  },
  setReserves(level) {
    const chk = this.reserveCheck(level);
    if (!chk.ok) return chk.why;
    const mil = this.military;
    const R = DEFENCE.reserves;
    this.capital -= R.capital;
    const L = R.levels[level];
    if (level < mil.reserves) {
      mil.reserves = level;
      mil.reserveBuild = null;
      const msg = `You cut the reserves back to: ${L.label.toLowerCase()}.`;
      this.log(msg);
      return msg;
    }
    mil.reserveBuild = { level, at: this.month + R.build * (level - mil.reserves) / 1.5 };
    const msg = `You ordered the reserves built up to: ${L.label.toLowerCase()}. Ready ${this.monthLabel(mil.reserveBuild.at)}.`;
    this.log(msg);
    return msg;
  },
  /** Reservists called up in a war where you are attacked. */
  reservistsIn(w) {
    if (w.defender !== 'player') return 0;
    const mob = clamp((w.months || 0) / DEFENCE.reserves.mobilise, 0, 1);
    return this.military.troops * this.reserveSize() * mob;
  },

  // ---------- Stay-behind resistance ----------
  stayCheck(level) {
    const mil = this.military;
    const S = DEFENCE.stayBehind;
    if (!S.levels[level] || level === (mil.stayBuild?.level ?? mil.stayBehind)) return { ok: false, why: '' };
    if (this.capital < S.capital) return { ok: false, why: `Needs ⚡${S.capital}.` };
    return { ok: true };
  },
  setStayBehind(level) {
    const chk = this.stayCheck(level);
    if (!chk.ok) return chk.why;
    const mil = this.military;
    const S = DEFENCE.stayBehind;
    this.capital -= S.capital;
    if (level < mil.stayBehind) {
      mil.stayBehind = level;
      mil.stayBuild = null;
      const msg = level ? 'You scaled back the stay-behind networks.' : 'You stood down the stay-behind networks and emptied the caches.';
      this.log(msg);
      return msg;
    }
    mil.stayBuild = { level, at: this.month + S.build * (level - mil.stayBehind) };
    const msg = `Your intelligence service is setting up secret resistance cells and arms caches. Ready ${this.monthLabel(mil.stayBuild.at)}.`;
    this.log(msg);
    return msg;
  },
  /** How much harder you are to conquer and hold, for attackers weighing it up (1 = no networks). */
  occupationDeterrent() { return 1 + DEFENCE.stayBehind.deter * (this.military.stayBehind || 0); },

  // ---------- Foreign legion ----------
  legionTarget() {
    const e = this.economy;
    const L = DEFENCE.legion;
    return Math.min(L.size * e.population, L.fromImm * (this.immigrantShare || 0) * e.population, L.maxShare * this.military.troops);
  },
  legionCheck() {
    const mil = this.military;
    const L = DEFENCE.legion;
    if (mil.legion) return { ok: this.capital >= 5, why: this.capital >= 5 ? '' : 'Needs ⚡5.', disband: true };
    if ((this.immigrantShare || 0) < L.minImm) return { ok: false, why: 'Too few immigrants to recruit from.' };
    if (this.capital < L.capital) return { ok: false, why: `Needs ⚡${L.capital}.` };
    return { ok: true };
  },
  toggleLegion() {
    const chk = this.legionCheck();
    if (!chk.ok) return chk.why;
    const mil = this.military;
    if (mil.legion) {
      this.capital -= 5;
      mil.legion = false;
      const msg = 'You disbanded the foreign legion. Its soldiers keep the citizenship they earned.';
      this.log(msg);
      return msg;
    }
    this.capital -= DEFENCE.legion.capital;
    mil.legion = true;
    mil.legionSince = this.month;
    this.nationalists(-DEFENCE.legion.nationalist);
    const msg = `You founded a foreign legion: immigrants who serve earn citizenship. Up to ${fmt(this.legionTarget())} could join within two years. Nationalists call it an army of foreigners.`;
    this.log(msg);
    return msg;
  },

  // ---------- Peacekeeping ----------
  /** Where the UN wants troops: unstable countries, and those just out of a war. */
  missionOptions() {
    const d = this.diplomacy;
    const mil = this.military;
    const recent = new Set(this.wars.filter((w) => w.over && !w.playerSide && this.month - (w.end ?? -99) <= 24).flatMap((w) => [w.attacker, w.defender]));
    const at = new Set(this.activeWars.flatMap((w) => [w.attacker, w.defender]));
    const P = DEFENCE.peace;
    return Object.values(d.nations)
      .filter((n) => !n.territory && !n.puppet && !n.removed && !at.has(n.iso) && n.relation >= -20 && (P.hosts[n.iso] != null || recent.has(n.iso)) && !mil.missions.some((m) => m.iso === n.iso))
      .map((n) => ({ ...n, danger: recent.has(n.iso) ? Math.max(P.hosts[n.iso] || 0, P.warDanger) : P.hosts[n.iso] }))
      .sort((a, b) => b.danger - a.danger).slice(0, 8);
  },
  missionDanger(iso) {
    const P = DEFENCE.peace;
    const m = this.military.missions.find((x) => x.iso === iso);
    return m?.danger ?? P.hosts[iso] ?? P.warDanger;
  },
  missionSize(size) { return Math.max(DEFENCE.peace.minTroops, this.military.troops * DEFENCE.peace.sizes[size]); },
  missionCheck(iso, size) {
    const P = DEFENCE.peace;
    if (!P.sizes[size] || !this.missionOptions().some((n) => n.iso === iso)) return { ok: false, why: 'No mission there.' };
    if (this.activeWars.some((w) => w.playerSide)) return { ok: false, why: 'Not while you are at war.' };
    if (this.military.missions.length >= 2) return { ok: false, why: 'You already lead two missions.' };
    if (this.capital < P.capital) return { ok: false, why: `Needs ⚡${P.capital}.` };
    return { ok: true };
  },
  sendPeacekeepers(iso, size) {
    const chk = this.missionCheck(iso, size);
    if (!chk.ok) return chk.why;
    const mil = this.military;
    const P = DEFENCE.peace;
    const n = this.diplomacy.nations[iso];
    this.capital -= P.capital;
    const troops = this.missionSize(size);
    mil.missions.push({ iso, size, troops, until: this.month + P.months, killed: 0, danger: this.missionOptions().find((x) => x.iso === iso).danger });
    mil.deployed = mil.missions.reduce((a, m) => a + m.troops, 0);
    const msg = `${fmt(troops)} of your soldiers are going to ${n.name} as UN peacekeepers for two years.`;
    this.log(msg);
    return msg;
  },
  recallPeacekeepers(iso) {
    const mil = this.military;
    const m = mil.missions.find((x) => x.iso === iso);
    if (!m) return null;
    mil.missions = mil.missions.filter((x) => x !== m);
    mil.deployed = mil.missions.reduce((a, x) => a + x.troops, 0);
    const n = this.diplomacy.nations[iso];
    if (n) this.diplomacy.nudge(iso, -5);
    const msg = `You brought your peacekeepers home from ${n?.name ?? iso} early. The UN is not pleased.`;
    this.log(msg);
    return msg;
  },

  // ---------- Monthly ----------
  stepDefence() {
    const mil = this.military;
    const e = this.economy;
    const d = this.diplomacy;
    if (mil.reserves === undefined) this.initDefence();
    const perHead = e.gdp / Math.max(1, e.population);
    // Bases: rent in, nationalists grumble.
    for (const iso of mil.bases) {
      e.debt -= this.baseRent(iso) / 12;
      this.nationalists(-DEFENCE.base.nationalist);
    }
    // Arms industry: surge in wartime; customers become friends.
    if (mil.industry) {
      const I = DEFENCE.industry;
      if (this.activeWars.some((w) => w.playerSide)) mil.equipment += ((e.budget.defence / 100) * e.gdp * I.surge * mil.industry) / 12;
      const buyers = Object.values(d.nations).filter((n) => !n.territory && !SELLERS[n.iso] && n.relation > 20 && !n.sanctioned && !n.sanctionsUs && n.stats.gdp / Math.max(1, n.stats.population) < perHead)
        .sort((a, b) => b.relation - a.relation || (a.iso < b.iso ? -1 : 1)).slice(0, I.buyerCount);
      for (const n of buyers) d.nudge(n.iso, I.buyers * mil.industry);
    }
    // Reserves and stay-behind networks: build-ups finish; upkeep.
    const R = DEFENCE.reserves;
    const S = DEFENCE.stayBehind;
    if (mil.reserveBuild && this.month >= mil.reserveBuild.at) {
      mil.reserves = mil.reserveBuild.level;
      mil.reserveBuild = null;
      this.log(`Your reserves are ready: ${R.levels[mil.reserves].label.toLowerCase()}.`, 'good');
    }
    if (mil.stayBuild && this.month >= mil.stayBuild.at) {
      mil.stayBehind = mil.stayBuild.level;
      mil.stayBuild = null;
      this.log('The stay-behind resistance networks are in place.', 'good');
    }
    const rLevel = Math.max(mil.reserves, mil.reserveBuild?.level ?? 0);
    const sLevel = Math.max(mil.stayBehind, mil.stayBuild?.level ?? 0);
    e.debt += (R.levels[rLevel].cost + S.levels[sLevel].cost) * e.gdp / 12;
    // Called-up reservists leave their jobs.
    const called = this.activeWars.reduce((a, w) => Math.max(a, this.reservistsIn(w)), 0);
    mil.called = called;
    if (called > 0) e.conscripts = (e.conscripts || 0) + called;
    // Caches found: in a free country it makes the news.
    if (mil.stayBehind && this.month % 12 === 3 && rand() < S.scandal * mil.stayBehind) {
      if (!this.regime) e.addScandal(2);
      this.log('Hikers stumbled on a secret arms cache. The press is asking who else knows where they are.', 'bad');
    }
    // Foreign legion: fills up, costs pay, helps immigrants settle in.
    const L = DEFENCE.legion;
    const target = mil.legion ? this.legionTarget() : 0;
    mil.legionTroops += (target - mil.legionTroops) * (mil.legion ? 1 / L.build * 2 : 0.05);
    if (mil.legionTroops < 1) mil.legionTroops = 0;
    if (mil.legionTroops > 0) e.debt += (mil.legionTroops * perHead * L.pay) / 12;
    if (mil.legion) for (const g of this.peoples?.groups || []) if (g.kind === 'imm' && g.share > 0) g.integ = Math.min(95, g.integ + L.integ / 12);
    // Peacekeeping: experience, pay, friends; sometimes losses.
    const P = DEFENCE.peace;
    let exp = 0;
    for (const m of mil.missions) {
      const n = d.nations[m.iso];
      if (!n || this.month >= m.until || n.removed) {
        this.log(`Your peacekeepers came home from ${n?.name ?? m.iso}${m.killed ? `, ${m.killed} fewer than went` : ''}. The UN thanked them.`, 'good');
        if (n) d.nudge(m.iso, 5);
        m.done = true;
        continue;
      }
      exp += P.exp * (m.troops / Math.max(1, mil.troops)) / P.sizes.large;
      d.nudge(m.iso, P.rel);
      if (rand() < P.risk * this.missionDanger(m.iso)) {
        const dead = Math.max(1, Math.round(m.troops * (0.002 + rand() * 0.006)));
        m.killed += dead;
        exp += 0.01;
        this.log(`${dead} of your peacekeepers were killed in an ambush in ${n.name}.`, 'bad');
        this.prompts.push({ type: 'info', kind: 'war', title: `Peacekeepers killed in ${n.name}`, text: `${dead} of your soldiers serving with the UN in ${n.name} were killed when their patrol was ambushed. Some at home ask what they were doing there; the rest of the contingent is hardened by it.` });
      }
    }
    mil.missions = mil.missions.filter((m) => !m.done);
    mil.deployed = mil.missions.reduce((a, m) => a + m.troops, 0);
    mil.experience = clamp((mil.experience || 0) + exp - P.decay * (mil.experience || 0), 0, 1);
  },
  /** Experience from a war you won. */
  warExperience() {
    const mil = this.military;
    mil.experience = clamp((mil.experience || 0) + DEFENCE.peace.warWin, 0, 1);
  },
};
