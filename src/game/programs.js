// The newer policies: what they cost, what they raise, what they do, and the crime rate.
// Costs and revenues are counted as the change since January 2026 (whatever the country already did
// is part of its starting budget and taxes), so a new game starts exactly where it did before.
import { rand } from './rng.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (table, i) => table[clamp(Math.round(i ?? 0), 0, table.length - 1)];

// Yearly cost as a share of GDP (%) by level, and the other coefficients: see econConfig.js.
import { COST_PCT, PROGRAMS, EFFECTS, NEW_TAXES, CRIME, AGEING, POP, JUSTICE, FAMILY } from './econConfig.js';
import { justiceCrime, prisonCost, innocentMood } from './justice.js';
import { birthsPerYear } from './births.js';
import { SOCIAL } from './econConfig.js';
import { socialEffects, socialCrime, obesityCost, drugPrice } from './situations.js';
import { pensionPressure } from './demography.js';
export const PROGRAM_LABELS = {
  childBenefit: 'Child benefit', unemploymentBenefits: 'Unemployment benefits', basicIncome: 'Basic income',
  publicHousing: 'Public housing', research: 'Public research', renewables: 'Renewable energy subsidies',
  fuelSubsidies: 'Fuel subsidies', refugees: 'Refugees', migrantBenefits: 'Migrant benefits', integration: 'Integration programs', borderEnforcement: 'Border force', workplaceChecks: 'Workplace checks', deportations: 'Deportations', tuition: 'Universities', policeSize: 'Police',
  surveillance: 'Surveillance cameras', ageing: 'Pensions and care for an older population', taxEnforcement: 'Tax inspectors', mandatoryMinimums: 'Prisons (mandatory sentences)', drugPolicy: 'Prisons (drug offences)', nuclear: 'New nuclear plants',
  courtFastLane: 'Fast-track courts', prisons: 'Prisons', parentalLeave: 'Parental leave', childcare: 'Childcare', familyTax: 'Tax breaks for parents',
  babyBonus: 'Baby bonus', ivf: 'Fertility treatment', familyHousing: 'Homes for young families',
  harmReduction: 'Harm reduction', addictionCare: 'Addiction treatment', mentalHealth: 'Mental health care', weightDrugs: 'Weight-loss drugs',
  retraining: 'Retraining', obesity: 'Health costs of obesity',
};
export const REVENUE_LABELS = { capitalGains: 'Capital gains tax', wealthTax: 'Wealth tax', inheritanceTax: 'Inheritance tax', drugTax: 'Tax on legal drugs', sugarTax: 'Sugar tax', robotTax: 'Tax on automation' };
const REPLACEMENT = PROGRAMS.replacement; // share of a lost wage that unemployment benefits pay
export const ADULT_SHARE = PROGRAMS.adultShare;

/** Average yearly pay per worker before tax. */
export const meanPay = (e) => (PROGRAMS.labourShare * e.gdp) / Math.max(1, e.employed);

