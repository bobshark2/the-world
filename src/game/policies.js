import { REAL_SYSTEMS } from './realParties.js';
import { regimeSystem } from './regimes.js';
// Policies the government controls, and what each party wants.

// Each policy's value is stored in its own units (a level index, a rate, dollars a month...).
// `model` (levels) or `pts` (sliders) map it onto the scale the economy's formulas were built on, so a
// finer choice of levels or a slider in real units still drives the same effects.
// `wants` in the party tables below use that model scale for these policies.
const L = (levels, model, extra = {}) => ({ kind: 'level', levels, ...(model ? { model } : {}), ...extra });
export const POLICIES = [
  // ---- Taxes ----
  { key: 'income', group: 'taxes', label: 'Income tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'corporate', group: 'taxes', label: 'Corporate tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'sales', group: 'taxes', label: 'Sales tax / VAT', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'payroll', group: 'taxes', label: 'Payroll tax', kind: 'rate', min: 0, max: 60, step: 0.5 },
  { key: 'topTax', group: 'taxes', label: 'Top earners surcharge', kind: 'range', min: 0, max: 30, step: 1, suffix: '%', scale: 5, note: 'Extra income tax on the richest 5%.' },
  { key: 'capitalGains', group: 'taxes', label: 'Capital gains tax', kind: 'range', min: 0, max: 50, step: 1, suffix: '%', scale: 8, note: 'Tax on profits from selling shares, property and businesses. Paid mostly by the rich; high rates hold back investment.' },
  { key: 'wealthTax', group: 'taxes', label: 'Wealth tax', kind: 'range', min: 0, max: 3, step: 0.1, suffix: '% a year', scale: 0.6, note: 'A yearly tax on the fortunes of the richest. Raises a lot, but some of the rich and their money leave.' },
  { key: 'inheritanceTax', group: 'taxes', label: 'Inheritance tax', kind: 'range', min: 0, max: 60, step: 1, suffix: '%', scale: 10, note: 'Tax on large estates. Modest revenue; unpopular well beyond the rich.' },
  { key: 'taxEnforcement', group: 'taxes', label: 'Tax enforcement', ...L(['Lax', 'Normal', 'Strict', 'Aggressive']), note: 'Inspectors and audits. More of what is owed gets paid, especially when corruption is eating at it, but audits annoy the middle class and the rich, and inspectors cost money.' },
  // ---- Work & welfare ----
  { key: 'minimumWage', group: 'work', label: 'Minimum wage', kind: 'range', min: 0, max: 70, step: 1, scale: 15, pts: [[0, 0], [30, 1], [45, 2], [60, 3], [70, 3.7]],
    fmt: (v) => (v > 0 ? `${v}% of the median wage` : 'None'), note: 'As a share of the typical wage. Higher lifts low earners but costs some jobs and pushes prices up.' },
  { key: 'retirementAge', group: 'work', label: 'Retirement age', kind: 'range', min: 55, max: 72, step: 1, suffix: ' years', scale: 3 },
  { key: 'healthcare', group: 'work', label: 'Healthcare', ...L(['Private', 'Safety net', 'Mixed', 'Public option', 'Universal'], [0, 0.5, 1, 1.5, 2]), note: 'More public healthcare needs a bigger health budget.' },
  { key: 'unemploymentBenefits', group: 'work', label: 'Unemployment benefits', ...L(['Minimal', 'Basic', 'Standard', 'Generous', 'Very generous']), note: 'Pays about 10% to 80% of a lost wage. Cushions recessions and pleases low earners; generous benefits keep unemployment a little higher.' },
  { key: 'childBenefit', group: 'family', label: 'Child benefit', ...L(['None', 'Small', 'Medium', 'Generous', 'Very generous']), note: 'Monthly payments for each child. Helps low and middle earners, costs money, and a few more babies are born.' },
  { key: 'basicIncome', group: 'work', label: 'Basic income', kind: 'range', min: 0, max: 5000, step: 50, scale: 300,
    fmt: (v) => (v > 0 ? `$${(+v).toLocaleString('en-US')} a month` : 'None'), note: 'Paid every month to every adult, whatever they earn. Enormously expensive: the budget shows the cost. Low earners love it; some people stop working; prices rise when it starts.' },
  { key: 'workWeek', group: 'work', label: 'Working week limit', ...L(['No limit', '48 hours', '44 hours', '40 hours', '37 hours', '35 hours', '32 hours'], null, { hours: [null, 48, 44, 40, 37, 35, 32] }), note: 'The legal limit on a normal working week. Most people already work about 42 hours, so a 48-hour cap barely bites. Shorter weeks make workers happier and each hour more productive, but the country makes a little less overall.' },
  { key: 'unionRights', group: 'work', label: 'Union rights', ...L(['Banned', 'Weak', 'Normal', 'Strong', 'Very strong']), note: 'Stronger unions raise wages for low and middle earners, but cost some jobs and bring more strikes.' },
  // ---- Housing ----
  { key: 'zoning', group: 'housing', label: 'Building rules', ...L(['Very strict', 'Strict', 'Normal', 'Relaxed', 'Build by right'], [-0.6, 0, 1, 2, 2.7]), note: 'Relaxed rules let builders add more homes, which cools prices.' },
  { key: 'propertyTax', group: 'housing', label: 'Property tax', kind: 'range', min: 0, max: 3, step: 0.1, suffix: '% of value', scale: 0.5, note: 'Raises money and cools prices; owners dislike it.' },
  { key: 'buyerSubsidy', group: 'housing', label: 'First-time buyer subsidy', ...L(['None', 'Small', 'Medium', 'Large'], [0, 0.7, 1.3, 2]), note: 'Helps people buy, but pushes prices up and costs money.' },
  { key: 'rentControl', group: 'housing', label: 'Rent control', ...L(['None', 'Caps on rent rises', 'Moderate', 'Strict', 'Rent freeze'], [0, 0.5, 1, 2, 2.6]), note: 'Holds rents down, but fewer homes get built.' },
  { key: 'publicHousing', group: 'housing', label: 'Public housing', ...L(['None', 'Small', 'Medium', 'Large', 'Massive build']), note: 'The state builds homes to rent cheaply. More homes and lower rents, at a cost.' },
  { key: 'mortgageRules', group: 'housing', label: 'Mortgage rules', ...L(['Loose (100% loans)', 'Normal (90%)', 'Strict (80%)', 'Very strict (70%)']), note: 'How much of a home\'s price banks may lend. Stricter rules cool prices and make crashes less likely, but fewer people can buy.' },
  { key: 'foreignBuyers', group: 'housing', label: 'Foreign home buyers', ...L(['Open', 'Extra tax', 'Banned']), note: 'Cools prices, most where homes are already expensive. Investors and the rich dislike it.' },
  // ---- Business ----
  { key: 'farmSubsidy', group: 'business', label: 'Farm subsidies', ...L(['None', 'Small', 'Medium', 'Large', 'Very large'], [0, 0.7, 1.3, 2, 2.8]), note: 'Keeps farms going and farmers happy. Costs money.' },
  { key: 'industrialPolicy', group: 'business', label: 'Industrial policy', ...L(['None', 'Light', 'Targeted', 'Strong', 'State-led'], [0, 0.5, 1, 1.6, 2.3]), note: 'Grants and tax credits for factories and tech. Costs money.' },
  { key: 'bankRules', group: 'business', label: 'Bank rules', ...L(['Very light', 'Light', 'Standard', 'Strict', 'Very strict'], [-0.6, 0, 1, 2, 2.6]), note: 'Light rules let banks lend and grow more freely; strict rules make them safer.' },
  { key: 'competition', group: 'business', label: 'Competition law', ...L(['Weak', 'Normal', 'Strong', 'Strict']), note: 'Breaking up monopolies and cartels lowers prices and helps growth a little. Big business hates it.' },
  { key: 'stateOwnership', group: 'business', label: 'State ownership', ...L(['Privatise almost everything', 'Mostly private', 'Mixed', 'Large state sector', 'State-run economy']), note: 'Selling state companies raises money once and makes them more efficient; nationalising costs money but protects jobs.' },
  { key: 'research', group: 'business', label: 'Public research', kind: 'range', min: 0, max: 3, step: 0.1, suffix: '% of GDP', relative: true, note: 'Science and research funding. Costs money now; pays off slowly in faster growth over many years.' },
  // ---- Energy & climate ----
  { key: 'carbonTax', group: 'energy', label: 'Carbon tax', kind: 'range', min: 0, max: 200, step: 5, scale: 40, pts: [[0, 0], [25, 1], [60, 2], [120, 3], [200, 4]],
    fmt: (v) => (v > 0 ? `$${v} a tonne` : 'None'), note: 'A price on carbon emissions. Raises money and cuts emissions; prices rise and energy-heavy industry shrinks.' },
  { key: 'drilling', group: 'energy', label: 'Oil, gas & mining', ...L(['Phase out', 'No new projects', 'Normal', 'Expand', 'Drill everywhere'], [-0.7, 0, 1, 2, 2.7]), note: 'Matters most where energy and mining are big business.' },
  { key: 'renewables', group: 'energy', label: 'Renewable energy subsidies', ...L(['None', 'Small', 'Medium', 'Large', 'Massive']), note: 'Wind, solar and batteries. Cost money; over years they lower energy costs and soften oil price shocks.' },
  { key: 'nuclear', group: 'energy', label: 'Nuclear power', ...L(['None / phase out', 'Keep existing plants', 'Build new plants']), note: 'Cheap, steady power, with a tiny risk of an accident.' },
  { key: 'fuelSubsidies', group: 'energy', label: 'Fuel subsidies', ...L(['None', 'Small', 'Medium', 'Large']), note: 'Cheaper petrol and gas. Very popular, very costly when oil is expensive, and they undo a carbon tax.' },
  // ---- Trade & borders ----
  { key: 'tariffs', group: 'trade', label: 'Tariffs', kind: 'range', min: 0, max: 40, step: 1, suffix: '%', scale: 6, pts: [[0, 0], [3, 1], [8, 2], [20, 3], [40, 4]], note: 'A tax on imports from countries without a trade deal. Protects farms and factories and raises money, but prices rise and partners resent it.' },
  { key: 'capitalControls', group: 'trade', label: 'Capital controls', ...L(['None', 'Light', 'Some', 'Strict', 'Closed'], [0, 0.5, 1, 2, 2.7]), note: 'Limits on moving money in and out of the country. They calm the currency, but scare off investors.' },
  { key: 'foreignInvestment', group: 'trade', label: 'Foreign investment', ...L(['Open', 'Screened', 'Restricted', 'Closed']), note: 'Screening foreign takeovers protects key industries but slows growth and annoys big investor countries.' },
  { key: 'immigration', group: 'people', label: 'Immigration', ...L(['Closed', 'Very strict', 'Strict', 'Moderate', 'Open', 'Very open', 'Open borders'], [0, 0.5, 1, 2, 3, 4, 4.8]), note: 'Mostly low-income workers and families. More workers and growth, and more demand for homes. If arrivals outpace integration, crime and tension rise years later (see the People tab).' },
  { key: 'skilledVisas', group: 'people', label: 'Skilled work visas', ...L(['Closed', 'Limited', 'Normal', 'Generous', 'Open']), note: 'Engineers, doctors and researchers. Raises growth with little pressure on housing; some middle earners fear the competition.' },
  { key: 'refugees', group: 'people', label: 'Refugee intake', ...L(['None', 'Few', 'Moderate', 'Generous']), note: 'Costs a little and wins friends abroad; divides voters at home. Refugees arrive with little and integrate slowest.' },
  { key: 'migrantBenefits', group: 'people', shift: true, label: 'Migrant benefits', ...L(['None', 'Minimal', 'Basic', 'Generous']), note: 'Welfare for newcomers. Less poverty means less crime and faster integration, but it costs money, draws more low-income arrivals, and low earners resent it.' },
  { key: 'integration', group: 'people', shift: true, label: 'Integration programs', ...L(['None', 'Basic', 'Extensive', 'Intensive']), note: 'Language classes, job training and mentoring. Newcomers integrate faster and the country can absorb more of them; costs grow with the number of immigrants.' },
  { key: 'citizenship', group: 'people', shift: true, label: 'Path to citizenship', ...L(['None', 'Long (10+ years)', 'Normal', 'Fast']), note: 'Citizens settle in faster and vote. With no path at all, immigrants stay outsiders and resent it.' },
  { key: 'integrationModel', group: 'people', shift: true, label: 'Integration model', ...L(['Segregated', 'Multicultural', 'Integrationist', 'Assimilationist']), note: 'Segregated: guest workers kept apart. Multicultural: groups keep their ways, with little friction but slow integration. Assimilationist: one language and one identity, pushed hard; fast, but minorities resent it, old minorities most of all.' },
  { key: 'borderEnforcement', group: 'people', shift: true, label: 'Border enforcement', ...L(['Open', 'Normal', 'Strict', 'Militarised']), note: 'Patrols, fences, radar and coast guards. Fewer people cross illegally, at a cost; militarised borders cost a lot and rights groups protest.' },
  { key: 'workplaceChecks', group: 'people', shift: true, label: 'Workplace checks', ...L(['None', 'Spot checks', 'Mandatory']), note: 'Employers must check papers. Less illegal work draws fewer people, but farms and building sites lose workers and business objects.' },
  { key: 'deportations', group: 'people', shift: true, label: 'Deportations', ...L(['None', 'Criminals only', 'Active', 'Mass']), note: 'Removing people without papers. Fewer undocumented people, but it costs money, angers their home countries, frightens immigrant communities and empties farms and building sites.' },
  // ---- Crime & justice ----
  { key: 'policeSize', group: 'crime', label: 'Police force', ...L(['Skeleton', 'Small', 'Normal', 'Large', 'Very large']), note: 'More officers mean less crime, at a cost.' },
  { key: 'policeArms', group: 'crime', label: 'How heavily police are armed', ...L(['Unarmed', 'Lightly armed', 'Standard', 'Heavily armed', 'Militarised']), note: 'Better-armed police deter some crime, but more people are shot, and every shooting can become a scandal.' },
  { key: 'surveillance', group: 'crime', label: 'Surveillance cameras', ...L(['None', 'Some', 'Widespread', 'Everywhere']), note: 'Cameras on streets and in stations. Less crime, but many people dislike being watched.' },
  { key: 'mandatoryMinimums', group: 'crime', label: 'Mandatory minimum sentences', ...L(['None', 'Some crimes', 'Strict', 'Three strikes']), note: 'Fixed long sentences keep offenders off the streets, but prisons fill up and cost money, and low earners bear the brunt.' },
  { key: 'judgeLenient', group: 'crime', label: 'Oversight of lenient judges', ...L(['Off', 'On']), note: 'A panel reviews judges who go easy on criminals and can remove them. Lowers crime a little; liberals hate it.' },
  { key: 'judgeHarsh', group: 'crime', label: 'Oversight of harsh judges', ...L(['Off', 'On']), note: 'A panel reviews judges who are too harsh on defendants and can remove them. Liberals like it; crime may rise a little.' },
  { key: 'profiling', group: 'crime', label: 'Profiling', ...L(['Banned', 'Restricted', 'Allowed', 'Encouraged']), note: 'Police stopping people by how they look. May catch a little more crime; minorities and low earners resent it, and it causes scandals.' },
  { key: 'drugPolicy', group: 'crime', label: 'Drug policy', ...L(['Harsh prohibition', 'Prohibition', 'Decriminalised', 'Legal and taxed']), note: 'Harsh laws fill prisons and feed gangs; legal drugs raise tax and starve organised crime.' },
  { key: 'dueProcess', group: 'crime', shift: true, label: 'Due process', ...L(['Full rights', 'Limited: long detention before trial', 'Minimal: mass hearings, no bail', 'Suspended: state of exception']), note: 'How much the courts protect the accused. Less due process locks up far more gang members, fast, and crime can collapse; but innocent people are swept up too, lawyers and rights groups protest, democracies abroad cool on you, the courts may rule against you, and investors want rule of law.' },
  { key: 'courtFastLane', group: 'crime', shift: true, label: 'Fast-track courts', ...L(['None', 'Special courts for gang cases', 'Fast lanes for all serious crime']), note: 'More judges and courtrooms so cases are heard in weeks, not years. Clears the backlog and convicts more of the guilty while keeping the right to a fair trial. Costs money.' },
  { key: 'prisons', group: 'crime', shift: true, label: 'Prisons', ...L(['Underfunded', 'Standard', 'Expanded', 'Mega-prisons']), note: 'Prison places. Mega-prisons hold tens of thousands; they take over a year to build and cost a lot to run. Without room, packed prisons become schools for gangs, riot, and let people out early.' },
  { key: 'gangLaw', group: 'crime', shift: true, label: 'Anti-gang law', ...L(['None', 'Gang membership is a crime']), note: 'Belonging to a gang, shown by tattoos, messages or informants, is enough for a long sentence. Hits organised crime hard, especially with less due process; more innocent people are caught.' },
  // ---- Family & births ----
  { key: 'parentalLeave', group: 'family', shift: true, label: 'Paid parental leave', ...L(['None', '3 months', '6 months', '1 year', '2 years']), note: 'Paid time off after a birth. Parents like it and a few more babies are born; long leave keeps some parents out of work.' },
  { key: 'childcare', group: 'family', shift: true, label: 'Childcare', ...L(['Private', 'Subsidised', 'Cheap', 'Free for all']), note: 'Nurseries and daycare. The strongest family policy: more babies, and more parents back at work. Costs a lot.' },
  { key: 'familyTax', group: 'family', shift: true, label: 'Tax breaks for parents', ...L(['None', 'Credits per child', 'Large breaks', 'No income tax for mothers of three or more']), note: 'Lower taxes for families with children. Popular with the middle class; costs tax revenue.' },
  { key: 'babyBonus', group: 'family', shift: true, label: 'Baby bonus', ...L(['None', 'Small grant', 'A few months\' pay', 'About a year\'s pay']), note: 'A one-off payment for every baby born. Births jump at first (people have the children they planned sooner), then settle a little higher. The bill grows with every birth.' },
  { key: 'ivf', group: 'family', shift: true, label: 'Fertility treatment', ...L(['Not covered', 'Partly covered', 'Free']), note: 'IVF and fertility care paid by the state. Cheap; helps people who want children and wait longer to have them.' },
  { key: 'familyHousing', group: 'family', shift: true, label: 'Homes for young families', ...L(['None', 'Priority for families', 'Cheap loans for parents']), note: 'Public homes and loans for couples with children. Housing is one of the biggest reasons people have fewer children.' },
  { key: 'harmReduction', group: 'health', shift: true, label: 'Harm reduction', ...L(['None', 'Naloxone everywhere', 'Supervised sites and drug checking']), note: 'Overdose antidotes in every pharmacy and police car; at the top, places to use under supervision and tests for fentanyl. Saves lives cheaply; neighbours often object.' },
  { key: 'addictionCare', group: 'health', shift: true, label: 'Addiction treatment', ...L(['Little', 'Some', 'Treatment on demand']), note: 'Clinics, methadone and rehab beds. Cuts overdose deaths and gets people back to work. Costs money.' },
  { key: 'mentalHealth', group: 'health', shift: true, label: 'Mental health care', ...L(['Long waits', 'More therapists', 'Care within weeks']), note: 'Therapists and clinics, above all for the young. Costs money; parents and young people value it.' },
  { key: 'sugarTax', group: 'health', shift: true, label: 'Sugar tax', ...L(['None', 'On sugary drinks', 'On junk food too']), note: 'Raises money and nudges people toward healthier food. Low earners pay most of it.' },
  { key: 'weightDrugs', group: 'health', shift: true, label: 'Weight-loss drugs', ...L(['Not covered', 'For the severely obese', 'For everyone who qualifies']), note: 'The new weekly injections. They work, and cost a lot; cheaper as patents run out. Less obesity means lower health bills later.' },
  { key: 'phoneBan', group: 'tech', shift: true, label: 'Phones in schools', ...L(['Allowed', 'Banned in schools']), note: 'Phones locked away during the school day. Parents and teachers like it; it helps a little with young people\'s mental health.' },
  { key: 'socialMediaAge', group: 'tech', shift: true, label: 'Social media age limit', ...L(['No limit', 'Parental consent under 16', 'Banned under 16']), note: 'Keeps children off social media apps. Parents like it, teenagers hate it, tech companies fight it.' },
  { key: 'aiRules', group: 'tech', shift: true, label: 'AI rules', ...L(['Hands off', 'Safety rules', 'Strict licensing']), note: 'Rules for powerful AI systems. Slows how fast AI replaces work: fewer layoffs, but less of the productivity boom, and business complains.' },
  { key: 'retraining', group: 'tech', shift: true, label: 'Retraining', ...L(['None', 'Some courses', 'A big retraining fund']), note: 'Courses and wage support for people whose jobs AI took. They find new work much faster. Costs money.' },
  { key: 'robotTax', group: 'tech', shift: true, label: 'Tax on automation', ...L(['None', 'Tax on automation']), note: 'Companies pay tax on work moved to AI. Raises money as AI spreads, and slows it a little. The rich hate it.' },
  // ---- Society ----
  { key: 'tuition', group: 'society', label: 'University tuition', ...L(['Full fees', 'Partial fees', 'Low fees', 'Free']), note: 'Cheaper university costs money now and raises growth slowly, as more people study.' },
  { key: 'pressFreedom', group: 'society', label: 'Press freedom', ...L(['Free press', 'Some limits', 'Controlled', 'State-run media']), note: 'A tame press makes scandals hurt less, but free countries cool on you and people resent it.' },
];
export const POLICY = Object.fromEntries(POLICIES.map((p) => [p.key, p]));
/** Kinds of policy, each a submenu of the Policy tab. */
export const POLICY_GROUPS = {
  taxes: { label: 'Taxes', icon: '💰', blurb: 'What people and companies pay. Income, corporate, sales and payroll taxes can also be changed a little by executive order.' },
  work: { label: 'Work & welfare', icon: '👷', blurb: 'Wages, benefits, hours, unions and healthcare.' },
  housing: { label: 'Housing', icon: '🏠', blurb: 'How many homes get built, and what they cost to buy and rent.' },
  business: { label: 'Business', icon: '🏭', blurb: 'Help for farms and industry, competition, state companies, research and how tightly banks are watched.' },
  energy: { label: 'Energy & climate', icon: '🌿', blurb: 'Carbon pricing, fossil fuels, renewables and nuclear power.' },
  trade: { label: 'Trade & borders', icon: '🌐', blurb: 'Imports, money and investment crossing the border.' },
  people: { label: 'Immigration & integration', icon: '🧳', blurb: 'Who may move here, and how they settle in. See the People tab for how each group is doing.' },
  crime: { label: 'Crime & justice', icon: '⚖️', blurb: 'Police, courts, prisons and drugs. See the crime rate and prisons on the Country tab.' },
  family: { label: 'Family & births', icon: '👶', blurb: 'Help for parents, and the birth rate. See births and prisons on the Country tab.' },
  health: { label: 'Health & wellbeing', icon: '🩺', blurb: 'Overdoses, mental health and obesity. See them under Social problems on the Country tab.' },
  tech: { label: 'Technology', icon: '🤖', blurb: 'Phones, social media and AI. See them under Social problems on the Country tab.' },
  society: { label: 'Society', icon: '🎓', blurb: 'Universities and the press.' },
};
export const TAX_KEYS = ['income', 'corporate', 'sales', 'payroll'];

