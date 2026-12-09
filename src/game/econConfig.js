// Every tuning number of the economy in one place. The formulas stay in economy.js, programs.js,
// society.js and sectors.js; they read their coefficients from here. Units are in the comments.
// Change a number here and every system that uses it follows (and the bill forecast with it).

export const CORE = {
  productivityGrowth: 0.015, // per year, at starting policy (GDP also grows with the workforce)
  normalGdpGrowth: 0.025, // what voters consider normal growth
  basePopGrowth: 0.009, // per year
  startApproval: 55,
  carbonRevenue: 0.004, // share of GDP per carbon-tax model level
  subsidyCost: 0.0015, // share of GDP per buyer-subsidy level
  rateLag: 7, // months for interest-rate changes to take (most of their) effect
  debtRateLag: 36, // months for long government debt to be refinanced
  maxStartInflation: 80,
  baseErosion: 0.9, // tax bases shrink by this × rate² (avoidance, evasion, less activity)
};

/** Taxes: base = share of GDP taxed; jobs/growth/mood = harm per point of rate. */
export const TAXES = [
  { key: 'income', label: 'Income tax', base: 0.45, nominal: 15, jobs: 0.10, growth: 0.04, mood: 0.9 },
  { key: 'corporate', label: 'Corporate tax', base: 0.12, nominal: 20, jobs: 0.08, growth: 0.035, mood: 0.3 },
  { key: 'sales', label: 'Sales tax / VAT', base: 0.55, nominal: 10, jobs: 0.05, growth: 0.03, mood: 1.0 },
  { key: 'payroll', label: 'Payroll tax', base: 0.45, nominal: 8, jobs: 0.16, growth: 0.03, mood: 0.5 },
];

/** One-off price shocks (points of inflation for 12 months) when a law changes. */
export const LAW_SHOCKS = {
  salesPerPoint: 0.4,
  minimumWage: 0.5, // per model level
  carbonTax: 0.3, // per model level
  fuelSubsidies: -0.25, // per level (subsidies hold prices down)
  tariffPass: 0.6, // share of the import-price rise that reaches prices
  basicIncome: 0.25, // per % of GDP paid out, capped below
  basicIncomeCap: [-4, 12],
  stateOwnershipDebt: 0.03, // share of GDP to buy (or raised by selling) one level of state companies
};

/** The monthly core of Economy.step. */
export const STEP = {
  // jobs
  minWageJobs: 0.8, welfareJobs: 0.15, infraJobs: -0.2, displacedJobs: 0.6,
  rateJobs: 0.35, cycleJobs: 1.0, jobsSpeed: 0.08, jobsNoise: 0.06,
  // inflation
  phillips: 0.5, deficitInflation: 0.08, cycleInflation: 0.8, inflSpeed: 0.2, inflNoise: 0.08,
  // growth
  cycleGrowth: 0.012, carbonGrowth: -0.0015, eduGrowth: 0.0012, infraGrowth: 0.0015,
  // debtDrag: growth lost once debt is past `above` × what the country can carry (credit.debtCapacity × room),
  // building up over the next `ramp` points.
  hollowAdmin: 0.002, rateGrowth: -0.005, debtDrag: { above: 1, ramp: 80, size: 0.005 },
  shutdownGrowth: -0.015, highInflationGrowth: 0.0005, growthNoise: 0.004,
  // How far the real-rate gap (real rate − neutral) can push growth, jobs and the cycle. At 200% inflation the
  // raw gap is about −190: uncapped, negative real rates looked like a boom.
  realGapClamp: [-6, 10],
  // Above `above`% inflation, prices stop working: shortages, barter, capital flight. Growth lost per year
  // = quad × (inflation − above)², capped at `max` (on top of highInflationGrowth). Firms also shed workers:
  // `jobs` points of unemployment per unit of that drag.
  hyperDrag: { above: 30, quad: 0.000006, max: 0.15, jobs: 25 },
  // people
  immigrationPop: 0.0015, taxMoodPop: 0.0003, unemploymentPop: 0.0006, retirementLabour: 0.012,
  hoursElasticity: 0.45, hoursSpeed: 0.08,
};

/** Approval: what everyone shares, and how each group weighs prices. */
export const APPROVAL = {
  education: 0.6, health: 0.4, healthGap: 12, lawPenalty: 4,
  unemployment: 2.5, growth: 150, debt: { over: 60, per: 0.15, max: 15 },
  inflationAbove: 1.0, inflationTail: 0.15, deflation: 1.5, painClamp: [-8, 25],
  painWeight: { low: 1.25, middle: 1, upper: 0.85, rich: 0.6 },
  fairness: { cap: 15, per: 0.12 }, // most people like taxing the top (up to a point)
  // Policies the public at large has views on (lawPenalty), and how much each counts.
  lawKeys: {
    minimumWage: 1, retirementAge: 1, immigration: 1, carbonTax: 1, healthcare: 1,
  },
  // Newer issues the public also has views on: crime, tax structure, unions and energy. They count for less,
  // getting closer to the public earns only half as much as moving away costs, and the total gain is capped
  // (in approval points), so no slider is a free source of popularity.
  lawKeysMore: {
    policeSize: 0.25, mandatoryMinimums: 0.2, surveillance: 0.2, profiling: 0.2,
    unionRights: 0.25, wealthTax: 0.2, taxEnforcement: 0.15,
    renewables: 0.25, drilling: 0.2, nuclear: 0.2,
  },
  lawMoreGain: 0.5,
  lawMoreCap: 2,
};

/**
 * Fiscal multiplier: changing program spending moves demand in the short run. Output shifts by
 * mult × (spending − its recent level) % of GDP, where mult = base, plus `slack` when unemployment is
 * above its natural level (up to 3 points), plus `zlb` when the policy rate is near zero (the bank can't
 * offset it). The recent level catches up over `fade` months, so the effect wears off; `okun`: points of
 * unemployment per 1% of output; `speed`: how fast output follows.
 * Services: approval per % of GDP that welfare, infrastructure and administration differ from 2026
 * (cuts count fully; increases count for `gain` of that).
 */
/**
 * Totalitarian and one-party states (regime.js).
 * purge: the Central Committee turns on you when its average loyalty (−1..1) falls below `loyalty`, or public
 *   mood below `mood`; checked monthly with `chance`, at most every `every` months. Members weigh their own
 *   standing with you far more than the public mood (`moodWeight` per point above `mood`).
 * unrest (0–100): builds while mood is below `below` (`rise` per point a month), less where cameras and police
 *   are thick (× 1 − `fear` per level of surveillance and police above 'Normal'); fades `fall` a month
 *   otherwise. Protests break out at `warn`; at 100 an uprising.
 * crush: chance that ordering the security forces to clear the streets works: base, plus each faction's
 *   loyalty (0..1 scaled), plus police arms; capped at `max`.
 * estimate: public mood can't be polled. The shown range is ± `spread`, narrower by `perLevel` per level of
 *   surveillance, never under `min`; frightened people also flatter the regime (`flattery` × fear, 0..1).
 */
