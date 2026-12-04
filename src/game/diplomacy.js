// The rest of the world: how every other country feels about you, and the trade between you.
//
// Relations run from -100 (hostile) to +100 (close ally). Each country has a baseline it drifts back
// to (real alliances and rivalries in Realism mode, 0 in Equal mode), shifted by lasting things like
// trade deals, tariffs and sanctions. Your actions push relations up or down for a while.
//
// Trade with each country follows a simple "gravity" rule: more with big, nearby economies, more
// inside blocs and deals, less behind tariffs and sanctions. When total trade grows, so does output.
import STATS from '../data/countryStats.json' with { type: 'json' };
import GEO from '../data/geo.json' with { type: 'json' };
import { describe } from '../countryInfo.js';
import { makeNameGenerator } from './names.js';
import { BLOCS, BLOC, DEALS, SANCTIONS, TIES, leaderTitle } from './worldData.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rand = Math.random;
const DEG = Math.PI / 180;

/** Tariff levels: general tariff policy and tariffs aimed at one country (in %). */
export const TARIFF_RATES = [0, 3, 8, 20];
export const TARGETED_RATES = [0, 10, 25, 50];
export const TARGETED_LABELS = ['None', '10%', '25%', '50%'];
/** The shared tariff a customs union sets (policy level). */
const UNION_TARIFF = { EU: 1, MERCOSUR: 2, GCC: 1, EAEU: 2 };

export const WORLD_MODES = {
  realism: { label: 'Realism', blurb: "Relations, blocs, trade deals and sanctions start as they are in the real world (early 2026)." },
  equal: { label: 'Equal', blurb: 'Every country starts neutral toward every other: no blocs, deals or sanctions.' },
};

export const DIPLO_COSTS = { visit: 10, summit: 20, condemn: 5, expel: 5, deal: 15, cancel: 10, tariff: 10, sanction: 15, lift: 10 };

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

// Countries by ISO3 code (one entry each, people only).
const COUNTRIES = {};
for (const [raw, s] of Object.entries(STATS)) {
  if (!s.iso3 || !(s.population > 0) || COUNTRIES[s.iso3]) continue;
  COUNTRIES[s.iso3] = { iso: s.iso3, name: describe(raw).name, stats: s };
}
export const countryName = (iso) => COUNTRIES[iso]?.name || iso;

const tieMap = new Map();
for (const [a, b, v] of TIES) { tieMap.set(`${a}:${b}`, v); tieMap.set(`${b}:${a}`, v); }
const blocsOf = (iso) => BLOCS.filter((b) => b.members.includes(iso));

/** The relationship two countries start with in Realism mode. */
export function realBaseline(a, b) {
  let v = 5;
  const ba = blocsOf(a);
  for (const bl of ba) {
    if (!bl.members.includes(b)) continue;
    v += { customs: 30, trade: bl.weak ? 5 : 12, military: 25, political: 8 }[bl.kind];
  }
  if (GEO[a]?.n.includes(b)) v += 5;
  if (hasRealDeal(a, b)) v += 8;
  if (SANCTIONS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) v -= 30;
  v += tieMap.get(`${a}:${b}`) ?? 0;
  return clamp(v, -100, 100);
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
        iso, name: c.name, stats: c.stats, gdp: c.stats.gdp,
        distance: distanceKm(this.home, geo.c), neighbor: (GEO[this.iso]?.n || []).includes(iso),
        base: mode === 'realism' ? realBaseline(this.iso, iso) : 0,
        deal: mode === 'realism' && hasRealDeal(this.iso, iso),
        sanctioned: mode === 'realism' && SANCTIONS.some(([x, y]) => x === this.iso && y === iso),
        sanctionsUs: mode === 'realism' && SANCTIONS.some(([x, y]) => x === iso && y === this.iso),
        tariff: 0, theirTariff: 0, // tariffs aimed at one country (levels)
        lastVisit: -99, expelledUntil: -1, pending: null, leader: null,
      };
      n.relation = n.base;
      this.nations[iso] = n;
    }
    this.tradeLevel = 1; // output effect of trade relative to the start
    this.w0 = null;
    this.log = []; // things that happened abroad, for the game's news
    this.summitAt = -99;
  }

  // ---------- Blocs ----------
  /** Blocs another country belongs to (none in an Equal world). */
  blocsOf(iso) { return this.mode === 'realism' ? blocsOf(iso) : []; }
  get customsUnion() { return this.blocs.find((b) => b.kind === 'customs') || null; }
  sharesBloc(iso, kinds = ['customs', 'trade']) { return this.blocs.some((b) => kinds.includes(b.kind) && b.members.includes(iso) && !b.weak); }
  inBloc(iso, id) { return this.blocs.some((b) => b.id === id && b.members.includes(iso)); }
  /** The tariff level a customs union sets for you, or null. */
  get lockedTariff() { const cu = this.customsUnion; return cu ? UNION_TARIFF[cu.id] ?? 1 : null; }
  /** Customs union a foreign country belongs to (it negotiates trade as one). */
  unionOf(iso) { return BLOCS.find((b) => b.kind === 'customs' && b.members.includes(iso)) || null; }
  /** Free trade with this country (bloc or deal)? */
  freeTrade(n) { return n.deal || this.sharesBloc(n.iso); }

  // ---------- Leaders ----------
  leader(iso) {
    const n = this.nations[iso];
    if (!n.leader) n.leader = { title: leaderTitle(iso), name: makeNameGenerator(n.stats)() };
    return n.leader;
  }
  newLeader(iso) { this.nations[iso].leader = { title: leaderTitle(iso), name: makeNameGenerator(this.nations[iso].stats)() }; return this.nations[iso].leader; }

  // ---------- Trade ----------
  weight(n, policy) {
    let w = n.gdp ** 0.8 / (n.distance / 1000 + 0.6) ** 1.1;
    if (this.sharesBloc(n.iso, ['customs'])) w *= 2.5;
    else if (this.freeTrade(n)) w *= 1.6;
    else w *= 1 - 0.015 * TARIFF_RATES[policy?.tariffs ?? 1];
    if (n.neighbor) w *= 1.3;
    w *= 1 - 0.012 * Math.max(TARGETED_RATES[n.tariff], TARGETED_RATES[n.theirTariff]);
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
    let rev = imports * this.tariffBase(p) * (TARIFF_RATES[p.tariffs ?? 0] / 100);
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
    for (const n of Object.values(this.nations)) {
      let target = n.base + (n.deal ? 10 : 0) - (n.sanctioned ? 40 : 0) - (n.sanctionsUs ? 15 : 0)
        - 8 * n.tariff - 4 * n.theirTariff - (month < n.expelledUntil ? 20 : 0);
      if (n.tariff === 0 && !this.freeTrade(n) && (p.tariffs ?? 1) >= 3) target -= 4; // high general tariffs annoy partners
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