/** Yearly cost of each programme at a policy set. */
function costs(e, p, oilFactor = 1) {
  const out = {};
  for (const [k, t] of Object.entries(COST_PCT)) out[k] = (e.gdp * at(t, p[k])) / 100;
  out.fuelSubsidies *= oilFactor; // holding pump prices down costs more when oil is dear
  out.research = (e.gdp * (p.research || 0)) / 100;
  const unemployed = e.laborForce * (e.unemployment / 100);
  out.unemploymentBenefits = unemployed * meanPay(e) * 0.7 * at(REPLACEMENT, p.unemploymentBenefits ?? 2);
  out.basicIncome = (p.basicIncome || 0) * 12 * e.population * ADULT_SHARE;
  // Newcomer programmes scale with how many immigrants there are (per 10% of the population).
  const imm = (e.peopleFx?.immShare ?? 0.1) / 0.1;
  out.migrantBenefits = (e.gdp * at(POP.cost.benefits, p.migrantBenefits) * imm) / 100;
  out.integration = (e.gdp * at(POP.cost.programs, p.integration) * imm) / 100;
  // Borders and checks cost the same whatever the numbers; deportations scale with the undocumented (per 10%).
  const C = POP.illegal.cost;
  out.borderEnforcement = (e.gdp * at(C.border, p.borderEnforcement)) / 100;
  out.workplaceChecks = (e.gdp * at(C.checks, p.workplaceChecks)) / 100;
  out.deportations = (e.gdp * at(C.deport, p.deportations) * ((e.peopleFx?.undocShare ?? 0.02) / 0.1)) / 100;
  // Courts and families.
  out.courtFastLane = (e.gdp * at(JUSTICE.fastLaneCost, p.courtFastLane)) / 100;
  for (const [k, t] of Object.entries(FAMILY.cost)) out[k] = (e.gdp * at(t, p[k])) / 100;
  // Modern problems: treatment, therapists, weight-loss drugs, retraining.
  for (const kind of ['overdose', 'mind', 'obesity', 'ai']) for (const [k, t] of Object.entries(SOCIAL[kind].cost)) out[k] = (e.gdp * at(t, p[k])) / 100;
  out.weightDrugs *= drugPrice(e);
  out.babyBonus = birthsPerYear(e) * at(FAMILY.babyBonus, p.babyBonus) * (e.gdp / Math.max(1, e.population));
  return out;
}
/** Each programme's yearly cost compared with the 2026 laws (negative: savings). */
export function programCosts(e) {
  const now = costs(e, e.policy, e.commodityFx?.subsidyFactor ?? 1);
  const then = costs(e, e.start.policy); // at 2026 oil prices
  const out = {};
  for (const k of Object.keys(now)) { const d = now[k] - then[k]; if (Math.abs(d) > 1) out[k] = d; }
  // Pensions and care for an older population (a later retirement age offsets some).
  if (e.old650 !== undefined) {
    const ageing = (e.gdp * AGEING.pensionPerPoint * pensionPressure(e)) / 100;
    if (Math.abs(ageing) > 1) out.ageing = ageing;
  }
  // Prisoners and prison places beyond the start's (guards, food, building).
  const prisons = prisonCost(e);
  if (Math.abs(prisons) > 1) out.prisons = (out.prisons || 0) + prisons;
  const obesity = obesityCost(e);
  if (Math.abs(obesity) > 1) out.obesity = obesity;
  return out;
}
export function programTotal(e) { return Object.values(programCosts(e)).reduce((a, b) => a + b, 0); }