export const REGIME = {
  purge: { loyalty: -0.15, mood: 20, chance: 0.25, every: 6, moodWeight: 100 },
  unrest: { below: 30, rise: 0.12, fear: 0.12, fall: 3, warn: 60 },
  crush: { base: 0.3, security: 0.35, army: 0.25, arms: 0.05, max: 0.92 },
  estimate: { spread: 18, perLevel: 4, min: 4, flattery: 10 },
  // Tools of control (regime.js). Costs are % of GDP a year; growth is a yearly fraction.
  police: {
    cost: [0, 0.15, 0.35, 0.6], // secret police budget by level
    fear: 0.08, unrest: 0.14, // per level: more fear, slower unrest
    detect: 0.25, // per level: chance a Committee plot is found early (two more months to act)
    honest: 0.2, // per level: informants cut the flattery in the mood estimate
    grow: 18, // months between seats moving to the security faction, at level 2+ (faster at 3)
    capital: 10,
  },
  censor: { fear: 0.06, unrest: 0.1, growth: 0.0015, blind: 2, capital: 10 },
  cult: { decay: 0.3, build: 8, capital: 10, cost: 0.0005, mood: 0.06, stay: 0.004, unrest: 0.004, crisis: 12, irritate: 0.03 },
  // camps: arrest share of people taken; perPrisoner: yearly cost as a share of GDP per person
  camps: { arrest: 0.0008, unrestCut: 30, perPrisoner: 0.5, outrage: 3, leak: 0.004, amnesty: 0.5, capital: 10, terror: 0.15 },
  terror: { decay: 0.95, plotCut: 0.6 }, // a frightened elite plots less; fear fades 5% a month
  purge2: { // purges you order
    member: { n: 1, capital: 15 }, leaders: { n: 5, capital: 30 }, faction: { n: 99, capital: 60 },
    resent: 0.12, fearGain: 0.03, alarm: 0.08, techGrowth: -0.003, months: 24, gap: 3, factionGap: 12, obey: -0.3, prisoners: 40,
  },
  trial: { capital: 15, base: 0.5, police: 0.12, cult: 3, outrage: 2 },
  // The regime's economy and the world (regimeEcon.js). Growth: yearly fractions; costs: % of GDP a year.
  econ: {
    planDrag: 0.0015, // per state-ownership level above 2: plans waste effort
    sanctionDrag: 0.008, // × share of the world economy sanctioning you
    marketsGrowth: 0.002, // legal markets
    planCapital: 15, planSwitch: -0.006, // a new plan before five years are up wastes half-built projects
    food: { base: 0.2, wealth: 0.18, min: 0.2, max: 0.9, markets: 0.05, black: 0.15, aid: 0.02, sanctions: 0.1, speed: 0.1,
      badChance: 0.15, bad: 0.12, goodChance: 0.15, good: 0.05, hunger: 30 },
    famine: { at: 0.3, end: 0.4, warn: 0.42, deaths: 0.004, unrest: 2, cult: 0.5, mood: 6, aidFood: 0.15, aidCult: 8, importCost: 0.02, importFood: 0.12 },
    black: { base: 0.08, state: 0.07, hunger: 0.4, police: 0.03, markets: 0.1, max: 0.6, speed: 0.03, mood: 6, taxes: 2, irritate: 0.002 },
    markets: { crackCapital: 10, crackCut: 0.12, legalCapital: 25, legalGrowth: 0.004 },
    flee: { rate: 0.00004 },
    patron: { full: 0, cut: -30, askCapital: 15, maxAid: 6, switchCapital: 25, switchRelation: 20, newAid: 1, candidates: ['CHN', 'RUS', 'SAU', 'ARE', 'IRN', 'QAT'] },
    smuggle: { capital: 10, income: 0.6, risk: 0.02 },
    nuke: { startCapital: 30, programCost: 0.4, build: 36, testCapital: 15, cult: 6, rally: 8, leverage: 35, leverageDecay: 1, outrage: 8, patronAnger: 6,
      talkLeverage: 20, talkCapital: 15, aidPerLeverage: 0.04, lift: 3, disarmCapital: 30 },
  },
  // How it ends (regimeEnd.js): health, heirs, reform, and the world's dictatorships (monthly chances).
  end: {
    health: { from: 62, per: 0.0006, hit: 0.35, heal: 0.008, mortality: 0.00012, ageing: 0.09 }, // death: 0.4%/yr at 60, 4%/yr at 80
    heir: { capital: 15, familyAge: 34, protegeAge: 58, familyCult: 0.7, protegeCult: 0.35 },
    reform: { openCapital: 20, openUnrest: 10, partiesCapital: 30, gap: 12, electionIn: 12, coup: 0.05, coupLoyalty: -0.2 },
    world: { fall: 0.0009, die: 0.0005, slide: 0.00015, slideGdp: 15000, bigGdp: 3e11 },
  },
};

/** The independent bank's habits. Gaps to its rule smaller than `gradual` points are closed `smooth` a month
 *  (banks move in small steps); calm: no hike while inflation is falling and within this many points of target. */
export const BANK = { smooth: 0.3, gradual: 1, calm: 2, maxStep: 0.12 }; // maxStep: biggest monthly move, share of the rate (at least 0.5)

export const FISCAL = {
  // scar: share of output held below potential by spending cuts that becomes permanent, per year
  // (hysteresis: idle workers lose skills, firms put off investment). Only for cuts.
  base: 0.8, slack: 0.5, zlb: 0.5, zlbRate: 1, fade: 48, okun: 0.45, speed: 0.12, scar: 0.35,
  services: { welfare: 2.0, infrastructure: 1.0, admin: 0.8, defence: 0.2 }, gain: 0.4,
};

/** Business cycle and credit. */
export const CYCLE = {
  period: 96, damping: 0.12, noise: 0.006, rateNudge: 0.0015,
  creditBuild: 0.02, creditDecay: 0.012, creditRate: 0.002,
};

/** Who pays what (share of income per point of tax), and who gets benefits. society.js. */
export const BURDEN = {
  income: { low: 0.45, middle: 0.85, upper: 1.15, rich: 1.35 },
  payroll: { low: 1.0, middle: 1.0, upper: 0.85, rich: 0.35 },
  sales: { low: 0.9, middle: 0.75, upper: 0.6, rich: 0.35 },
  corporate: { low: 0, middle: 0, upper: 0.05, rich: 0.35 },
  topTax: { low: 0, middle: 0, upper: 0, rich: 0.6 },
};
export const SOCIETY = {
  carbonBurden: { low: 0.6, middle: 0.45, upper: 0.3, rich: 0.15 }, // % of income per carbon-tax level
  welfareShare: { low: 0.55, middle: 0.3, upper: 0.12, rich: 0.03 },
  inflationHit: { low: 1.2, middle: 0.8, upper: 0.4, rich: 0 }, // how far wages lag surprise inflation
  // Very high inflation erodes real incomes even once it is expected (wages are set too rarely to keep up):
  // share of income lost per month per point of inflation above `above`, × inflationHit.
  hyperErosion: { above: 25, per: 0.00012 },
  wageCatchUp: 0.03, // per month, before union rights (see LABOUR)
  // Each group judges its take-home pay against what it expects: growth of `expectGrowth` a year, while
  // the expectation also slides toward what it actually gets (closing 1/`habit` of the gap a month),
  // so years of slow growth sour moods without dragging them down forever.
  expectGrowth: 0.015, habit: 96,
  ownShare: { low: 0.35, middle: 0.65, upper: 0.8, rich: 0.95 },
  // The top-earner surcharge: who it falls on and how hard they dodge it. Above `free` points, top earners
  // also report less and some move abroad (flight, per (points above free / 100)²), so revenue peaks near 20%.
  topTax: { richShare: 0.05, avoidance: 0.9, flight: 4, free: 8 },
};

