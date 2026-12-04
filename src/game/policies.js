import { REAL_SYSTEMS } from './realParties.js';
// Policies the government controls, and what each party wants.

export const POLICIES = [
  { key: 'income', group: 'taxes', label: 'Income tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'corporate', group: 'taxes', label: 'Corporate tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'sales', group: 'taxes', label: 'Sales tax / VAT', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'payroll', group: 'taxes', label: 'Payroll tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'topTax', group: 'taxes', label: 'Top earners surcharge', kind: 'range', min: 0, max: 30, step: 1, suffix: '%', note: 'Extra income tax on the richest 5%.' },
  { key: 'minimumWage', group: 'work', label: 'Minimum wage', kind: 'level', levels: ['None', 'Low', 'Moderate', 'High'] },
  { key: 'retirementAge', group: 'work', label: 'Retirement age', kind: 'range', min: 55, max: 72, step: 1, suffix: ' years' },
  { key: 'immigration', group: 'trade', label: 'Immigration', kind: 'level', levels: ['Closed', 'Strict', 'Moderate', 'Open', 'Very open'] },
  { key: 'carbonTax', group: 'energy', label: 'Carbon tax', kind: 'level', levels: ['None', 'Low', 'Medium', 'High'] },
  { key: 'healthcare', group: 'work', label: 'Healthcare', kind: 'level', levels: ['Private', 'Mixed', 'Universal'] },
  { key: 'zoning', group: 'housing', label: 'Building rules', kind: 'level', levels: ['Strict', 'Normal', 'Relaxed'], note: 'Relaxed rules let builders add more homes, which cools prices.' },
  { key: 'propertyTax', group: 'housing', label: 'Property tax', kind: 'range', min: 0, max: 3, step: 0.1, suffix: '% of value', note: 'Raises money and cools prices; owners dislike it.' },
  { key: 'buyerSubsidy', group: 'housing', label: 'First-time buyer subsidy', kind: 'level', levels: ['None', 'Small', 'Large'], note: 'Helps people buy, but pushes prices up and costs money.' },
  { key: 'farmSubsidy', group: 'business', label: 'Farm subsidies', kind: 'level', levels: ['None', 'Small', 'Large'], note: 'Keeps farms going and farmers happy. Costs money.' },
  { key: 'industrialPolicy', group: 'business', label: 'Industrial policy', kind: 'level', levels: ['None', 'Targeted', 'Aggressive'], note: 'Grants and tax credits for factories and tech. Costs money.' },
  { key: 'bankRules', group: 'business', label: 'Bank rules', kind: 'level', levels: ['Light', 'Standard', 'Strict'], note: 'Light rules let banks lend and grow more freely; strict rules make them safer.' },
  { key: 'drilling', group: 'energy', label: 'Oil, gas & mining', kind: 'level', levels: ['No new projects', 'Normal', 'Expand'], note: 'Matters most where energy and mining are big business.' },
  { key: 'tariffs', group: 'trade', label: 'Tariffs', kind: 'level', levels: ['None', 'Low (3%)', 'Medium (8%)', 'High (20%)'], note: 'A tax on imports from countries without a trade deal. Protects farms and factories and raises money, but prices rise and partners resent it.' },
  { key: 'capitalControls', group: 'trade', label: 'Capital controls', kind: 'level', levels: ['None', 'Some', 'Strict'], note: 'Limits on moving money in and out of the country. They calm the currency, but scare off investors.' },
  { key: 'rentControl', group: 'housing', label: 'Rent control', kind: 'level', levels: ['None', 'Moderate', 'Strict'], note: 'Holds rents down, but fewer homes get built.' },
];
/** Kinds of policy, each a submenu of the Policy tab. */
export const POLICY_GROUPS = {
  taxes: { label: 'Taxes', icon: '💰', blurb: 'What people and companies pay. Income, corporate, sales and payroll taxes can also be changed a little by executive order.' },
  work: { label: 'Work & welfare', icon: '👷', blurb: 'Wages, pensions and healthcare.' },
  housing: { label: 'Housing', icon: '🏠', blurb: 'How many homes get built, and what they cost to buy and rent.' },
  business: { label: 'Business', icon: '🏭', blurb: 'Help for farms and industry, and how tightly banks are watched.' },
  energy: { label: 'Energy & climate', icon: '🌿', blurb: 'Carbon pricing, and oil, gas and mining.' },
  trade: { label: 'Trade & borders', icon: '🌐', blurb: 'Imports, money crossing the border, and who may move here.' },
};
export const POLICY = Object.fromEntries(POLICIES.map((p) => [p.key, p]));
export const TAX_KEYS = ['income', 'corporate', 'sales', 'payroll'];

export function formatPolicy(key, value) {
  const p = POLICY[key];
  if (p.kind === 'level') return p.levels[value];
  if (p.kind === 'range') return `${p.step < 1 ? (+value).toFixed(1) : value}${p.suffix}`;
  return `${(+value).toFixed(1)}${p.suffix ? ` ${p.suffix}` : '%'}`;
}

/** How big a "meaningful" change is, used to compare policy distances. */
export function policyScale(key, start) {
  const p = POLICY[key];
  if (p.kind === 'level') return 1;
  if (key === 'propertyTax') return 0.5;
  if (key === 'topTax') return 5;
  if (p.kind === 'range') return 3;
  return Math.max(2, start[key] * 0.4);
}

// Parties. Tax and spending wishes are multiples of the country's starting values,
// so they make sense for both high- and low-tax countries.
const GENERIC_PARTIES = [
  {
    id: 'workers', base: 'workers', lr: 2, name: "Workers' Party", short: 'WP', color: '#e63946',
    blurb: 'Tax the rich and corporations, spend more, raise the minimum wage, universal healthcare.',
    budget: { health: 1.3, education: 1.2, welfare: 1.5, infrastructure: 1.1, defence: 0.75, admin: 1.0 },
    wants: { income: 1.3, corporate: 1.6, sales: 0.8, payroll: 1.0, minimumWage: 3, retirementAge: 60, carbonTax: 1, healthcare: 2, topTax: 15, propertyTax: 1.0, zoning: 1, buyerSubsidy: 1, rentControl: 2, immigration: 2, farmSubsidy: 1, industrialPolicy: 2, bankRules: 2, drilling: 1, capitalControls: 1, tariffs: 2 },
  },
  {
    id: 'liberty', base: 'liberty', lr: 7, name: 'Liberty Union', short: 'LU', color: '#3a86ff',
    blurb: 'Low taxes, small government, free markets, open borders for workers.',
    budget: { health: 0.8, education: 0.9, welfare: 0.6, infrastructure: 0.95, defence: 1.1, admin: 0.7 },
    wants: { income: 0.6, corporate: 0.5, sales: 0.9, payroll: 0.6, minimumWage: 0, retirementAge: 68, carbonTax: 0, healthcare: 0, topTax: 0, propertyTax: 0.3, zoning: 2, buyerSubsidy: 0, rentControl: 0, immigration: 3, farmSubsidy: 0, industrialPolicy: 0, bankRules: 0, drilling: 2, capitalControls: 0, tariffs: 0 },
  },
  {
    id: 'green', base: 'green', lr: 3, name: 'Green Alliance', short: 'GA', color: '#2fbf71',
    blurb: 'High carbon tax, public services, open and welcoming, earlier retirement.',
    budget: { health: 1.2, education: 1.3, welfare: 1.15, infrastructure: 1.25, defence: 0.6, admin: 1.0 },
    wants: { income: 1.2, corporate: 1.3, sales: 1.0, payroll: 1.0, minimumWage: 2, retirementAge: 63, carbonTax: 3, healthcare: 2, topTax: 10, propertyTax: 1.0, zoning: 0.5, buyerSubsidy: 0, rentControl: 1, immigration: 3, farmSubsidy: 1, industrialPolicy: 1, bankRules: 2, drilling: 0, capitalControls: 1, tariffs: 1 },
  },
  {
    id: 'national', base: 'national', lr: 9, name: 'National Party', short: 'NP', color: '#9b5de5',
    blurb: 'Closed borders, lower taxes for families, no carbon tax, traditional values.',
    budget: { health: 1.0, education: 1.0, welfare: 0.85, infrastructure: 1.1, defence: 1.6, admin: 0.85 },
    wants: { income: 0.85, corporate: 1.0, sales: 0.9, payroll: 0.85, minimumWage: 1, retirementAge: 65, carbonTax: 0, healthcare: 1, topTax: 3, propertyTax: 0.4, zoning: 1, buyerSubsidy: 2, rentControl: 0, immigration: 0, farmSubsidy: 2, industrialPolicy: 2, bankRules: 1, drilling: 2, capitalControls: 1, tariffs: 3 },
  },
  {
    id: 'centre', base: 'centre', lr: 5, name: 'Centre Coalition', short: 'CC', color: '#f4a261',
    blurb: 'Moderate on everything; prefers small, careful changes.',
    budget: { health: 1.05, education: 1.05, welfare: 1.0, infrastructure: 1.05, defence: 1.0, admin: 0.95 },
    wants: { income: 1.0, corporate: 1.0, sales: 1.0, payroll: 1.0, minimumWage: 1.5, retirementAge: 65, carbonTax: 1, healthcare: 1.3, topTax: 3, propertyTax: 0.6, zoning: 1.3, buyerSubsidy: 1, rentControl: 0.5, immigration: 2, farmSubsidy: 1, industrialPolicy: 1, bankRules: 1, drilling: 1, capitalControls: 0, tariffs: 1 },
  },
];
/** The five generic party types. Real parties are built on one of them. */
export const ARCHETYPE = Object.fromEntries(GENERIC_PARTIES.map((p) => [p.id, p]));

// The parties of the country being played. These are filled in place by setPartySystem, so every
// module that imports them sees the current country's parties.
export const PARTIES = [...GENERIC_PARTIES];
export const PARTY = { ...ARCHETYPE };
/** How the current country's legislature works. */
export const partySystem = { real: false, chamber: 'Legislature', electionEvery: 24, firstElection: 22, threshold: 0 };

/** Use a country's real parties if we have them, otherwise the generic five. */
export function setPartySystem(iso3) {
  const sys = REAL_SYSTEMS[iso3];
  PARTIES.length = 0;
  for (const k of Object.keys(PARTY)) delete PARTY[k];
  if (sys) {
    for (const p of sys.parties) {
      const a = ARCHETYPE[p.base];
      PARTIES.push({ ...p, wants: { ...a.wants, ...p.wants }, budget: { ...a.budget, ...p.budget } });
    }
  } else {
    PARTIES.push(...GENERIC_PARTIES);
  }
  for (const p of PARTIES) PARTY[p.id] = p;
  Object.assign(partySystem, {
    real: !!sys, chamber: sys?.chamber || 'Legislature', electionEvery: sys?.electionEvery || 24,
    firstElection: sys?.firstElection ?? 22, threshold: sys?.threshold || 0,
  });
  return sys;
}

/** A party's generic type: 'workers', 'liberty', 'green', 'national' or 'centre'. */
export const partyBase = (id) => PARTY[id]?.base || id;
/** Party ids from left to right. */
export const seatOrder = () => [...PARTIES].sort((a, b) => a.lr - b.lr).map((p) => p.id);

/** A party's ideal value for every policy, for a given starting policy set. */
export function partyIdeals(party, start) {
  const out = {};
  for (const p of POLICIES) {
    const w = party.wants[p.key];
    out[p.key] = p.kind === 'rate' ? start[p.key] * w : w;
  }
  return out;
}

/** The public's ideal: a moderate mix, used for approval. */
export const PUBLIC_PARTY = ARCHETYPE.centre;

/** Starting laws depend on how rich the country is (game defaults, not real data). */
export function startingLaws(gdpPerPerson) {
  const housing = { zoning: 1, buyerSubsidy: 0, rentControl: 0, topTax: 0, bankRules: 1, drilling: 1, capitalControls: 0 };
  if (gdpPerPerson > 30000) return { minimumWage: 2, retirementAge: 66, immigration: 2, carbonTax: 1, healthcare: 2, propertyTax: 0.8, farmSubsidy: 1, industrialPolicy: 1, tariffs: 1, ...housing };
  if (gdpPerPerson > 8000) return { minimumWage: 1, retirementAge: 63, immigration: 2, carbonTax: 0, healthcare: 1, propertyTax: 0.5, farmSubsidy: 1, industrialPolicy: 1, tariffs: 2, ...housing };
  return { minimumWage: 1, retirementAge: 60, immigration: 2, carbonTax: 0, healthcare: 0, propertyTax: 0.2, farmSubsidy: 0, industrialPolicy: 0, tariffs: 2, ...housing };
}

export function clampPolicy(key, value) {
  const p = POLICY[key];
  if (p.kind === 'level') return Math.max(0, Math.min(p.levels.length - 1, Math.round(value)));
  const v = Math.round(Math.round(value / p.step) * p.step * 1000) / 1000;
  return Math.max(p.min, Math.min(p.max, v));
}

// ---------- Annual budget ----------
export const BUDGET = [
  { key: 'health', label: 'Healthcare', share: 0.2, blurb: 'Hospitals and public health. Universal healthcare needs more of it.' },
  { key: 'education', label: 'Education', share: 0.15, blurb: 'Schools and universities. Raises long-term growth.' },
  { key: 'welfare', label: 'Welfare & pensions', share: 0.3, blurb: 'Benefits and pensions. Popular, but can keep some people out of work.' },
  { key: 'infrastructure', label: 'Infrastructure', share: 0.12, blurb: 'Roads, rail, energy. Creates jobs and raises growth.' },
  { key: 'defence', label: 'Defence', share: 0.08, blurb: 'The armed forces.' },
  { key: 'admin', label: 'Administration', share: 0.15, blurb: 'Running the government. Cutting too deep makes everything work worse.' },
];
export const BUDGET_KEYS = BUDGET.map((b) => b.key);

/** Starting budget: program spending (in % of GDP) split by typical shares. */
export function startingBudget(programPct, defencePct = null) {
  if (defencePct === null || defencePct === undefined) return Object.fromEntries(BUDGET.map((b) => [b.key, Math.round(programPct * b.share * 100) / 100]));
  // Real defence spending (capped at half of all program spending); the rest split by the usual shares.
  const def = Math.min(defencePct, programPct * 0.5);
  const rest = BUDGET.filter((b) => b.key !== 'defence');
  const total = rest.reduce((a, b) => a + b.share, 0);
  return Object.fromEntries(BUDGET.map((b) => [b.key, Math.round((b.key === 'defence' ? def : ((programPct - def) * b.share) / total) * 100) / 100]));
}
