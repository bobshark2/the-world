// Armed forces, generals and wars.
//
// Every country has military power from its real defence spending (built up into equipment over
// the years), its troops and its technology (income per person). You don't fight battles: you
// appoint generals to commands and, when a campaign starts, put one of them in charge. Each month
// a war moves a "front" toward one side, depending on the forces committed, distance, the
// generals and luck. Casualties are counted in people.
import { DEFENCE } from './econConfig.js';
import { rand, useStream } from './rng.js';
import MILITARY from '../data/military.json' with { type: 'json' };
import { makeNameGenerator } from './names.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (list) => list[Math.floor(rand() * list.length)];

export const NUCLEAR = ['USA', 'RUS', 'CHN', 'GBR', 'FRA', 'IND', 'PAK', 'ISR', 'PRK'];
/** Military bases abroad as of early 2026 (Realism games): host countries for each. */
export const REAL_BASES = {
  USA: ['DEU', 'JPN', 'KOR', 'GBR', 'ITA', 'ESP', 'POL', 'ROU', 'TUR', 'GRC', 'BHR', 'QAT', 'KWT', 'ARE', 'SAU', 'DJI', 'PHL', 'AUS'],
  GBR: ['CYP', 'BHR', 'OMN', 'KEN', 'BRN', 'EST'],
  FRA: ['DJI', 'ARE', 'GAB'],
  RUS: ['BLR', 'ARM', 'TJK', 'KGZ'],
  CHN: ['DJI'],
  TUR: ['QAT', 'SOM'],
  JPN: ['DJI'],
  ITA: ['DJI'],
  IND: ['TJK'],
};
export const BASE_UPKEEP = 0.03; // % of GDP a year for each base you open
export const LANDLOCKED = ['AFG', 'AND', 'ARM', 'AUT', 'AZE', 'BLR', 'BTN', 'BOL', 'BWA', 'BFA', 'BDI', 'CAF', 'TCD', 'CZE', 'SWZ', 'ETH', 'HUN', 'KAZ', 'XKX', 'KGZ', 'LAO', 'LSO', 'LIE', 'LUX', 'MWI', 'MLI', 'MDA', 'MNG', 'NPL', 'NER', 'MKD', 'PRY', 'RWA', 'SMR', 'SRB', 'SVK', 'SSD', 'CHE', 'TJK', 'TKM', 'UGA', 'UZB', 'VAT', 'ZMB', 'ZWE'];

/** Years of defence budgets that make up a country's stock of equipment. */
const STOCK_YEARS = 8;
const WEAR = 0.08; // equipment worn out or obsolete each year

export function milData(stats) {
  const d = MILITARY[stats.iso3] || {};
  const spend = d.spend ?? 1.5;
  const troops = d.troops ?? Math.round(stats.population * 0.003);
  return { spend, troops };
}
export const quality = (gdpPerHead) => clamp((gdpPerHead / 50000) ** 0.3, 0.35, 1.3);
/** Fighting power from equipment ($), troops and technology. */
export function power(equipment, troops, gdpPerHead) {
  return Math.max(0.01, (Math.max(0, equipment) / 1e9) ** 0.6 * (Math.max(0, troops) / 1e4) ** 0.4 * quality(gdpPerHead));
}
/** How far a country can project force (0 = only next door, 1 = anywhere). */
export function reach(equipment, landlocked) {
  return clamp(Math.log10(Math.max(1, equipment / 1e9)) / 3.4, 0, 1) * (landlocked ? 0.6 : 1);
}
/** Share of power that arrives at a distant war. */
export function projection(distanceKm, neighbor, r) {
  if (neighbor) return 1;
  return 1 / (1 + distanceKm / (600 + 9000 * r));
}

/** A foreign country's forces (they don't change much over a game). */
export function nationForces(n) {
  const { spend, troops } = milData(n.stats);
  const perHead = n.stats.gdp / Math.max(1, n.stats.population);
  const equipment = (spend / 100) * n.stats.gdp * STOCK_YEARS;
  return {
    spend, troops, equipment,
    nuclear: NUCLEAR.includes(n.iso),
    landlocked: LANDLOCKED.includes(n.iso),
    power: power(equipment, troops, perHead),
    reach: reach(equipment, LANDLOCKED.includes(n.iso)),
    perHead,
  };
}

