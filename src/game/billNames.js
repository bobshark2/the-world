// Names for bills, from what they change and which way: "Living Wage Act of 2027", "Secure Borders Act of 2028".
import { POLICY, policyScale } from './policies.js';

// For each policy: names when its value goes up, and when it goes down. (Up means a higher stored value:
// a higher rate, or a later level in the list, e.g. relaxed building rules or more open borders.)
const NAMES = {
  income: { up: ['Fair Taxation', 'Public Revenue'], down: ['Tax Relief', 'Working Families Tax Cut'] },
  corporate: { up: ['Corporate Fair Share', 'Corporate Accountability'], down: ['Jobs and Growth', 'Business Competitiveness'] },
  sales: { up: ['Revenue Stabilisation', 'Consumption Tax'], down: ['Cost of Living Relief', 'Lower Prices'] },
  payroll: { up: ['Social Insurance Funding', 'Pension Funding'], down: ['Job Creation', 'Payroll Relief'] },
  topTax: { up: ["Millionaires' Contribution", 'Fair Share'], down: ['Reward for Success', 'Top Rate Relief'] },
  capitalGains: { up: ['Fair Returns', 'Capital Gains Reform'], down: ['Investment Growth', 'Savers and Investors'] },
  wealthTax: { up: ["Billionaires' Contribution", 'Wealth Fairness'], down: ['Capital Retention', 'Wealth Tax Repeal'] },
  inheritanceTax: { up: ['Estate Fairness', 'Inherited Privilege'], down: ['Family Farms and Businesses', 'Death Tax Repeal'] },
  minimumWage: { up: ['Living Wage', 'Fair Pay'], down: ['Small Business Relief', 'Entry-Level Jobs'] },
  retirementAge: { up: ['Pension Sustainability', 'Longer Working Lives'], down: ['Dignified Retirement', 'Earlier Retirement'] },
  healthcare: { up: ['Health Care for All', 'Universal Health'], down: ['Patient Choice', 'Health Freedom'] },
  unemploymentBenefits: { up: ['Safety Net', "Jobseekers' Support"], down: ['Back to Work', 'Welfare Reform'] },
  childBenefit: { up: ['Family Support', 'Children First'], down: ['Welfare Savings', 'Family Benefit Reform'] },
  basicIncome: { start: ['Basic Income', 'Universal Dividend'], up: ['Basic Income Expansion'], down: ['Basic Income Reform'], end: ['Basic Income Repeal'] },
  workWeek: { up: ['Time to Live', 'Shorter Working Week'], down: ['Working Hours Flexibility', 'Freedom to Work'] },
  unionRights: { up: ["Workers' Rights", 'Right to Organise'], down: ['Right to Work', 'Labour Market Flexibility'] },
  taxEnforcement: { up: ['Tax Compliance', 'Fair Share Enforcement'], down: ['Taxpayer Protection', 'Audit Relief'] },
  zoning: { up: ['Homes for Everyone', 'Build More Homes'], down: ['Neighbourhood Protection', 'Green Belt Protection'] },
  propertyTax: { up: ['Property Tax Reform', 'Land Value'], down: ["Homeowners' Relief", 'Property Tax Relief'] },
  buyerSubsidy: { up: ['First Home', 'Generation Buy'], down: ['Housing Subsidy Reform'] },
  rentControl: { up: ["Renters' Protection", 'Fair Rents'], down: ['Rental Market Reform', 'Housing Supply'] },
  publicHousing: { up: ['Homes for the People', 'Public Housing'], down: ['Housing Budget Reform'] },
  mortgageRules: { up: ['Responsible Lending', 'Mortgage Safety'], down: ['Home Ownership Access', 'Mortgage Freedom'] },
  foreignBuyers: { up: ['Homes for Locals', 'Housing Sovereignty'], down: ['Property Investment'] },
  farmSubsidy: { up: ['Family Farms', 'Food Security'], down: ['Farm Subsidy Reform'] },
  industrialPolicy: { up: ['National Industry', 'Industrial Renewal'], down: ['Free Enterprise', 'Corporate Welfare Repeal'] },
  bankRules: { up: ['Financial Stability', 'Bank Accountability'], down: ['Financial Growth', 'Bank Deregulation'] },
  competition: { up: ['Fair Competition', 'Monopoly Busting'], down: ['National Champions'] },
  stateOwnership: { up: ['Public Ownership', 'Nationalisation'], down: ['Privatisation', 'Enterprise Freedom'] },
  research: { up: ['Science and Innovation', 'Future Industries'], down: ['Research Budget Reform'] },
  carbonTax: { up: ['Clean Air', 'Climate Responsibility'], down: ['Affordable Energy', 'Carbon Tax Repeal'] },
  drilling: { up: ['Energy Independence', 'Energy Abundance'], down: ['Keep It in the Ground', 'Clean Transition'] },
  renewables: { up: ['Green Energy', 'Clean Power'], down: ['Energy Subsidy Reform'] },
  nuclear: { up: ['Nuclear Renaissance', 'Clean Baseload Power'], down: ['Nuclear Phase-Out', 'Nuclear Safety'] },
  fuelSubsidies: { up: ['Fuel Price Relief', 'Cheap Fuel'], down: ['Fuel Subsidy Reform'] },
  tariffs: { up: ['Protect Our Industry', 'Fair Trade'], down: ['Free Trade', 'Open Markets'] },
  capitalControls: { up: ['Financial Sovereignty', 'Capital Flight'], down: ['Open Capital'] },
  foreignInvestment: { up: ['Strategic Assets Protection', 'National Security Investment'], down: ['Open for Business', 'Foreign Investment'] },
  immigration: { up: ['Open Doors', 'Immigration Reform'], down: ['Secure Borders', 'Border Protection'] },
  skilledVisas: { up: ['Global Talent', 'Skilled Workers'], down: ['Jobs for Our Graduates', 'Skilled Visa Reform'] },
  refugees: { up: ['Safe Haven', 'Refugee Protection'], down: ['Asylum Reform', 'Border Integrity'] },
  policeSize: { up: ['Safer Streets', 'More Police'], down: ['Community Safety', 'Police Budget Reform'] },
  policeArms: { up: ['Police Protection', 'Officer Safety'], down: ['Police Demilitarisation', 'Peaceful Policing'] },
  surveillance: { up: ['Public Safety Cameras', 'Smart Policing'], down: ['Privacy Protection', 'Freedom from Surveillance'] },
  mandatoryMinimums: { up: ['Tough on Crime', 'Truth in Sentencing'], down: ['Sentencing Reform', 'Second Chances'] },
  judgeLenient: { up: ['Judicial Accountability', 'Victims First'], down: ['Judicial Independence'] },
  judgeHarsh: { up: ['Fair Trials', "Defendants' Rights"], down: ['Judicial Independence'] },
  profiling: { up: ['Proactive Policing', 'Targeted Enforcement'], down: ['Equal Treatment', 'End Racial Profiling'] },
  drugPolicy: { up: ['Drug Policy Reform', 'Cannabis Regulation'], down: ['Drug-Free Communities', 'War on Drugs'] },
  tuition: { up: ['Free Education', 'Opportunity for All'], down: ['University Funding', 'Higher Education Reform'] },
  pressFreedom: { up: ['Responsible Media', 'Disinformation'], down: ['Free Press', 'Press Freedom'] },
  harmReduction: { up: ['Overdose Prevention', 'Saving Lives'], down: ['Safe Streets', 'Drug-Free Neighbourhoods'] },
  addictionCare: { up: ['Addiction Treatment', 'Road to Recovery'], down: ['Treatment Funding Reform'] },
  mentalHealth: { up: ['Mental Health Parity', 'Mind Matters'], down: ['Mental Health Services Reform'] },
  sugarTax: { up: ['Healthy Food', 'Soft Drinks Levy'], down: ['Grocery Relief', 'Food Freedom'] },
  weightDrugs: { up: ['Obesity Treatment', 'Healthy Weight'], down: ['Drug Spending Control'] },
  phoneBan: { up: ['Phone-Free Schools', 'Focused Classrooms'], down: ['Student Choice'] },
  socialMediaAge: { up: ['Online Safety', 'Protecting Children Online'], down: ['Digital Freedom'] },
  aiRules: { up: ['AI Safety', 'Responsible AI'], down: ['AI Innovation', 'Tech Leadership'] },
  retraining: { up: ['Skills for the Future', 'Second Chance at Work'], down: ['Training Funding Reform'] },
  robotTax: { up: ['Automation Dividend', 'Fair Share from AI'], down: ['Innovation Relief'] },
  dueProcess: { up: ['State of Exception', 'Territorial Control', 'Public Safety Emergency'], down: ['Due Process Restoration', 'Habeas Corpus'] },
  courtFastLane: { up: ['Swift Justice', 'Court Backlog'], down: ['Court Reform'] },
  prisons: { up: ['Maximum Security', 'Prison Construction'], down: ['Prison Reform', 'Rehabilitation'] },
  gangLaw: { up: ['Anti-Gang', 'Organised Crime Control'], down: ['Association Rights'] },
  parentalLeave: { up: ['Paid Family Leave', 'Parents at Home'], down: ['Workplace Flexibility'] },
  childcare: { up: ['Universal Childcare', 'Early Years'], down: ['Childcare Funding Reform'] },
  familyTax: { up: ['Family Tax Relief', 'Mothers and Families'], down: ['Family Tax Reform'] },
  babyBonus: { up: ['Baby Bonus', 'New Life'], down: ['Birth Grant Reform'] },
  ivf: { up: ['Fertility Care', 'Hope for Families'], down: ['Fertility Funding Reform'] },
  familyHousing: { up: ['Homes for Families', 'Young Families Housing'], down: ['Housing Allocation Reform'] },
};
/** How each submenu is named when a bill covers several of its policies, or joins another area. */
const AREA = {
  taxes: { noun: 'Taxes', up: ['Revenue', 'Fair Taxes'], down: ['Tax Cuts and Jobs', 'Taxpayer Relief'], mixed: ['Tax Reform'] },
  work: { noun: 'Workers', up: ["Workers' Charter", 'Social Security'], down: ['Welfare Reform', 'Labour Market Reform'], mixed: ['Work and Welfare'] },
  housing: { noun: 'Housing', up: ['Affordable Homes', 'Housing'], down: ['Housing Market Reform'], mixed: ['Housing'] },
  business: { noun: 'Industry', up: ['Industrial Strategy', 'Economic Security'], down: ['Free Enterprise', 'Deregulation'], mixed: ['Economic Competitiveness'] },
  energy: { noun: 'Energy', up: ['Clean Energy', 'Climate'], down: ['Affordable Energy', 'Energy Security'], mixed: ['Climate and Energy'] },
  trade: { noun: 'Borders', up: ['Open Borders', 'Open Society'], down: ['Sovereignty', 'Secure Borders'], mixed: ['Trade and Borders'] },
  people: { noun: 'Immigration', up: ['Open Society', 'New Citizens'], down: ['Secure Borders', 'Integration and Belonging'], mixed: ['Immigration and Integration'] },
  crime: { noun: 'Justice', up: ['Tough on Crime', 'Law and Order'], down: ['Justice Reform', 'Civil Liberties'], mixed: ['Crime and Policing'] },
  family: { noun: 'Families', up: ['Families First', 'Demographic Renewal'], down: ['Family Policy Reform'], mixed: ['Families and Children'] },
  health: { noun: 'Health', up: ['Public Health', 'Healthy Nation'], down: ['Health Spending Reform'], mixed: ['Health and Wellbeing'] },
  tech: { noun: 'Technology', up: ['Digital Safety', 'Future of Work'], down: ['Innovation', 'Tech Freedom'], mixed: ['Technology and Work'] },
  society: { noun: 'Education', up: ['Education and Media'], down: ['Education and Media'], mixed: ['Education and Media'] },
};
const OMNIBUS = ['Economic Renewal', 'Omnibus Reform', 'National Recovery', 'Budget and Reform', 'Fresh Start'];
// For crime, which way is "tougher"? (up on each of these is tougher, except these, where down is.)
const SOFTER_UP = new Set(['judgeHarsh', 'drugPolicy']);

