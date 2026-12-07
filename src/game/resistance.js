// Land other countries seize: from each other, or from you. The people resist; you can arm them in secret,
// the occupier may give up (pull out, grant independence, or make it a self-governing territory), and
// you can go to war to free the land. Mixed into Game, like the insurgency methods.
import { DEFENCE } from './econConfig.js';
import { rand } from './rng.js';
import { makeNameGenerator } from './names.js';
import { sstat } from './intel.js';
import { compassFrom, breakawayNames } from './regions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (a) => a[Math.floor(rand() * a.length)];
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** How much you back a resistance movement in land someone else holds. */
export const AID_LEVELS = [
  { key: 'none', label: 'No help', blurb: 'Stay out of it.', push: 0, cost: 0, risk: 0 },
  { key: 'arms', label: 'Send arms', blurb: 'Rifles, rockets and money, smuggled in. Keeps the resistance alive.', push: 0.012, cost: 0.02, risk: 0.015 },
  { key: 'full', label: 'Arm and train them', blurb: 'Weapons, trainers, intelligence and cash. The resistance grows, but it is much harder to hide.', push: 0.026, cost: 0.05, risk: 0.035 },
];
export const RESIST_COSTS = { aid: 8 };

const MOVEMENTS = ['{n} Liberation Front', 'Free {n} Army', '{n} National Resistance', '{n} Home Army', 'Sons of {n}', '{n} Partisans', '{n} Patriotic Front'];
const YOUR_MOVEMENTS = ['{n} Home Army', '{n} Partisans', 'Free {n} Resistance', '{n} Liberation Front'];

