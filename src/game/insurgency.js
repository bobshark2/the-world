// Insurgencies: in land you annexed or took, and in client states whose governments you installed.
// Each has an unrest level (0-1). You choose how to fight it and who leads the fight, order raids and
// intelligence work, hear from your commander, the press and the polls, and can end the occupation:
// pull out, grant independence (a taken region becomes a new country) or make it a self-governing territory.
// Mixed into Game, like the military and intelligence methods.
import { rand } from './rng.js';
import { markOther } from './timeline.js';
import { hasTrait, gstat } from './military.js';
import { partyBase } from './policies.js';
import { sstat, FUNDING } from './intel.js';
import { makeNameGenerator } from './names.js';
import { compassFrom, breakawayNames } from './regions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (a) => a[Math.floor(rand() * a.length)];
const between = (lo, hi) => Math.round(lo + rand() * (hi - lo));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** Ways to fight an insurgency. Each changes how fast it fades, what it costs and what it risks. */
export const COIN = {
  garrison: { label: 'Hold the ground', blurb: 'A steady garrison. The insurgency fades slowly; casualties and costs are moderate.', fade: 0.968, troops: 1, losses: 1, civilians: 0.3, cost: 1 },
  surge: { label: 'Send more troops', blurb: 'Two and a half times the troops. Fades much faster, but costs and losses rise sharply.', fade: 0.93, troops: 2.5, losses: 1.6, civilians: 0.5, cost: 2.5 },
  ironFist: { label: 'Iron fist', blurb: 'Curfews, mass arrests, collective punishment. Crushes it fast for a year or so, then stops working; civilians die, the world is outraged, voters are uneasy, and a massacre can set it all off again.', fade: 0.9, troops: 1.3, losses: 0.8, civilians: 3, cost: 1.3, scandal: 0.25, backlash: 0.035 },
  heartsMinds: { label: 'Hearts and minds', blurb: 'Rebuild homes, schools and power, pay local leaders and police. Costs money, works slowly but lasts, and flare-ups are rarer.', fade: 0.955, troops: 0.8, losses: 0.7, civilians: 0.2, cost: 0.8, spend: 0.1, flare: 0.4 },
};
export const COIN_ACTIONS = {
  intel: { label: 'Gather intelligence', blurb: 'Agents, informers, intercepts and drones map out the insurgents\' leaders and hideouts. Takes 2 months; makes special forces raids far more likely to succeed. Wears off as the insurgents move.', capital: 6 },
  raid: { label: 'Special forces raid', blurb: 'Hunt down insurgent leaders. Takes a month to play out. Success knocks the insurgency back; a botched raid kills civilians and causes a scandal.', capital: 10 },
  amnesty: { label: 'Offer an amnesty', blurb: 'Fighters who lay down their arms go free. Calms things steadily; nationalists call it weakness, and some fighters just use it to regroup.', capital: 8 },
  autonomy: { label: 'Grant self-rule', blurb: 'Let the government run its own affairs. The insurgency loses much of its cause, but the government answers to you a little less. Can\'t be undone.', capital: 15 },
};
/** Ways to end or change an occupation. */
export const COIN_ENDS = {
  commonwealth: { label: 'Make it a self-governing territory', blurb: 'Like Puerto Rico: it stays yours, but elects its own government and keeps more of its taxes. Most fighters go home and far fewer troops are needed. Resentment never quite goes away, though: it slowly builds (faster if many civilians died, slower with hearts and minds) and can turn violent or end in a demand for an independence vote.', capital: 15 },
  independence: { label: 'Grant independence', blurb: 'Hand over power and bring the troops home with dignity. An annexed country comes back on friendly terms; a region you took becomes a new country, which you name. Nationalists will be furious.', capital: 15 },
  abandon: { label: 'Pull out', blurb: 'Withdraw and let them sort it out. Annexed land goes back to its old government, still hostile; a taken region returns to the country you took it from; a client government is left to its fate. If many soldiers died, it looks like they died for nothing.', capital: 10 },
};
export const COIN_COSTS = { approach: 5, commander: 5 };

const MOVEMENTS = ['{n} Liberation Front', 'Free {n} Army', "People's Resistance of {n}", '{n} National Movement', 'Sons of {n}', '{n} Freedom Brigades', 'Army of the {n} Martyrs', '{n} Patriotic Front', 'Islamic Front of {n}', '{n} Revolutionary Council'];
const SPOTS = ['a crowded market', 'the main bus station', 'a police recruiting centre', 'a busy shopping street', 'a checkpoint', 'a wedding party', 'the governor\'s offices', 'a mosque', 'a cafe near the barracks', 'a hotel used by officials'];
const ROADS = ['the main highway', 'a mountain road', 'the airport road', 'a river crossing', 'a village street', 'the coast road'];

