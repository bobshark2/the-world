// Totalitarian and one-party states.
//
// In these countries nobody votes the leader out. Power sits in the ruling party's Central Committee,
// split into factions (hardliners, reformers, the military, state security and technocrats). The game
// reuses the legislature for it: factions take the place of parties, bills need the Committee's backing,
// and there are no elections. The leader falls to a purge, a coup or an uprising instead.
//
// age: the current leader's age in early 2026 (you take their place, and their years).
// control: the regime's tools in late 2025: secret police and censorship (0–3), the leader's personality cult
// (0–100) and political prisoners (rough public estimates: North Korea's camps hold 80–120 thousand, and
// China's Xinjiang camps held up to a million at their peak).
//
// econ: the five-year plan's priority, the black market's share (0..1), whether private markets are legal, the
// patron and its aid (% of GDP a year, rough), and nuclear weapons (3 = an arsenal). imf: false where the country
// isn't an IMF member (North Korea, Cuba).
//
// Faction strengths are rough judgements of each regime's balance of power in late 2025, scaled to 100
// seats. Starting laws are in each policy's own units (level indexes for the level policies).

/** The ordinary party each faction becomes if the country holds free elections (regimeEnd.js). */
export const FACTION_BASE = { hard: 'national', reform: 'liberty', army: 'national', security: 'national', tech: 'centre' };

/** Factions: positions on top of a generic party type (see policies.js). */
const FACTIONS = {
  hard: {
    name: 'Hardliner faction', short: 'HL', color: '#b5121b', base: 'national', lr: 9,
    blurb: 'Party purists: the state owns the economy, the party controls the press, and nothing comes in from outside.',
    wants: { income: 1.0, corporate: 1.2, stateOwnership: 4, pressFreedom: 3, surveillance: 3, foreignInvestment: 3, capitalControls: 2.7, competition: 0, unionRights: 1, immigration: 0, skilledVisas: 0, refugees: 0, tariffs: 3, foreignBuyers: 2, drugPolicy: 0, mandatoryMinimums: 3, profiling: 2, policeSize: 4, industrialPolicy: 2.3, dueProcess: 2, prisons: 2, socialMediaAge: 2, aiRules: 1 },
    budget: { health: 1.0, education: 1.0, welfare: 1.0, infrastructure: 1.0, defence: 1.3, admin: 1.1 },
  },
  reform: {
    name: 'Reformist faction', short: 'RF', color: '#2a9d8f', base: 'liberty', lr: 5,
    blurb: 'Open up the economy the way China did after 1978: private business, foreign investment, a looser grip.',
    wants: { income: 0.9, corporate: 0.8, sales: 1.0, payroll: 0.9, stateOwnership: 2, pressFreedom: 2, surveillance: 1, foreignInvestment: 1, capitalControls: 1, competition: 2, skilledVisas: 3, tariffs: 1, immigration: 1, unionRights: 1, policeSize: 2, mandatoryMinimums: 1, profiling: 1, dueProcess: 1, courtFastLane: 1, retraining: 1 },
    budget: { health: 1.0, education: 1.2, welfare: 0.9, infrastructure: 1.2, defence: 0.8, admin: 0.9 },
  },
  army: {
    name: 'Military faction', short: 'MIL', color: '#556b2f', base: 'national', lr: 8,
    blurb: 'The generals: guns before butter, state industry for the war machine, and order at home.',
    wants: { stateOwnership: 3, pressFreedom: 3, surveillance: 2, industrialPolicy: 2.3, capitalControls: 2, immigration: 0, foreignInvestment: 2, policeSize: 3, policeArms: 4, dueProcess: 2 },
    budget: { health: 0.85, education: 0.85, welfare: 0.8, infrastructure: 1.0, defence: 1.8, admin: 0.9 },
  },
  security: {
    name: 'Security faction', short: 'SEC', color: '#3d405b', base: 'national', lr: 9.5,
    blurb: 'The secret police: cameras everywhere, informants in every block, and harsh courts.',
    wants: { stateOwnership: 3, pressFreedom: 3, surveillance: 3, policeSize: 4, policeArms: 4, profiling: 3, mandatoryMinimums: 3, judgeHarsh: 0, judgeLenient: 1, capitalControls: 2.7, immigration: 0, foreignInvestment: 3, dueProcess: 3, prisons: 2, gangLaw: 1, socialMediaAge: 2, harmReduction: -2 },
    budget: { health: 0.9, education: 0.9, welfare: 0.9, infrastructure: 0.9, defence: 1.1, admin: 1.4 },
  },
  tech: {
    name: 'Technocrat faction', short: 'TEC', color: '#e9c46a', base: 'centre', lr: 6,
    blurb: 'Planners and engineers: growth, science and infrastructure, with the party firmly in charge.',
    wants: { stateOwnership: 3, research: 1.8, competition: 2, foreignInvestment: 1, skilledVisas: 3, renewables: 2, pressFreedom: 2, surveillance: 2, industrialPolicy: 2.3, tuition: 3, aiRules: -1, retraining: 2 },
    budget: { health: 1.05, education: 1.3, welfare: 0.95, infrastructure: 1.35, defence: 0.9, admin: 0.9 },
  },
};

/**
 * Each regime. type: 'totalitarian' (one ruler, total control) or 'oneParty' (a party state ruled by
 * committee). seats: faction strengths (sum 100); lead: the faction now in charge.
 */