function revenues(e, p) {
  const cg = (p.capitalGains || 0) / 100;
  const wt = p.wealthTax || 0;
  const it = (p.inheritanceTax || 0) / 100;
  return {
    capitalGains: e.gdp * NEW_TAXES.capitalGains.base * cg * (1 - NEW_TAXES.capitalGains.flight * cg * cg),
    wealthTax: e.gdp * (wt / 100) * Math.max(NEW_TAXES.wealthTax.floor, 1 - NEW_TAXES.wealthTax.leave * wt), // the rich and their money leave
    inheritanceTax: e.gdp * NEW_TAXES.inheritanceTax.base * it * (1 - NEW_TAXES.inheritanceTax.avoid * it * it),
    drugTax: (p.drugPolicy ?? 1) >= 3 ? e.gdp * NEW_TAXES.drugTax : 0,
    sugarTax: (e.gdp * SOCIAL.obesity.sugarRevenue * (p.sugarTax || 0)) / 100,
    robotTax: e.gdp * SOCIAL.ai.robotRevenue * (e.social?.ai.a || 0) * (p.robotTax || 0),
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

/** Lasting inflation from a basic income: money paid out beyond what the budget covers chases the same goods. */
function ubiPrices(e) {
  const paidPct = ((e.policy.basicIncome || 0) - (e.start.policy.basicIncome || 0)) * 12 * e.population * ADULT_SHARE / e.gdp * 100;
  if (paidPct <= 0) return 0;
  const deficitPct = Math.max(0, (-e.balance / e.gdp) * 100);
  return PROGRAMS.ubiPrices * Math.min(paidPct, deficitPct);
}

/** Basic income paid each year, per worker (how it shows up in each group's take-home pay). */
export function basicIncomePerWorker(e) {
  return ((e.policy.basicIncome || 0) * 12 * e.population * ADULT_SHARE) / Math.max(1, e.employed);
}

/** Hours worked a week under a working-week limit. */
// Average hours actually worked under a legal limit (null = none). Most people work about 42 hours; a cap
// pulls the average down a little less than the cap itself, and never above it.
export const hoursOf = (p, POLICY) => {
  const limit = at(POLICY.workWeek.hours, p.workWeek ?? 0);
  return limit == null ? PROGRAMS.typicalHours : Math.min(limit, PROGRAMS.typicalHours * (limit / 48) ** PROGRAMS.hoursBite);
};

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
  const lin = (table, extra = {}) => Object.entries(table).reduce((sum, [k, w]) => sum + w * (k in extra ? extra[k] : d(k)), 0);
  const crackdown = ['policeArms', 'surveillance', 'profiling', 'mandatoryMinimums'].reduce((a, k) => a + Math.max(0, d(k)), 0);
  const ex = { rd: s.rd, edu: s.edu, green: s.green, hoursCut, crime: e.crime - 100, crackdown,
    nuclearGreen: p.nuclear === 2 && st.nuclear !== 2 ? s.green : 0 };
  const T = EFFECTS.terms;
  const FT = FAMILY.terms;
  const JT = JUSTICE.terms;
  const sx = socialEffects(e);
  const soc = (g) => ['overdose', 'mind', 'obesity', 'ai'].reduce((a, k) => a + lin(SOCIAL[k].terms[g] || {}), 0);
  const out = {
    growth: lin(EFFECTS.growth, ex) + JUSTICE.growthDue * d('dueProcess') + sx.growth,
    unemployment: lin(EFFECTS.unemployment, ex) + sx.unemployment,
    inflation: lin(EFFECTS.inflation, ex) + ubiPrices(e),
    pop: lin(EFFECTS.pop, ex),
    labour: (1 - PROGRAMS.ubiLabour * clamp(ubi / meanPay(e), 0, 1)) * (1 + lin(FAMILY.labour)) * sx.labour,
    terms: {
      low: lin(T.low, ex) + lin(FT.low) + lin(JT.low) + innocentMood(e) + soc('low'),
      middle: lin(T.middle, ex) + lin(FT.middle) + lin(JT.middle) + soc('middle') + sx.middle,
      upper: lin(T.upper, ex) + lin(FT.upper) + soc('upper'),
      rich: lin(T.rich, ex) + lin(FT.rich) + soc('rich'),
    },
    common: EFFECTS.common.surveillance * d('surveillance') + EFFECTS.common.pressFreedom * d('pressFreedom')
      - clamp(EFFECTS.common.crime * (e.crime - 100), ...EFFECTS.common.crimeClamp)
      + sx.common, // overdose deaths
  };
  return out;
}

/** Slow-moving results of research, universities and renewables (years to build up). */
export function stepStocks(e) {
  const s = e.policyStocks;
  const d = (k) => (e.policy[k] ?? 0) - (e.start.policy[k] ?? 0);
  s.rd += (d('research') - s.rd) / EFFECTS.stocks.rd;
  s.edu += (d('tuition') - s.edu) / EFFECTS.stocks.edu;
  s.green += (d('renewables') - s.green) / EFFECTS.stocks.green;
}

// ---------- Crime ----------
const DRUG_CRIME = CRIME.drug; // harsh laws feed gangs; legal drugs starve them
/** What drives crime, as log-points relative to 2026. */
export function crimeDrivers(e) {
  const p = e.policy;
  const st = e.start.policy;
  const d = (k) => (p[k] ?? 0) - (st[k] ?? 0);
  const soc = e.society;
  const years = e.month / 12;
  const poverty = soc?.takeHome0 ? CRIME.poverty * Math.log(soc.takeHome('low', e) / (soc.takeHome0.low * 1.015 ** years)) : 0;
  return {
    economy: CRIME.unemployment * (e.unemployment - e.start.unemployment) + clamp(poverty, ...CRIME.povertyClamp),
    police: CRIME.policeSize * d('policeSize') + CRIME.policeArms * d('policeArms') + CRIME.surveillance * d('surveillance') + CRIME.profiling * d('profiling'),
    courts: CRIME.mandatoryMinimums * d('mandatoryMinimums') + CRIME.judgeLenient * d('judgeLenient') + CRIME.judgeHarsh * d('judgeHarsh') + at(DRUG_CRIME, p.drugPolicy) - at(DRUG_CRIME, st.drugPolicy),
    welfare: CRIME.welfare * d('unemploymentBenefits'),
    // Newcomers who haven't integrated, and are poor and out of work; and angry minorities (peoples.js).
    integration: e.peopleFx?.crime || 0,
    // Prisons: the guilty off the streets; packed prisons as schools for gangs (justice.js).
    prisons: justiceCrime(e),
    addiction: socialCrime(e), // drug overdoses as a sign of addiction (situations.js)
  };
}
/** Monthly: crime moves slowly toward what its drivers say. 100 = the 2026 level. */
export function stepCrime(e) {
  const x = Object.values(crimeDrivers(e)).reduce((a, b) => a + b, 0);
  const target = 100 * Math.exp(x);
  e.crime += (target - e.crime) * CRIME.speed + (rand() - 0.5) * CRIME.noise;
  e.crime = clamp(e.crime, ...CRIME.range);
}