/** Big incidents an active insurgency produces. Casualties: [soldiers lo, hi], [civilians lo, hi]. */
const INCIDENTS = [
  { w: 3, sol: [0, 3], civ: [15, 90], title: (x) => `Car bomb in ${x.place}`, text: (x, k) => `A car bomb tore through ${pick(SPOTS)} in ${x.place}. About ${k.civ} people were killed${k.sol ? `, ${k.sol === 1 ? "one of your soldiers" : `${k.sol} of your soldiers`} among them` : ''}. The ${x.s.movement} claimed the attack.` },
  { w: 3, sol: [6, 28], civ: [0, 5], title: (x) => `Convoy ambushed in ${x.place}`, text: (x, k) => `Insurgents ambushed one of your convoys on ${pick(ROADS)} in ${x.place}: a roadside bomb, then rocket and machine-gun fire. ${k.sol} of your soldiers were killed before air support arrived.` },
  { w: 3, sol: [2, 9], civ: [0, 2], title: (x) => `Roadside bombs in ${x.place}`, text: (x, k) => `Roadside bombs hit two of your patrols in ${x.place}, killing ${k.sol} soldiers. Commanders say the bombs are getting more sophisticated.` },
  { w: 2, sol: [3, 18], civ: [0, 3], title: (x) => `Your base in ${x.place} under fire`, text: (x, k) => `Rockets and mortars rained down on your main base in ${x.place} overnight. ${k.sol} soldiers were killed and dozens wounded.` },
  { w: 1.5, sol: [0, 0], civ: [1, 6], title: (x) => `Governor assassinated in ${x.place}`, text: (x, k) => `${x.victim}, the local governor who worked with your forces, was shot dead outside their home along with ${k.civ - 1 || 'no'} bodyguards. Few locals will now dare to work with you.`, unrest: 0.03 },
  { w: 1, sol: [0, 0], civ: [0, 0], title: (x) => `Soldiers kidnapped in ${x.place}`, text: (x) => `The ${x.s.movement} has seized three of your soldiers and released a video of them. Families are begging you to bring them home.`, support: 4 },
  { w: 1.5, sol: [1, 4], civ: [20, 120], title: (x) => `Suicide bombing in ${x.place}`, text: (x, k) => `A suicide bomber struck ${pick(SPOTS)} in ${x.place}, killing about ${k.civ} people${k.sol ? ` and ${k.sol} of your soldiers` : ''}.` },
];

/** Press criticism of the occupation. */
const HEADLINES = [
  (x) => `"What are we still doing in ${x.place}?" asks the country's biggest newspaper on its front page.`,
  (x) => `A TV documentary follows a platoon in ${x.place}. Soldiers say they don't know what they are fighting for.`,
  (x) => `Leaked documents suggest the occupation of ${x.place} is going far worse than the government admits.`,
  (x) => `Columnists compare ${x.place} to every failed occupation in history. "A quagmire," says one.`,
  (x) => `Mothers of soldiers killed in ${x.place} march on the capital.`,
];
const IRON_HEADLINES = [
  (x) => `Photos of prisoners abused by your troops in ${x.place} are all over the news.`,
  (x) => `Human rights groups accuse your forces of collective punishment in ${x.place}: villages burned, men rounded up.`,
  (x) => `A soldier turned whistleblower describes "shoot first" orders in ${x.place}.`,
];