// ---------- Generals ----------
export const COMMANDS = {
  chief: { label: 'Chief of Defence', rank: 'General', blurb: 'Runs the whole armed forces. Counts a little in every war.' },
  army: { label: 'Army', rank: 'General', blurb: 'Ground forces: invasions, taking and holding territory, defending the country.' },
  navy: { label: 'Navy', rank: 'Admiral', blurb: 'Blockades (forcing trade) and fighting far from home.' },
  air: { label: 'Air Force', rank: 'Air Marshal', blurb: 'Air strikes and air defence. Counts in every war, most in punitive strikes.' },
  special: { label: 'Special Forces', rank: 'General', blurb: 'Toppling governments and fighting insurgents.' },
};
export const COMMAND_KEYS = Object.keys(COMMANDS);

export const TRAITS = {
  aggressive: { label: 'Aggressive', blurb: 'Attacks hard: faster progress, more of your soldiers killed.', attack: 2, losses: 1.25 },
  cautious: { label: 'Cautious', blurb: 'Fewer losses, slower progress.', defence: 1, losses: 0.75, pace: 0.8 },
  logistician: { label: 'Logistician', blurb: 'Keeps supplies moving: cheaper wars, better far from home.', logistics: 2, cost: 0.8 },
  beloved: { label: 'Beloved by the troops', blurb: 'Soldiers fight harder for them.', leadership: 2 },
  brutal: { label: 'Brutal', blurb: 'Wins fast, but civilians suffer and scandals follow.', pace: 1.15, civilians: 2.2, scandal: true },
  ambitious: { label: 'Ambitious', blurb: 'Hungry for fame. Gains popularity fast; less loyal to you.', loyalty: -3, fame: 1.6 },
  loyalist: { label: 'Loyalist', blurb: 'Utterly loyal to you.', loyalty: 3 },
  media: { label: 'Media darling', blurb: 'Victories lift your approval more.', fame: 1.3, rally: 1.5 },
  oldSchool: { label: 'Old school', blurb: 'Solid in defence, slow to adapt.', defence: 1, logistics: -1 },
  coin: { label: 'Counter-insurgency expert', blurb: 'Better at toppling governments and holding them down.', regime: 1.3 },
  amphibious: { label: 'Amphibious expert', blurb: 'Better at fighting across the sea.', overseas: 1.3 },
  reckless: { label: 'Reckless', blurb: 'Big gambles: results swing wildly.', swing: 2, attack: 1 },
};
const TRAIT_KEYS = Object.keys(TRAITS);

let nextGeneralId = 1;
/** After loading a save: new ids start above every id in it. */
export function bumpGeneralIds(min) { nextGeneralId = Math.max(nextGeneralId, min); }
export function makeGeneral(stats, nameGen, rankHint = 'General') {
  const stat = () => clamp(Math.round(5 + (rand() + rand() + rand() - 1.5) * 4), 1, 10);
  const traits = [pick(TRAIT_KEYS)];
  if (rand() < 0.45) { const t = pick(TRAIT_KEYS); if (!traits.includes(t) && !(t === 'aggressive' && traits.includes('cautious')) && !(t === 'cautious' && traits.includes('aggressive'))) traits.push(t); }
  return {
    id: nextGeneralId++,
    name: nameGen(),
    rank: rankHint,
    age: 46 + Math.floor(rand() * 17),
    attack: stat(), defence: stat(), logistics: stat(), leadership: stat(),
    loyalty: clamp(Math.round(6 + (rand() - 0.5) * 6), 1, 10),
    popularity: Math.round(10 + rand() * 30),
    traits,
    wars: 0, wins: 0,
  };
}
/** A general's stat including traits (1-12). */
export function gstat(g, key) {
  if (!g) return 4;
  return clamp(g[key] + g.traits.reduce((a, t) => a + (TRAITS[t][key] || 0), 0), 1, 12);
}
export const traitMul = (g, key) => (g ? g.traits.reduce((a, t) => a * (TRAITS[t][key] ?? 1), 1) : 1);
export const hasTrait = (g, t) => !!g?.traits.includes(t);

