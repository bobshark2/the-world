// Insurgencies: in land you annexed or took, and in client states whose governments you installed.
// Each has an unrest level (0-1). You choose how to fight it, and can order one-off actions.
// Mixed into Game, like the military and intelligence methods.
import { hasTrait, gstat } from './military.js';
import { partyBase } from './policies.js';

const rand = () => Math.random();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Ways to fight an insurgency. Each changes how fast it fades, what it costs and what it risks. */
export const COIN = {
  garrison: { label: 'Hold the ground', blurb: 'A steady garrison. The insurgency fades slowly; casualties and costs are moderate.', fade: 0.968, troops: 1, losses: 1, civilians: 0.3, cost: 1 },
  surge: { label: 'Send more troops', blurb: 'Two and a half times the troops. Fades much faster, but costs and losses rise sharply.', fade: 0.93, troops: 2.5, losses: 1.6, civilians: 0.5, cost: 2.5 },
  ironFist: { label: 'Iron fist', blurb: 'Curfews, mass arrests, collective punishment. Crushes it fast for a year or so, then stops working; civilians die, the world is outraged, voters are uneasy, and a massacre can set it all off again.', fade: 0.9, troops: 1.3, losses: 0.8, civilians: 3, cost: 1.3, scandal: 0.25, backlash: 0.035 },
  heartsMinds: { label: 'Hearts and minds', blurb: 'Rebuild homes, schools and power, pay local leaders and police. Costs money, works slowly but lasts, and flare-ups are rarer.', fade: 0.955, troops: 0.8, losses: 0.7, civilians: 0.2, cost: 0.8, spend: 0.1, flare: 0.4 },
};
export const COIN_ACTIONS = {
  raid: { label: 'Special forces raid', blurb: 'Hunt down insurgent leaders. Success knocks the insurgency back; a botched raid kills civilians and causes a scandal.', capital: 10 },
  amnesty: { label: 'Offer an amnesty', blurb: 'Fighters who lay down their arms go free. Calms things steadily; nationalists call it weakness, and some fighters just use it to regroup.', capital: 8 },
  autonomy: { label: 'Grant self-rule', blurb: 'Let them run their own affairs, police and taxes. The insurgency loses much of its cause, but the region pays less into your treasury (client states: their government answers to you a little less). Can\'t be undone.', capital: 15 },
};
export const COIN_COSTS = { approach: 5 };