/** Wages and prices chase each other; unions make it stronger. */
export const LABOUR = {
  unionCatchUp: 0.006, // extra wage catch-up per union level
  wagePush: 0.15, // inflation points per 1% that wages run ahead of output
  strikeMood: -0.3, // a sector this unhappy can strike
};

/** Newer programmes (programs.js): yearly cost as % of GDP by level. */
export const COST_PCT = {
  taxEnforcement: [0, 0.05, 0.12, 0.2], // tax inspectors
  childBenefit: [0, 0.3, 0.7, 1.2, 1.8],
  publicHousing: [0, 0.15, 0.35, 0.7, 1.2],
  renewables: [0, 0.1, 0.25, 0.5, 0.8],
  fuelSubsidies: [0, 0.3, 0.8, 1.6],
  refugees: [0, 0.02, 0.06, 0.12],
  tuition: [0, 0.2, 0.4, 0.7],
  policeSize: [0.4, 0.7, 1.0, 1.4, 1.9],
  policeArms: [0, 0, 0, 0.08, 0.2], // armoured vehicles, riot gear, training
  surveillance: [0, 0.03, 0.08, 0.15],
  mandatoryMinimums: [0, 0.12, 0.3, 0.55], // prisons fill up: places, guards, building
  drugPolicy: [0.1, 0.02, 0, 0], // prisons full of drug offenders
  nuclear: [0, 0, 0.2], // building new plants
};
export const PROGRAMS = {
  replacement: [0.1, 0.3, 0.5, 0.65, 0.8], // share of a lost wage that unemployment benefits pay
  adultShare: 0.75, // who gets a basic income
  labourShare: 0.55, // wages as a share of GDP
  // Basic income: people work less when it's large next to pay.
  ubiLabour: 0.35, // share of hours lost at a basic income equal to average pay (people work less)
  ubiPrices: 0.1, // lasting inflation points per % of GDP paid that taxes don't cover (more money, same goods)
  ubiMax: 5000,
  typicalHours: 42, // a normal week with no legal limit
  hoursBite: 0.6, // how much of a lower cap shows up in average hours
};

/** Monthly effects of newer policies (programs.js policyEffects), per level or unit vs 2026. */
export const EFFECTS = {
  // crackdown: per level that police arms, surveillance, profiling and mandatory sentences sit above 2026
  // (tourists and investors avoid a police state).
  growth: { capitalGains: -0.00015, wealthTax: -0.001, competition: 0.0005, stateOwnership: -0.0015, rd: 0.002, edu: 0.0006, green: 0.0003, fuelSubsidies: -0.0004, skilledVisas: 0.0005, foreignInvestment: -0.0008, nuclearGreen: 0.0004, crime: -0.00003, crackdown: -0.0005 },
  unemployment: { unemploymentBenefits: 0.2, unionRights: 0.25, stateOwnership: -0.15, hoursCut: -0.04 },
  inflation: { competition: -0.15 },
  pop: { skilledVisas: 0.0003, refugees: 0.0002 }, // child benefit works through births (FAMILY)
  terms: {
    // Civil liberties: the young, minorities and poorer neighbourhoods bear the brunt of hard policing.
    low: { childBenefit: 1.2, unemploymentBenefits: 2.5, unionRights: 1, publicHousing: 0.8, tuition: 0.5, fuelSubsidies: 1.3, stateOwnership: 0.8, mandatoryMinimums: -1, profiling: -1.8, policeArms: -1.2, surveillance: -0.6, hoursCut: 0.2, wealthTax: 0.5, competition: 0.4 },
    middle: { taxEnforcement: -0.6, childBenefit: 0.8, fuelSubsidies: 0.8, foreignBuyers: 0.8, mortgageRules: -0.8, tuition: 1, skilledVisas: -0.3, hoursCut: 0.2, wealthTax: 0.5, inheritanceTax: -0.06, profiling: -0.7, policeArms: -0.5, surveillance: -0.5 },
    upper: { taxEnforcement: -1, unionRights: -0.5, stateOwnership: -0.5, inheritanceTax: -0.1, capitalGains: -0.03, hoursCut: 0.05 },
    rich: { taxEnforcement: -2, unionRights: -2, stateOwnership: -2, wealthTax: -4, inheritanceTax: -0.12, capitalGains: -0.12, competition: -1.2, foreignBuyers: -0.8, hoursCut: -0.12 },
  },
  common: { surveillance: -0.4, pressFreedom: -0.4, crime: 0.22, crimeClamp: [-10, 20] },
  stocks: { rd: 60, edu: 120, green: 60 }, // months for each to build up
};

/** Revenue of the newer taxes (programs.js), as shares of GDP. */
export const NEW_TAXES = {
  capitalGains: { base: 0.03, flight: 0.9 },
  wealthTax: { leave: 0.22, floor: 0.2 },
  inheritanceTax: { base: 0.01, avoid: 0.6 },
  drugTax: 0.0012,
};

/** Crime (programs.js): drivers in log-points relative to 2026. */
export const CRIME = {
  unemployment: 0.025, poverty: -0.3, povertyClamp: [-0.2, 0.3],
  policeSize: -0.09, policeArms: -0.03, surveillance: -0.05, profiling: -0.02,
  mandatoryMinimums: -0.035, judgeLenient: -0.04, judgeHarsh: 0.03,
  drug: [0.02, 0, -0.02, -0.04], // harsh laws feed gangs; legal drugs starve them
  welfare: -0.015,
  speed: 0.04, noise: 0.6, range: [30, 300],
};

/**
 * Prisons and due process (justice.js). Prisoners are a stock: arrests flow in, releases flow out, and the
 * start of a game is the steady state. Rates per level of each policy (stored level index).
 */