// ---------- Building your forces ----------
/** Countries with conscription in 2026 (universal or selective). */
export const CONSCRIPTION = {
  universal: ['PRK', 'KOR', 'ISR', 'TWN', 'SGP', 'FIN', 'EST', 'GRC', 'CYP', 'TUR', 'IRN', 'EGY', 'ERI', 'CUB', 'VNM', 'SYR', 'UKR', 'RUS', 'BLR', 'ARM', 'AZE', 'GEO', 'MNG', 'KAZ', 'UZB', 'TKM', 'TJK', 'KGZ', 'CHE', 'AUT', 'MMR', 'DZA', 'LAO', 'KHM', 'COL', 'VEN', 'BOL'],
  selective: ['NOR', 'SWE', 'DNK', 'LTU', 'LVA', 'THA', 'BRA', 'MEX', 'MAR', 'TUN', 'CHN', 'IDN', 'AGO', 'MOZ', 'SDN', 'CHL', 'PRY', 'ECU', 'PER', 'GTM', 'HRV'],
};
export const DRAFT = {
  none: { label: 'Volunteers only', size: 1, mood: 0, blurb: 'A professional force. Smaller, and nobody is forced to serve.' },
  selective: { label: 'Selective service', size: 1.7, mood: -1, blurb: 'Some young people are called up each year. More troops, cheaply.' },
  universal: { label: 'Universal service', size: 3, mood: -2.5, blurb: 'Everyone serves for a year or two. A huge army, taken out of the workforce. Unpopular unless people are used to it.' },
};
export const DOCTRINES = {
  balanced: { label: 'Balanced', blurb: 'Ready for anything, special at nothing.', atk: 1, def: 1, reach: 1 },
  territorial: { label: 'Territorial defence', blurb: 'Reserves, mines, fortified towns and guerrilla plans. Very hard to invade, and insurgents fight on if you lose. Weak at attacking, especially abroad.', atk: 0.75, def: 1.45, reach: 0.6 },
  expeditionary: { label: 'Expeditionary', blurb: 'Ships, transport planes and marines. Strikes far from home, but home defence suffers.', atk: 1.15, def: 0.9, reach: 1.35 },
};
/** Arms sellers: how good their kit is, and how friendly you must be. */
export const SELLERS = {
  USA: { quality: 1.3, min: 40 }, FRA: { quality: 1.2, min: 30 }, GBR: { quality: 1.2, min: 35 }, DEU: { quality: 1.2, min: 40 },
  ISR: { quality: 1.25, min: 40 }, KOR: { quality: 1.15, min: 25 }, RUS: { quality: 1, min: 20 }, CHN: { quality: 1, min: 20 },
  TUR: { quality: 0.95, min: 15 }, IND: { quality: 0.9, min: 20 }, IRN: { quality: 0.8, min: 30 },
};
export const ARMS_PACKAGES = [
  { key: 'small', label: 'Small order', pct: 0.25, months: 6 },
  { key: 'medium', label: 'Major order', pct: 0.75, months: 12 },
  { key: 'large', label: 'Huge order', pct: 2, months: 24 },
];
/** Countries that may station troops in yours. */
export const PROTECTORS = ['USA', 'RUS', 'CHN', 'FRA', 'GBR', 'TUR', 'IND'];
export const DEFAULT_SPLIT = { personnel: 0.45, equipment: 0.35, training: 0.2 };