const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const choose = (list, seed) => list[seed % list.length];

/** A name for a bill: its changes, the policy now, and the year it is introduced. */
export function billName(changes, policy, year) {
  const keys = Object.keys(changes).filter((k) => POLICY[k] && changes[k] !== policy[k]);
  if (!keys.length) return `Act of ${year}`;
  const seed = hash(keys.map((k) => `${k}${changes[k]}`).join('|'));
  const dir = (k) => {
    const up = changes[k] > policy[k];
    return POLICY[k].group === 'crime' && SOFTER_UP.has(k) ? !up : up;
  };
  // The biggest change leads.
  const size = (k) => Math.abs(changes[k] - policy[k]) / (policyScale(k, policy) || 1);
  keys.sort((a, b) => size(b) - size(a));
  const lead = keys[0];
  const groups = [...new Set(keys.map((k) => POLICY[k].group))];
  const leadName = () => {
    const n = NAMES[lead];
    if (!n) return POLICY[lead].label;
    if (n.start && !policy[lead] && changes[lead] > 0) return choose(n.start, seed);
    if (n.end && !changes[lead]) return choose(n.end, seed);
    return choose(changes[lead] > policy[lead] ? n.up : n.down, seed);
  };
  let name;
  if (groups.length >= 3) name = choose(OMNIBUS, seed);
  else if (keys.length === 1) name = leadName();
  else if (groups.length === 1) {
    const a = AREA[groups[0]];
    const ups = keys.filter(dir).length;
    name = choose(ups === keys.length ? a.up : ups === 0 ? a.down : a.mixed, seed);
  } else {
    const other = groups.find((g) => g !== POLICY[lead].group);
    name = `${leadName()} and ${AREA[other].noun}`;
  }
  return `${name} Act of ${year}`;
}