const lerpPts = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1] + (x - pts[0][0]) * ((pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]));
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); }
  const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
  return b[1] + (x - b[0]) * ((b[1] - a[1]) / (b[0] - a[0]));
};
const flip = (pts) => pts.map(([a, b]) => [b, a]);
const levelPts = (p) => p.model.map((m, i) => [i, m]);
/** A policy value on the scale the economy's formulas use. */
export function modelValue(key, v) {
  const p = POLICY[key];
  if (!p || v === undefined) return v;
  if (p.model) return lerpPts(levelPts(p), v);
  if (p.pts) return lerpPts(p.pts, v);
  return v;
}
/** The stored value for a model-scale value (party wishes, starting laws). */
export function fromModel(key, m) {
  const p = POLICY[key];
  if (!p || m === undefined) return m;
  if (p.model) return lerpPts(flip(levelPts(p)), m);
  if (p.pts) return lerpPts(flip(p.pts), m);
  return m;
}
/** The whole policy set on the model scale. */
export function modelPolicy(policy) {
  const out = { ...policy };
  for (const p of POLICIES) if ((p.model || p.pts) && policy[p.key] !== undefined) out[p.key] = modelValue(p.key, policy[p.key]);
  return out;
}

export function formatPolicy(key, value) {
  const p = POLICY[key];
  if (p.kind === 'level') return p.levels[value];
  if (p.fmt) return p.fmt(value);
  if (p.kind === 'range') return `${p.step < 1 ? (+value).toFixed(1) : value}${p.suffix}`;
  return `${(+value).toFixed(1)}${p.suffix ? ` ${p.suffix}` : '%'}`;
}