// ---------- Your armed forces ----------
export class Military {
  constructor(stats, econ) {
    const { spend, troops } = milData(stats);
    this.iso = stats.iso3;
    this.landlocked = LANDLOCKED.includes(this.iso);
    this.nuclear = NUCLEAR.includes(this.iso);
    const budget = (econ.budget.defence / 100) * econ.gdp;
    this.equipment = budget * STOCK_YEARS;
    this.troops0 = Math.max(500, troops);
    this.troops = this.troops0;
    this.defence0 = Math.max(0.1, econ.budget.defence);
    this.spend0 = spend;
    this.namesUsed = new Set();
    this.nameGen = makeNameGenerator(stats, this.namesUsed);
    this.commands = {};
    for (const k of COMMAND_KEYS) {
      if (k === 'navy' && this.landlocked) continue;
      this.commands[k] = makeGeneral(stats, this.nameGen, COMMANDS[k].rank);
    }
    this.pool = Array.from({ length: 5 }, () => makeGeneral(stats, this.nameGen));
    this.stats = stats;
    this.draft0 = CONSCRIPTION.universal.includes(this.iso) ? 'universal' : CONSCRIPTION.selective.includes(this.iso) ? 'selective' : 'none';
    this.draft = this.draft0;
    this.split = { ...DEFAULT_SPLIT };
    this.doctrine = 'balanced';
    this.doctrineChange = null; // { to, at }: retraining takes time
    this.industry = 0; // domestic arms industry, 0-3
    this.industryBuild = null; // { level, at }
    this.deliveries = []; // { from, perMonth, monthsLeft }
    this.bases = []; // countries with troops based in yours
    this.abroad = []; // your bases in other countries: { iso, ready (month), paid }
  }
  get doc() { return DOCTRINES[this.doctrine]; }
  /** Training makes the same troops and kit worth more. */
  get quality() { return 0.8 + this.split.training; }
  /** Troops you'd have at today's spending and draft. */
  troopTarget(econ) {
    const money = Math.sqrt(Math.max(0.05, (econ.budget.defence / this.defence0) * (this.split.personnel / DEFAULT_SPLIT.personnel)));
    return Math.min(econ.population * 0.06, this.troops0 * money * DRAFT[this.draft].size / DRAFT[this.draft0].size);
  }
  get generals() { return [...Object.values(this.commands).filter(Boolean), ...this.pool]; }
  general(id) { return this.generals.find((g) => g.id === id) || null; }
  commandOf(g) { return Object.keys(this.commands).find((k) => this.commands[k] === g) || null; }

  /** Monthly: equipment builds up from the defence budget; troop numbers follow spending slowly. */
  step(econ) {
    const budget = (econ.budget.defence / 100) * econ.gdp;
    const buy = budget * (this.split.equipment / DEFAULT_SPLIT.equipment) * (1 + 0.12 * this.industry);
    let arriving = 0;
    for (const d of this.deliveries) { arriving += d.perMonth; d.monthsLeft--; }
    this.deliveries = this.deliveries.filter((d) => d.monthsLeft > 0);
    this.equipment += buy / 12 + arriving - this.equipment * WEAR / 12;
    // Draft changes move troop numbers within a year or two; money moves them slowly.
    const target = this.troopTarget(econ);
    this.troops += (target - this.troops) * (this.draft !== this.draft0 ? 0.06 : 0.01);
    econ.conscripts = Math.max(0, this.troops - this.troops0);
  }
  perHead(econ) { return econ.gdp / Math.max(1, econ.population); }
  /** Troops at home and ready: the army, plus a foreign legion, less peacekeepers abroad (defence.js). */
  get fielded() { return Math.max(0, this.troops + (this.legionTroops || 0) - (this.deployed || 0)); }
  /** Fighting power; `extra` adds troops (reservists called up). Combat experience makes everyone better. */
  power(econ, extra = 0) { return power(this.equipment, this.fielded + extra, this.perHead(econ)) * this.quality * (1 + DEFENCE.peace.qualityPer * (this.experience || 0)); }
  reach() { return clamp(reach(this.equipment, this.landlocked) * this.doc.reach, 0, 1); }

  /** Yearly: generals age and retire; new officers come up. */
  yearly() {
    const retired = [];
    for (const g of this.generals) g.age += 1;
    for (const [k, g] of Object.entries(this.commands)) {
      if (g && g.age >= 66) { retired.push({ g, command: k }); this.commands[k] = null; }
    }
    this.pool = this.pool.filter((g) => g.age < 64);
    while (this.pool.length < 6) this.pool.push(makeGeneral(this.stats, this.nameGen));
    return retired;
  }
}

