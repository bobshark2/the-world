// Migration (Peoples, phase 2): where newcomers come from, people who come without papers, refugee
// crises next door, and your own people leaving.
//
// Routes: every country poorer than you that borders you (or is a short sea crossing away, or borders a
// neighbour) sends people. How many depends on the income gap, how big it is next to you, and what is
// pushing them out: unrest, war, dictatorship, a famine or a crackdown. Those who can't come legally come
// without papers. Undocumented people work off the books, pay no tax, get no help and can't integrate:
// they count heavily towards crime and native anxiety. Border enforcement, workplace checks and
// deportations cut their numbers, at a price. 2026 is the steady state: today's arrivals and departures
// balance, so only a change moves things.
//
// Refugee crises are real flows from a real place (a war, a famine, a coup or a crushed uprising next door):
// you choose to take them in, set a quota, close the border, or pay a third country to keep them.
// Emigration: the skilled leave poor, repressive or war-torn countries, which costs productivity; those
// abroad send money home. Tunables: econConfig.js POP.illegal, POP.refugee and POP.drain.
import { econPush } from './worldEcon.js';
import { POP } from './econConfig.js';
import { PEOPLES, defaultMajority } from './peoplesData.js';
import { markOther } from './timeline.js';
import { partyBase } from './policies.js';
import { worldRoll } from './regimeEnd.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
const perHeadOf = (st) => st.gdp / Math.max(1, st.population);
const MIG_CACHE = new WeakMap(); // game → this month's migrationMap()

export const CRISIS_WHY = {
  war: 'war', collapse: 'the collapse of its government', famine: 'famine', crackdown: 'a crackdown on protesters', disaster: 'a disaster',
};
export const CRISIS_CHOICE = {
  accept: 'Taking them in', quota: 'A quota', close: 'Border closed', pay: 'Paying a third country',
};

/** A country's culture (language family and religion), for groups from there. */
export function cultureOf(iso, stats) {
  const m = PEOPLES[iso]?.m;
  return m ? { c: m.c, r: m.r } : stats ? defaultMajority(stats) : { c: 'mixed', r: 'mixed' };
}

