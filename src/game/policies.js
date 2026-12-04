// Policies the government controls, and what each party wants.

export const POLICIES = [
  { key: 'income', group: 'Taxes', label: 'Income tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'corporate', group: 'Taxes', label: 'Corporate tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'sales', group: 'Taxes', label: 'Sales tax / VAT', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'payroll', group: 'Taxes', label: 'Payroll tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'spending', group: 'Budget', label: 'Government spending', kind: 'rate', min: 2, max: 60, step: 0.5, suffix: '% of GDP' },
  { key: 'minimumWage', group: 'Laws', label: 'Minimum wage', kind: 'level', levels: ['None', 'Low', 'Moderate', 'High'] },
  { key: 'retirementAge', group: 'Laws', label: 'Retirement age', kind: 'range', min: 55, max: 72, step: 1, suffix: ' years' },
  { key: 'immigration', group: 'Laws', label: 'Immigration', kind: 'level', levels: ['Closed', 'Restricted', 'Open'] },
  { key: 'carbonTax', group: 'Laws', label: 'Carbon tax', kind: 'level', levels: ['None', 'Low', 'Medium', 'High'] },
  { key: 'healthcare', group: 'Laws', label: 'Healthcare', kind: 'level', levels: ['Private', 'Mixed', 'Universal'] },
];
export const POLICY = Object.fromEntries(POLICIES.map((p) => [p.key, p]));
export const TAX_KEYS = ['income', 'corporate', 'sales', 'payroll'];

export function formatPolicy(key, value) {
  const p = POLICY[key];
  if (p.kind === 'level') return p.levels[value];
  if (p.kind === 'range') return `${value}${p.suffix}`;
  return `${(+value).toFixed(1)}${p.suffix ? ` ${p.suffix}` : '%'}`;
}

/** How big a "meaningful" change is, used to compare policy distances. */
export function policyScale(key, start) {
  const p = POLICY[key];
  if (p.kind === 'level') return 1;
  if (p.kind === 'range') return 3;
  if (key === 'spending') return Math.max(2, start.spending * 0.25);
  return Math.max(2, start[key] * 0.4);
}

// Parties. Tax and spending wishes are multiples of the country's starting values,
// so they make sense for both high- and low-tax countries.
export const PARTIES = [
  {
    id: 'workers', name: "Workers' Party", short: 'WP', color: '#e63946',
    blurb: 'Tax the rich and corporations, spend more, raise the minimum wage, universal healthcare.',
    wants: { income: 1.3, corporate: 1.6, sales: 0.8, payroll: 1.0, spending: 1.3, minimumWage: 3, retirementAge: 60, immigration: 1, carbonTax: 1, healthcare: 2 },
  },
  {
    id: 'liberty', name: 'Liberty Union', short: 'LU', color: '#3a86ff',
    blurb: 'Low taxes, small government, free markets, open borders for workers.',
    wants: { income: 0.6, corporate: 0.5, sales: 0.9, payroll: 0.6, spending: 0.75, minimumWage: 0, retirementAge: 68, immigration: 2, carbonTax: 0, healthcare: 0 },
  },
  {
    id: 'green', name: 'Green Alliance', short: 'GA', color: '#2fbf71',
    blurb: 'High carbon tax, public services, open and welcoming, earlier retirement.',
    wants: { income: 1.2, corporate: 1.3, sales: 1.0, payroll: 1.0, spending: 1.15, minimumWage: 2, retirementAge: 63, immigration: 2, carbonTax: 3, healthcare: 2 },
  },
  {
    id: 'national', name: 'National Party', short: 'NP', color: '#9b5de5',
    blurb: 'Closed borders, lower taxes for families, no carbon tax, traditional values.',
    wants: { income: 0.85, corporate: 1.0, sales: 0.9, payroll: 0.85, spending: 1.0, minimumWage: 1, retirementAge: 65, immigration: 0, carbonTax: 0, healthcare: 1 },
  },
  {
    id: 'centre', name: 'Centre Coalition', short: 'CC', color: '#f4a261',
    blurb: 'Moderate on everything; prefers small, careful changes.',
    wants: { income: 1.0, corporate: 1.0, sales: 1.0, payroll: 1.0, spending: 1.0, minimumWage: 1.5, retirementAge: 65, immigration: 1, carbonTax: 1, healthcare: 1.3 },
  },
];
export const PARTY = Object.fromEntries(PARTIES.map((p) => [p.id, p]));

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
export const PUBLIC_PARTY = PARTY.centre;

/** Starting laws depend on how rich the country is (game defaults, not real data). */
export function startingLaws(gdpPerPerson) {
  if (gdpPerPerson > 30000) return { minimumWage: 2, retirementAge: 66, immigration: 1, carbonTax: 1, healthcare: 2 };
  if (gdpPerPerson > 8000) return { minimumWage: 1, retirementAge: 63, immigration: 1, carbonTax: 0, healthcare: 1 };
  return { minimumWage: 1, retirementAge: 60, immigration: 1, carbonTax: 0, healthcare: 0 };
}

export function clampPolicy(key, value) {
  const p = POLICY[key];
  if (p.kind === 'level') return Math.max(0, Math.min(p.levels.length - 1, Math.round(value)));
  const v = Math.round(value / p.step) * p.step;
  return Math.max(p.min, Math.min(p.max, v));
}