export const ResistanceMethods = {
  initResistance() {
    // { id, by, iso, kind: 'annex' | 'territory' | 'yours', name, since, pop, gdp, share, unrest, movement, chief, nation?, aid, status, resent }
    this.foreignOcc = [];
    this.foreignSeq = 1;
  },
  /** Occupations by other countries still going on. */
  foreignOccupations() { return (this.foreignOcc || []).filter((o) => !o.over); },
  foreignOccupation(id) { return this.foreignOccupations().find((o) => o.id === id); },
  /** Who an occupation's people are: the old country, or you. */
  occPeople(o) { return o.kind === 'yours' ? { name: this.country.name, stats: this.country.stats } : o.nation || this.diplomacy.nations[o.iso] || { name: o.name, stats: this.country.stats }; },
  occTaker(o) { return this.diplomacy.nations[o.by]; },
  occPlace(o) {
    const p = this.occPeople(o).name;
    if (o.kind === 'yours') return o.status === 'territory' ? `your land under ${this.occTaker(o)?.name ?? 'foreign'} rule` : `your occupied land`;
    if (o.status === 'territory') return `${p} (${this.occTaker(o)?.name ?? 'foreign'} territory)`;
    return o.kind === 'annex' ? p : `${this.occTaker(o)?.name ?? 'Foreign'}-occupied ${p}`;
  },
  /** Occupations of land that once belonged to `iso` (your own country's iso for land taken from you). */
  occupationsOf(iso) { return this.foreignOccupations().filter((o) => o.iso === iso); },
  /** Occupations held by `iso`. */
  occupationsBy(iso) { return this.foreignOccupations().filter((o) => o.by === iso); },

  /** Another country took land (from someone else or from you). Called from applyConquest. */
  foreignOccupy({ by, victim, kind, pop, gdp, share }) {
    const people = kind === 'yours' ? { name: this.country.name, stats: this.country.stats } : victim;
    const hostility = kind === 'yours' ? 0.2 : clamp(-this.diplomacy.between(by, victim.iso) / 100, 0, 1) * 0.25;
    const o = {
      id: this.foreignSeq++, by, iso: kind === 'yours' ? this.country.stats.iso3 : victim.iso, kind,
      name: kind === 'annex' ? victim.name : `${people.name} (occupied region)`,
      since: this.month, pop, gdp, share, unrest: clamp((kind === 'annex' ? 0.7 : kind === 'yours' ? 0.8 + DEFENCE.stayBehind.start * (this.military?.stayBehind || 0) : 0.5) + hostility, 0.2, 1),
      movement: pick(kind === 'yours' ? YOUR_MOVEMENTS : MOVEMENTS).replace('{n}', people.name.replace(/^the /i, '')),
      chief: makeNameGenerator(people.stats)(), aid: 0, status: 'occupied', weary: 0, calm: 0, high: 0,
      nation: kind === 'annex' ? victim : null,
    };
    this.foreignOcc.push(o);
    return o;
  },

  /** Back (or stop backing) a resistance movement. */
  setResistanceAid(id, level) {
    const o = this.foreignOccupation(id);
    const a = AID_LEVELS[level];
    if (!o || !a || level === o.aid) return null;
    const cost = level > o.aid ? RESIST_COSTS.aid : 0;
    if (this.capital < cost) return null;
    this.capital -= cost;
    const was = o.aid;
    o.aid = level;
    if (level && !was) o.aidSince = this.month;
    const msg = level
      ? `Your agents are ${level === 2 ? 'arming and training' : 'arming'} the ${o.movement} in ${this.occPlace(o)}. It costs about ${this.aidCostText(o, level)} a year.`
      : `You stopped helping the ${o.movement}.`;
    this.log(msg);
    return msg;
  },
  aidCost(o, level = o.aid) { return Math.max(4e7, (o.gdp || 0) * AID_LEVELS[level].cost) * (level ? 1 : 0); },
  aidCostText(o, level) { const c = this.aidCost(o, level); return c >= 1e9 ? `$${(c / 1e9).toFixed(1)} billion` : `$${fmt(c / 1e6)} million`; },

  /** Monthly: resistance in land others hold, your help, and the occupiers' choices. */
  stepResistance() {
    const d = this.diplomacy;
    const e = this.economy;
    for (const o of this.foreignOccupations()) {
      const taker = this.occTaker(o);
      if (!taker) { this.freeOccupation(o, 'gone'); continue; } // the occupier itself was conquered
      const a = AID_LEVELS[o.aid || 0];
      // The occupier's grip: stronger armies wear the resistance down faster.
      const grip = clamp(0.972 - Math.log10(1 + taker.forces.power) * 0.004, 0.95, 0.985);
      o.unrest = o.unrest * (o.status === 'territory' ? 0.97 : grip) + a.push + (o.kind === 'yours' ? 0.006 + DEFENCE.stayBehind.push * (this.military?.stayBehind || 0) : 0);
      if (rand() < 0.03 * (0.3 + o.unrest)) o.unrest += 0.08 + rand() * 0.1; // a new leader, a new cause
      if (o.status === 'territory') {
        o.resent = clamp((o.resent ?? 0.2) + 0.0025 + (rand() - 0.5) * 0.004 + a.push * 0.3, 0, 1);
        if (o.resent > 0.6 && rand() < 0.01) { this.occupationEnds(o, 'independence', 'vote'); continue; }
      }
      o.unrest = clamp(o.unrest, 0, 1);
      o.weary += o.unrest / 12;
      o.calm = o.unrest < 0.05 ? o.calm + 1 : 0;
      o.high = o.unrest > 0.85 ? o.high + 1 : 0;
      // Your help: it costs money and may come out.
      if (o.aid) {
        e.debt += this.aidCost(o) / 12;
        const craft = sstat(this.intel?.chief, 'tradecraft') || 5;
        if (rand() < a.risk * (1.4 - craft * 0.08)) this.aidExposed(o);
      }
      // News you care about: your own people, or a movement you back.
      if ((o.aid || o.kind === 'yours') && o.unrest > 0.2 && rand() < 0.05 + 0.12 * o.unrest) {
        const place = this.occPlace(o);
        const what = pick([`ambushed a ${taker.name} convoy`, `blew up a ${taker.name} ammunition depot`, `shot down a ${taker.name} helicopter`, `attacked ${taker.name}'s police headquarters`, `cut the railway that supplies ${taker.name}'s garrison`]);
        this.prompts.push({ type: 'info', kind: 'insurgency', title: `Resistance strikes in ${place}`, text: `The ${o.movement} ${what} in ${place}.${o.aid ? ' Your weapons are making a difference.' : ''}`, tone: 'good' });
        this.fx.push({ type: 'blast', iso: o.kind === 'yours' ? o.iso : o.iso, n: 1 });
      }
      // The resistance wins: the occupier is driven out.
      if (o.high >= 6 && rand() < 0.2) { this.occupationEnds(o, 'abandon', 'driven'); continue; }
      // The occupier gives up, after years of it.
      if (this.month - o.since >= 12 && o.unrest > 0.35 && o.weary > 1.5 && rand() < clamp(0.01 + (o.weary - 1.5) * 0.012, 0, 0.06)) {
        const r = rand();
        if (o.status === 'territory') this.occupationEnds(o, r < 0.5 ? 'independence' : 'abandon', 'choice');
        else this.occupationEnds(o, r < 0.4 ? 'territory' : r < 0.7 ? 'independence' : 'abandon', 'choice');
        continue;
      }
      // The old country may try to win its land back.
      if (o.kind === 'territory') this.maybeReclaim(o, taker);
    }
  },

  /** Your support for a resistance movement came out. */
  aidExposed(o) {
    const d = this.diplomacy;
    const taker = this.occTaker(o);
    d.nudge(taker.iso, -30);
    taker.base0 -= 10;
    d.refreshBases?.();
    this.intel && (this.intel.caught = (this.intel.caught || 0) + 1);
    const people = o.kind === 'annex' ? d.nations[o.iso] : null;
    const msg = `${taker.name} has caught your agents smuggling weapons to the ${o.movement}. It is furious${o.kind === 'yours' ? ', though few at home blame you for helping your own people' : ''}.`;
    this.prompts.push({ type: 'info', kind: 'insurgency', urgent: true, title: `Exposed: your weapons for the ${o.movement}`, text: msg });
    this.log(msg, 'bad');
    if (o.kind !== 'yours') this.economy.addScandal(1);
    if (people) d.nudge(people.iso, 5);
  },

  /** The old country attacks the occupier to take its land back, if it now can. */
  maybeReclaim(o, taker) {
    const d = this.diplomacy;
    const v = d.nations[o.iso];
    if (!v || v.puppet || this.month - o.since < 18 || rand() > 0.006) return;
    if (this.activeWars.some((w) => [w.attacker, w.defender].includes(v.iso) || [w.attacker, w.defender].includes(taker.iso))) return;
    const st = this.aiStaging(v.iso, taker.iso);
    if (v.forces.power * st.proj * (1 + o.unrest) < taker.forces.power * 0.9) return;
    this.newWar({ attacker: v.iso, defender: taker.iso, goal: 'liberate' });
    this.log(`War! ${v.name} attacked ${taker.name} to take back ${o.name.replace(/ \(occupied region\)$/, '')}'s lost land.`, 'bad');
  },

  /** The occupier gives up: pulls out, grants independence, or makes it a self-governing territory. */
  occupationEnds(o, how, why) {
    const d = this.diplomacy;
    const taker = this.occTaker(o);
    const tName = taker?.name ?? 'The occupier';
    const place = this.occPlace(o);
    const people = this.occPeople(o).name;
    const yours = o.kind === 'yours';
    let msg;
    if (how === 'territory') {
      o.status = 'territory';
      o.territoryAt = this.month;
      o.unrest *= 0.35;
      o.resent = 0.25;
      msg = `${tName} has made ${people}'s occupied land a self-governing territory. Most of the fighting has stopped.`;
    } else if (how === 'independence') {
      this.freeOccupation(o, 'independence');
      msg = o.newIso
        ? `${tName} has let ${place} go. It is now an independent country: ${d.nations[o.newIso]?.name}.${yours ? ' It will not be part of your country again, unless it chooses to be.' : ''}`
        : `${tName} has granted ${people} independence. It is a free country again.`;
      if (why === 'vote') msg = `${place} voted for independence. ${msg}`;
    } else {
      this.freeOccupation(o, why === 'driven' ? 'driven' : 'abandon');
      msg = why === 'driven'
        ? `The ${o.movement} has driven ${tName}'s forces out of ${yours ? 'the land it took from you' : place}.${yours ? ' The region is yours again!' : ` It is back under ${people}'s government.`}`
        : `${tName} has pulled out of ${yours ? 'the land it took from you' : place}.${yours ? ' The region is yours again!' : ` It is back under ${people}'s government.`}`;
    }
    const mine = yours || o.aid;
    if (mine) this.prompts.push({ type: 'info', urgent: yours, title: how === 'territory' ? `${people}: a self-governing territory` : `${people} is free`, text: msg + (o.aid && how !== 'territory' ? ` Your support for the ${o.movement} helped.` : '') });
    this.log(msg, yours || o.aid ? (how === 'territory' ? '' : 'good') : '');
    return msg;
  },

  /** The land stops being occupied: it goes back (to you, or its old country) or becomes a new country. */
  freeOccupation(o, how) {
    const d = this.diplomacy;
    const e = this.economy;
    const me = this.country.stats.iso3;
    o.over = how;
    o.ended = this.month;
    // The map: remove the occupier's mark.
    const type = o.kind === 'annex' ? 'annex' : 'territory';
    const marks = this.mapChanges.filter((c) => c.type === type && c.iso === o.iso && c.by === o.by);
    const mark = marks.find((c) => o.share && Math.abs(c.f - o.share) < 1e-9) || marks[0];
    this.mapChanges = this.mapChanges.filter((c) => c !== mark);
    const taker = this.occTaker(o);
    if (taker && how !== 'gone') this.shrinkNation(taker, Math.min(0.5, o.pop / Math.max(1, taker.stats.population + o.pop)));
    const friendly = o.aid ? 15 : 0;
    if (how === 'independence' && o.kind !== 'annex') {
      // A region becomes a new country.
      const parent = o.kind === 'yours' ? null : d.nations[o.iso];
      const centre = this.occSplitCentre(o);
      const name = breakawayNames(o.iso, parent?.name ?? this.occPeople(o).name, compassFrom(d.centre(o.iso) || [0, 0], centre))[pick([0, 1, 1, 2])];
      let iso;
      do iso = `N${String(this.newSeq++).padStart(2, '0')}`; while (d.nations[iso]);
      const stats = { ...this.occPeople(o).stats, iso3: iso, population: o.pop, gdp: o.gdp, estimated: true };
      const neighbours = [o.iso, ...(d.neighbours(o.by, o.iso) ? [o.by] : [])];
      const n = d.addNation({ iso, name, stats, centre, neighbours, relation: 10 + friendly });
      n.forces = this.nationForcesOf(n);
      n.parent = o.iso;
      this.mapChanges.push({ type: 'split', iso: o.iso, by: o.by, f: o.share, newIso: iso, name });
      o.newIso = iso;
      this.fx.push({ type: 'pulse', iso, color: '#5ad0ff' });
      return;
    }
    if (o.kind === 'yours') {
      // Your land comes back.
      e.absorb(o.pop, o.gdp, 0.25);
      this.economy.addScandal(-3);
      this.fx.push({ type: 'pulse', iso: me, color: '#5ad0ff' });
      if (taker) d.nudge(taker.iso, how === 'driven' ? -10 : 5);
      return;
    }
    if (o.kind === 'annex' && o.nation) {
      const n = this.restoreNation(o, { relation: (o.nation.relation ?? 0) + friendly, base0: 0 });
      n.base0 += friendly;
    } else {
      const n = d.nations[o.iso];
      if (n) {
        n.stats = { ...n.stats, population: n.stats.population + o.pop, gdp: n.stats.gdp + o.gdp * 0.8 };
        n.gdp = n.stats.gdp;
        n.forces = this.nationForcesOf(n);
        d.nudge(n.iso, friendly);
      }
    }
    if (this.annexed[o.iso] === o.by) delete this.annexed[o.iso];
    this.fx.push({ type: 'pulse', iso: o.iso, color: '#5ad0ff' });
  },
  /** Where a region carved from `o` lies: the side of the old country that faces the occupier. */
  occSplitCentre(o) {
    const d = this.diplomacy;
    const v = d.centre(o.iso) || [0, 0];
    const t = d.centre(o.by) || v;
    const dist = Math.hypot(t[0] - v[0], t[1] - v[1]) || 1;
    const k = Math.min(0.45, 3.5 / dist);
    return [v[0] + (t[0] - v[0]) * k, v[1] + (t[1] - v[1]) * k];
  },

  /** A war to free land: the attacker won. Every occupation the loser holds of the winner's (or anyone's) land ends. */
  liberate(w) {
    const loser = w.defender === 'player' ? this.country.stats.iso3 : w.defender;
    const winner = w.attacker === 'player' ? this.country.stats.iso3 : w.attacker;
    const freed = [];
    if (w.defender === 'player') {
      // They take back what you took from them.
      for (const x of this.insurgencies().filter((y) => y.kind !== 'puppet' && y.iso === winner)) { this.releaseLand(x.s, 'retaken'); if (x.kind === 'annex' && x.s.nation) this.restoreNation(x.s, { relation: -50, base0: -30 }); else this.returnRegion(x.s, -10); freed.push(x); }
      return freed.length ? `${this.sideName(w.attacker)} took back the land you took from it.` : `${this.sideName(w.attacker)} won the war.`;
    }
    for (const o of this.occupationsBy(loser)) {
      if (w.attacker !== 'player' && o.iso !== winner && !(o.kind === 'yours')) continue; // an AI frees only its own land
      if (w.attacker !== 'player' && o.kind === 'yours') continue;
      this.freeOccupation(o, w.attacker === 'player' ? 'liberated' : 'abandon');
      freed.push(o.kind === 'yours' ? 'your lost land' : o.kind === 'annex' ? this.occPeople(o).name : o.name.replace(/ \(occupied region\)$/, '') + "'s lost region");
      if (w.attacker === 'player' && o.kind !== 'yours') { const n = this.diplomacy.nations[o.iso]; if (n) { this.diplomacy.nudge(n.iso, 40); n.base0 += 15; } }
    }
    if (w.attacker === 'player') this.diplomacy.refreshBases?.();
    return freed.length ? `${this.sideName(w.attacker)} freed ${freed.join(', ')} from ${this.sideName(w.defender)}.` : `${this.sideName(w.attacker)} won the war against ${this.sideName(w.defender)}.`;
  },
};