export const JUSTICE = {
  stay: 24, // months an average prisoner is held, at the start
  // Arrests, as a multiple of the start, by due process (full → suspended), anti-gang law and fast-track courts.
  arrests: { dueProcess: [1, 1.3, 1.7, 2.2], gangLaw: [1, 1.3], courtFastLane: [1, 1.12, 1.25], police: 0.08, crimeElasticity: 0.7 },
  // Release rate, as a multiple: without bail or trials people stay inside; packed prisons release early.
  release: { dueProcess: [1, 0.85, 0.7, 0.55], courtFastLane: [1, 1.05, 1.1], crowdedEarly: 0.35, crowdedAt: 1.6, suspendedAt: 3 },
  // Share of new prisoners who did nothing (mistaken identity, a tattoo, a denunciation).
  innocent: { dueProcess: [0.02, 0.05, 0.1, 0.15], gangLaw: 0.03, courtFastLane: -0.01 },
  innocentRelease: [3, 2, 1.4, 1], // innocents get out faster where courts still work
  capacity: [0.85, 1, 1.45, 2.6], // prison places by level (underfunded → mega-prisons), times the start
  buildMonths: 14, // building new prisons (CECOT took seven months; most take years)
  // Locking up those who commit crime: log-points of crime per log-point more guilty prisoners, times
  // how much of the country's crime is organised gangs (gangs in GANGS of justice.js).
  incapacitation: 0.35,
  gangLawBoost: 0.4, // the anti-gang law targets exactly the people doing the crime
  crowdedCrime: 0.25, // log-points per unit of occupancy above crowdedFrom: prisons as gang schools
  crowdedFrom: 1.3,
  // Yearly cost per extra prisoner and per extra place, as a multiple of GDP per person.
  costPerPrisoner: 0.55, costPerPlace: 0.3,
  fastLaneCost: [0, 0.03, 0.08], // % of GDP: more judges and courtrooms
  labour: 0.8, // share of extra prisoners who would otherwise work
  growthDue: -0.0006, // growth a year per level of due process removed (investors want courts)
  // Approval: civil liberties (low earners' neighbourhoods are where the sweeps happen).
  terms: { low: { dueProcess: -0.7, gangLaw: -0.5 }, middle: { dueProcess: -0.25 } },
  innocentMood: 2.5, // low earners' approval lost per 0.1% of the population held innocent
  foreign: 5, // democracies' regard, per level of due process removed (once)
};

/**
 * Births (births.js). The fertility rate (children per woman) drifts down over the years, faster in poorer
 * countries; family policies and the economy push it up or down. Policy effects in log-points per level.
 */
export const FAMILY = {
  trend: { rich: 0.006, mid: 0.012, poor: 0.016 }, // share a year the fertility rate drifts down
  floor: 0.6,
  policy: { childBenefit: 0.015, parentalLeave: 0.012, childcare: 0.02, familyTax: 0.015, ivf: 0.012, familyHousing: 0.015, babyBonus: 0.008 },
  policyCap: 0.25, // all of them together can't raise fertility by much more than this (log-points)
  unemployment: -0.012, // per point above the start
  housing: -0.25, // per log-point that home prices rose against incomes
  speed: 1 / 18, // monthly pull toward the target
  tempo: { up: 0.03, down: -0.02, fade: 1 / 18 }, // a baby bonus brings births forward, per level
  birthsPerChild: 0.0065, // births per person a year, per child per woman (a typical age structure)
  adultAge: 20, // when the babies join the workforce
  babyBonus: [0, 0.05, 0.25, 0.8], // per birth, as a multiple of GDP per person
  cost: { parentalLeave: [0, 0.1, 0.25, 0.45, 0.8], childcare: [0, 0.3, 0.6, 1.0], familyTax: [0, 0.2, 0.5, 0.9], ivf: [0, 0.03, 0.08], familyHousing: [0, 0.1, 0.3] },
  labour: { childcare: 0.004, parentalLeave: -0.002 }, // workforce share per level (parents at work, or at home)
  terms: {
    low: { childcare: 0.6, parentalLeave: 0.4, babyBonus: 0.3 },
    middle: { childcare: 0.8, parentalLeave: 0.6, familyTax: 0.6, familyHousing: 0.5, ivf: 0.3, babyBonus: 0.2 },
    upper: { familyTax: 0.5, parentalLeave: 0.2 },
    rich: { familyTax: 0.2 },
  },
  crisis: 1.3, // "lowest-low" fertility: a birth crisis
};

/**
 * Modern social problems (situations.js): drug overdoses, young people's mental health, obesity, and AI
 * taking over work. Each measure drifts with the calendar and moves toward a target that policy pushes
 * (log-points per level vs the start). Costs are % of GDP a year by level.
 */
export const SOCIAL = {
  speed: 1 / 24, // monthly pull toward the target
  // How problems feed each other (log-points of the target), see the drivers in situations.js.
  links: {
    aiOverdose: 4, // per share of workers who lost jobs to AI and are still looking
    aiMind: 6,
    mindOverdose: 0.015, // per point of young people's depression or anxiety above the start
    housingMind: 0.25, // per log of home prices to incomes, vs the start
    povertyOverdose: -0.8, // per log of the low-paid's real take-home vs a normal rise
    povertyObesity: -0.4,
    povertyMind: -0.3,
    mindBirths: -0.012, // fertility, per point of young people's depression or anxiety above the start
    clamp: 0.15,
  },
  overdose: {
    // deaths per 100,000 a year
    drift: { before: 0.02, after: 0, until: 2023 }, // a year, rich and middle-income countries
    policy: { harmReduction: -0.12, addictionCare: -0.15, borderEnforcement: -0.03 },
    unemployment: 0.02, // per point above the start
    wave: { chance: 0.006, size: [0.2, 0.45] }, // a new synthetic drug arrives (a month, where it can)
    labour: 15, // people out of work per death a year (addiction)
    crime: 0.006, // log-points of crime per death per 100,000 above the start
    mood: 0.12, // everyone's approval per death per 100,000 above the start
    cost: { harmReduction: [0, 0.01, 0.03], addictionCare: [0, 0.05, 0.15] },
    terms: { low: { addictionCare: 0.3, harmReduction: 0.2 }, middle: { harmReduction: -0.4 } },
    crisis: 15, // deaths per 100,000: a national emergency
  },
  mind: {
    // share of young people (15–24) with depression or anxiety, %
    drift: { from: 2012, until: 2032, rich: 0.02, mid: 0.015, poor: 0.005 }, // a year: smartphones and social media
    policy: { phoneBan: -0.04, socialMediaAge: -0.06, mentalHealth: -0.05 },
    unemployment: 0.01,
    labour: 0.0015, // workforce lost per point above the start (young people too ill to work or study)
    growth: -0.00015, // a year, per point above the start (learning lost)
    middleMood: 0.15, // parents' approval per point above the start
    cost: { mentalHealth: [0, 0.08, 0.2] },
    terms: { low: { socialMediaAge: -0.3, mentalHealth: 0.3 }, middle: { phoneBan: 0.5, socialMediaAge: 0.3, mentalHealth: 0.4 } },
    crisis: 25,
  },
  obesity: {
    // adults who are obese, %
    drift: { rich: 0.006, mid: 0.012, poor: 0.015 }, // a year
    policy: { sugarTax: -0.03, weightDrugs: -0.1 },
    drugsFrom: 2021, drugsFull: 4, // weight-loss drugs exist from 2021 and take years to reach people
    health: 0.03, // % of GDP in health costs per point above the start
    labour: 0.001, // per point above the start
    sugarRevenue: 0.08, // % of GDP per level
    cost: { weightDrugs: [0, 0.1, 0.4] },
    terms: { low: { sugarTax: -0.5, weightDrugs: 0.3 }, middle: { weightDrugs: 0.4, sugarTax: -0.2 } },
    crisis: 35,
  },
  ai: {
    // share of work done by AI (0..1): an S-curve in the calendar year
    from: 2023, mid: 2032, width: 2.5, cap: { rich: 0.3, mid: 0.2, poor: 0.08 },
    rules: [1, 0.85, 0.6], robotTax: [1, 0.9], // how far AI goes under each level
    productivity: 0.35, // output per worker gained per unit of AI share
    displace: 0.3, // workers displaced per unit of AI share
    rehire: 1 / 24, // monthly share of displaced people who find new work
    retraining: [1, 1.5, 2.2], // times faster with retraining
    rulesGrowth: -0.0003, // a year per level of rules (compliance)
    robotRevenue: 0.03, // share of GDP per unit of AI share, with the tax
    cost: { retraining: [0, 0.1, 0.3] },
    terms: { low: { robotTax: 0.4, retraining: 0.3 }, upper: { aiRules: -0.2, robotTax: -0.3 }, rich: { aiRules: -0.6, robotTax: -1.5 } },
    crisis: 0.008, // displaced and not yet rehired, share of the workforce
  },
};