/** How big a "meaningful" change is, used to compare policy distances. */
export function policyScale(key, start) {
  const p = POLICY[key];
  if (p.kind === 'level') return p.model ? (p.levels.length - 1) / (p.model[p.model.length - 1] - p.model[0]) : 1;
  if (p.scale) return p.scale;
  if (p.relative) return Math.max(0.3, (start[key] || 0) * 0.4);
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
    wants: { borderEnforcement: 0, workplaceChecks: 0, deportations: -1, migrantBenefits: 1, integration: 1, citizenship: 1, integrationModel: -1, income: 1.3, corporate: 1.6, sales: 0.8, payroll: 1.0, minimumWage: 3, retirementAge: 60, carbonTax: 1, healthcare: 2, topTax: 15, propertyTax: 1.0, zoning: 1, buyerSubsidy: 1, rentControl: 2, immigration: 2, farmSubsidy: 1, industrialPolicy: 2, bankRules: 2, drilling: 1, capitalControls: 1, tariffs: 2 , capitalGains: 35, wealthTax: 2, inheritanceTax: 40, childBenefit: 3, unemploymentBenefits: 3, basicIncome: 100, workWeek: 5, unionRights: 4, publicHousing: 3, mortgageRules: 2, foreignBuyers: 1, competition: 3, stateOwnership: 3, research: 1.4, renewables: 3, nuclear: 1, fuelSubsidies: 2, skilledVisas: 2, refugees: 2, foreignInvestment: 1, policeSize: 2, policeArms: 1, surveillance: 1, mandatoryMinimums: 0, judgeLenient: 0, judgeHarsh: 1, profiling: 0, drugPolicy: 2, tuition: 3, pressFreedom: 0, taxEnforcement: 2, dueProcess: 0, courtFastLane: 1, prisons: 0, gangLaw: 0, parentalLeave: 2, childcare: 2, familyTax: 0, babyBonus: 0, ivf: 1, familyHousing: 1, harmReduction: 1, addictionCare: 2, mentalHealth: 2, sugarTax: 1, weightDrugs: 2, phoneBan: 1, socialMediaAge: 1, aiRules: 1, retraining: 2, robotTax: 1},
  },
  {
    id: 'liberty', base: 'liberty', lr: 7, name: 'Liberty Union', short: 'LU', color: '#3a86ff',
    blurb: 'Low taxes, small government, free markets, open borders for workers.',
    budget: { health: 0.8, education: 0.9, welfare: 0.6, infrastructure: 0.95, defence: 1.1, admin: 0.7 },
    wants: { borderEnforcement: 0, workplaceChecks: -1, deportations: 0, migrantBenefits: -1, integration: 0, citizenship: 0, integrationModel: 0, income: 0.6, corporate: 0.5, sales: 0.9, payroll: 0.6, minimumWage: 0, retirementAge: 68, carbonTax: 0, healthcare: 0, topTax: 0, propertyTax: 0.3, zoning: 2, buyerSubsidy: 0, rentControl: 0, immigration: 3, farmSubsidy: 0, industrialPolicy: 0, bankRules: 0, drilling: 2, capitalControls: 0, tariffs: 0 , capitalGains: 10, wealthTax: 0, inheritanceTax: 0, childBenefit: 1, unemploymentBenefits: 1, basicIncome: 0, workWeek: 0, unionRights: 1, publicHousing: 0, mortgageRules: 0, foreignBuyers: 0, competition: 1, stateOwnership: 0, research: 0.6, renewables: 0, nuclear: 2, fuelSubsidies: 0, skilledVisas: 4, refugees: 1, foreignInvestment: 0, policeSize: 1, policeArms: 2, surveillance: 0, mandatoryMinimums: 1, judgeLenient: 0, judgeHarsh: 1, profiling: 1, drugPolicy: 3, tuition: 0, pressFreedom: 0, taxEnforcement: 1, dueProcess: 0, courtFastLane: 1, prisons: 0, gangLaw: 0, parentalLeave: -1, childcare: 0, familyTax: 1, babyBonus: 0, ivf: 0, familyHousing: 0, harmReduction: 1, addictionCare: 0, mentalHealth: 0, sugarTax: -1, weightDrugs: 0, phoneBan: 0, socialMediaAge: -1, aiRules: -1, retraining: 0, robotTax: -1},
  },
  {
    id: 'green', base: 'green', lr: 3, name: 'Green Alliance', short: 'GA', color: '#2fbf71',
    blurb: 'High carbon tax, public services, open and welcoming, earlier retirement.',
    budget: { health: 1.2, education: 1.3, welfare: 1.15, infrastructure: 1.25, defence: 0.6, admin: 1.0 },
    wants: { borderEnforcement: -1, workplaceChecks: 0, deportations: -1, migrantBenefits: 1, integration: 1, citizenship: 1, integrationModel: -1, income: 1.2, corporate: 1.3, sales: 1.0, payroll: 1.0, minimumWage: 2, retirementAge: 63, carbonTax: 3, healthcare: 2, topTax: 10, propertyTax: 1.0, zoning: 0.5, buyerSubsidy: 0, rentControl: 1, immigration: 3, farmSubsidy: 1, industrialPolicy: 1, bankRules: 2, drilling: 0, capitalControls: 1, tariffs: 1 , capitalGains: 30, wealthTax: 1.5, inheritanceTax: 35, childBenefit: 3, unemploymentBenefits: 3, basicIncome: 400, workWeek: 5, unionRights: 3, publicHousing: 3, mortgageRules: 2, foreignBuyers: 1, competition: 2, stateOwnership: 2, research: 1.8, renewables: 4, nuclear: 0, fuelSubsidies: 0, skilledVisas: 3, refugees: 3, foreignInvestment: 1, policeSize: 1, policeArms: 0, surveillance: 0, mandatoryMinimums: 0, judgeLenient: 0, judgeHarsh: 1, profiling: 0, drugPolicy: 3, tuition: 3, pressFreedom: 0, taxEnforcement: 2, dueProcess: -1, courtFastLane: 0, prisons: -1, gangLaw: -1, parentalLeave: 2, childcare: 2, familyTax: 0, babyBonus: 0, ivf: 1, familyHousing: 1, harmReduction: 2, addictionCare: 2, mentalHealth: 2, sugarTax: 2, weightDrugs: 1, phoneBan: 1, socialMediaAge: 1, aiRules: 2, retraining: 1, robotTax: 1},
  },
  {
    id: 'national', base: 'national', lr: 9, name: 'National Party', short: 'NP', color: '#9b5de5',
    blurb: 'Closed borders, lower taxes for families, no carbon tax, traditional values.',
    budget: { health: 1.0, education: 1.0, welfare: 0.85, infrastructure: 1.1, defence: 1.6, admin: 0.85 },
    wants: { borderEnforcement: 1, workplaceChecks: 1, deportations: 1, migrantBenefits: -1, integration: 0, citizenship: -1, integrationModel: 1, income: 0.85, corporate: 1.0, sales: 0.9, payroll: 0.85, minimumWage: 1, retirementAge: 65, carbonTax: 0, healthcare: 1, topTax: 3, propertyTax: 0.4, zoning: 1, buyerSubsidy: 2, rentControl: 0, immigration: 0, farmSubsidy: 2, industrialPolicy: 2, bankRules: 1, drilling: 2, capitalControls: 1, tariffs: 3 , capitalGains: 15, wealthTax: 0, inheritanceTax: 10, childBenefit: 3, unemploymentBenefits: 1, basicIncome: 0, workWeek: 2, unionRights: 2, publicHousing: 1, mortgageRules: 1, foreignBuyers: 2, competition: 1, stateOwnership: 2, research: 1.2, renewables: 1, nuclear: 2, fuelSubsidies: 2, skilledVisas: 0, refugees: 0, foreignInvestment: 2, policeSize: 4, policeArms: 3, surveillance: 2, mandatoryMinimums: 3, judgeLenient: 1, judgeHarsh: 0, profiling: 2, drugPolicy: 0, tuition: 1, pressFreedom: 1, taxEnforcement: 1, dueProcess: 2, courtFastLane: 1, prisons: 2, gangLaw: 1, parentalLeave: 1, childcare: 0, familyTax: 2, babyBonus: 2, ivf: 1, familyHousing: 2, harmReduction: -1, addictionCare: 1, mentalHealth: 1, sugarTax: 0, weightDrugs: 1, phoneBan: 1, socialMediaAge: 2, aiRules: 0, retraining: 1, robotTax: 0},
  },
  {
    id: 'centre', base: 'centre', lr: 5, name: 'Centre Coalition', short: 'CC', color: '#f4a261',
    blurb: 'Moderate on everything; prefers small, careful changes.',
    budget: { health: 1.05, education: 1.05, welfare: 1.0, infrastructure: 1.05, defence: 1.0, admin: 0.95 },
    wants: { borderEnforcement: 0, workplaceChecks: 0, deportations: 0, migrantBenefits: 0, integration: 0, citizenship: 0, integrationModel: 0, income: 1.0, corporate: 1.0, sales: 1.0, payroll: 1.0, minimumWage: 1.5, retirementAge: 65, carbonTax: 1, healthcare: 1.3, topTax: 3, propertyTax: 0.6, zoning: 1.3, buyerSubsidy: 1, rentControl: 0.5, immigration: 2, farmSubsidy: 1, industrialPolicy: 1, bankRules: 1, drilling: 1, capitalControls: 0, tariffs: 1 , capitalGains: 20, wealthTax: 0.3, inheritanceTax: 20, childBenefit: 2, unemploymentBenefits: 2, basicIncome: 0, workWeek: 3, unionRights: 2, publicHousing: 1, mortgageRules: 1, foreignBuyers: 1, competition: 2, stateOwnership: 1, research: 1.1, renewables: 2, nuclear: 1, fuelSubsidies: 1, skilledVisas: 3, refugees: 1, foreignInvestment: 1, policeSize: 2, policeArms: 2, surveillance: 1, mandatoryMinimums: 1, judgeLenient: 0, judgeHarsh: 0, profiling: 1, drugPolicy: 1, tuition: 2, pressFreedom: 0, taxEnforcement: 1, dueProcess: 0, courtFastLane: 1, prisons: 0, gangLaw: 0, parentalLeave: 1, childcare: 1, familyTax: 1, babyBonus: 0, ivf: 1, familyHousing: 0, harmReduction: 1, addictionCare: 1, mentalHealth: 1, sugarTax: 1, weightDrugs: 1, phoneBan: 1, socialMediaAge: 1, aiRules: 1, retraining: 1, robotTax: 0},
  },
];
/** The five generic party types. Real parties are built on one of them. */
export const ARCHETYPE = Object.fromEntries(GENERIC_PARTIES.map((p) => [p.id, p]));