export const InsurgencyMethods = {
  initInsurgency() {
    this.occupied = []; // land you annexed or took: { id, iso, name, kind, since, pop, gdp, unrest, approach, killed, civilians, autonomy, nation?, status? }
    this.occSeq = 1;
    this.newSeq = 1; // new countries born in this game
    this.coinMood = 0;
  },

  /** Every insurgency you face: occupied land and client states. */
  insurgencies() {
    const out = this.occupied.filter((o) => !o.lost && !o.integrated).map((o) => ({ key: `occ:${o.id}`, kind: o.kind, name: o.name, iso: o.iso, s: o }));
    for (const n of Object.values(this.diplomacy.nations)) if (n.puppet) out.push({ key: `pup:${n.iso}`, kind: 'puppet', name: n.name, iso: n.iso, s: n.puppet });
    for (const x of out) this.coinSetup(x);
    return out;
  },
  insurgency(key) { return this.insurgencies().find((x) => x.key === key); },

  /** Fill in what each insurgency needs: the movement, its leader, support at home. */
  coinSetup(x) {
    const s = x.s;
    if (s.movement) return;
    const people = this.coinPeople(x);
    s.movement = pick(MOVEMENTS).replace('{n}', people.name.replace(/^the /i, ''));
    s.chief = makeNameGenerator(people.stats)();
    s.support ??= x.kind === 'puppet' ? 55 : 62;
    s.intel ??= 0;
    s.prevU ??= s.unrest;
    s.killedAt ??= s.killed || 0;
    s.lastReport ??= this.month;
    s.lastPoll ??= this.month;
    s.pollWas ??= s.support;
  },
  /** The people who live there: the country it was, for names. */
  coinPeople(x) {
    const s = x.s;
    return s.nation || this.diplomacy.nations[x.iso] || { name: x.name, stats: this.country.stats };
  },
  /** A short place name for reports. */
  coinPlace(x) {
    if (x.s.status === 'commonwealth') return x.name.replace(/ \(self-governing territory\)$/, '');
    if (x.kind === 'territory' && x.s.region) return `occupied ${x.s.region[0].toUpperCase()}${x.s.region.slice(1)}`;
    return x.kind === 'territory' ? `occupied ${this.coinPeople(x).name}` : x.name;
  },

  /** Called when you annex a country or take part of one. */
  occupy({ kind, nation, pop, gdp, share, dir = null, region = null, pushes = 0 }) {
    const hostility = clamp(-nation.relation / 100, 0, 1);
    const o = {
      id: this.occSeq++, iso: nation.iso, name: kind === 'annex' ? nation.name : region ? `${region[0].toUpperCase()}${region.slice(1)} (occupied, from ${nation.name})` : `${nation.name} (occupied region)`,
      kind, since: this.month, pop, gdp, share, dir, region, pushes,
      unrest: clamp((kind === 'annex' ? 0.75 : 0.5) + hostility * 0.25 + (nation.doctrine === 'territorial' ? 0.15 : 0), 0.2, 1),
      approach: 'garrison', killed: 0, civilians: 0, autonomy: false,
      nation: kind === 'annex' ? nation : null, // kept so the country can come back if it breaks free
    };
    // Land you pushed to take beyond your first goal never expected to fall: it fights harder.
    o.unrest = clamp(o.unrest + 0.1 * pushes, 0.2, 1);
    this.occupied.push(o);
    this.peopleOccupy?.(o, nation); // its people (occupation.js)
    return o;
  },

  /** The general leading the fight: the one you chose, or else the head of special forces, or the army. */
  coinCommander(s) {
    const mil = this.military;
    return (s.commander && mil.general(s.commander)) || mil.commands.special || mil.commands.army || null;
  },
  setCoinCommander(key, id) {
    const x = this.insurgency(key);
    const gen = this.military.general(id);
    if (!x || !gen || this.capital < COIN_COSTS.commander) return null;
    this.capital -= COIN_COSTS.commander;
    x.s.commander = id;
    x.s.lastReport = this.month - 2; // first report in two months
    const msg = `${gen.rank} ${gen.name} now leads the fight against the ${x.s.movement}.`;
    this.log(msg);
    return msg;
  },
  /** How good a commander is at holding ground: 1 (hopeless) to 12. */
  coinSkill(gen) { return gen ? (gstat(gen, 'leadership') + gstat(gen, 'defence') + gstat(gen, 'logistics')) / 3 : 3; },

  /** Monthly troops tied down, cost and casualties of one insurgency. */
  insurgencyLoad(s, iso = s.iso) {
    const c = COIN[s.approach || 'garrison'];
    // About 6 soldiers per 1,000 people at full strength, scaled by the insurgency; never more than a quarter of your army.
    const pop = s.pop || this.diplomacy.nations[iso]?.stats.population || 0;
    const local = s.status === 'commonwealth' ? 0.4 : 1; // a territory's own police do most of the work
    const troops = Math.min(this.military.troops * 0.25, pop * 0.006 * s.unrest * local) * c.troops;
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

  /** Odds of a special forces raid: your special forces commander, and what you know about the targets. */
  raidOdds(s) {
    const sf = this.military.commands.special;
    let p = 0.4 + (sf ? (gstat(sf, 'attack') + gstat(sf, 'leadership') - 10) * 0.025 : -0.1);
    if (hasTrait(sf, 'coin')) p += 0.12;
    if (hasTrait(sf, 'reckless')) p -= 0.1;
    p += (s?.intel || 0) * 0.004; // full intelligence: +40 points
    return clamp(p, 0.1, 0.95);
  },

  coinAction(key, action) {
    const x = this.insurgency(key);
    const a = COIN_ACTIONS[action];
    if (!x || !a || this.capital < a.capital) return null;
    const s = x.s;
    if (action === 'autonomy' && (s.autonomy || x.kind !== 'puppet')) return null;
    if (action === 'raid' && s.raid) return null;
    if (action === 'intel' && s.intelOp) return null;
    this.capital -= a.capital;
    let msg;
    if (action === 'raid') {
      s.raid = { at: this.month + 1, odds: this.raidOdds(s) };
      msg = `Special forces are going after the ${s.movement}'s leaders in ${this.coinPlace(x)}. You'll hear how it went next month.`;
      this.log(msg);
    } else if (action === 'intel') {
      s.intelOp = { at: this.month + 2 };
      msg = `Your intelligence agency is mapping out the ${s.movement}'s network in ${this.coinPlace(x)}. Results in 2 months.`;
      this.log(msg);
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
      this.diplomacy.nations[x.iso].base0 -= 20;
      msg = `You let ${x.name}'s government run its own affairs. The insurgency has lost much of its cause; the government listens to you a little less.`;
      for (const m of this.members) if (partyBase(m.party) === 'national') m.relationship = Math.max(-1, m.relationship - 0.08);
      this.log(msg, 'good');
    }
    return msg;
  },

  /** A news card about an insurgency (its own news category). */
  coinNews(title, text, extra = {}) {
    this.prompts.push({ type: 'info', kind: 'insurgency', title, text, ...extra });
  },

  /** Monthly: insurgencies fade or flare, cost money and lives, make the news, and may win. Returns approval points. */
  stepInsurgencies() {
    const e = this.economy;
    const d = this.diplomacy;
    let mood = this.coinMood || 0;
    this.coinMood = 0;
    for (const x of this.insurgencies()) {
      const s = x.s;
      if (s.lost) continue;
      const before = s.unrest;
      const killed0 = s.killed || 0;
      const civ0 = s.civilians || 0;
      if (s.status === 'commonwealth') this.stepTerritory(x);
      if (s.lost) continue;
      if (x.kind !== 'puppet') this.stepOccupation?.(x); // its people: grievance, recruits, flight (occupation.js)
      if (s.intelOp && this.month >= s.intelOp.at) this.finishIntel(x);
      if (s.raid && this.month >= s.raid.at) this.finishRaid(x);
      if (s.lost) continue;
      s.intel = Math.max(0, (s.intel || 0) - 2.5); // the insurgents move on
      if (s.unrest <= 0.05) { // pacified
        s.unrest = 0;
        s.support += (60 - s.support) * 0.05;
        continue;
      }
      const c = COIN[s.approach || 'garrison'];
      const gen = this.coinCommander(s);
      // Fading: faster with a capable commander (best a counter-insurgency expert), and with self-rule.
      const skill = 1 - (this.coinSkill(gen) - 5) * 0.003;
      const expert = hasTrait(gen, 'coin') ? 0.99 : 1;
      if (s.approach === 'ironFist') s.ironMonths = (s.ironMonths || 0) + 1;
      // The iron fist stops working after a year or so: fear turns into hatred.
      const fade = s.approach === 'ironFist' && s.ironMonths > 12 ? 1 : c.fade;
      s.unrest *= fade * skill * expert * (s.autonomy ? 0.985 : 1) * (s.status === 'commonwealth' ? 0.97 : 1);
      // Flare-ups: a new leader, a new cause.
      if (rand() < 0.025 * s.unrest * (c.flare ?? 1) * (s.status === 'commonwealth' ? 0.5 : 1)) {
        s.unrest = Math.min(1, s.unrest + 0.12 + rand() * 0.1);
        this.log(`A wave of attacks in ${x.name}: the insurgency is growing again.`, 'bad');
      }
      // Massacres under the iron fist (or a brutal commander).
      const brutal = hasTrait(gen, 'brutal');
      if ((c.backlash || brutal) && rand() < (c.backlash || 0) + (brutal ? 0.01 : 0)) {
        s.unrest = Math.min(1, s.unrest + 0.25);
        const dead = Math.round(50 + rand() * 300);
        s.civilians = (s.civilians || 0) + dead;
        e.addScandal(5);
        this.worldReaction?.(x.iso in d.nations ? x.iso : null, 6, false);
        s.support -= 6;
        this.fx.push({ type: 'blast', iso: x.iso, n: 3 });
        this.coinNews(`Massacre in ${this.coinPlace(x)}`, `Your troops killed about ${dead} civilians in a reprisal raid. Protests are spreading across ${x.name}, the insurgency is surging, and the world is condemning you.`, { urgent: true });
        this.log(`Massacre in ${x.name}: about ${dead} civilians killed by your troops.`, 'bad');
      }
      // Costs and casualties.
      const load = this.insurgencyLoad(s, x.iso);
      if (load.troops > 50) {
        e.debt += load.cost;
        const killed = Math.round(load.troops * 0.0008 * c.losses * (0.5 + rand()) / c.troops);
        s.killed = (s.killed || 0) + killed;
        s.civilians = (s.civilians || 0) + Math.round(killed * c.civilians * (brutal ? 2.2 : 1) * (0.5 + rand()));
        e.population -= killed;
        mood -= Math.min(3, killed / 150);
      }
      if (c.scandal) e.addScandal(c.scandal);
      if (brutal) e.addScandal(0.1);
      // In the news: attacks, your commander's reports, the press, the polls.
      this.coinIncident(x);
      this.coinReport(x, gen);
      this.coinPress(x, (s.civilians || 0) - civ0);
      // Support at home: worn down by time and the dead, lifted by progress.
      const dead = (s.killed || 0) - killed0;
      s.support = clamp(s.support - 0.25 - Math.min(3, Math.sqrt(dead) * 0.12) - (s.approach === 'ironFist' ? 0.4 : 0) + (before - s.unrest) * 25, 5, 85);
      if (s.support < 45) mood -= (45 - s.support) * 0.015;
      this.coinPoll(x);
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

  /** Now and then, a big attack makes the news. */
  coinIncident(x) {
    const s = x.s;
    if (rand() > 0.06 + 0.3 * s.unrest) return;
    const total = INCIDENTS.reduce((a, i) => a + i.w, 0);
    let r = rand() * total;
    const inc = INCIDENTS.find((i) => (r -= i.w) < 0) || INCIDENTS[0];
    const scale = 0.5 + s.unrest;
    const k = { sol: Math.round(between(...inc.sol) * scale), civ: Math.round(between(...inc.civ) * scale) };
    if (inc.civ[0] === 1) k.civ = between(1, 6);
    const ctx = { s, place: this.coinPlace(x), victim: makeNameGenerator(this.coinPeople(x).stats)() };
    s.killed = (s.killed || 0) + k.sol;
    s.civilians = (s.civilians || 0) + k.civ;
    this.economy.population -= k.sol;
    s.support -= 1 + k.sol / 6 + (inc.support || 0);
    if (inc.unrest) s.unrest = Math.min(1, s.unrest + inc.unrest);
    this.coinMood -= k.sol / 40;
    this.fx.push({ type: 'blast', iso: x.iso, n: k.civ > 30 || k.sol > 10 ? 2 : 1 });
    this.coinNews(inc.title(ctx), inc.text(ctx, k), { tone: 'bad' });
    this.log(inc.title(ctx), 'bad');
  },

  /** Every four months the commander reports. Ambitious and media-loving generals paint a rosier picture. */
  coinReport(x, gen) {
    const s = x.s;
    if (!gen || this.month - s.lastReport < 4) return;
    const trend = s.unrest - s.prevU;
    const lost = (s.killed || 0) - (s.killedAt || 0);
    s.lastReport = this.month;
    s.prevU = s.unrest;
    s.killedAt = s.killed || 0;
    const spin = hasTrait(gen, 'ambitious') || hasTrait(gen, 'media');
    const attacks = Math.round(Math.abs(trend) / Math.max(0.05, s.unrest - trend) * 100);
    const lines = [];
    if (trend < -0.06) lines.push(`We are winning. Attacks are down about ${attacks}% since my last report.`);
    else if (trend > 0.05 && !spin) lines.push(`I won't sugar-coat it: things are getting worse. Attacks are up about ${attacks}% since my last report.`);
    else if (trend > 0.05) lines.push('We have turned the corner. The recent violence is the last gasp of a beaten enemy.');
    else lines.push(spin ? 'We are making real progress, whatever the press says.' : 'It is a stalemate. We hold the towns by day; they own the roads at night.');
    if (lost > 0) lines.push(`We lost ${fmt(lost)} soldiers in these four months.`);
    // Advice.
    if (s.approach === 'ironFist' && s.ironMonths > 12) lines.push('The crackdown has stopped working. Every village we punish sends its sons to the insurgents. I need a different approach.');
    else if (hasTrait(gen, 'brutal') && s.approach !== 'ironFist' && trend > -0.06) lines.push('Give me a free hand and I will crush them. Curfews, arrests, no more half-measures.');
    else if (trend > 0.03 && s.approach === 'garrison') lines.push(s.unrest > 0.6 ? 'I need more troops. We cannot hold this with what we have.' : 'We should be winning over the people: rebuild, pay the local leaders, train their police.');
    if ((s.intel || 0) < 20 && s.unrest > 0.25) lines.push(`We know too little about who leads the ${s.movement}. Better intelligence on targets would make our special forces raids far more effective.`);
    else if ((s.intel || 0) >= 50 && !s.raid) lines.push(`Intelligence has given us good targets. This is the moment for a special forces raid.`);
    if (s.unrest < 0.2 && trend <= 0) lines.push('A few more months and we can hand over to local police.');
    if (s.support < 35) lines.push('The men read the papers. They know the country is turning against this war.');
    this.coinNews(`Report from ${gen.rank} ${gen.name}: ${this.coinPlace(x)}`, lines.join(' '), { icon: '🎖', tone: trend < -0.06 ? 'good' : trend > 0.05 ? 'bad' : '' });
  },

  /** The press turns on the occupation: more often under the iron fist, after civilian deaths, or when support is low. */
  coinPress(x, civilians) {
    const s = x.s;
    if (this.month - (s.lastPress ?? -99) < 3) return;
    const iron = s.approach === 'ironFist' || hasTrait(this.coinCommander(s), 'brutal');
    const p = 0.02 + (iron ? 0.07 : 0) + (civilians > 100 ? 0.05 : 0) + (s.support < 40 ? 0.04 : 0) + (this.month - s.since > 36 ? 0.02 : 0);
    if (rand() > p) return;
    s.lastPress = this.month;
    const ctx = { place: this.coinPlace(x) };
    const text = (iron && rand() < 0.6 ? pick(IRON_HEADLINES) : pick(HEADLINES))(ctx);
    this.economy.addScandal(iron ? 2 : 1);
    s.support -= 2;
    this.coinNews(`The press turns on the occupation of ${ctx.place}`, `${text} Opposition leaders are demanding answers.`, { icon: '📰', tone: 'bad' });
  },

  /** Twice a year, a poll on the occupation. */
  coinPoll(x) {
    const s = x.s;
    if (this.month - s.lastPoll < 6) return;
    s.lastPoll = this.month;
    const now = Math.round(s.support);
    const was = Math.round(s.pollWas);
    s.pollWas = s.support;
    const home = Math.round(clamp(100 - now - 8 - rand() * 6, 5, 90));
    const change = now === was ? 'unchanged' : `${now > was ? 'up' : 'down'} from ${was}%`;
    const note = now < 30 ? ' Most voters now want the troops home, whatever it takes.' : now < 45 ? ' The country is tiring of it.' : now >= 60 ? ' Most voters still back you.' : '';
    this.coinNews(`Poll: ${now}% back the occupation of ${this.coinPlace(x)}`, `${now}% of voters support keeping your forces in ${x.name} (${change}); ${home}% want them brought home.${note}`, { icon: '📊', tone: now < 40 ? 'bad' : now >= 55 ? 'good' : '' });
  },

  finishIntel(x) {
    const s = x.s;
    s.intelOp = null;
    const chief = this.spymaster;
    let gain = 22 + sstat(chief, 'tradecraft') * 2.5 + sstat(chief, 'analysis') * 1.8 + (FUNDING[this.intel.funding]?.bonus || 0) * 200;
    const blown = rand() < 0.12;
    if (blown) gain *= 0.4;
    s.intel = clamp((s.intel || 0) + gain, 0, 100);
    const lvl = s.intel >= 70 ? 'a detailed picture' : s.intel >= 40 ? 'a good picture' : 'a sketchy picture';
    this.coinNews(`Operation ${pick(['Lantern', 'Nightjar', 'Mosaic', 'Tripwire', 'Atlas', 'Hourglass', 'Spindle'])}: ${this.coinPlace(x)}`, `${chief ? `${chief.name}, your spymaster, reports` : 'Your intelligence agency reports'}: we now have ${lvl} of the ${s.movement}: safe houses, couriers, and where ${s.chief} sleeps.${blown ? ' One of our best informers was found out and killed, which cost us a lot.' : ''} Special forces raids now have ${Math.round(this.raidOdds(s) * 100)}% odds.`, { icon: '🕵', tone: blown ? 'bad' : 'good' });
  },

  finishRaid(x) {
    const s = x.s;
    const odds = Math.max(s.raid.odds, this.raidOdds(s));
    s.raid = null;
    const used = s.intel || 0;
    s.intel = used * 0.5; // the network scatters after a raid
    const e = this.economy;
    const r = rand();
    const place = this.coinPlace(x);
    if (r < odds) {
      const big = rand() < 0.15 + used * 0.004;
      if (big) {
        const old = s.chief;
        s.chief = makeNameGenerator(this.coinPeople(x).stats)();
        s.unrest = Math.max(0, s.unrest - 0.15 - rand() * 0.1);
        s.support += 7;
        this.coinMood += 1.5;
        this.coinNews(`Raid kills ${old}, leader of the ${s.movement}`, `Special forces struck a compound in ${place} at night and killed ${old}, the ${s.movement}'s leader, with no losses. The insurgency is in disarray; ${s.chief} is said to be taking over.`, { icon: '⚡', tone: 'good' });
        this.log(`Special forces killed ${old}, leader of the ${s.movement}.`, 'good');
      } else {
        s.unrest = Math.max(0, s.unrest - 0.08 - rand() * 0.07);
        s.support += 3;
        this.coinNews(`Special forces raid in ${place}`, `After a month of preparation, special forces killed or captured a senior commander of the ${s.movement} and seized weapons and documents. Attacks have dropped.`, { icon: '⚡', tone: 'good' });
        this.log(`A special forces raid in ${place} took out a senior insurgent commander.`, 'good');
      }
      this.fx.push({ type: 'blast', iso: x.iso, n: 1 });
    } else if (r < odds + (1 - odds) * 0.5) {
      const dead = between(0, 4);
      s.killed = (s.killed || 0) + dead;
      e.population -= dead;
      this.coinNews(`Raid in ${place} comes up empty`, `Special forces hit the target, but ${s.chief} had moved on hours before. ${dead ? `${dead} commandos were killed in the firefight.` : 'No one was hurt.'} Better intelligence might have caught them.`, { icon: '⚡', tone: 'bad' });
      this.log(`A special forces raid in ${place} came up empty.`, 'bad');
    } else {
      const dead = Math.round(5 + rand() * 40);
      s.civilians = (s.civilians || 0) + dead;
      s.unrest = Math.min(1, s.unrest + 0.05);
      s.support -= 5;
      e.addScandal(3);
      this.fx.push({ type: 'blast', iso: x.iso, n: 1 });
      this.coinNews(`Raid goes wrong in ${place}`, `Special forces raided the wrong house: ${dead} civilians were killed, many of them children. The images are everywhere, and recruits flock to the ${s.movement}.`, { icon: '⚡', tone: 'bad', urgent: true });
      this.log(`A special forces raid in ${place} went wrong: ${dead} civilians killed.`, 'bad');
    }
  },

  // ---------- Ending an occupation ----------

  /** What you can do with an occupation, and why not. */
  coinEndCheck(key, how) {
    const x = this.insurgency(key);
    const a = COIN_ENDS[how];
    if (!x || !a) return { ok: false, why: 'Not available.' };
    if (how === 'commonwealth' && x.kind === 'puppet') return { ok: false, why: 'A client state is already a country of its own.' };
    if (how === 'commonwealth' && x.s.status === 'commonwealth') return { ok: false, why: 'It already governs itself.' };
    if (this.capital < a.capital) return { ok: false, why: `Needs ⚡${a.capital}.` };
    return { ok: true };
  },

  /** Name choices for a region that becomes its own country. */
  breakawayNames(key) {
    const x = this.insurgency(key);
    if (!x || x.kind !== 'territory') return [];
    const parent = this.coinPeople(x);
    const pc = this.diplomacy.centre(x.iso) || [0, 0];
    return breakawayNames(x.iso, parent.name, compassFrom(pc, this.splitCentre(x.s)));
  },
  /** Roughly where a taken region lies: the side of the country facing you. */
  splitCentre(o) {
    const d = this.diplomacy;
    const pc = d.centre(o.iso) || [0, 0];
    // The side you chose to take.
    if (o.dir) { const a = ({ N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 })[o.dir] * Math.PI / 180; return [pc[0] + 3 * Math.sin(a), pc[1] + 3 * Math.cos(a)]; }
    const mc = d.home;
    let dl = mc[0] - pc[0];
    if (dl > 180) dl -= 360; else if (dl < -180) dl += 360;
    const k = Math.min(0.45, 350 / Math.max(1, d.distanceBetween(this.country.stats.iso3, o.iso)));
    return [pc[0] + dl * k, pc[1] + (mc[1] - pc[1]) * k];
  },

  endOccupation(key, how, name) {
    const check = this.coinEndCheck(key, how);
    if (!check.ok) return null;
    const x = this.insurgency(key);
    const s = x.s;
    const d = this.diplomacy;
    const e = this.economy;
    this.capital -= COIN_ENDS[how].capital;
    const nationalists = (v) => { for (const m of this.members) if (partyBase(m.party) === 'national') m.relationship = clamp(m.relationship + v, -1, 1); };
    let msg;
    if (how === 'commonwealth') {
      s.status = 'commonwealth';
      s.territoryAt = this.month;
      if (!s.autonomy) e.gdp -= (s.gdp || 0) * 0.12; // they keep more of their taxes
      s.autonomy = true;
      s.unrest *= 0.35;
      s.resent = clamp(0.12 + (s.civilians || 0) / 40000 + (s.ironMonths ? 0.08 : 0), 0.1, 0.4);
      s.name0 = s.name0 || s.name;
      s.name = `${s.nation?.name ?? s.name} (self-governing territory)`;
      if (x.kind === 'territory') s.name = `${breakawayNames(x.iso, this.coinPeople(x).name, compassFrom(d.centre(x.iso) || [0, 0], this.splitCentre(s)))[0]} (self-governing territory)`;
      nationalists(-0.04);
      this.coinMood += 1;
      msg = `${s.name.replace(' (self-governing territory)', '')} is now a self-governing territory: it elects its own government and keeps more of its taxes, under your flag. Most fighters have gone home.`;
      this.log(msg, 'good');
      return msg;
    }
    const dead = s.killed || 0;
    if (how === 'independence') {
      if (x.kind === 'puppet') {
        const n = d.nations[x.iso];
        this.markClientEnd(n, 'independence', s);
        n.puppet = null;
        n.base0 = Math.max(0, n.base0 - 40);
        d.refreshBases();
        n.relation = Math.min(n.relation, n.base + 10);
        const leader = d.newLeader(n.iso);
        msg = `${n.name} held free elections and ${leader.title} ${leader.name} took office. Your troops are coming home; ${n.name} parts on decent terms.`;
      } else if (x.kind === 'annex') {
        this.releaseLand(s, 'independence');
        const n = this.restoreNation(s, { relation: 25, base0: 10 });
        msg = `${n.name} is independent again. Your troops have come home, and it parts with you on friendly terms.`;
      } else {
        this.releaseLand(s, 'independence');
        const n = this.splitRegion(s, name);
        msg = `${n.name} has declared independence with your blessing, a new country on the map. ${n.leader.title} ${n.leader.name} leads it, and it looks to you as a friend.`;
      }
      nationalists(-0.15);
      this.coinMood += s.support < 45 ? 2 : -1;
      this.log(msg, 'good');
    } else {
      if (x.kind === 'puppet') {
        this.markClientEnd(d.nations[x.iso], 'pullout', s);
        this.puppetFalls(x.iso, true);
        msg = `You pulled out of ${x.name}. The government you installed has collapsed.`;
      } else if (x.kind === 'annex') {
        this.releaseLand(s, 'pullout');
        const n = this.restoreNation(s, { relation: -40, base0: -20 });
        msg = `You pulled out of ${n.name}. It is independent again, and it hasn't forgiven you.`;
      } else {
        this.releaseLand(s, 'pullout');
        this.returnRegion(s, 10);
        msg = `You pulled out of ${x.name}. The region is back under its old government.`;
      }
      nationalists(-0.2);
      this.coinMood += s.support < 40 ? 2.5 : -2;
      if (dead > 300) { e.addScandal(3); msg += ` ${fmt(dead)} of your soldiers died there, and many ask what for.`; }
      this.log(msg, 'bad');
    }
    this.fx.push({ type: 'pulse', iso: s.newIso || x.iso, color: '#5ad0ff' });
    return msg;
  },

  /** Monthly, in a self-governing territory: resentment slowly builds, and may end in a demand for a vote. */
  stepTerritory(x) {
    const s = x.s;
    const drift = 0.0028 + Math.min(0.004, (s.civilians || 0) / 250000) - (s.approach === 'heartsMinds' ? 0.002 : 0) + (rand() - 0.5) * 0.004;
    s.resent = clamp((s.resent ?? 0.2) + drift, 0, 1);
    // Bitter enough, protests turn violent and the insurgency stirs again.
    if (s.resent > 0.35 && rand() < (s.resent - 0.35) * 0.12) {
      s.unrest = Math.min(1, s.unrest + 0.05 + rand() * 0.08);
      this.coinNews(`Riots in ${this.coinPlace(x)}`, `Protests against your rule in ${this.coinPlace(x)} turned violent: police stations burned and the ${s.movement} is recruiting again.`, { tone: 'bad' });
    }
    if (s.resent > 0.55 && this.month - (s.lastVote ?? -99) >= 24) this.referendumPrompt(x);
  },

  referendumPrompt(x) {
    const s = x.s;
    s.lastVote = this.month;
    const place = this.coinPlace(x);
    const key = x.key;
    this.prompts.push({
      type: 'event', id: 'coinVote', icon: '🗳', title: `${place} demands a vote on independence`,
      text: `Years of self-rule haven't settled it: resentment of your rule has grown, and ${place}'s own government now demands a referendum on independence. Polls there suggest it could go either way.`,
      choices: [
        { label: 'Allow the referendum', run: () => {
          const o = this.insurgency(key);
          if (!o) return '';
          // The people there decide (occupation.js); without them on record, resentment stands in.
          const yes = o.s.groups ? this.landVote(o.s) : clamp(0.3 + o.s.resent * 0.45 + (rand() - 0.5) * 0.2, 0.05, 0.95);
          if (yes > 0.5) {
            this.capital += COIN_ENDS.independence.capital;
            const n = this.breakawayNames(key)[0];
            this.endOccupation(key, 'independence', n);
            return `${Math.round(yes * 100)}% voted to leave. ${o.kind === 'annex' ? o.s.nation?.name ?? o.name : n} is independent, and parts with you on good terms for respecting the result.`;
          }
          o.s.resent = 0.15;
          return `${Math.round((1 - yes) * 100)}% voted to stay. The question is settled for now, and the mood has calmed.`;
        } },
        { label: 'Refuse', run: () => {
          const o = this.insurgency(key);
          if (!o) return '';
          o.s.resent = Math.min(1, o.s.resent + 0.1);
          o.s.unrest = Math.min(1, o.s.unrest + 0.25);
          o.s.lastVote = this.month - 12;
          o.s.refusals = (o.s.refusals || 0) + 1;
          for (const g of this.occGroups?.(o.s) || []) g.griev = Math.min(100, g.griev + 8);
          this.economy.addScandal(2);
          const old = this.diplomacy.nations[o.iso];
          if (old) this.diplomacy.nudge(old.iso, -5);
          if (o.s.refusals >= 3) {
            // Refused once too often: they declare independence on their own and take up arms.
            o.s.unrest = Math.min(1, o.s.unrest + 0.4);
            for (const g of this.occGroups?.(o.s) || []) g.griev = Math.min(100, g.griev + 10);
            for (const n of Object.values(this.diplomacy.nations)) if (!n.autocracy && !n.territory) this.diplomacy.nudge(n.iso, -3);
            o.s.refusals = 0;
            return 'You refused, again. Its leaders have declared independence on their own, nobody recognises it, and the region is in open revolt.';
          }
          return 'You refused. There are mass protests, the insurgency is back, and they will ask again.';
        } },
        { label: 'Offer more money and powers instead', run: () => {
          const o = this.insurgency(key);
          if (!o) return '';
          this.economy.debt += (o.s.gdp || 0) * 0.08;
          o.s.resent = Math.max(0.1, o.s.resent - 0.18);
          return 'A big development package and new powers took the heat out of it, for now.';
        } },
      ],
    });
  },

  /** The timeline: an occupation that put a client government in power has ended. */
  markClientEnd(n, how, s) {
    if (!n?.puppet) return;
    const months = this.month - (n.puppet.since ?? this.month);
    const what = { independence: `The Occupation of ${n.name} ended: free elections, and your troops came home`, pullout: `You pulled out of ${n.name}: the Occupation is over`, toppled: `The Occupation of ${n.name} ended: insurgents toppled your government there` }[how];
    const s2 = s || n.puppet;
    const died = [s2.killed ? `${fmt(s2.killed)} of your soldiers` : '', s2.civilians ? `${fmt(s2.civilians)} civilians` : ''].filter(Boolean);
    markOther(this, { kind: 'occupation', icon: how === 'independence' ? '🕊️' : '🏳️', title: what, iso: n.iso, end: true, imp: 3, tone: how === 'independence' ? 'good' : 'bad',
      detail: `After ${months} month${months === 1 ? '' : 's'}.${died.length ? ` ${died.join(' and ')} died there.` : ''}` });
  },

  puppetFalls(iso, quiet = false) {
    const d = this.diplomacy;
    const n = d.nations[iso];
    n.puppet = null;
    n.base0 -= 70;
    d.refreshBases();
    if (quiet) n.relation = Math.min(n.relation, 0);
    else d.nudge(n.iso, -50);
    if (!quiet) this.markClientEnd(n, 'toppled', null);
    const leader = d.newLeader(n.iso);
    if (quiet) return;
    this.prompts.push({ type: 'info', title: `${n.name}: your government has fallen`, text: `Insurgents toppled the government you installed in ${n.name}. ${leader.title} ${leader.name} now leads a hostile regime.` });
    this.log(`Insurgents toppled the government you installed in ${n.name}. ${leader.title} ${leader.name} now leads a hostile regime.`, 'bad');
  },

  /** Hand occupied land back: your population and economy shrink, and the map changes back. */
  releaseLand(o, how = 'ended') {
    const e = this.economy;
    o.ended = this.month;
    o.endHow = how;
    const share = Math.min(0.9, o.pop / Math.max(1, e.population));
    e.cede(share);
    o.lost = true;
    const me = this.country.stats.iso3;
    const type = o.kind === 'annex' ? 'annex' : 'territory';
    const mine = this.mapChanges.filter((c) => c.iso === o.iso && c.by === me && c.type === type);
    const ch = mine.find((c) => o.share && Math.abs(c.f - o.share) < 1e-9) || mine[0];
    this.mapChanges = this.mapChanges.filter((c) => c !== ch);
    this.dropOccupiedPeople?.(o); // its people go with it, and those who fled can go home
    return ch;
  },
  /** An annexed country comes back. */
  restoreNation(o, { relation, base0 }) {
    const d = this.diplomacy;
    const n = o.nation;
    n.stats = { ...n.stats, population: o.pop, gdp: o.gdp };
    n.gdp = o.gdp;
    n.relation = relation;
    n.base0 = Math.min(n.base0, 0) + base0;
    n.puppet = null;
    d.nations[n.iso] = n;
    delete this.annexed[n.iso];
    d.newLeader(n.iso);
    n.forces = this.nationForcesOf(n);
    d.refreshBases?.();
    return n;
  },
  /** A taken region goes back to the country it was taken from. */
  returnRegion(o, relation) {
    const d = this.diplomacy;
    const n = d.nations[o.iso];
    if (!n) return;
    n.stats = { ...n.stats, population: n.stats.population + o.pop, gdp: n.stats.gdp + o.gdp * 0.7 };
    n.gdp = n.stats.gdp;
    n.forces = this.nationForcesOf(n);
    d.nudge(n.iso, relation);
  },
  /** A taken region becomes a new country. */
  splitRegion(o, name) {
    const d = this.diplomacy;
    const me = this.country.stats.iso3;
    const parent = d.nations[o.iso];
    const base = parent?.stats || this.country.stats;
    const centre = this.splitCentre(o);
    name = (name || '').trim() || breakawayNames(o.iso, parent?.name ?? o.name, compassFrom(d.centre(o.iso) || [0, 0], centre))[0];
    let iso;
    do iso = `N${String(this.newSeq++).padStart(2, '0')}`; while (d.nations[iso]);
    const stats = { ...base, iso3: iso, population: o.pop, gdp: o.gdp, estimated: true };
    const neighbours = [o.iso, ...(d.neighbours(me, o.iso) ? [me] : [])];
    const n = d.addNation({ iso, name, stats, centre, neighbours, relation: 35 });
    n.forces = this.nationForcesOf(n);
    n.intel = 40;
    n.parent = o.iso;
    if (parent) { d.nudge(o.iso, -10); parent.base0 -= 10; d.refreshBases(); }
    // On the map: the region you held is now this country.
    const f = o.share || Math.min(0.5, o.pop / Math.max(1, (parent?.stats.population || 0) + o.pop));
    this.mapChanges.push({ type: 'split', iso: o.iso, by: me, f, newIso: iso, name, dir: o.dir || null });
    this.fx.push({ type: 'pulse', iso, color: '#5ad0ff' });
    o.newIso = iso;
    return n;
  },

  /** Occupied land breaks free. An annexed country comes back; a taken region returns to its old country. */
  breakAway(o) {
    this.releaseLand(o, 'broke');
    if (o.kind === 'annex' && o.nation) this.restoreNation(o, { relation: -70, base0: -60 });
    else this.returnRegion(o, -20);
    this.fx.push({ type: 'pulse', iso: o.iso, color: '#ff3b3b' });
    this.prompts.push({ type: 'info', urgent: true, title: `${o.kind === 'annex' ? o.nation?.name ?? o.name : o.name} has broken free`, text: o.kind === 'annex'
      ? `After years of insurgency, your forces could no longer hold ${o.nation?.name ?? o.name}. It has declared independence again, and it hates you.`
      : `Your forces have been driven out of ${o.name}. The region is back under its old government.` });
    this.log(`${o.name} broke free of your rule.`, 'bad');
  },
};