/**
 * Other countries' economies (worldEcon.js). Each has a trend, an output gap that follows a shared world cycle,
 * its commodities, wars, sanctions and its own shocks; now and then a financial crisis, and sometimes a
 * default. What happens to them reaches you through exports, markets, migrants and commodity prices.
 */
export const WORLD_ECON = {
  trend: { rich: 0.016, mid: 0.03, poor: 0.04 }, // a year
  persist: 0.97, // monthly: how slowly a gap closes
  noise: { rich: 0.0018, mid: 0.0028, poor: 0.0035 }, // monthly shocks to the gap
  world: { persist: 0.985, noise: 0.0012 }, // the shared world cycle
  beta: [0.6, 1.4], // sensitivity to the world cycle, by openness (closed → open)
  commodity: 0.35, // gap per log-point of oil (and metals) prices, times exports of them as a share of output
  war: -0.06, // gap while fighting
  sanction: -0.4, // gap per unit of your share of world output, while you sanction them
  crisis: { chance: 0.0006, debt: 90, poorMul: 1.5, worldMul: 3, cooldown: 60, depth: [0.04, 0.09], months: 6, defaultDebt: 70, defaultChance: 0.3 },
  boom: { chance: 0.0004, size: [0.015, 0.03], months: 6 },
  contagion: { worldShare: 0.05, shock: -0.012 }, // a crisis in a big economy shakes the whole world
  // You: output moves with your partners' gaps (times your exports as a share of output).
  demand: 1.0,
  confidence: -0.15, // your markets' mood when a big partner (or a big economy) falls into crisis
  premium: 0.4, // extra rate points for weaker borrowers when an emerging economy crashes (fades)
  slowdown: 25, // world gap → the slowdown that cuts rates abroad and commodity prices
  news: { partner: 0.04, world: 0.03 }, // news for partners above this share of your trade, or this share of world output
};

/** Sector effects of policy (sectors.js), % a year per level vs 2026. */
export const SECTOR_FX = {
  mix: {
    manufacturing: { corporate: -0.08, carbonTax: -0.25 },
    finance: { corporate: -0.08 },
    tech: { corporate: -0.1, carbonTax: 0.1 },
    energy: { corporate: -0.03 },
    agriculture: { minimumWage: -0.3, immigration: 0.2 },
    tourism: { minimumWage: -0.3, immigration: 0.2 },
    construction: { immigration: 0.3, zoning: 0.8 },
  },
  energyCarbon: -0.6, // × fossil share
  shelter: { manufacturing: 0.05, agriculture: 0.04 }, // per tariff point
  real: {
    agriculture: { farmSubsidy: 0.7 },
    manufacturing: { industrialPolicy: 0.6 },
    finance: { bankRules: -0.6, capitalControls: -1.5, foreignBuyers: -0.2, foreignInvestment: -0.5 },
    tech: { industrialPolicy: 0.5, skilledVisas: 0.3 },
  },
  tourismCrime: -0.02,
  drilling: { up: 1.5, down: 2 }, // × fossil share
  exporters: { manufacturing: 0.15, tourism: 0.25, agriculture: 0.1, energy: 0.05 },
};

/** Investment: corporate tax and the top rate hold back capital spending (growth, per point vs 2026). */
export const INVESTMENT = {
  corporate: -0.0004, // growth per corporate-tax point vs 2026, once investment has adjusted (beyond TAXES.growth)
  topTaxFlight: -0.00015, // growth per surcharge point above 10 (founders and capital leave; small in the evidence)
  months: 36, // how long investment takes to adjust
  corporateFairness: 0.4, // approval (all but the rich) per point a corporate tax is cut below 2026: "giveaways"
};

/** Debt crises: what each way out costs, and for how long. game.js resolveDebtCrisis. */
export const CRISIS = {
  print: { debtCut: 0.2, inflation: 8, months: 12, credibility: 0.25, lingering: 2, lingerMonths: 24, currency: -0.25, scar: 0.15, stain: 1.0 },
  // Defaulting: lenders take a haircut, but the country pays for years. Locked out of markets for
  // `exclusion` months (deficits are printed), the rating can't rise above `ratingCaps` for years
  // ([months after the default, best rating index: 3 = BBB, 4 = BB]), banks holding the bonds fail
  // (a banking crash; recapitalising them adds `bankBailout` × GDP to the debt), savers and pensioners
  // lose (`mood`, fading by `moodDecay` a month), part of the lost output never comes back (`scar`),
  // and a floating currency crashes (`currencyCrash`, log points) while a peg breaks.
  default: { haircut: 0.4, penalty: 1.5, exclusion: 30, growth: -0.035, growthMonths: 24, stain: 1.5, monetise: 0.5,
    penaltyDecay: 0.985, ratingCaps: [[60, 4], [84, 3]], bankBailout: 0.06, scandal: 20, mood: -12, moodDecay: 0.985,
    savers: -8, scar: 0.03, currencyCrash: 0.5,
    reentry: 1.5, // extra premium (points) when markets reopen; it fades toward the rating's like any premium
    reopenDeficit: 10 }, // markets stay shut while the deficit is above this (% of GDP)
  // A euro member that defaults can't print or devalue: a redenomination scare. Deposits flee abroad,
  // banks are shut for weeks and capital controls go up. Much harsher than taking the rescue.
  unionDefault: { cut: 0.15, growth: -0.03, growthMonths: 24, scar: 0.03, mood: -8, savers: -10, scandal: 10 },
  austerity: { cut: 0.12, scandal: 6, calm: 3, growth: -0.015, growthMonths: 18 }, // spending cuts slow the economy
  // An IMF programme (countries with their own currency): a loan and a seal of approval, for conditions.
  // Spending cut by `cut` (`earlyCut` when asked for before markets panic), lenders calm (premium −calm),
  // the bank borrows the IMF's credibility (+credibility; expected inflation falls), the currency steadies
  // (+sentiment), and `months` of inspectors. Offered unprompted (event) when inflation passes `offerInflation`
  // or the rating is `offerRating` (5 = B) or worse.
  imf: { cut: 0.08, earlyCut: 0.05, calm: 4, credibility: 0.3, sentiment: 0.15, growth: -0.01, growthMonths: 12,
    scandal: 5, capital: 15, months: 36, offerInflation: 30, offerRating: 5 },
  rescue: { cut: 0.1, debtCut: 0.08, growth: -0.012, growthMonths: 18, scandal: 8, capital: 20 },
  forcedDefault: 3, // × the debt a country can carry (credit.debtCapacity): rated CCC past this, it defaults
  stainDecay: 0.993, // per month (half-life ~8 years): markets remember a default or a printing spree
  scarDecay: 0.99, // per month: how fast a bank's lost standing comes back
  deficitWorry: { over: 5, per: 0.5, max: 8 }, // approval lost per point of deficit (% GDP) beyond `over`
};