// ---------- War goals ----------
export const WAR_GOALS = {
  punitive: { label: 'Punitive strikes', blurb: 'Air and missile strikes to punish their government. Short, few troops, limited losses.', difficulty: 0.5, intensity: 0.12, commit: 0.08, months: 3, vote: false, outrage: 8 },
  trade: { label: 'Force open their markets', blurb: 'Blockade and pressure until they sign a trade deal on your terms and drop their tariffs.', difficulty: 0.8, intensity: 0.3, commit: 0.2, months: 8, vote: true, outrage: 12 },
  territory: { label: 'Take territory', blurb: 'Seize a region with its people and economy: across a border, or from the sea with a landing.', difficulty: 1.0, intensity: 1, commit: 0.35, months: 10, vote: true, outrage: 25 },
  regime: { label: 'Change their government', blurb: 'Invade and install a friendly leader. They become your client state, though insurgents may fight on.', difficulty: 1.3, intensity: 0.8, commit: 0.35, months: 8, vote: true, outrage: 20 },
  liberate: { label: 'Free occupied land', blurb: 'Drive them out of land they seized during the game, including any of yours. It goes back to its people, or to you. Resistance fighters there help.', difficulty: 0.9, intensity: 0.7, commit: 0.3, months: 8, vote: true, outrage: 0 },
  annex: { label: 'Annex the country', blurb: 'Conquer and absorb the whole country. Only small countries, and the world will be outraged.', difficulty: 1.6, intensity: 0.8, commit: 0.4, months: 10, vote: true, outrage: 40 },
};
export const COMMIT_LEVELS = [
  { key: 'limited', label: 'Limited', factor: 0.6, blurb: 'Fewer troops: lower losses and cost, slower going.' },
  { key: 'major', label: 'Major', factor: 1, blurb: 'A serious commitment.' },
  { key: 'total', label: 'All-out', factor: 1.7, blurb: 'Everything you have: faster, but costly and exhausting.' },
];

/**
 * One war. Sides are 'player' or a country code. progress runs from -100 (attacker beaten) to
 * 100 (attacker wins its goal).
 */
export class War {
  constructor({ id, attacker, defender, goal, commit = 'major', month, commander = null, foeGeneral = null, label }) {
    Object.assign(this, { id, attacker, defender, goal, commit, start: month, commander, foeGeneral, label });
    this.progress = 0;
    this.months = 0;
    this.killed = { attacker: 0, defender: 0, civilians: 0 };
    this.cost = 0; // what it cost you, in dollars
    this.allies = { attacker: [], defender: [] }; // countries that joined
    this.aid = { attacker: 0, defender: 0 }; // arms sent by outsiders (power units)
    this.over = false;
    this.result = null; // 'win' | 'loss' | 'peace' | 'ceasefire'
  }
  get playerSide() { return this.attacker === 'player' ? 'attacker' : this.defender === 'player' ? 'defender' : null; }
}

/**
 * Advance a war one month.
 * a, b: { power, troops, perHead, general, support: {air, army, navy, special, chief} } for attacker
 * and defender; dist: projection factor for the attacker.
 * Returns what happened this month.
 */