// The parties of the country being played. These are filled in place by setPartySystem, so every
// module that imports them sees the current country's parties.
export const PARTIES = [...GENERIC_PARTIES];
export const PARTY = { ...ARCHETYPE };
/** How the current country's legislature works. */
export const partySystem = { real: false, chamber: 'Legislature', electionEvery: 24, firstElection: 22, threshold: 0, regime: null };

/** Use a country's real parties if we have them, otherwise the generic five. */
export function setPartySystem(iso3, { free = false } = {}) {
  // Totalitarian and one-party states: the ruling party's factions stand in for parties (regimes.js),
  // until free elections (free: true) bring ordinary parties.
  const sys = REAL_SYSTEMS[iso3] || (free ? null : regimeSystem(iso3));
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
    firstElection: sys?.regime ? null : (sys?.firstElection ?? 22), threshold: sys?.threshold || 0, regime: sys?.regime || null,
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
    if (p.shift) { // wishes are steps away from where the country started
      out[p.key] = clampPolicy(p.key, (start[p.key] ?? 0) + (party.wants[p.key] ?? ARCHETYPE[party.base]?.wants[p.key] ?? 0));
      continue;
    }
    const w = party.wants[p.key] ?? ARCHETYPE[party.base]?.wants[p.key] ?? start[p.key];
    if (p.kind === 'rate' || p.relative) out[p.key] = (start[p.key] || 0.1) * w;
    else out[p.key] = fromModel(p.key, w); // wishes are on the model scale
  }
  return out;
}