/** Commodities (currency.js World): mean-reverting world price indices, 100 = 2026. */
export const COMMODITIES = {
  oil: { vol: 0.07, revert: 0.04, jump: 0.012, jumpSize: 0.45 },
  food: { vol: 0.035, revert: 0.05, jump: 0.006, jumpSize: 0.3 },
  metals: { vol: 0.05, revert: 0.04, jump: 0.006, jumpSize: 0.35 },
  // How a 10% rise feeds a country: points of inflation (importers) and windfall (exporters).
  oilInflation: 0.25, // inflation points per 10% oil rise, before fuel subsidies and renewables
  foodInflation: 0.3, // per 10% food rise, scaled by how poor the country is
  windfall: 0.5, // share of extra rents the state collects (royalties, state oil companies)
  dutchDisease: 0.5, // how much a windfall strengthens the currency (log points per share of GDP)
  fuelSubsidyShield: 0.25, // share of the oil price that each fuel-subsidy level keeps from pumps
  greenShield: 0.2, // per level of built-up renewables
};

/** Balance sheet: QE, debt maturity and a sovereign wealth fund. */
export const BALANCE = {
  shortShare0: 0.3, // share of debt that is short-term at the start
  shortRange: [0.1, 0.7], // what debt managers can aim for
  shortShift: 24, // months for the mix to move to a new aim (debt is rolled over gradually)
  shortLag: 4, // months for short debt to reprice (long debt: CORE.debtRateLag)
  shortDiscount: 0.6, // short debt pays this much less (rate points) when the curve is normal
  shortRisk: 1.5, // rating risk per point of short share above 0.45, scaled by debt/GDP: rollover danger
  // Bank bond buying (QE), as a share of GDP held. Per unit of share (0.25 = the most):
  qe: { step: 0.02, max: 0.25, rateCut: 5, credit: 0.008, inflation: 4, credibility: 0.004, currency: -0.4, ratingRisk: 1.5 },
  fund: { returnReal: 3.5, draw: 0.03 }, // sovereign wealth fund: real return, and the yearly draw when on
  // Sovereign funds at the start, 2026 dollars (rounded published estimates, all state funds combined).
  // Share of government debt held at home (banks, pension funds, the central bank), rounded estimates.
  // Debt owed to your own savers is far less likely to run: it raises the debt a country can carry
  // (× 1 + homeRoom × (share − homeDefault)) and where growth starts to suffer.
  homeHeld: { JPN: 0.9, CHN: 0.95, IND: 0.95, USA: 0.7, GBR: 0.72, ITA: 0.72, FRA: 0.5, DEU: 0.5, ESP: 0.55,
    CAN: 0.75, KOR: 0.85, BRA: 0.9, RUS: 0.8, AUS: 0.55, SAU: 0.7, NOR: 0.6, ARG: 0.45, EGY: 0.6, TUR: 0.55,
    NGA: 0.6, ZAF: 0.7, MEX: 0.7, IDN: 0.6, PAK: 0.5, GRC: 0.2, UKR: 0.3 },
  // homeYield: home savers (and banks made to hold bonds) also accept lower interest: rate points off, per unit
  // of share above homeDefault (below it, foreign lenders charge more).
  homeDefault: 0.6, homeRoom: 1.5, homeYield: 4.5,
  // Lenders remember: starting credit stain (risk points, fading like CRISIS.stainDecay) for recent serial defaulters.
  defaultHistory: { ARG: 1.8, VEN: 3, LBN: 2.5, LKA: 2, ZMB: 1.5, GHA: 1.5, ECU: 1.5, GRC: 1, UKR: 1.5, RUS: 1 },
  funds0: { NOR: 1.8e12, ARE: 1.7e12, SAU: 0.9e12, KWT: 0.9e12, QAT: 0.5e12, SGP: 1.1e12, CHN: 1.3e12, KAZ: 0.06e12, AZE: 0.05e12, TLS: 0.018e12, BWA: 0.005e12 },
};

/** Trade balance and reserves. */
export const TRADE = {
  priceElasticity: 0.3, // % of GDP the balance improves per 10% fall in the currency (both sides)
  demand: 0.25, // imports rise with booms: % of GDP per unit of cycle × import share
  tariff: 0.012, // imports fall per tariff point, × import share
  reserveFlow: 0.5, // share of a peg's trade gap that drains (or fills) reserves
  sentiment: 0.5, // floating currency: log points per share of GDP of trade gap (persistent deficits weigh)
  deficitWarn: -4, // % of GDP: "a large trade deficit"
};

/** An ageing population. */
export const AGEING = {
  drift: [0.05, 0.4], // points a year the over-65 share rises, poorest to richest countries
  immigration: 0.04, // each model level of immigration above 2026 slows it (young arrivals)
  healthPerPoint: 0.025, // health spending needed, share more per point of over-65s
  pensionPerPoint: 0.3, // % of GDP more for pensions and care per point
  retirement: 0.6, // points of ageing offset by each year the retirement age goes up
  labour: 0.006, // workforce share lost per point
};

/** Tax compliance (0..1) and corruption. */
export const COMPLIANCE = {
  start: 0.85, // share of taxes owed that are paid, 2026 (each country's take is calibrated to it)
  enforcement: [-0.08, 0, 0.04, 0.07], // compliance gained by tax enforcement level (lax..aggressive)
  admin: 0.05, // per unit of admin budget relative to 2026
  corruption: 0.004, // lost per point of scandal (bribes leaking, ministers on the take)
  speed: 0.02, // per month toward where it's heading
  rating: 2, // rating risk per unit lost
  bribeLeak: 0.015, // lost when a bribe leaks
  range: [0.4, 0.98],
};