export function fightMonth(w, a, b, proj) {
  const goal = WAR_GOALS[w.goal];
  const commit = COMMIT_LEVELS.find((c) => c.key === w.commit) || COMMIT_LEVELS[1];
  const ga = a.general;
  const gb = b.general;
  // Generals: the commander counts most, the relevant command chiefs a little.
  const skill = (g, key) => (gstat(g, key) - 5) * 0.05;
  const sup = (s, keys) => keys.reduce((acc, k) => acc + (s?.[k] ? (gstat(s[k], 'attack') + gstat(s[k], 'leadership') - 10) * 0.012 : 0), 0);
  const keysFor = { punitive: ['air', 'chief'], trade: ['navy', 'air', 'chief'], territory: ['army', 'air', 'chief'], regime: ['special', 'army', 'chief'], liberate: ['army', 'special', 'chief'], annex: ['army', 'special', 'chief'] }[w.goal];
  let atk = a.power * (goal.commit * commit.factor * 2.5) * proj
    * (1 + skill(ga, 'attack') + skill(ga, 'leadership') + 0.6 * skill(ga, 'logistics') * (proj < 1 ? 1 : 0.3) + sup(a.support, keysFor));
  if (w.goal === 'regime' || w.goal === 'annex') atk *= traitMul(ga, 'regime');
  // Landing from the sea: costly, unless air power shields the beaches.
  const land = w.amphibious ? amphibious(w, a, b, proj) : null;
  if (land) atk *= land.attack * (1 + sup(a.support, ['navy']));
  if (proj < 0.8) atk *= traitMul(ga, 'overseas');
  atk += w.aid.attacker;
  // Defenders fight at home with everything, dug in.
  let def = b.power * (w.goal === 'punitive' ? 0.35 : 1) * 1.4
    * (1 + skill(gb, 'defence') + skill(gb, 'leadership') + sup(b.support, ['army', 'air', 'chief']) * 0.7);
  if (b.nuclear && w.goal !== 'punitive') def *= 1.8; // nobody pushes a nuclear power too far
  if (a.doctrine) atk *= DOCTRINES[a.doctrine].atk;
  if (b.doctrine) def *= DOCTRINES[b.doctrine].def;
  def += w.aid.defender;
  for (const x of w.allies.attacker) atk += x.power * 0.5;
  for (const x of w.allies.defender) def += x.power * 0.5;
  const ratio = atk / Math.max(0.01, def);
  // The front moves toward whoever is stronger, against the difficulty of the goal.
  const pace = traitMul(ga, 'pace') * (w.goal === 'punitive' ? 2.4 : 1) * commit.factor ** 0.5;
  const swing = 9 * traitMul(ga, 'swing');
  const step = 11 * pace * Math.tanh(Math.log(ratio / (goal.difficulty * (w.region?.difficulty ?? 1)))) + (rand() + rand() - 1) * swing;
  w.progress = clamp(w.progress + step, -100, 100);
  w.months += 1;

  // Casualties: more when the sides are evenly matched and the fighting is intense.
  const even = (4 * ratio) / (1 + ratio) ** 2;
  const troopsIn = a.troops * goal.commit * commit.factor + b.troops * Math.min(1, 0.25 + goal.commit) ;
  const deaths = troopsIn * 0.011 * goal.intensity * (0.25 + even) * (0.7 + rand() * 0.6);
  const aShare = 1 / (1 + ratio ** 0.9);
  let killedA = deaths * aShare * traitMul(ga, 'losses') * (1 - (gstat(ga, 'leadership') - 5) * 0.03);
  let killedB = deaths * (1 - aShare) * traitMul(gb, 'losses');
  if (w.goal === 'punitive') { killedA *= 0.05; }
  if (land) killedA *= land.losses;
  const civilians = (killedA + killedB) * (w.goal === 'punitive' ? 0.5 : 0.15) * traitMul(ga, 'civilians');
  killedA = Math.round(killedA);
  killedB = Math.round(killedB);
  w.killed.attacker += killedA;
  w.killed.defender += killedB;
  w.killed.civilians += Math.round(civilians);
  return { ratio, step, killedA, killedB, civilians: Math.round(civilians), even };
}

/** Air superiority over the landing zone, 0 (none) to 1 (total), from both sides' strength in reach. */
export function airEdge(a, b, proj) {
  const airChief = a.support?.air ? (gstat(a.support.air, 'attack') + gstat(a.support.air, 'logistics') - 10) * 0.04 : 0;
  const mine = a.power * proj * (1 + airChief) * (a.doctrine ? DOCTRINES[a.doctrine].reach : 1);
  return clamp(Math.log(mine / Math.max(0.01, b.power)) / Math.log(6), 0, 1); // 6x their strength: total control of the air
}
/**
 * An invasion from the sea. Getting ashore is the hard part: until a beachhead is secure
 * (progress under 20) the attack is much weaker and far bloodier; after that, supply by sea
 * still drags. Air superiority offsets most of it.
 */
export function amphibious(w, a, b, proj) {
  const edge = airEdge(a, b, proj);
  const beach = w.progress < 20;
  return {
    edge,
    beach,
    attack: beach ? 0.4 + 0.55 * edge : 0.75 + 0.22 * edge,
    losses: beach ? 1 + 1.6 * (1 - edge) : 1 + 0.4 * (1 - edge),
  };
}

/** Odds estimate for the campaign planner: runs the war many times, quietly. */
export function estimate(make, runs = 60) {
  let wins = 0;
  let months = 0;
  let mine = 0;
  let theirs = 0;
  let civ = 0;
  const saved = useStream({ seed: 12345, state: 12345 }); // the same odds every time, without touching the game's stream
  try {
    for (let i = 0; i < runs; i++) {
      const { w, a, b, proj, limit } = make();
      while (!w.over && w.months < limit) {
        fightMonth(w, a, b, proj);
        if (w.progress >= 100) { wins++; w.over = true; }
        else if (w.progress <= -100) w.over = true;
      }
      months += w.months;
      mine += w.killed.attacker;
      theirs += w.killed.defender;
      civ += w.killed.civilians;
    }
  } finally { useStream(saved); }
  return { chance: wins / runs, months: months / runs, mine: mine / runs, theirs: theirs / runs, civilians: civ / runs };
}