export const MigrationMethods = {
  /** Routes, today's undocumented, emigration: all set so that 2026 is the steady state. */
  initMigration() {
    const p = this.peoples;
    if (!p) return;
    p.undoc = []; // { iso, name, share, share0 }
    p.crises = [];
    p.crisisSeq = 0;
    p.deals = []; // { iso, until, cost }
    p.cuts = {}; // iso (or 'home') -> month a smuggling ring was broken until
    p.surges = []; // { iso, until, size }: migrants a hostile neighbour pushes at your border
    p.amnestyPull = 0;
    p.lastAmnesty = -999;
    p.seenWars = this.wars ? this.wars.map((w) => w.id) : null;
    p.shocks = {}; // iso -> { kind, until }: famine, coup, crackdown pushing people out
    p.deportStep = this.economy.policy.deportations ?? 1;
    this.migrationRoutes();
    // Today's undocumented, origin by origin: inflow over the rate at which people leave.
    const out = this.undocLeaveRate();
    for (const [iso, flow] of this.illegalFlows()) {
      const n = this.diplomacy.nations[iso];
      if (!n || flow <= 0) continue;
      const share = flow / out;
      if (share < 2e-5) continue;
      p.undoc.push({ iso, name: n.name, share, share0: share });
    }
    p.undoc.sort((a, b) => b.share - a.share);
    p.undoc0 = this.undocShare;
    // Emigration.
    const dr = this.drainRate();
    p.drain = { rate0: dr, rate: dr, lost: 0, abroad: this.diasporaStart(), abroad0: 0, remit: 0 };
    p.drain.abroad0 = p.drain.abroad;
    p.sources = this.arrivalSources();
    this.applyMigrationFx();
  },

  /** For saves from before migration: add it, and count today's undocumented in the 2026 baselines. */
  initMigrationLate() {
    const p = this.peoples;
    this.initMigration();
    const u = this.undocShare * 100;
    p.unint0 += u * POP.illegal.crime;
    p.aggr0 += u * Math.max(0, POP.illegal.griev - 30) / 70;
    this.applyPeopleFx();
  },
  get undocShare() { return (this.peoples?.undoc || []).reduce((a, u) => a + u.share, 0); },

  /** Countries people come from, and how: [{ iso, kind: 'land' | 'sea' | 'transit', via }]. */
  migrationRoutes() {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const routes = new Map();
    const mine = d.geo(me)?.n || [];
    for (const iso of mine) if (d.nations[iso]) routes.set(iso, { iso, kind: 'land', via: iso });
    for (const nb of mine) {
      for (const iso of d.geo(nb)?.n || []) {
        if (iso === me || routes.has(iso) || !d.nations[iso] || d.distanceBetween(me, iso) > POP.illegal.transitKm) continue;
        routes.set(iso, { iso, kind: 'transit', via: nb });
      }
    }
    for (const n of Object.values(d.nations)) {
      if (routes.has(n.iso) || n.territory) continue;
      if (d.distanceBetween(me, n.iso) < POP.illegal.seaKm) routes.set(n.iso, { iso: n.iso, kind: 'sea', via: null });
    }
    this.peoples.routes = [...routes.values()];
  },

  /** Free movement with a bloc partner: people come legally. */
  freeMovement(iso) { return this.diplomacy.blocs.some((b) => b.benefits?.movement && b.members.includes(iso)); },

  /** How hard home pushes people out (1 = normal). */
  pushFrom(iso) {
    const n = this.diplomacy.nations[iso];
    if (!n) return 1;
    const P = POP.illegal.push;
    let v = 1 + (n.unrest || 0) / P.unrest + (n.autocracy ? P.autocracy : 0);
    if ((this.wars || []).some((w) => !w.over && w.defender === iso)) v += P.war;
    const s = this.peoples.shocks?.[iso];
    if (s && this.month < s.until) v += P.crisis;
    v += econPush(n); // a slump or a financial crash at home (worldEcon.js)
    return v;
  },

  /** Illegal inflow a year by origin (shares of your population): Map(iso → flow). */
  illegalFlows() {
    const p = this.peoples;
    const e = this.economy;
    const d = this.diplomacy;
    const I = POP.illegal;
    const pol = e.policy;
    const mine = e.gdp / Math.max(1, e.population);
    const out = new Map();
    let gate = at(I.border, pol.borderEnforcement) * at(I.checks, pol.workplaceChecks) * (1 + (p.amnestyPull || 0));
    if (this.regime) gate *= I.regimePull;
    // Closing legal routes pushes some people to illegal ones.
    const st = e.start.policy;
    const legal0 = at(POP.arrive.low, st.immigration) + at(POP.arrive.refugee, st.refugees);
    const legal = at(POP.arrive.low, pol.immigration) + at(POP.arrive.refugee, pol.refugees);
    const divert = I.divert * Math.max(0, legal0 - legal);
    let total = 0;
    for (const rt of p.routes || []) {
      const n = d.nations[rt.iso];
      if (!n || n.territory || this.freeMovement(rt.iso)) continue;
      const gap = clamp(Math.log10(mine / Math.max(100, perHeadOf(n.stats))), 0, I.gapMax);
      if (gap <= 0) continue;
      const size = Math.min(I.sizeCap, n.stats.population / Math.max(1, e.population));
      const route = rt.kind === 'land' ? 1 : rt.kind === 'sea' ? I.sea : I.transit;
      let f = I.land * gap * size * route * this.pushFrom(rt.iso) * gate;
      // A neighbour paid to hold the border stops most of those crossing it; a broken smuggling ring, some.
      if (p.deals.some((x) => (x.iso === rt.iso || x.iso === rt.via) && this.month < x.until)) f *= 1 - POP.illegal.deal.cut;
      if (this.month < (p.cuts?.[rt.iso] ?? -1) || (rt.via && this.month < (p.cuts?.[rt.via] ?? -1))) f *= 0.6;
      if (f > 0) { out.set(rt.iso, f); total += f; }
    }
    if (this.month < (p.cuts?.home ?? -1)) for (const [k, v] of out) out.set(k, v * 0.75);
    // Many routes compete for the same jobs and smugglers: the total grows less than the sum.
    const soft = 1 / (1 + total / I.soft);
    for (const [k, v] of out) out.set(k, v * soft);
    // Diverted people come along the same routes, in proportion (fewer where there are few routes in).
    const reach = clamp(total * soft / I.divertReach, 0.2, 1);
    if (divert > 0 && total > 0) for (const [k, v] of out) out.set(k, v + divert * reach * v / total);
    // Migrants a hostile neighbour pushes at you.
    for (const s of p.surges || []) if (this.month < s.until) out.set(s.iso, (out.get(s.iso) || 0) + s.size);
    // Refugees turned away, who come anyway.
    for (const c of p.crises || []) {
      const leak = this.crisisFlow(c).leak;
      if (leak > 0) out.set(c.iso, (out.get(c.iso) || 0) + leak);
    }
    const sum = [...out.values()].reduce((a, v) => a + v, 0);
    if (sum > I.maxInflow) for (const [k, v] of out) out.set(k, v * I.maxInflow / sum);
    return out;
  },

  /** Yearly share of the undocumented who leave: go home, move on, get papers or are deported. */
  undocLeaveRate() {
    const pol = this.economy.policy;
    const I = POP.illegal;
    return I.leave + at(I.checksLeave, pol.workplaceChecks) + at(I.deport, pol.deportations) * (this.regime ? 1.3 : 1);
  },

  /** Where legal newcomers come from (for display): [{ iso, name, share }], top first. */
  arrivalSources() {
    const d = this.diplomacy;
    const e = this.economy;
    const mine = e.gdp / Math.max(1, e.population);
    const kin = new Set(this.peoples.groups.filter((g) => g.kind === 'imm' && g.home).map((g) => g.home));
    const list = [];
    for (const n of Object.values(d.nations)) {
      if (n.territory) continue;
      const theirs = perHeadOf(n.stats);
      const gap = clamp(Math.log10(mine / Math.max(100, theirs)), -0.5, 1.5);
      const w = Math.sqrt(n.stats.population / 1e6) * (0.6 + gap) * (n.neighbor ? 3 : 1) / (1 + (n.distance || 5000) / 3000)
        * (kin.has(n.iso) ? 3 : 1) * (this.freeMovement(n.iso) ? 2 : 1) * this.pushFrom(n.iso);
      if (w > 0) list.push({ iso: n.iso, name: n.name, w });
    }
    const t = list.reduce((a, x) => a + x.w, 0) || 1;
    return list.sort((a, b) => b.w - a.w).slice(0, 6).map((x) => ({ iso: x.iso, name: x.name, share: x.w / t }));
  },

  // ---------- Refugee crises ----------
  /** How close a country is, for refugees: 1 next door, less across the sea or beyond a neighbour, 0 too far. */
  refugeeReach(iso) {
    const rt = (this.peoples.routes || []).find((r) => r.iso === iso);
    return rt ? POP.refugee.near[rt.kind] : 0;
  },
  /** A crisis starts in a country near you. Returns it (or null if it's too far or already going on). */
  startCrisis(iso, why, { warId = null, quiet = false } = {}) {
    const p = this.peoples;
    const d = this.diplomacy;
    const n = d.nations[iso];
    const reach = this.refugeeReach(iso);
    if (!n || !reach || p.crises.some((c) => c.iso === iso && !c.over)) return null;
    const R = POP.refugee;
    const e = this.economy;
    const mine = e.gdp / Math.max(1, e.population);
    // Richer places draw more of those fleeing; a country no richer than theirs draws few.
    const draw = clamp(0.3 + 0.7 * Math.log10(Math.max(1, mine / Math.max(100, perHeadOf(n.stats)))), 0.15, 1.2) * (this.regime ? 0.5 : 1);
    const size = Math.min(R.cap, R.size[why] * Math.min(1, n.stats.population / Math.max(1, e.population)) * reach * draw);
    if (size < 0.0003) return null;
    const pol = e.policy;
    const c = {
      id: ++p.crisisSeq, iso, name: n.name, why, warId, start: this.month, size, over: false,
      until: R.months[why] ? this.month + R.months[why] : null, choice: null,
      fallback: (pol.refugees ?? 1) >= 2 ? 'accept' : (pol.refugees ?? 1) >= 1 ? 'quota' : 'close',
      third: null, group: null, taken: 0, turned: 0, vetted: false,
    };
    p.crises.push(c);
    p.shocks[iso] = { kind: why, until: this.month + Math.max(6, R.months[why] || 18) };
    markOther(this, { kind: 'world', icon: '🧳', title: `Refugee crisis: ${n.name}`, imp: 2, iso, detail: `People are fleeing ${CRISIS_WHY[why]} in ${n.name}.` });
    if (!quiet && size >= 0.0008) this.eventState.followUps.push({ id: 'refugeeCrisis', at: this.month, data: { id: c.id } });
    return c;
  },
  crisis(id) { return this.peoples?.crises?.find((c) => c.id === id); },
  /** A country that could hold refugees for you: borders the source, isn't you, poorer than you, not hostile. */
  thirdCountry(c) {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const mine = this.economy.gdp / Math.max(1, this.economy.population);
    const list = (d.geo(c.iso)?.n || []).map((iso) => d.nations[iso]).filter((n) => n && n.iso !== me && !n.territory && n.relation > -30 && perHeadOf(n.stats) < mine * 0.7);
    return list.sort((a, b) => b.relation - a.relation)[0] || null;
  },
  /** This month's flow from a crisis (yearly shares of your population): { legal, leak, intensity }. */
  crisisFlow(c) {
    if (!c || c.over) return { legal: 0, leak: 0, intensity: 0 };
    const R = POP.refugee;
    let intensity = 1;
    if (c.why === 'war') {
      const w = (this.wars || []).find((x) => x.id === c.warId);
      if (!w || w.over) intensity = clamp(1 - (this.month - (c.peaceAt ?? this.month)) / R.afterWar, 0, 1);
    } else {
      const span = R.months[c.why] || 12;
      intensity = clamp(1.2 - (this.month - c.start) / span, 0, 1);
    }
    const ch = c.choice || c.fallback;
    const take = R.take[ch] * (c.vetted ? 0.5 : 1);
    const leak = (R.leak[ch] || 0) * (1 - R.take[ch]);
    return { legal: c.size * intensity * take, leak: c.size * intensity * leak, intensity };
  },
  /** The group refugees from a crisis join (made on the first arrivals). */
  crisisGroup(c) {
    const p = this.peoples;
    let g = c.group != null ? this.peopleGroup(c.group) : null;
    if (g) return g;
    g = p.groups.find((x) => x.kind === 'imm' && x.home === c.iso && x.refugees) || p.groups.find((x) => x.kind === 'imm' && x.home === c.iso && x.share > 0);
    if (!g) {
      const n = this.diplomacy.nations[c.iso];
      const cult = cultureOf(c.iso, n?.stats);
      const theirs = n ? perHeadOf(n.stats) : 2000;
      g = this.addGroup({ name: `Refugees from ${c.name}`, kind: 'imm', c: cult.c, r: cult.r, home: c.iso, status: 'equal', share: 0, integ: 5, griev: 30,
        skill: clamp(0.08 + 0.25 * Math.log10(Math.max(1, theirs / 1000)) / 1.5, 0.05, 0.45), arrive: 0, refugees: true });
      g.cal = POP.refugee.cal;
      g.mrate = POP.refugee.mrate;
      g.f0 = Math.max(0.05, this.integFactor(g, this.integContext()));
      g.jf0 = 1.5;
      g.skillRate = 0.05;
    }
    c.group = g.id;
    return g;
  },
  /** Your choice for a crisis (from the event). */
  setCrisisChoice(id, choice) {
    const c = this.crisis(id);
    if (!c || !CRISIS_CHOICE[choice]) return;
    c.choice = choice;
    if (choice === 'pay') c.third = this.thirdCountry(c)?.iso ?? null;
  },

  // ---------- Emigration ----------
  /** Yearly share of the skilled who emigrate. */
  drainRate() {
    const D = POP.drain;
    const e = this.economy;
    const wealth = clamp(Math.log10(Math.max(1, e.gdp / Math.max(1, e.population)) / 1000) / 2, 0, 1);
    let r = D.base * (1 - wealth);
    if (this.regime) r += D.regime + D.terror * (this.ctrl?.terror || 0);
    if ((this.wars || []).some((w) => !w.over && w.defender === 'player')) r += D.war;
    for (const g of this.peoples.groups) r += g.share * (g.status === 'persecuted' ? D.persecuted : g.status === 'discriminated' ? D.discriminated : 0);
    r += D.unemployment * Math.max(0, e.unemployment - e.start.unemployment);
    return r;
  },
  /** People abroad at the start (share of the population): large for poor countries. */
  diasporaStart() {
    const e = this.economy;
    const wealth = clamp(Math.log10(Math.max(1, e.gdp / Math.max(1, e.population)) / 1000) / 2, 0, 1);
    return 0.01 + 0.08 * (1 - wealth);
  },

  // ---------- Monthly ----------
  stepMigration() {
    const p = this.peoples;
    if (!p?.undoc) return;
    const e = this.economy;
    const d = this.diplomacy;
    const pol = e.policy;
    const me = this.country.stats.iso3;
    const seed = this.rng?.seed ?? 1;
    if (this.month % 12 === 0) { this.migrationRoutes(); p.sources = this.arrivalSources(); }
    p.amnestyPull *= 1 - POP.illegal.amnesty.pullDecay;
    p.surges = (p.surges || []).filter((s) => this.month < s.until);
    p.deals = p.deals.filter((x) => this.month < x.until);

    // ---- Crises: new wars near you, famines in poor neighbours ----
    p.seenWars ??= (this.wars || []).map((w) => w.id); // wars going on when this began aren't new
    for (const w of this.wars || []) {
      if (p.seenWars.includes(w.id)) continue;
      p.seenWars.push(w.id);
      // People flee the country being invaded, unless you are the invader (then they flee away from you).
      if (!w.over && w.defender !== 'player' && w.attacker !== 'player') this.startCrisis(w.defender, 'war', { warId: w.id });
      else if (!w.over && w.defender !== 'player' && w.attacker === 'player') { /* they flee elsewhere */ }
    }
    for (const c of p.crises) {
      if (c.over) continue;
      if (c.why === 'war') {
        const w = (this.wars || []).find((x) => x.id === c.warId);
        if ((!w || w.over) && c.peaceAt == null) c.peaceAt = this.month;
      }
    }
    const mine = e.gdp / Math.max(1, e.population);
    for (const rt of p.routes || []) {
      if (rt.kind !== 'land') continue;
      const n = d.nations[rt.iso];
      if (!n || n.territory || perHeadOf(n.stats) > Math.min(4000, mine / 3)) continue;
      if (worldRoll(seed, this.month, rt.iso, 31) < POP.refugee.famine) this.startCrisis(rt.iso, 'famine');
    }

    // ---- Crisis arrivals ----
    const R = POP.refugee;
    p.crisisRate = 0;
    for (const c of p.crises) {
      if (c.over) continue;
      const fl = this.crisisFlow(c);
      p.crisisRate += fl.legal;
      if (fl.intensity <= 0 && this.month > c.start) { c.over = true; c.ended = this.month; continue; }
      const amount = fl.legal / 12;
      if (amount > 0) {
        const g = this.crisisGroup(c);
        const n = d.nations[c.iso];
        const integ = POP.startInteg.refugee * (1 - 0.5 * g.dist);
        const tot = g.share + amount;
        g.integ = (g.integ * g.share + integ * amount) / tot;
        g.share = tot;
        c.taken += amount;
        e.population *= 1 + amount;
        e.debt += e.gdp * amount * 100 * R.cost / 100;
        if (n && !c.choice) {/* waiting for your decision: the law decides */}
      }
      c.turned += (fl.leak) / 12;
      if (c.choice === 'pay' && c.third) {
        const held = c.size * fl.intensity * (1 - R.take.pay);
        e.debt += e.gdp * held * 100 * R.pay / 100 / 12;
      }
    }
    // Refugees go home once it's over (fewer the better they've settled).
    for (const g of p.groups) {
      if (!g.refugees || g.share <= 0) continue;
      const live = p.crises.some((c) => c.group === g.id && !c.over);
      if (live) continue;
      const gone = g.share * R.ret * (1 - g.integ / 100) / 12;
      g.share -= gone;
      e.population *= 1 - gone;
    }

    // ---- Undocumented ----
    const flows = this.illegalFlows();
    const out = this.undocLeaveRate();
    const before = this.undocShare;
    for (const u of p.undoc) u.share *= 1 - out / 12;
    for (const [iso, f] of flows) {
      let u = p.undoc.find((x) => x.iso === iso);
      if (!u) {
        if (f < 1e-5) continue;
        u = { iso, name: d.nations[iso]?.name ?? iso, share: 0, share0: 0 };
        p.undoc.push(u);
      }
      u.share += f / 12;
    }
    p.undoc = p.undoc.filter((u) => u.share > 1e-6 || u.share0 > 0);
    p.undoc.sort((a, b) => b.share - a.share);
    p.illegalRate = [...flows.values()].reduce((a, v) => a + v, 0);
    const now = this.undocShare;
    e.population *= 1 + (now - before);
    // Deportations above 2026 anger the countries people are sent back to (once per step up).
    const dep = pol.deportations ?? 1;
    if (dep > p.deportStep) {
      for (const u of p.undoc.slice(0, 5)) if (u.share > 0.001 && d.nations[u.iso]) d.nudge(u.iso, -POP.illegal.deportFriction * (dep - p.deportStep));
    }
    p.deportStep = dep;
    // Farms and building sites lose workers when checks and raids go beyond 2026.
    const st = e.start.policy;
    const steps = Math.max(0, (pol.workplaceChecks ?? 1) - (st.workplaceChecks ?? 1)) + Math.max(0, (pol.deportations ?? 1) - (st.deportations ?? 1)) * 0.7;
    if (steps > 0 && now > 0.001) {
      const hit = POP.illegal.sectorHit * steps * now * 100;
      e.sectors.addShock('agriculture', -hit * 1.5, 1, true);
      e.sectors.addShock('construction', -hit, 1, true);
    }

    // ---- Emigration and money sent home ----
    const D = POP.drain;
    const dr = p.drain;
    dr.rate = this.drainRate();
    const extra = dr.rate - dr.rate0;
    const leaving = extra * D.skilled / 12;
    if (leaving) {
      e.population *= 1 - leaving;
      dr.abroad = Math.max(0, dr.abroad + leaving);
      dr.lost += extra / 12;
    }
    const wealth = clamp(Math.log10(Math.max(1, mine / 1000)) / 2, 0, 1);
    const remit = D.remit * (dr.abroad - dr.abroad0) * 100 * (1 - wealth) / 100; // fraction of GDP
    e.productivity *= 1 + (remit - dr.remit) * 0.6 - D.growth * extra / 12;
    dr.remit = remit;
    void me;
  },

  // ---------- For the map ----------
  /**
   * This year's movements of people, for the Migration map mode: [{ from, to, people (a year), kind }].
   * kind: legal | illegal | refugee (a crisis you take in) | emigrant (your own leaving) | fled (from land
   * you hold) | world (refugees from wars elsewhere). Computed once a month; changes nothing.
   */
  migrationMap() {
    const hit = MIG_CACHE.get(this);
    if (hit && hit.month === this.month) return hit.list;
    const p = this.peoples;
    const e = this.economy;
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const pop = e.population;
    const list = [];
    const add = (from, to, people, kind) => { if (from && to && from !== to && people >= 50 && d.nations[from === me ? to : from]) list.push({ from, to, people, kind }); };
    if (p?.groups) {
      // Legal newcomers, by where they come from.
      const rates = this.arrivalRates();
      const legal = (rates.low + rates.skilled + rates.refugee) * pop;
      for (const s of p.sources || this.arrivalSources()) add(s.iso, me, legal * s.share, 'legal');
      // Without papers (including refugees turned away who come anyway).
      if (p.undoc) for (const [iso, f] of this.illegalFlows()) add(iso, me, f * pop, 'illegal');
      // Refugee crises you take in.
      for (const c of p.crises || []) if (!c.over) add(c.iso, me, this.crisisFlow(c).legal * pop, 'refugee');
      // Your own people leaving, to richer places nearby, partners with free movement and big rich countries.
      if (p.drain) {
        const out = p.drain.rate * POP.drain.skilled * pop;
        const mine = e.gdp / Math.max(1, pop);
        const dest = [];
        for (const n of Object.values(d.nations)) {
          if (n.territory || n.removed || !(n.stats?.population > 2e6)) continue; // not Monaco or Liechtenstein
          const gap = Math.log10(perHeadOf(n.stats) / Math.max(100, mine));
          if (gap <= 0.05) continue;
          // Few settle in dictatorships, except the rich ones that run on foreign workers (the Gulf).
          const closed = n.autocracy && perHeadOf(n.stats) < 30000 ? 0.12 : 1;
          const w = Math.sqrt(n.stats.population / 1e6) * Math.min(1.5, gap) ** 2 * (n.neighbor ? 3 : 1) * (this.freeMovement(n.iso) ? 3 : 1)
            / (1 + (n.distance || 5000) / 3000) * (n.relation < -40 ? 0.2 : 1) * closed;
          dest.push({ iso: n.iso, w });
        }
        dest.sort((a, b) => b.w - a.w);
        const top = dest.slice(0, 5);
        const t = top.reduce((a, x) => a + x.w, 0) || 1;
        for (const x of top) add(me, x.iso, out * x.w / t, 'emigrant');
      }
    }
    // People fleeing land you hold, back to the country it was taken from.
    for (const x of this.insurgencies?.() || []) {
      const s = x.s;
      if (x.kind === 'puppet' || !s?.fleeRate || !s.iso) continue;
      add(me, s.iso, s.fleeRate, 'fled');
    }
    // Refugees from wars elsewhere: from the country attacked into its neighbours (not you: that's a crisis).
    for (const w of this.activeWars || []) {
      if (w.attacker === 'player' || w.defender === 'player') continue;
      const n = d.nations[w.defender];
      if (!n?.stats?.population) continue;
      const total = n.stats.population * 0.015 * (w.commit === 'total' ? 1.6 : w.commit === 'limited' ? 0.5 : 1);
      const nb = (d.geo(n.iso)?.n || []).filter((iso) => iso !== w.attacker && iso !== me && d.nations[iso] && !d.nations[iso].territory)
        .map((iso) => ({ iso, w: Math.sqrt(perHeadOf(d.nations[iso].stats)) }))
        .sort((a, b) => b.w - a.w).slice(0, 3);
      const t = nb.reduce((a, x) => a + x.w, 0) || 1;
      for (const x of nb) add(n.iso, x.iso, total * x.w / t, 'world');
    }
    MIG_CACHE.set(this, { month: this.month, list });
    return list;
  },

  /** Migration's part of what peoples do to the economy (added to peopleFx). */
  applyMigrationFx() {
    const p = this.peoples;
    const e = this.economy;
    if (!p?.undoc || !e.peopleFx) return;
    const du = this.undocShare - (p.undoc0 || 0);
    e.peopleFx.undocShare = this.undocShare;
    e.peopleFx.cost += e.gdp * POP.illegal.taxGap * du; // taxes not paid (or newly paid)
  },

  // ---------- Your choices ----------
  /** Can you declare an amnesty? { ok, why, cost } */
  amnestyCheck() {
    const p = this.peoples;
    const cost = POP.illegal.amnesty.capital;
    if (!p?.undoc || this.undocShare < 0.001) return { ok: false, why: 'There are too few undocumented people to matter.', cost };
    if (this.month - p.lastAmnesty < POP.illegal.amnesty.cooldown) return { ok: false, why: 'You declared an amnesty not long ago: another would look like an open door.', cost };
    if (this.capital < cost) return { ok: false, why: `Needs ${cost} political capital.`, cost };
    return { ok: true, cost };
  },
  /** Amnesty: the undocumented get papers and join legal groups by origin. More come, and nationalists are furious. */
  declareAmnesty() {
    const chk = this.amnestyCheck();
    if (!chk.ok) return chk.why;
    const p = this.peoples;
    const A = POP.illegal.amnesty;
    const total = this.undocShare;
    this.capital -= chk.cost;
    for (const u of p.undoc) {
      if (u.share <= 0) continue;
      const n = this.diplomacy.nations[u.iso];
      let g = p.groups.find((x) => x.kind === 'imm' && x.home === u.iso && !x.refugees);
      if (!g) {
        const cult = cultureOf(u.iso, n?.stats);
        g = this.addGroup({ name: `Immigrants from ${u.name}`, kind: 'imm', c: cult.c, r: cult.r, home: u.iso, status: 'equal', share: 0, integ: A.integ, griev: A.griev, skill: 0.15, arrive: 0 });
        g.cal = POP.refugee.cal; g.mrate = POP.refugee.mrate; g.jf0 = 1.5; g.skillRate = 0.05;
        g.f0 = Math.max(0.05, this.integFactor(g, this.integContext()));
      }
      const tot = g.share + u.share;
      g.integ = (g.integ * g.share + A.integ * u.share) / tot;
      g.skill = (g.skill * g.share + 0.15 * u.share) / tot;
      g.share = tot;
      u.share = 0;
      if (n) this.diplomacy.nudge(u.iso, 4);
    }
    p.amnestyPull += A.pull;
    p.lastAmnesty = this.month;
    p.tension = Math.min(100, p.tension + A.tension);
    for (const m of this.members || []) {
      const b = partyBase(m.party);
      const dv = b === 'national' ? A.national : b === 'green' || b === 'workers' ? 0.06 : 0;
      if (dv) m.relationship = clamp(m.relationship + dv, -1, 1);
    }
    const pct = (total * 100).toFixed(total < 0.01 ? 2 : 1);
    const text = `Amnesty: about ${pct}% of the population, people living here without papers, can now work legally, pay taxes and settle in. Nationalists are furious and say it will draw more.`;
    this.log(text, '');
    markOther(this, { kind: 'people', icon: '📄', title: 'Amnesty for the undocumented', imp: 2 });
    this.applyPeopleFx();
    return text;
  },
  /** Neighbours you could pay to hold the border, with the flow they'd stop and the price. */
  dealOptions() {
    const p = this.peoples;
    if (!p?.routes) return [];
    const flows = this.illegalFlows();
    const byVia = new Map();
    for (const rt of p.routes) {
      if (rt.kind === 'sea' || !rt.via) continue;
      const f = flows.get(rt.iso) || 0;
      if (f > 0) byVia.set(rt.via, (byVia.get(rt.via) || 0) + f);
    }
    const D = POP.illegal.deal;
    return [...byVia].map(([iso, f]) => {
      const n = this.diplomacy.nations[iso];
      const cost = this.economy.gdp * D.cost * f * D.cut; // a year, in dollars
      return { iso, name: n?.name ?? iso, flow: f, cost, relation: n?.relation ?? 0, active: p.deals.some((x) => x.iso === iso) };
    }).filter((x) => x.flow > 2e-5).sort((a, b) => b.flow - a.flow);
  },
  dealCheck(iso) {
    const o = this.dealOptions().find((x) => x.iso === iso);
    const D = POP.illegal.deal;
    if (!o) return { ok: false, why: 'Few people cross from there.' };
    if (o.active) return { ok: false, why: 'A deal is already in force.' };
    if (o.relation < -20) return { ok: false, why: `${o.name} won't deal with you (relations ${Math.round(o.relation)}).` };
    if (this.diplomacy.nations[iso]?.sanctioned) return { ok: false, why: 'You have sanctions on them.' };
    if (this.capital < D.capital) return { ok: false, why: `Needs ${D.capital} political capital.` };
    return { ok: true, cost: o.cost, flow: o.flow };
  },
  /** Pay a neighbour to hold the border for three years. */
  borderDeal(iso) {
    const chk = this.dealCheck(iso);
    if (!chk.ok) return chk.why;
    const D = POP.illegal.deal;
    const n = this.diplomacy.nations[iso];
    this.capital -= D.capital;
    this.peoples.deals.push({ iso, until: this.month + D.months, cost: chk.cost });
    this.diplomacy.nudge(iso, D.relation);
    const text = `${n.name} will hold the border for the next ${D.months / 12} years, for about ${(chk.cost / this.economy.gdp * 100).toFixed(2)}% of GDP a year. Rights groups say it pays others to do the dirty work.`;
    this.log(text, '');
    markOther(this, { kind: 'people', icon: '🤝', title: `Border deal with ${n.name}`, imp: 1, iso });
    return text;
  },
  /** Yearly cost of border deals in force. */
  get dealCost() { return (this.peoples?.deals || []).filter((x) => this.month < x.until).reduce((a, x) => a + x.cost, 0); },
};