export const REGIMES = {
  PRK: {
    type: 'totalitarian', ruling: "Workers' Party of Korea", title: 'General Secretary', lead: 'hard', age: 42,
    seats: { hard: 32, army: 30, security: 24, tech: 10, reform: 4 },
    control: { police: 3, censor: 3, cult: 90, prisoners: 120000 },
    econ: { plan: 'military', black: 0.3, patron: 'CHN', aid: 3, nuke: 3 }, imf: false,
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 3, stateOwnership: 4, capitalControls: 4, immigration: 0, foreignInvestment: 3, unionRights: 0, competition: 0, policeSize: 4, policeArms: 4, profiling: 3, mandatoryMinimums: 3, drugPolicy: 0, refugees: 0, skilledVisas: 0, foreignBuyers: 2, tariffs: 20 },
  },
  ERI: {
    type: 'totalitarian', ruling: 'People’s Front for Democracy and Justice', title: 'President', lead: 'army', age: 79,
    seats: { army: 44, security: 26, hard: 24, tech: 6 },
    control: { police: 2, censor: 3, cult: 40, prisoners: 10000 },
    econ: { plan: 'military', black: 0.2, patron: 'ARE', aid: 1 },
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 2, stateOwnership: 4, capitalControls: 4, immigration: 0, foreignInvestment: 3, unionRights: 0, competition: 0, policeSize: 3, mandatoryMinimums: 3, refugees: 0 },
  },
  TKM: {
    type: 'totalitarian', ruling: 'Democratic Party of Turkmenistan', title: 'President', lead: 'security', age: 44,
    seats: { security: 34, hard: 30, army: 24, tech: 12 },
    control: { police: 3, censor: 3, cult: 75, prisoners: 4000 },
    econ: { plan: 'heavy', black: 0.15, patron: 'CHN', aid: 0.5 },
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 3, stateOwnership: 4, capitalControls: 4, immigration: 0, foreignInvestment: 3, unionRights: 0, competition: 0, policeSize: 4, policeArms: 3, profiling: 3, fuelSubsidies: 3, refugees: 0 },
  },
  CUB: {
    type: 'oneParty', ruling: 'Communist Party of Cuba', title: 'First Secretary', lead: 'hard', age: 65,
    seats: { hard: 34, army: 26, reform: 20, security: 14, tech: 6 },
    control: { police: 2, censor: 2, cult: 25, prisoners: 1000 },
    econ: { plan: 'farm', black: 0.3, markets: true, patron: 'RUS', aid: 1.5 }, imf: false,
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 2, stateOwnership: 4, capitalControls: 3, immigration: 0, foreignInvestment: 2, unionRights: 1, competition: 0, healthcare: 4, tuition: 3, policeSize: 3, drugPolicy: 0, refugees: 0, foreignBuyers: 2 },
  },
  CHN: {
    type: 'oneParty', ruling: 'Chinese Communist Party', title: 'General Secretary', lead: 'hard', age: 72,
    seats: { tech: 30, hard: 26, security: 16, army: 15, reform: 13 },
    control: { police: 2, censor: 2, cult: 45, prisoners: 1000000 },
    econ: { plan: 'heavy', black: 0.05, markets: true, nuke: 3 },
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 3, stateOwnership: 3, capitalControls: 3, immigration: 1, foreignInvestment: 2, unionRights: 1, industrialPolicy: 4, policeSize: 3, profiling: 3, drugPolicy: 0, refugees: 0 },
  },
  VNM: {
    type: 'oneParty', ruling: 'Communist Party of Vietnam', title: 'General Secretary', lead: 'security', age: 68,
    seats: { reform: 28, tech: 24, security: 20, hard: 16, army: 12 },
    control: { police: 2, censor: 2, cult: 15, prisoners: 200 },
    econ: { plan: 'consumer', black: 0.08, markets: true },
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 2, stateOwnership: 3, capitalControls: 2, immigration: 1, foreignInvestment: 1, unionRights: 1, industrialPolicy: 3, drugPolicy: 0, refugees: 0 },
  },
  LAO: {
    type: 'oneParty', ruling: 'Lao People’s Revolutionary Party', title: 'General Secretary', lead: 'hard', age: 80,
    seats: { hard: 30, army: 22, reform: 22, tech: 14, security: 12 },
    control: { police: 1, censor: 2, cult: 10, prisoners: 300 },
    econ: { plan: 'farm', black: 0.15, markets: true, patron: 'CHN', aid: 2 },
    laws: { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 1, stateOwnership: 3, capitalControls: 2, foreignInvestment: 1, unionRights: 1, drugPolicy: 0, refugees: 0 },
  },
};

export const REGIME_TYPES = {
  totalitarian: { label: 'Totalitarian state', blurb: 'One ruler and total control. No elections and no free press; fear keeps order.' },
  oneParty: { label: 'One-party state', blurb: 'The party rules by committee. Its factions bargain over policy and can remove the leader.' },
};

/** The regime a country starts as (or null for countries that hold real elections). */
export const regimeOf = (iso3) => REGIMES[iso3] || null;

/**
 * A regime as a party system, in the same shape as realParties.js (factions as parties, the Central
 * Committee as the chamber). Returns null if the country isn't one.
 */
export function regimeSystem(iso3) {
  const r = REGIMES[iso3];
  if (!r) return null;
  return {
    chamber: 'Central Committee', electionEvery: 0, firstElection: null, regime: { ...r, iso: iso3 },
    parties: Object.entries(r.seats).map(([id, seats]) => ({
      id, ...FACTIONS[id], seats, poll: seats, governing: id === r.lead,
      name: FACTIONS[id].name, wants: { ...FACTIONS[id].wants }, budget: { ...FACTIONS[id].budget },
    })),
  };
}