/** Peoples: minorities, immigrants and how well newcomers integrate (peoples.js). */
export const POP = {
  // New arrivals a year, as a share of the population, by law level (before the country's pull).
  arrive: {
    low: [0, 0.0005, 0.0015, 0.0035, 0.007, 0.011, 0.016], // Immigration (mostly low-income work and family)
    skilled: [0, 0.0003, 0.0008, 0.0015, 0.0025], // Skilled work visas
    refugee: [0, 0.0002, 0.0006, 0.0012], // Refugee intake
  },
  pullFrom: 3.3, pullSpan: 1.3, pullMax: 1.2, // pull: log10(GDP per person) from 3.3 (≈ $2,000) over 1.3 decades
  regimePull: 0.4, // fewer want to move to a dictatorship
  benefitPull: 0.12, // more low-income arrivals per level of migrant benefits
  startInteg: { low: 10, skilled: 30, refugee: 4 }, // integration of a newcomer (before cultural distance)
  startSkill: { low: 0.2, skilled: 0.85, refugee: 0.08 }, // share in middle or higher incomes
  // Integration: points a year = rate × (100 − integration) / 100 × the factors below.
  rate: { imm: 4.5, native: 0.6 },
  programs: [0.6, 1, 1.45, 1.9], // Integration programs (language, jobs)
  citizenship: [0.65, 0.85, 1, 1.15],
  model: [0.4, 0.8, 1.1, 1.35], // segregated, multicultural, integrationist, assimilationist
  benefits: [0.85, 1, 1.1, 1.15], // less poverty, easier start
  status: { protected: 0.9, equal: 1, tolerated: 0.8, discriminated: 0.5, persecuted: 0.35 },
  skillSpeed: 0.8, // skilled people integrate this much faster
  distance: 0.5, // a culture far from the majority's integrates this much slower (at distance 1)
  concentration: 3, // slower for groups above 3% of the population (enclaves)
  // Absorption capacity: arrivals a year (share of population) a country can take in without strain.
  capacity: { base: 0.004, nation: 0.003, programs: [0.7, 1, 1.5, 2.1], slump: 0.8 },
  overload: 1.2, // how sharply integration slows when arrivals exceed capacity
  // Grievance (0–100) moves toward a target: what the state does to the group.
  griev: {
    status: { protected: -15, equal: 0, tolerated: 12, discriminated: 30, persecuted: 50 },
    model: [8, -4, 0, 10], // segregated, multicultural, integrationist, assimilationist (× distance; ×1.5 for old minorities)
    profiling: 4, // per level of profiling, for visible minorities
    jobs: 1.2, // per point of the group's unemployment above where it started
    noCitizenship: 6, // immigrants with no path to citizenship
    deport: 4, // immigrants, per step of deportations above 2026 (raids frighten whole communities)
    speed: 0.04,
  },
  // Group unemployment: the national rate × (1 + this × low-income share × not yet integrated).
  jobGap: 1.5,
  // Leaving: groups treated badly emigrate (share of the group a year).
  leave: { discriminated: 0.008, persecuted: 0.025 },
  // Effects, relative to 2026.
  crime: { unintegrated: 0.022, aggrieved: 0.006, maxCut: 0.1, maxAdd: 0.7 }, // log-points per point of the population (capped)
  jobs: 0.05, // unemployment points per point of unintegrated low-income people
  tension: { unint: 1.2, aggrieved: 0.8, pace: 9, crime: 0.15, speed: 0.08 },
  habit: 0.03, // a month: people get used to a steady pace of arrivals
  mood: { minority: 0.6, tension: 0.12, lowTension: 0.06 }, // approval
  nationalVote: 0.012, // national parties' vote share × (1 + this × tension above 2026)
  cost: { benefits: [0, 0.03, 0.08, 0.16], programs: [0, 0.03, 0.08, 0.15], protected: 0.4 }, // % of GDP per 10% immigrants; protected: per 10% of people
  statusCapital: { up: 8, down: 12 }, // political capital to change how a group is treated
  // ---- Phase 2: migration routes, undocumented people, refugee crises, emigration ----
  illegal: {
    land: 0.016, // yearly inflow, as a share of your population, per point of log10 income gap × their size (theirs / yours)
    sea: 0.08, // a route across the sea, or a short way off (within seaKm), counts this much of a land border
    seaKm: 1500,
    transit: 0.1, // neighbours of neighbours, crossing through them (within transitKm)
    transitKm: 2500,
    sizeCap: 0.3, // their population counts up to this share of yours
    gapMax: 1.3,
    maxInflow: 0.006, // a year
    soft: 0.004, // many routes add up to less: total / (1 + total / soft)
    divertReach: 0.002, // a country with fewer illegal routes than this diverts less
    regimePull: 0.4, // dictatorships draw fewer (few jobs, harsh police)
    border: [1.7, 1, 0.55, 0.25], // inflow by border enforcement (open → militarised)
    checks: [1.15, 1, 0.7], // inflow by workplace checks: fewer jobs to come for
    leave: 0.05, // yearly: go home, move on or get papers
    checksLeave: [0, 0.01, 0.04],
    deport: [0, 0.015, 0.06, 0.18], // yearly share removed, by deportations (none → mass)
    divert: 0.35, // of legal low-income and refugee places cut below 2026, this share comes illegally instead
    push: { unrest: 40, war: 0.6, autocracy: 0.3, crisis: 1, econ: 0.5, gap: 8 }, // push from home: 1 + unrest/40 + … (econ: a crash; gap: per unit of slump)
    crime: 1.4, // undocumented people count this much in the unintegrated index (no papers, no legal work)
    tension: 1.2, // native anxiety, per point of the population undocumented above 2026
    taxGap: 0.2, // % of GDP in lost taxes per point of the population working off the books (above 2026)
    sectorHit: 0.3, // farm and building output growth lost (% a year) per point undocumented per step of checks or deportations above 2026
    griev: 45,
    cost: { border: [0, 0.03, 0.08, 0.25], checks: [0, 0.005, 0.02], deport: [0, 0.03, 0.1, 0.9] }, // % of GDP; deport per 10% undocumented
    deportFriction: 6, // relations with the origin country per step of deportations above 2026 (once)
    amnesty: { capital: 25, pull: 0.6, pullDecay: 0.02, national: -0.2, tension: 6, integ: 25, griev: 20, cooldown: 120 },
    deal: { cost: 0.4, cut: 0.6, months: 36, capital: 10, relation: 10 }, // cost: % of GDP a year per 1% a year of inflow stopped
  },
  refugee: {
    size: { war: 0.05, collapse: 0.025, famine: 0.015, crackdown: 0.006, disaster: 0.01 }, // a year × their size (theirs / yours, up to 1)
    cap: 0.025,
    near: { land: 1, sea: 0.35, transit: 0.25 },
    months: { war: 0, collapse: 14, famine: 10, crackdown: 6, disaster: 8 }, // 0: as long as the war
    afterWar: 3,
    famine: 0.0012, // chance a month, for each poor neighbour
    take: { accept: 1, quota: 0.3, close: 0, pay: 0.12 },
    leak: { close: 0.3, pay: 0.08, quota: 0.15 }, // share of those turned away who come illegally anyway
    cal: 4, // how fast refugee groups integrate (the same scale as other groups' calibrated pace)
    mrate: 0.02,
    ret: 0.15, // yearly share of refugees going home after it ends (less the better they've settled)
    cost: 0.6, // % of GDP (once) per 1% of the population taken in
    pay: 0.5, // % of GDP a year per 1% a year of refugees a third country holds for you
  },
  // ---- Phase 3: occupied peoples ----
  occ: {
    griev: { base: 55, hostility: 20, perPush: 10, distance: 15, freed: 15, speed: 0.03, heal: 2.5 }, // heal: grievance lost a year under equal rights or autonomy (up to 15)
    integ: 10,
    recruit: 0.012, // monthly insurgency gained at full grievance (from 45 up)
    flee: { base: 0.015, unrest: 0.06 }, // yearly share fleeing: base + unrest × this, × the policy's flee
    ret: 0.12, // yearly share of those who fled coming back once it's calm under equal rights or autonomy
    policyCapital: 8, harshCapital: 20,
    resent: 0.004, // self-rule: monthly build-up of the demand for independence at 30 points of grievance above 25
    integrateAfter: 60, integrateUnrest: 0.15, integrateCapital: 20, consentCapital: 10,
    homeland: { griev: 65, months: 12, every: 36, region: 0.75 }, // your own minorities: demand a vote when this aggrieved this long
    push: { capital: 10, need: 80, maxF: 0.45, step: 0.1 },
    // Pacification profiles: some peoples are far harder to rule than others.
    prof: {
      resist0: 0.45, // resistance tradition where there's no record (0–1)
      resistStart: 15, // starting grievance per point of resistance above resist0 (× 1)
      resistRecruit: 0.9, // recruiting × (0.6 + this × resistance)
      rural: 0.5, // recruiting × (0.75 + this × how rural): the countryside hides fighters
      urbanInteg: 0.5, // integration × (0.75 + this × how urban)
      kinArm: 1.3, // recruiting × this when a hostile kin state next door arms them
      memHeal: 0.7, // healing × (1 − this × memory)
      memFloor: 35, // grievance never falls below memory × this
      memCiv: 0.01, // memory per 1,000 civilians killed
      memIron: 0.004, memSettle: 0.004, memExpel: 0.015, // memory a month under the iron fist, settlement, expulsion
    },
  },
  // ---- Phase 4: kin abroad and claims ----
  kin: {
    declare: 60, drop: 30, // a claim on your land is declared above this heat, dropped below that
    speed: 0.03, // monthly pull of a claim's heat toward its target
    relWeight: 0.25, autocracy: 10, // heat: grievance − 30 + treatment − relations × relWeight (+ for dictatorships)
    sour: 0.3, // relations lost a month while a country claims your land
    worsen: 0.15, improve: 0.1, // yearly chance a host treats your kin worse (hostile) or better (friendly)
    pressure: 0.004, // nationalists' monthly displeasure per 10% share of mistreated kin you do nothing for
    claimShare: 0.03, // your kin must be this share of their host to claim land for them
    fundCost: 0.0002, // share of GDP to fund a community abroad (once)
    treatyRel: 10,
    warLean: { national: 0.25, centre: 0.1 }, // a war for land you claim, in the legislature
    outrage: 0.7, // world outrage × this for a war for land you claim
    aiAngry: -35, aiRatio: 1.1, aiChance: 2, // a country claiming your land masses troops at this relation and strength ratio, this × as often
    exchangeShare: 0.7, exchangeWorld: 3, exchangeChance: 0.85,
  },
  drain: {
    base: 0.004, // yearly emigration of the skilled from the poorest countries (less as they get richer)
    regime: 0.002, terror: 0.004, war: 0.006, persecuted: 0.03, discriminated: 0.01, unemployment: 0.0005,
    skilled: 0.35, // share of the population that is skilled
    growth: 0.5, // productivity growth lost per point of the skilled leaving above 2026 (a year)
    remit: 0.8, // % of GDP sent home per point of the population living abroad (poor countries)
  },
};

