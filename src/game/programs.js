// The newer policies: what they cost, what they raise, what they do, and the crime rate.
// Costs and revenues are counted as the change since January 2026 (whatever the country already did
// is part of its starting budget and taxes), so a new game starts exactly where it did before.
import { modelValue } from './policies.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (table, i) => table[clamp(Math.round(i ?? 0), 0, table.length - 1)];

/** Yearly cost as a share of GDP (%) by level. */
const COST_PCT = {
  childBenefit: [0, 0.3, 0.7, 1.2, 1.8],
  publicHousing: [0, 0.15, 0.35, 0.7, 1.2],
  renewables: [0, 0.1, 0.25, 0.5, 0.8],
  fuelSubsidies: [0, 0.3, 0.8, 1.6],
  refugees: [0, 0.02, 0.06, 0.12],
  tuition: [0, 0.2, 0.4, 0.7],
  policeSize: [0.4, 0.7, 1.0, 1.4, 1.9],
  surveillance: [0, 0.03, 0.08, 0.15],
  mandatoryMinimums: [0, 0.08, 0.18, 0.3],
  drugPolicy: [0.1, 0.02, 0, 0], // prisons full of drug offenders
  nuclear: [0, 0, 0.2], // building new plants
};
export const PROGRAM_LABELS = {
  childBenefit: 'Child benefit', unemploymentBenefits: 'Unemployment benefits', basicIncome: 'Basic income',
  publicHousing: 'Public housing', research: 'Public research', renewables: 'Renewable energy subsidies',
  fuelSubsidies: 'Fuel subsidies', refugees: 'Refugees', tuition: 'Universities', policeSize: 'Police',
  surveillance: 'Surveillance cameras', mandatoryMinimums: 'Prisons (mandatory sentences)', drugPolicy: 'Prisons (drug offences)', nuclear: 'New nuclear plants',
};
export const REVENUE_LABELS = { capitalGains: 'Capital gains tax', wealthTax: 'Wealth tax', inheritanceTax: 'Inheritance tax', drugTax: 'Tax on legal drugs' };
const REPLACEMENT = [0.1, 0.3, 0.5, 0.65, 0.8]; // share of a lost wage that unemployment benefits pay
export const ADULT_SHARE = 0.75;

/** Average yearly pay per worker before tax. */
const meanPay = (e) => (0.55 * e.gdp) / Math.max(1, e.employed);

/** Yearly cost of each programme at a policy set. */
function costs(e, p) {
  const out = {};
  for (const [k, t] of Object.entries(COST_PCT)) out[k] = (e.gdp * at(t, p[k])) / 100;
  out.research = (e.gdp * (p.research || 0)) / 100;
  const unemployed = e.laborForce * (e.unemployment / 100);
  out.unemploymentBenefits = unemployed * meanPay(e) * 0.7 * at(REPLACEMENT, p.unemploymentBenefits ?? 2);
  out.basicIncome = (p.basicIncome || 0) * 12 * e.population * ADULT_SHARE;
  return out;
}
/** Each programme's yearly cost compared with the 2026 laws (negative: savings). */
export function programCosts(e) {
  const now = costs(e, e.policy);
  const then = costs(e, e.start.policy);
  const out = {};
  for (const k of Object.keys(now)) { const d = now[k] - then[k]; if (Math.abs(d) > 1) out[k] = d; }
  return out;
}
export function programTotal(e) { return Object.values(programCosts(e)).reduce((a, b) => a + b, 0); }

function revenues(e, p) {
  const cg = (p.capitalGains || 0) / 100;
  const wt = p.wealthTax || 0;
  const it = (p.inheritanceTax || 0) / 100;
  return {
    capitalGains: e.gdp * 0.03 * cg * (1 - 0.9 * cg * cg),
    wealthTax: e.gdp * (wt / 100) * Math.max(0.2, 1 - 0.22 * wt), // the rich and their money leave
    inheritanceTax: e.gdp * 0.01 * it * (1 - 0.6 * it * it),
    drugTax: (p.drugPolicy ?? 1) >= 3 ? e.gdp * 0.0012 : 0,
  };
}
/** Revenue from the newer taxes, compared with 2026. */
export function policyRevenue(e) {
  const now = revenues(e, e.policy);
  const then = revenues(e, e.start.policy);
  const out = {};
  for (const k of Object.keys(now)) { const d = now[k] - then[k]; if (Math.abs(d) > 1) out[k] = d; }
  return out;
}

/** Basic income paid each year, per worker (how it shows up in each group's take-home pay). */
export function basicIncomePerWorker(e) {
  return ((e.policy.basicIncome || 0) * 12 * e.population * ADULT_SHARE) / Math.max(1, e.employed);
}

/** Hours worked a week under a working-week limit. */
export const hoursOf = (p, POLICY) => at(POLICY.workWeek.hours, p.workWeek ?? 0);

/**
 * Monthly effects of the newer policies, relative to 2026. Returns
 * { growth (per year), unemployment (pts), inflation (pts), pop (per year), labour (factor), terms {group: pts}, common (pts) }.
 */
