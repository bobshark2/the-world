// The rest of the world: how every other country feels about you, and the trade between you.
//
// Relations run from -100 (hostile) to +100 (close ally). Each country has a baseline it drifts back
// to (real alliances and rivalries in Realism mode, 0 in Equal mode), shifted by lasting things like
// trade deals, tariffs and sanctions. Your actions push relations up or down for a while.
//
// Trade with each country follows a simple "gravity" rule: more with big, nearby economies, more
// inside blocs and deals, less behind tariffs and sanctions. When total trade grows, so does output.
import { rand } from './rng.js';
import STATS from '../data/countryStats.json' with { type: 'json' };
import GEO from '../data/geo.json' with { type: 'json' };
import { describe } from '../countryInfo.js';
import { makeNameGenerator } from './names.js';
import { startingLeader } from './leaders.js';
import { ERA, START_YEAR } from './era.js';
import { isAbsorbed, eraName, worldState, onWorldChange, dividedStats } from './world1990.js';
import { BLOCS, BLOC, DEALS, SANCTIONS, TIES, EXCLUSIVE, leaderTitle, blocKinds, blocBonus, the, The } from './worldData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DEG = Math.PI / 180;

/** Tariff levels: general tariff policy and tariffs aimed at one country (in %). */
export const TARIFF_RATES = [0, 3, 8, 20];
export const TARGETED_RATES = [0, 10, 25, 50];
export const TARGETED_LABELS = ['None', '10%', '25%', '50%'];
/** The shared tariff a customs union sets (policy level). */
const UNION_TARIFF = { EU: 1, MERCOSUR: 2, GCC: 1, EAEU: 2 };

export const WORLD_MODES = {
  realism: { label: 'Realism', get blurb() { return `Relations, blocs, trade deals and sanctions start as they are in the real world (early ${START_YEAR}).`; } },
  equal: { label: 'Equal', blurb: 'Every country starts neutral toward every other: no blocs, deals or sanctions.' },
};

export const DIPLO_COSTS = { praise: 3, host: 12, culture: 8, exercise: 10, treaty: 20, untreaty: 10, apologise: 8, visit: 10, summit: 20, condemn: 5, expel: 5, deal: 15, cancel: 10, tariff: 10, sanction: 15, lift: 10, apply: 15, leave: 20, found: 25, invite: 10, expelMember: 10, reform: 15 };

/** Benefits you can give an alliance you found. */
export const ALLIANCE_BENEFITS = {
  trade: { label: 'Trade', options: [[null, 'Nothing special'], ['free', 'Free trade'], ['customs', 'Customs union']], blurb: 'Free trade removes tariffs between members. A customs union also shares one outside tariff (which you set) and negotiates trade deals together.' },
  defence: { label: 'Mutual defence', blurb: 'An attack on one member is an attack on all. Members expect each other to spend at least 2% of GDP on defence.' },
  movement: { label: 'Free movement', blurb: 'Members\' citizens can live and work anywhere in the alliance. People move toward the richer members.' },
  currency: { label: 'Shared currency', blurb: 'Members adopt your currency. Trade between them gets easier, but most countries hate giving up their own money.' },
  dues: { label: 'Shared budget', options: [[0, 'None'], [0.5, '0.5% of GDP'], [1, '1% of GDP']], blurb: 'Members pay in a share of GDP; most of it goes to the poorer members.' },
};
export function describeBenefits(k = {}) {
  const out = [];
  if (k.trade === 'customs') out.push('Customs union');
  else if (k.trade === 'free') out.push('Free trade');
  if (k.defence) out.push('Mutual defence');
  if (k.movement) out.push('Free movement');
  if (k.currency) out.push('Shared currency');
  if (k.dues) out.push(`Budget ${k.dues}% of GDP`);
  return out.length ? out : ['Cooperation'];
}
const perHead = (st) => st.gdp / Math.max(1, st.population);

function distanceKm(a, b) {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const s = Math.sin(lat1 * DEG) * Math.sin(lat2 * DEG) + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon2 - lon1) * DEG);
  return 6371 * Math.acos(clamp(s, -1, 1));
}

export function relationLabel(v) {
  if (v >= 60) return 'Close ally';
  if (v >= 30) return 'Friendly';
  if (v >= 10) return 'Warm';
  if (v > -10) return 'Neutral';
  if (v > -30) return 'Cool';
  if (v > -60) return 'Hostile';
  return 'Enemy';
}