// ---------- Defence for small countries (defence.js) ----------
export const DEFENCE = {
  base: {
    rent: 0.003, rentHost: 0.00002, // yearly rent a protector pays: share of your GDP, capped at a share of theirs
    deter: 0.9, // its forces count this much toward what would-be attackers fear (was 0.5)
    join: 0.95, // chance it fights when you're attacked
    nationalist: 0.002, // monthly loss with nationalists per base: foreign boots on your soil
  },
  industry: {
    licenceWealth: 1500, // GDP per person needed to build under licence (4000 alone)
    licenceDiscount: 0.5, licenceRel: 10, // half price with a seller you're friends with (its minimum + this)
    surge: 0.25, // extra equipment bought per level while you're at war
    buyers: 0.03, buyerCount: 5, // monthly relations per level with your best customers
  },
  reserves: {
    levels: [
      { label: 'None', size: 0, cost: 0, blurb: 'Only the standing army.' },
      { label: 'Reserve force', size: 0.5, cost: 0.0005, blurb: 'Former soldiers train a few weeks a year and can be called up.' },
      { label: 'Large reserves', size: 1, cost: 0.001, blurb: 'A reserve as big as the army, with stores of weapons for it.' },
      { label: 'Total defence', size: 1.8, cost: 0.002, blurb: 'The whole society is organised to fight: reserves, civil defence, shelters, stockpiles. Very hard to invade.' },
    ],
    build: 24, // months to build up a level
    volunteerOnly: 0.5, // reserves are smaller without conscription
    mobilise: 3, // months to call them all up once attacked
    deter: 0.35, // what attackers fear: × (1 + this × size)
    capital: 10,
  },
  stayBehind: {
    levels: [
      { label: 'None', cost: 0, blurb: 'If you are occupied, resistance will have to start from nothing.' },
      { label: 'Networks', cost: 0.0003, blurb: 'Secret cells and hidden arms caches across the country, ready if it falls.' },
      { label: 'Prepared resistance', cost: 0.0008, blurb: 'Trained cells in every town, caches, radio networks and plans to sabotage an occupier from day one.' },
    ],
    build: 18, start: 0.15, push: 0.004, // occupation of your land: resistance at the start and monthly, per level
    deter: 0.25, // attackers need this much more strength per level
    scandal: 0.04, // yearly chance per level that a cache is found and makes the news
    capital: 10,
  },
  legion: {
    capital: 15, minImm: 0.02, // needs immigrants to be 2%+ of the population
    size: 0.003, fromImm: 0.03, // target: up to this share of the population, or of immigrants
    maxShare: 0.25, // and no more than this share of the regular army
    build: 24, pay: 0.6, // months to fill; yearly pay per legionnaire × GDP per person
    integ: 0.4, // yearly integration for immigrant groups
    nationalist: 0.04, // one-off loss with nationalists
  },
  peace: {
    capital: 8, months: 24,
    sizes: { small: 0.015, large: 0.05 }, // share of your troops
    minTroops: 200,
    exp: 0.004, // monthly experience at full size (large); quality × (1 + qualityPer × experience)
    qualityPer: 0.12, decay: 0.002, warWin: 0.15,
    rel: 0.3, risk: 0.012, // monthly relations with the host; monthly chance of casualties at danger 1
    // Standing UN missions (host → danger). Countries just out of a war also qualify, at danger 1.2.
    hosts: { COD: 1.6, SSD: 1.5, CAF: 1.5, SOM: 1.8, LBN: 1.1, HTI: 1.3, SDN: 1.6, MLI: 1.4, CYP: 0.2, SYR: 1.0, ESH: 0.4, XKX: 0.3 },
    warDanger: 1.2,
  },
};