/** The public's ideal: a moderate mix, used for approval. */
export const PUBLIC_PARTY = ARCHETYPE.centre;

/** Starting laws depend on how rich the country is (game defaults, not real data). */
export function startingLaws(gdpPerPerson) {
  const housing = { zoning: 1, buyerSubsidy: 0, rentControl: 0, topTax: 0, bankRules: 1, drilling: 1, capitalControls: 0 };
  // Laws on the model scale (older policies), then newer ones in their own units.
  let old;
  let add;
  if (gdpPerPerson > 30000) {
    old = { minimumWage: 2, retirementAge: 66, immigration: 2, carbonTax: 1, healthcare: 2, propertyTax: 0.8, farmSubsidy: 1, industrialPolicy: 1, tariffs: 1, ...housing };
    add = { capitalGains: 20, wealthTax: 0, inheritanceTax: 20, childBenefit: 2, unemploymentBenefits: 2, workWeek: 1, unionRights: 2, publicHousing: 1, competition: 2, stateOwnership: 1, research: 0.7, renewables: 1, nuclear: 1, fuelSubsidies: 0, skilledVisas: 2, refugees: 2, surveillance: 1, pressFreedom: 0, parentalLeave: 2, childcare: 1, familyTax: 1, ivf: 1 };
  } else if (gdpPerPerson > 8000) {
    old = { minimumWage: 1, retirementAge: 63, immigration: 2, carbonTax: 0, healthcare: 1, propertyTax: 0.5, farmSubsidy: 1, industrialPolicy: 1, tariffs: 2, ...housing };
    add = { capitalGains: 15, wealthTax: 0, inheritanceTax: 10, childBenefit: 1, unemploymentBenefits: 1, workWeek: 1, unionRights: 2, publicHousing: 1, competition: 1, stateOwnership: 2, research: 0.3, renewables: 0, nuclear: 0, fuelSubsidies: 1, skilledVisas: 2, refugees: 1, surveillance: 1, pressFreedom: 1, parentalLeave: 1, childcare: 0, familyTax: 1, ivf: 0 };
  } else {
    old = { minimumWage: 1, retirementAge: 60, immigration: 2, carbonTax: 0, healthcare: 0, propertyTax: 0.2, farmSubsidy: 0, industrialPolicy: 0, tariffs: 2, ...housing };
    add = { capitalGains: 10, wealthTax: 0, inheritanceTax: 0, childBenefit: 0, unemploymentBenefits: 0, workWeek: 0, unionRights: 1, publicHousing: 0, competition: 1, stateOwnership: 2, research: 0.1, renewables: 0, nuclear: 0, fuelSubsidies: 1, skilledVisas: 1, refugees: 1, surveillance: 0, pressFreedom: 1, parentalLeave: 0, childcare: 0, familyTax: 0, ivf: 0 };
  }
  const laws = {};
  for (const [k, v] of Object.entries(old)) laws[k] = clampPolicy(k, fromModel(k, v));
  return {
    ...laws, ...add, basicIncome: 0, mortgageRules: 1, foreignBuyers: 0, foreignInvestment: 1,
    policeSize: 2, policeArms: 2, mandatoryMinimums: 1, taxEnforcement: 1, judgeLenient: 0, judgeHarsh: 0, profiling: 1, drugPolicy: 1, tuition: 1,
    dueProcess: 0, courtFastLane: 0, prisons: 1, gangLaw: 0, babyBonus: 0, familyHousing: 0,
    harmReduction: 0, addictionCare: 0, mentalHealth: 0, sugarTax: 0, weightDrugs: 0, phoneBan: 0, socialMediaAge: 0, aiRules: 0, retraining: 0, robotTax: 0,
  };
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