export function policyEffects(e, POLICY) {
  const p = e.policy;
  const st = e.start.policy;
  const d = (k) => (p[k] ?? 0) - (st[k] ?? 0);
  const s = e.policyStocks;
  const hoursCut = hoursOf(st, POLICY) - hoursOf(p, POLICY); // > 0: a shorter week than in 2026
  const ubi = (p.basicIncome || 0) * 12;
  const out = {
    growth: -0.0003 * d('capitalGains') - 0.0025 * d('wealthTax') + 0.0005 * d('competition') - 0.0015 * d('stateOwnership')
      + 0.002 * s.rd + 0.0006 * s.edu + 0.0003 * s.green - 0.0004 * d('fuelSubsidies') + 0.0005 * d('skilledVisas')
      - 0.0008 * d('foreignInvestment') + (p.nuclear === 2 && st.nuclear !== 2 ? 0.0004 * s.green : 0)
      - 0.00003 * (e.crime - 100),
    unemployment: 0.2 * d('unemploymentBenefits') + 0.25 * d('unionRights') - 0.15 * d('stateOwnership') - 0.04 * hoursCut,
    inflation: -0.15 * d('competition'),
    pop: 0.0004 * d('childBenefit') + 0.0003 * d('skilledVisas') + 0.0002 * d('refugees'),
    labour: 1 - 0.18 * clamp(ubi / meanPay(e), 0, 1),
    terms: {
      low: 1.2 * d('childBenefit') + 2.5 * d('unemploymentBenefits') + 1 * d('unionRights') + 0.8 * d('publicHousing') + 0.5 * d('tuition')
        + 1.3 * d('fuelSubsidies') + 0.8 * d('stateOwnership') - 0.6 * d('mandatoryMinimums') - 0.8 * d('profiling') - 0.5 * d('policeArms')
        + 0.2 * hoursCut + 0.5 * d('wealthTax') + 0.4 * d('competition'),
      middle: 0.8 * d('childBenefit') + 0.8 * d('fuelSubsidies') + 0.8 * d('foreignBuyers') - 0.8 * d('mortgageRules') + 1 * d('tuition')
        - 0.3 * d('skilledVisas') + 0.2 * hoursCut + 0.5 * d('wealthTax') - 0.06 * d('inheritanceTax'),
      upper: -0.5 * d('unionRights') - 0.5 * d('stateOwnership') - 0.1 * d('inheritanceTax') - 0.03 * d('capitalGains') + 0.05 * hoursCut,
      rich: -2 * d('unionRights') - 2 * d('stateOwnership') - 4 * d('wealthTax') - 0.12 * d('inheritanceTax') - 0.12 * d('capitalGains')
        - 1.2 * d('competition') - 0.8 * d('foreignBuyers') - 0.12 * hoursCut,
    },
    common: -0.4 * d('surveillance') - 0.4 * d('pressFreedom') - clamp(0.22 * (e.crime - 100), -10, 20),
  };
  return out;
}

/** Slow-moving results of research, universities and renewables (years to build up). */
export function stepStocks(e) {
  const s = e.policyStocks;
  const d = (k) => (e.policy[k] ?? 0) - (e.start.policy[k] ?? 0);
  s.rd += (d('research') - s.rd) / 60;
  s.edu += (d('tuition') - s.edu) / 120;
  s.green += (d('renewables') - s.green) / 60;
}

// ---------- Crime ----------
const DRUG_CRIME = [0.02, 0, -0.02, -0.04]; // harsh laws feed gangs; legal drugs starve them
/** What drives crime, as log-points relative to 2026. */
export function crimeDrivers(e) {
  const p = e.policy;
  const st = e.start.policy;
  const d = (k) => (p[k] ?? 0) - (st[k] ?? 0);
  const imm = (v) => 0.03 * Math.max(0, v - 3) - 0.02 * Math.max(0, 1 - v); // only the extremes, and not by much
  const soc = e.society;
  const years = e.month / 12;
  const poverty = soc?.takeHome0 ? -0.3 * Math.log(soc.takeHome('low', e) / (soc.takeHome0.low * 1.015 ** years)) : 0;
  return {
    economy: 0.025 * (e.unemployment - e.start.unemployment) + clamp(poverty, -0.2, 0.3),
    police: -0.09 * d('policeSize') - 0.03 * d('policeArms') - 0.05 * d('surveillance') - 0.02 * d('profiling'),
    courts: -0.035 * d('mandatoryMinimums') - 0.04 * d('judgeLenient') + 0.03 * d('judgeHarsh') + at(DRUG_CRIME, p.drugPolicy) - at(DRUG_CRIME, st.drugPolicy),
    welfare: -0.015 * d('unemploymentBenefits'),
    immigration: imm(modelValue('immigration', p.immigration)) - imm(modelValue('immigration', st.immigration)),
  };
}
/** Monthly: crime moves slowly toward what its drivers say. 100 = the 2026 level. */
export function stepCrime(e) {
  const x = Object.values(crimeDrivers(e)).reduce((a, b) => a + b, 0);
  const target = 100 * Math.exp(x);
  e.crime += (target - e.crime) * 0.04 + (Math.random() - 0.5) * 0.6;
  e.crime = clamp(e.crime, 30, 300);
}