/** Colour for a relation, red (enemy) → grey (neutral) → green (ally). */
export function relationColor(v) {
  const t = clamp(v / 100, -1, 1);
  const grey = [138, 143, 153];
  const end = t >= 0 ? [63, 181, 107] : [214, 69, 69];
  const k = Math.abs(t) ** 0.7;
  const c = grey.map((g, i) => Math.round(g + (end[i] - g) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Countries by ISO3 code (one entry each, people only). In a 1990 world, parts of a union are left out,
// East Germany and South Yemen are added, and names are those of the time (world1990.js).
export const COUNTRIES = {};
const BORN = {}; // countries born during this game
function buildCountries() {
  for (const k of Object.keys(COUNTRIES)) delete COUNTRIES[k];
  for (const [raw, s] of Object.entries(STATS)) {
    if (!s.iso3 || !(s.population > 0) || COUNTRIES[s.iso3] || isAbsorbed(s.iso3)) continue;
    const info = describe(raw);
    COUNTRIES[s.iso3] = { iso: s.iso3, name: eraName(s.iso3) || info.name, stats: s, territory: info.status.startsWith('Territory of') ? info.status.slice(13) : null };
  }
  for (const iso of worldState()?.divided || []) COUNTRIES[iso] = { iso, name: eraName(iso) || dividedStats(iso).name, stats: dividedStats(iso), territory: null };
  Object.assign(COUNTRIES, BORN);
}
buildCountries();
onWorldChange(buildCountries);
export const countryName = (iso) => COUNTRIES[iso]?.name || iso;
/** A new country born during a game (a region you let go): known by name from then on. */
export function registerCountry(iso, name, stats) { BORN[iso] = COUNTRIES[iso] = { iso, name, stats, territory: null, born: true }; }
/** Forget the countries born in another game. */
export function clearBorn() { for (const k of Object.keys(BORN)) { delete BORN[k]; } buildCountries(); }

const tieMap = new Map();
let tieEra = null; // TIES changes with the era (data1990.js): rebuild the lookup when it does
function tieOf(a, b) {
  if (tieEra !== ERA) {
    tieMap.clear();
    for (const [x, y, v] of TIES) { tieMap.set(`${x}:${y}`, v); tieMap.set(`${y}:${x}`, v); }
    tieEra = ERA;
  }
  return tieMap.get(`${a}:${b}`) ?? 0;
}
const blocsOf = (iso) => BLOCS.filter((b) => b.members.includes(iso));

/** The relationship two countries start with in Realism mode. */
export function realBaseline(a, b) {
  let v = tiesBaseline(a, b);
  for (const bl of blocsOf(a)) if (bl.members.includes(b)) v += blocBonus(bl);
  return clamp(v, -100, 100);
}
/** Everything in the real baseline except shared blocs. */
function tiesBaseline(a, b) {
  let v = 5;
  if (GEO[a]?.n.includes(b)) v += 5;
  if (hasRealDeal(a, b)) v += 8;
  if (SANCTIONS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) v -= 30;
  v += tieOf(a, b);
  return v;
}

function hasRealDeal(a, b) {
  const inEU = (x) => BLOC.EU.members.includes(x);
  return DEALS.some(([x, y]) => {
    const mx = (p) => (x === 'EU' ? inEU(p) : x === p);
    const my = (p) => (y === 'EU' ? inEU(p) : y === p);
    return (mx(a) && my(b)) || (mx(b) && my(a));
  });
}

export class Diplomacy {
  constructor(stats, mode = 'realism') {
    this.iso = stats.iso3;
    this.mode = mode;
    this.home = GEO[this.iso]?.c || [0, 0];
    this.gdp = stats.gdp;
    // Blocs you belong to (copies, so later phases can change them).
    this.blocs = mode === 'realism' ? blocsOf(this.iso).map((b) => ({ ...b, members: [...b.members] })) : [];
    this.nations = {};
    for (const [iso, c] of Object.entries(COUNTRIES)) {
      if (iso === this.iso) continue;
      const geo = GEO[iso];
      if (!geo) continue;
      const n = {
        iso, name: c.name, stats: c.stats, gdp: c.stats.gdp, territory: c.territory,
        distance: distanceKm(this.home, geo.c), neighbor: (GEO[this.iso]?.n || []).includes(iso),
        base0: mode === 'realism' ? tiesBaseline(this.iso, iso) : 0, // before shared blocs
        base: 0,
        deal: mode === 'realism' && hasRealDeal(this.iso, iso),
        sanctioned: mode === 'realism' && SANCTIONS.some(([x, y]) => x === this.iso && y === iso),
        sanctionsUs: mode === 'realism' && SANCTIONS.some(([x, y]) => x === iso && y === this.iso),
        tariff: 0, theirTariff: 0, // tariffs aimed at one country (levels)
        lastVisit: -99, expelledUntil: -1, pending: null, leader: null,
      };
      this.nations[iso] = n;
    }
    this.refreshBases();
    for (const n of Object.values(this.nations)) n.relation = n.base;
    this.tradeLevel = 1; // output effect of trade relative to the start
    this.w0 = null;
    this.log = []; // things that happened abroad, for the game's news
    this.summitAt = -99;
    this.population = stats.population;
    this.applications = []; // { id, start, end }
    this.ready = []; // applications whose talks are done, waiting for your legislature
    this.exits = []; // { id, at }: blocs you are leaving
    this.alliances = 0; // how many you have founded
    this.migration = 0; // yearly population change from free movement
  }

  /** Recompute each country's baseline after blocs change. */
  refreshBases() {
    for (const n of Object.values(this.nations)) {
      let v = n.base0;
      for (const b of this.blocs) if (b.members.includes(n.iso)) v += blocBonus(b);
      n.base = clamp(v, -100, 100);
    }
  }

  // ---------- Blocs ----------
  /** Blocs another country belongs to (none in an Equal world). */
  blocsOf(iso) { return this.mode === 'realism' ? blocsOf(iso) : []; }
  get customsUnion() { return this.blocs.find((b) => blocKinds(b).includes('customs')) || null; }
  sharesBloc(iso, kinds = ['customs', 'trade']) { return this.blocs.some((b) => !b.weak && b.members.includes(iso) && blocKinds(b).some((k) => kinds.includes(k))); }
  inBloc(iso, id) { return this.blocs.some((b) => b.id === id && b.members.includes(iso)); }
  member(id) { return this.blocs.find((b) => b.id === id) || null; }
  /** Your trade policy is set by a customs union you don't run. */
  get tradeLocked() { const cu = this.customsUnion; return cu && !cu.custom ? cu : null; }
  /** The tariff level a customs union sets for you, or null. */
  get lockedTariff() { const cu = this.tradeLocked; return cu ? TARIFF_RATES[UNION_TARIFF[cu.id] ?? 1] : null; } // a rate, %
  /** Customs union a foreign country belongs to (it negotiates trade as one). */
  unionOf(iso) { return BLOCS.find((b) => blocKinds(b).includes('customs') && b.members.includes(iso)) || null; }
  /** Free trade with this country (bloc or deal)? */
  freeTrade(n) { return n.deal || this.sharesBloc(n.iso); }

  // ---------- Leaders ----------
  leader(iso) {
    const n = this.nations[iso];
    if (!n.leader) {
      // The leader in office when the game starts is a parody of the real one; later ones are made up.
      const start = startingLeader(iso);
      n.leader = start ? { title: start.title || leaderTitle(iso), name: start.name, parody: true } : { title: leaderTitle(iso), name: makeNameGenerator(n.stats)() };
    }
    return n.leader;
  }
  newLeader(iso) { this.nations[iso].leader = { title: leaderTitle(iso), name: makeNameGenerator(this.nations[iso].stats)() }; return this.nations[iso].leader; }

  // ---------- Trade ----------
  weight(n, policy) {
    // Size for trade: the economy at the start, moved by its slumps and booms (worldEcon.js), not its trend.
    const size = n.econ && n.gdp0 ? n.gdp0 * Math.exp(n.econ.gap) : n.gdp;
    let w = size ** 0.8 / (n.distance / 1000 + 0.6) ** 1.1;
    if (this.sharesBloc(n.iso, ['customs'])) w *= 2.1;
    else if (this.freeTrade(n)) w *= 1.6;
    else w *= 1 - 0.015 * (policy?.tariffs ?? 3);
    if (n.neighbor) w *= 1.3;
    w *= 1 - 0.012 * Math.max(TARGETED_RATES[n.tariff], TARGETED_RATES[n.theirTariff]);
    if (this.sharesBloc(n.iso, ['currency'])) w *= 1.25;
    if (n.sanctioned || n.sanctionsUs) w *= 0.05;
    w *= 1 + 0.002 * n.relation; // friends trade a little more
    return Math.max(0, w);
  }

  /** Share of your trade with each country (sums to 1), largest first. */
  partners(policy, k = 10) {
    const list = Object.values(this.nations).map((n) => ({ n, w: this.weight(n, policy) }));
    const total = list.reduce((a, x) => a + x.w, 0) || 1;
    return list.map((x) => ({ ...x.n, share: x.w / total })).sort((a, b) => b.share - a.share).slice(0, k);
  }
  shareOf(iso, policy) {
    const total = Object.values(this.nations).reduce((a, n) => a + this.weight(n, policy), 0) || 1;
    return this.weight(this.nations[iso], policy) / total;
  }
  /** Total trade relative to the start (1 = unchanged). */
  tradeVolume(policy) {
    const total = Object.values(this.nations).reduce((a, n) => a + this.weight(n, policy), 0);
    if (this.w0 === null) this.w0 = total;
    return total / this.w0;
  }
  /** Share of imports that pay the general tariff (not covered by blocs or deals). */
  tariffBase(policy) {
    let all = 0;
    let taxed = 0;
    for (const n of Object.values(this.nations)) {
      const w = this.weight(n, policy);
      all += w;
      if (!this.freeTrade(n)) taxed += w;
    }
    return all ? taxed / all : 0;
  }
  /** Yearly tariff revenue for an economy. */
  tariffRevenue(econ) {
    const p = econ.policy;
    const imports = econ.gdp * (econ.currency?.imports ?? 0.3);
    let rev = imports * this.tariffBase(p) * ((p.tariffs ?? 0) / 100);
    let all = 0;
    let targeted = 0;
    for (const n of Object.values(this.nations)) {
      const w = this.weight(n, p);
      all += w;
      if (n.tariff) targeted += w * TARGETED_RATES[n.tariff] / 100;
    }
    if (all) rev += imports * (targeted / all);
    return rev * 0.5; // exemptions, inputs and evasion: collections fall well short of the headline rate
  }

  // ---------- Monthly ----------
  step(econ, month) {
    const p = econ.policy;
    // Defence allies expect you to spend at least 2% of GDP on defence.
    const shortfall = Math.max(0, 2 - (econ.budget?.defence ?? 2));
    const allies = new Set(this.blocs.filter((b) => b.benefits?.defence).flatMap((b) => b.members));
    for (const n of Object.values(this.nations)) {
      let target = n.base + (n.deal ? 10 : 0) - (n.sanctioned ? 40 : 0) - (n.sanctionsUs ? 15 : 0)
        - 8 * n.tariff - 4 * n.theirTariff - (month < n.expelledUntil ? 20 : 0)
        + (n.treaty ? 12 : 0) + (month < (n.exchangeUntil ?? -1) ? 6 : 0) + (month < (n.exerciseUntil ?? -1) ? 5 : 0); // lasting ties
      if (shortfall && allies.has(n.iso)) target -= Math.min(10, 6 * shortfall);
      if (n.tariff === 0 && !this.freeTrade(n) && (p.tariffs ?? 3) >= 15) target -= 4; // high general tariffs annoy partners
      n.relation = clamp(n.relation + (target - n.relation) * 0.02 + (rand() - 0.5) * 0.6, -100, 100);
      // Replies to your moves, a month or two later.
      if (n.pending && month >= n.pending.at) this.resolvePending(n, month);
    }
    // Output follows trade: more open trade, a bit more output (and less, if trade shrinks).
    const openness = econ.currency?.openness ?? 0.3;
    const target = this.tradeVolume(p) ** (0.3 * openness);
    const prev = this.tradeLevel;
    this.tradeLevel += (target - this.tradeLevel) * 0.05;
    econ.productivity *= this.tradeLevel / prev;

    this.stepBlocs(econ, month);
  }

  resolvePending(n, month) {
    const kind = n.pending.kind;
    n.pending = null;
    const bigger = n.gdp > this.gdp * 0.3;
    if (kind === 'tariff' && n.tariff > n.theirTariff) {
      if (bigger || n.relation < 0 ? rand() < 0.75 : rand() < 0.35) {
        n.theirTariff = n.tariff;
        this.log.push({ text: `${n.name} hit back with ${TARGETED_LABELS[n.theirTariff]} tariffs on your goods.`, tone: 'bad', iso: n.iso });
      } else this.log.push({ text: `${n.name} decided not to retaliate against your tariffs.`, tone: '', iso: n.iso });
    } else if (kind === 'untariff' && n.theirTariff > n.tariff) {
      if (n.relation > -40 && rand() < 0.7) {
        n.theirTariff = n.tariff;
        this.log.push({ text: `${n.name} lifted its tariffs on your goods in return.`, tone: 'good', iso: n.iso });
      } else n.pending = { kind: 'untariff', at: month + 3 };
    } else if (kind === 'sanction' && n.sanctioned && !n.sanctionsUs) {
      if (rand() < 0.8) {
        n.sanctionsUs = true;
        this.log.push({ text: `${n.name} answered with sanctions of its own.`, tone: 'bad', iso: n.iso });
      }
    } else if (kind === 'unsanction' && n.sanctionsUs && !n.sanctioned) {
      if (rand() < 0.6) {
        n.sanctionsUs = false;
        this.log.push({ text: `${n.name} lifted its sanctions on your country.`, tone: 'good', iso: n.iso });
      } else n.pending = { kind: 'unsanction', at: month + 4 };
    }
  }

  // ---------- Blocs: joining, leaving, founding ----------
  /** The real blocs and their status for you. */
  get realBlocs() { return BLOCS; }
  /** Can you start talks to join a real bloc? { ok, why } */
  canApply(id, stats) {
    const b = BLOC[id];
    if (this.member(id)) return { ok: false, why: 'You are already a member.' };
    if (this.applications.some((a) => a.id === id) || this.ready.some((a) => a.id === id)) return { ok: false, why: 'Talks are under way.' };
    if (!b.joining.who({ ...stats, iso3: this.iso })) return { ok: false, why: b.joining.why };
    if (b.benefits.trade === 'customs' && this.customsUnion) return { ok: false, why: `You would have to leave ${the(this.customsUnion)} first: a country can only be in one customs union.` };
    for (const pair of EXCLUSIVE) if (pair.includes(id)) for (const other of pair) if (other !== id && this.member(other)) return { ok: false, why: `Not while you are in ${the(BLOC[other])}.` };
    const hostile = b.members.filter((m) => this.nations[m]?.sanctioned || this.nations[m]?.sanctionsUs);
    if (hostile.length) return { ok: false, why: `Sanctions between you and ${this.nations[hostile[0]].name} rule it out.` };
    return { ok: true };
  }
  /** Members that would block you joining right now. */
  objectors(id) {
    const b = BLOC[id];
    return b.members.filter((m) => this.nations[m] && this.nations[m].relation < b.joining.objects).map((m) => this.nations[m]);
  }
  blocked(id) {
    const list = this.objectors(id);
    const b = BLOC[id];
    return b.joining.unanimous ? list.length > 0 : list.length > b.members.length / 2;
  }
  /** Start accession talks. Countries that dislike the bloc take offence. */
  apply(id, month) {
    const b = BLOC[id];
    this.applications.push({ id, start: month, end: month + b.joining.months });
    for (const n of this.rivalsOfBloc(b)) this.nudge(n.iso, b.benefits.defence ? -15 : -5);
    for (const m of b.members) this.nudge(m, 3);
  }
  withdraw(id) { this.applications = this.applications.filter((a) => a.id !== id); this.ready = this.ready.filter((a) => a.id !== id); }
  /** Countries hostile to most of a bloc's members. */
  rivalsOfBloc(b) {
    return Object.values(this.nations).filter((n) => !b.members.includes(n.iso)
      && b.members.reduce((a, m) => a + this.between(n.iso, m), 0) / b.members.length < -20);
  }

  /** Become a member (after talks and a vote, or when founding). */
  join(id) {
    const real = BLOC[id];
    const b = { ...real, members: [...real.members, this.iso] };
    this.blocs.push(b);
    const msgs = [];
    if (b.benefits.trade === 'customs') {
      // You take on the union's tariff, trade deals and sanctions; your own deals and tariffs lapse.
      for (const n of Object.values(this.nations)) {
        n.deal = hasRealDeal(real.members[0], n.iso);
        n.tariff = 0;
        n.pending = null;
      }
      const theirs = SANCTIONS.filter(([x]) => x === real.members[0]).map(([, y]) => y);
      const adopted = theirs.filter((y) => this.nations[y] && !this.nations[y].sanctioned);
      for (const y of adopted) { this.nations[y].sanctioned = true; this.nations[y].deal = false; this.nudge(y, -30); }
      if (adopted.length) msgs.push(`You adopted ${the(b)}'s sanctions on ${adopted.map((y) => this.nations[y].name).join(', ')}.`);
    }
    for (const n of this.rivalsOfBloc(b)) this.nudge(n.iso, b.benefits.defence ? -10 : -3);
    this.refreshBases();
    return msgs;
  }

  /** Leave a bloc. Your own customs union's deals go with it. */
  leave(id) {
    const b = this.member(id);
    if (!b) return;
    this.blocs = this.blocs.filter((x) => x !== b);
    if (b.benefits?.trade === 'customs' && !b.custom) {
      for (const n of Object.values(this.nations)) if (n.deal && hasRealDeal(b.members[0], n.iso)) n.deal = false;
    }
    for (const m of b.members) if (this.nations[m]) this.nudge(m, b.custom ? -15 : -20);
    this.refreshBases();
  }

  /** Found an alliance with you as its only member; invite others next. */
  found({ name, short, benefits }) {
    this.alliances += 1;
    const b = { id: `A${this.alliances}`, name, short, custom: true, founder: this.iso, members: [this.iso], benefits: { ...benefits }, blurb: describeBenefits(benefits).join(' · ') };
    this.blocs.push(b);
    return b;
  }
  dissolve(id) {
    const b = this.member(id);
    if (!b?.custom) return;
    for (const m of b.members) if (this.nations[m]) { this.nudge(m, -10); if (this.nations[m].invite?.id === id) this.nations[m].invite = null; }
    for (const n of Object.values(this.nations)) if (n.invite?.id === id) n.invite = null;
    this.blocs = this.blocs.filter((x) => x !== b);
    this.refreshBases();
  }
  /** Change an alliance's benefits. Members that no longer want in may leave. */
  reform(id, benefits) {
    const b = this.member(id);
    b.benefits = { ...benefits };
    b.blurb = describeBenefits(benefits).join(' · ');
    const gone = [];
    for (const m of [...b.members]) {
      if (m === this.iso) continue;
      if (this.joinChance(b, m, true).chance < 0.15 && rand() < 0.7) { b.members = b.members.filter((x) => x !== m); gone.push(this.nations[m].name); this.nudge(m, -5); }
    }
    this.refreshBases();
    return gone;
  }
  expelMember(id, iso) {
    const b = this.member(id);
    b.members = b.members.filter((x) => x !== iso);
    this.nudge(iso, -25);
    this.refreshBases();
  }

  /** Would this country join your alliance? { chance, why } (why: a reason it can't). */
  joinChance(b, iso, already = false) {
    const n = this.nations[iso];
    const k = b.benefits || {};
    if (!already && b.members.includes(iso)) return { chance: 0, why: 'Already a member.' };
    if (n.territory) return { chance: 0, why: `A territory of ${n.territory}.` };
    if (n.sanctioned || n.sanctionsUs) return { chance: 0, why: 'Not while there are sanctions between you.' };
    const theirs = this.blocsOf(iso);
    const theirUnion = theirs.find((x) => x.benefits.trade === 'customs');
    if (k.trade && theirUnion) return { chance: 0, why: `Its trade is run by ${the(theirUnion)}.` };
    if (k.currency && theirs.some((x) => x.id === 'EU')) return { chance: 0, why: 'EU members can\'t adopt another currency.' };
    let c = 0.15 + n.relation / 70;
    const ratio = this.gdp / Math.max(1, n.gdp);
    c += clamp(Math.log10(ratio) * 0.08, -0.2, 0.15); // a big partner is attractive; a small one less so
    if (k.trade === 'free') c += 0.08;
    if (k.trade === 'customs') c -= 0.12;
    if (k.defence) {
      const threatened = Object.values(this.nations).some((x) => this.between(iso, x.iso) <= -40);
      c += threatened && ratio > 0.5 ? 0.15 : -0.05;
      if (theirs.some((x) => x.benefits.defence)) c -= 0.25; // already in a defence pact
    }
    const richer = Math.log(perHead(n.stats) / Math.max(1, this.gdpPerHead));
    if (k.movement) c += richer > 0.3 ? -0.3 : richer < -0.3 ? 0.12 : 0;
    if (k.currency) c -= ratio > 10 ? 0.1 : 0.35;
    if (k.dues) c += (richer < -0.2 ? 0.15 : richer > 0.2 ? -0.2 : 0) * k.dues;
    return { chance: clamp(c, 0.02, 0.95), why: null };
  }
  get gdpPerHead() { return this.gdp / Math.max(1, this.population ?? 1); }
  invite(id, iso, month) { this.nations[iso].invite = { id, at: month + 1 + Math.floor(rand() * 2) }; }

  // ---------- Money and people that move inside blocs ----------
  /** Yearly net money from shared budgets (positive = you receive more than you pay). */
  blocBudget(econ) {
    let net = 0;
    for (const b of this.blocs) {
      const dues = (b.benefits?.dues ?? 0) / 100;
      if (!dues) continue;
      const others = b.members.filter((m) => m !== this.iso && this.nations[m]).map((m) => this.nations[m].stats);
      const all = [{ gdp: econ.gdp, population: econ.population }, ...others];
      const pot = all.reduce((a, st) => a + st.gdp * dues, 0);
      const avg = all.reduce((a, st) => a + st.gdp, 0) / all.reduce((a, st) => a + st.population, 0);
      // Three quarters comes back in line with GDP (farm payments, research, running costs);
      // a quarter goes to members poorer than average, by population.
      const gdpAll = all.reduce((a, st) => a + st.gdp, 0);
      const cohesion = (st) => st.population * Math.max(0, 1 - perHead(st) / avg);
      const cohAll = all.reduce((a, st) => a + cohesion(st), 0) || 1;
      // Receipts are capped, as the EU caps cohesion money, at the dues plus 2.5% of GDP.
      const receipts = Math.min(pot * (0.75 * all[0].gdp / gdpAll + 0.25 * cohesion(all[0]) / cohAll), (dues + 0.025) * econ.gdp);
      net += receipts - dues * econ.gdp;
    }
    return net;
  }
  /** Yearly population change from free movement (people move toward richer members). */
  movement(econ) {
    let flow = 0;
    const mine = econ.gdp / econ.population;
    for (const b of this.blocs) {
      if (!b.benefits?.movement) continue;
      const others = b.members.filter((m) => m !== this.iso && this.nations[m]).map((m) => this.nations[m].stats);
      const pop = others.reduce((a, st) => a + st.population, 0);
      if (!pop) continue;
      const avg = others.reduce((a, st) => a + st.gdp, 0) / pop;
      flow += 0.003 * Math.tanh(Math.log(mine / avg)) * Math.min(1, pop / econ.population);
    }
    return flow;
  }

  stepBlocs(econ, month) {
    this.gdp = econ.gdp;
    this.population = econ.population;
    this.migration = this.movement(econ);
    // Accession talks.
    for (const a of [...this.applications]) {
      if (month < a.end) continue;
      if (this.blocked(a.id)) {
        if (!a.warned) { a.warned = true; this.log.push({ text: `Talks to join ${the(BLOC[a.id])} are done, but ${this.objectors(a.id).map((n) => n.name).slice(0, 3).join(', ')} won't agree yet.`, tone: 'bad' }); }
        continue;
      }
      this.applications = this.applications.filter((x) => x !== a);
      this.ready.push(a);
    }
    // Leaving.
    for (const x of [...this.exits]) {
      if (month < x.at) continue;
      this.exits = this.exits.filter((y) => y !== x);
      const b = this.member(x.id);
      if (!b) continue;
      const members = b.members.filter((m) => this.nations[m]);
      const mood = members.reduce((acc, m) => acc + this.nations[m].relation, 0) / Math.max(1, members.length);
      this.leave(x.id);
      if (!b.custom && b.benefits?.trade && mood > 0) {
        // Leaving on decent terms: a basic free trade deal replaces membership.
        for (const m of members) this.nations[m].deal = true;
        this.log.push({ text: `You have left ${the(b, 'name')}. A basic free trade deal keeps most trade with its members flowing.`, tone: '' });
      } else this.log.push({ text: `You have left ${the(b, 'name')}${b.benefits?.trade ? ', with no trade deal' : ''}.`, tone: b.benefits?.trade ? 'bad' : '' });
    }
    // Invitations to your alliances.
    for (const n of Object.values(this.nations)) {
      if (!n.invite || month < n.invite.at) continue;
      const b = this.member(n.invite.id);
      n.invite = null;
      if (!b) continue;
      const { chance, why } = this.joinChance(b, n.iso);
      if (!why && rand() < chance) {
        b.members.push(n.iso);
        this.refreshBases();
        this.log.push({ text: `${n.name} joined ${the(b, 'name')}.`, tone: 'good', iso: n.iso });
      } else this.log.push({ text: `${n.name} declined to join ${the(b, 'name')}.`, tone: 'bad', iso: n.iso });
    }
    // Unhappy members drift away from your alliances.
    for (const b of this.blocs.filter((x) => x.custom)) {
      for (const m of [...b.members]) {
        const n = this.nations[m];
        if (!n || n.relation > -10 || rand() > 0.05) continue;
        b.members = b.members.filter((x) => x !== m);
        this.refreshBases();
        this.log.push({ text: `${n.name} left ${the(b, 'name')}.`, tone: 'bad', iso: m });
      }
    }
  }

  /** Distance between two countries' centres, in km. */
  distanceBetween(a, b) {
    const ga = this.centre(a);
    const gb = this.centre(b);
    return ga && gb ? distanceKm(ga, gb) : 5000;
  }
  /** Geography of a country: real data, or that of a country born in this game. */
  geo(iso) { return this.newGeo?.[iso] || GEO[iso]; }
  neighbours(a, b) { return (this.geo(a)?.n || []).includes(b) || (this.geo(b)?.n || []).includes(a); }
  /** A country's centre (lon, lat). */
  centre(iso) { return iso === this.iso ? this.home : this.geo(iso)?.c; }
  /** A country's outposts far from home: overseas territories and distant parts of its land. */
  outposts(iso) { return this.geo(iso)?.o || []; }
  /** Distance from a point (lon, lat) to a country's centre, in km. */
  distanceFrom(c, iso) { const g = this.centre(iso); return g ? distanceKm(c, g) : 5000; }

  /** A new country appears: a region that broke away and was recognised. */
  addNation({ iso, name, stats, centre, neighbours, relation }) {
    this.newGeo = this.newGeo || {};
    this.newGeo[iso] = { c: centre, n: neighbours, o: [] };
    registerCountry(iso, name, stats);
    const n = {
      iso, name, stats, gdp: stats.gdp, territory: null, born: true,
      distance: distanceKm(this.home, centre), neighbor: neighbours.includes(this.iso),
      base0: relation, base: 0, deal: false, sanctioned: false, sanctionsUs: false,
      tariff: 0, theirTariff: 0, lastVisit: -99, expelledUntil: -1, pending: null, leader: null,
    };
    this.nations[iso] = n;
    this.refreshBases();
    n.relation = n.base;
    this.newLeader(iso);
    return n;
  }

  // ---------- Relationship helpers ----------
  /** Countries in the same customs union move together on trade. */
  group(iso) {
    const u = this.unionOf(iso);
    return u ? u.members.filter((m) => this.nations[m]) : [iso];
  }
  nudge(iso, delta) { const n = this.nations[iso]; if (n) n.relation = clamp(n.relation + delta, -100, 100); }
  /** How two other countries get on (their baseline). */
  between(a, b) { return this.mode === 'realism' ? realBaseline(a, b) : 0; }
  friendsOf(iso, min = 30) { return Object.values(this.nations).filter((n) => n.iso !== iso && this.between(iso, n.iso) >= min); }
  rivalsOf(iso, max = -30) { return Object.values(this.nations).filter((n) => n.iso !== iso && this.between(iso, n.iso) <= max); }
  /** Average relation, weighted by economic size: how the world sees you. */
  get standing() {
    let s = 0;
    let w = 0;
    for (const n of Object.values(this.nations)) { s += n.relation * n.gdp; w += n.gdp; }
    return w ? s / w : 0;
  }
  /** Will they (and their customs union) sign a trade deal? Chance 0..1. */
  dealChance(iso) {
    const members = this.group(iso).map((m) => this.nations[m]);
    const rel = members.reduce((a, n) => a + n.relation * n.gdp, 0) / members.reduce((a, n) => a + n.gdp, 0);
    const theirGdp = members.reduce((a, n) => a + n.gdp, 0);
    const size = clamp(Math.log10(this.gdp / theirGdp + 0.01) * 0.25, -0.3, 0.25); // they want access to bigger markets
    return clamp(0.3 + rel / 80 + size, 0.02, 0.95);
  }
}