export const InsurgencyMethods = {
  initInsurgency() {
    this.occupied = []; // land you annexed or took: { id, iso, name, kind, since, pop, gdp, unrest, approach, killed, civilians, autonomy, nation? }
    this.occSeq = 1;
  },

  /** Every insurgency you face: occupied land and client states. */
  insurgencies() {
    const out = this.occupied.filter((o) => !o.lost).map((o) => ({ key: `occ:${o.id}`, kind: o.kind, name: o.name, iso: o.iso, s: o }));
    for (const n of Object.values(this.diplomacy.nations)) if (n.puppet) out.push({ key: `pup:${n.iso}`, kind: 'puppet', name: n.name, iso: n.iso, s: n.puppet });
    return out;
  },
  insurgency(key) { return this.insurgencies().find((x) => x.key === key); },

  /** Called when you annex a country or take part of one. */
  occupy({ kind, nation, pop, gdp }) {
    const hostility = clamp(-nation.relation / 100, 0, 1);
    const o = {
      id: this.occSeq++, iso: nation.iso, name: kind === 'annex' ? nation.name : `${nation.name} (occupied region)`,
      kind, since: this.month, pop, gdp,
      unrest: clamp((kind === 'annex' ? 0.75 : 0.5) + hostility * 0.25 + (nation.doctrine === 'territorial' ? 0.15 : 0), 0.2, 1),
      approach: 'garrison', killed: 0, civilians: 0, autonomy: false,
      nation: kind === 'annex' ? nation : null, // kept so the country can come back if it breaks free
    };
    this.occupied.push(o);
    return o;
  },

  /** Monthly troops tied down, cost and casualties of one insurgency. */
  insurgencyLoad(s, iso = s.iso) {
    const c = COIN[s.approach || 'garrison'];
    // About 6 soldiers per 1,000 people at full strength, scaled by the insurgency; never more than a quarter of your army.
    const pop = s.pop || this.diplomacy.nations[iso]?.stats.population || 0;
    const troops = Math.min(this.military.troops * 0.25, pop * 0.006 * s.unrest) * c.troops;
    const perHead = this.economy.gdp / this.economy.population;
    return { troops, cost: troops * (8 * perHead / 12) * c.cost / c.troops + (c.spend ? (c.spend * (s.gdp || this.diplomacy.nations[iso]?.gdp || 0)) / 12 : 0) };
  },

  setCoinApproach(key, approach) {
    const x = this.insurgency(key);
    if (!x || !COIN[approach] || x.s.approach === approach || this.capital < COIN_COSTS.approach) return null;
    this.capital -= COIN_COSTS.approach;
    x.s.approach = approach;
    const msg = `${x.name}: new orders to the occupation forces: ${COIN[approach].label.toLowerCase()}.`;
    this.log(msg);
    return msg;
  },

  /** Odds of a special forces raid, from your special forces commander. */
  raidOdds() {
    const sf = this.military.commands.special;
    let p = 0.45 + (sf ? (gstat(sf, 'attack') + gstat(sf, 'leadership') - 10) * 0.025 : -0.1);
    if (hasTrait(sf, 'coin')) p += 0.15;
    if (hasTrait(sf, 'reckless')) p -= 0.1;
    return clamp(p, 0.15, 0.9);
  },

  coinAction(key, action) {
    const x = this.insurgency(key);
    const a = COIN_ACTIONS[action];
    if (!x || !a || this.capital < a.capital) return null;
    if (action === 'autonomy' && x.s.autonomy) return null;
    this.capital -= a.capital;
    const s = x.s;
    const e = this.economy;
    let msg;
    if (action === 'raid') {
      if (rand() < this.raidOdds()) {
        s.unrest = Math.max(0, s.unrest - 0.12 - rand() * 0.08);
        msg = `Special forces in ${x.name} killed or captured a senior insurgent commander. Attacks have dropped.`;
        this.log(msg, 'good');
      } else {
        const dead = Math.round(5 + rand() * 40);
        s.civilians = (s.civilians || 0) + dead;
        s.unrest = Math.min(1, s.unrest + 0.05);
        e.addScandal(3);
        msg = `A special forces raid in ${x.name} went wrong: ${dead} civilians were killed. The images are everywhere, and recruits flock to the insurgents.`;
        this.log(msg, 'bad');
      }
    } else if (action === 'amnesty') {
      if (rand() < 0.2) {
        s.unrest = Math.min(1, s.unrest + 0.04);
        msg = `Few fighters in ${x.name} took up the amnesty, and some used the lull to regroup.`;
        this.log(msg, 'bad');
      } else {
        s.unrest = Math.max(0, s.unrest - (s.approach === 'heartsMinds' ? 0.14 : 0.09));
        msg = `Hundreds of fighters in ${x.name} handed in their weapons under your amnesty.`;
        this.log(msg, 'good');
      }
      for (const m of this.members) if (partyBase(m.party) === 'national') m.relationship = Math.max(-1, m.relationship - 0.05);
    } else if (action === 'autonomy') {
      s.autonomy = true;
      s.unrest *= 0.55;
      if (x.kind === 'puppet') {
        const n = this.diplomacy.nations[x.iso];
        n.base0 -= 20;
        msg = `You let ${x.name}'s government run its own affairs. The insurgency has lost much of its cause; the government listens to you a little less.`;
      } else {
        e.gdp -= (s.gdp || 0) * 0.15; // they keep more of their taxes
        msg = `${x.name} now runs its own affairs within your country. The insurgency has lost much of its cause.`;
      }
      for (const m of this.members) if (partyBase(m.party) === 'national') m.relationship = Math.max(-1, m.relationship - 0.08);
      this.log(msg, 'good');
    }
    return msg;
  },

  /** Monthly: insurgencies fade or flare, cost money and lives, and may win. Returns approval points. */
  stepInsurgencies() {
    const e = this.economy;
    const d = this.diplomacy;
    let mood = 0;
    for (const x of this.insurgencies()) {
      const s = x.s;
      if (s.unrest <= 0.05) { s.unrest = 0; continue; } // pacified
      const c = COIN[s.approach || 'garrison'];
      // Fading: faster with a counter-insurgency expert in charge of special forces, and once granted self-rule.
      const expert = hasTrait(this.military.commands.special, 'coin') ? 0.995 : 1;
      if (s.approach === 'ironFist') s.ironMonths = (s.ironMonths || 0) + 1;
      // The iron fist stops working after a year or so: fear turns into hatred.
      const fade = s.approach === 'ironFist' && s.ironMonths > 12 ? 1 : c.fade;
      s.unrest *= fade * expert * (s.autonomy ? 0.985 : 1);
      // Flare-ups: bombings, ambushes, a new leader.
      if (rand() < 0.025 * s.unrest * (c.flare ?? 1)) {
        s.unrest = Math.min(1, s.unrest + 0.12 + rand() * 0.1);
        this.log(`A wave of attacks in ${x.name}: the insurgency is growing again.`, 'bad');
      }
      // Massacres under the iron fist.
      if (c.backlash && rand() < c.backlash) {
        s.unrest = Math.min(1, s.unrest + 0.25);
        const dead = Math.round(50 + rand() * 300);
        s.civilians = (s.civilians || 0) + dead;
        e.addScandal(5);
        this.worldReaction?.(x.iso in d.nations ? x.iso : null, 6, false);
        this.prompts.push({ type: 'info', title: `Massacre in ${x.name}`, text: `Your troops killed about ${dead} civilians in a reprisal raid. Protests are spreading across ${x.name}, the insurgency is surging, and the world is condemning you.` });
        this.log(`Massacre in ${x.name}: about ${dead} civilians killed by your troops.`, 'bad');
      }
      // Costs and casualties.
      const load = this.insurgencyLoad(s, x.iso);
      if (load.troops > 50) {
        e.debt += load.cost;
        const killed = Math.round(load.troops * 0.0008 * c.losses * (0.5 + rand()) / c.troops);
        s.killed = (s.killed || 0) + killed;
        s.civilians = (s.civilians || 0) + Math.round(killed * c.civilians * (0.5 + rand()));
        e.population -= killed;
        mood -= Math.min(3, killed / 150);
      }
      if (c.scandal) e.addScandal(c.scandal);
      // The insurgents win.
      if (x.kind === 'puppet') {
        if (rand() < (0.012 * s.unrest) / Math.sqrt(c.troops)) this.puppetFalls(x.iso);
      } else if (s.unrest > 0.8) {
        s.highMonths = (s.highMonths || 0) + 1;
        if (s.highMonths >= 8 && rand() < 0.15) this.breakAway(s);
      } else s.highMonths = 0;
    }
    return mood;
  },

  puppetFalls(iso) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    n.puppet = null;
    n.base0 -= 70;
    d.refreshBases();
    d.nudge(n.iso, -50);
    const leader = d.newLeader(n.iso);
    this.prompts.push({ type: 'info', title: `${n.name}: your government has fallen`, text: `Insurgents toppled the government you installed in ${n.name}. ${leader.title} ${leader.name} now leads a hostile regime.` });
    this.log(`Insurgents toppled the government you installed in ${n.name}. ${leader.title} ${leader.name} now leads a hostile regime.`, 'bad');
  },

  /** Occupied land breaks free. An annexed country comes back; a taken region returns to its old country. */
  breakAway(o) {
    const d = this.diplomacy;
    const e = this.economy;
    const share = Math.min(0.9, o.pop / Math.max(1, e.population));
    e.cede(share);
    o.lost = true;
    this.mapChanges = this.mapChanges.filter((c) => !(c.iso === o.iso && c.by === this.country.stats.iso3 && (o.kind === 'annex' ? c.type === 'annex' : c.type === 'territory')));
    if (o.kind === 'annex' && o.nation) {
      const n = o.nation;
      n.stats = { ...n.stats, population: o.pop, gdp: o.gdp };
      n.gdp = o.gdp;
      n.relation = -70;
      n.base0 = Math.min(n.base0, 0) - 60;
      n.puppet = null;
      d.nations[n.iso] = n;
      delete this.annexed[n.iso];
      d.newLeader(n.iso);
      n.forces = this.nationForcesOf(n);
      d.refreshBases?.();
    } else {
      const n = d.nations[o.iso];
      if (n) {
        n.stats = { ...n.stats, population: n.stats.population + o.pop, gdp: n.stats.gdp + o.gdp * 0.7 };
        n.gdp = n.stats.gdp;
        n.forces = this.nationForcesOf(n);
        d.nudge(n.iso, -20);
      }
    }
    this.fx.push({ type: 'pulse', iso: o.iso, color: '#ff3b3b' });
    this.prompts.push({ type: 'info', urgent: true, title: `${o.kind === 'annex' ? o.nation?.name ?? o.name : o.name} has broken free`, text: o.kind === 'annex'
      ? `After years of insurgency, your forces could no longer hold ${o.nation?.name ?? o.name}. It has declared independence again, and it hates you.`
      : `Your forces have been driven out of ${o.name}. The region is back under its old government.` });
    this.log(`${o.name} broke free of your rule.`, 'bad');
  },
};
