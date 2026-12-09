// Modern social problems, the kind that fill the news around 2025: drug overdoses (fentanyl and the
// synthetic drugs after it), young people's mental health (smartphones and social media), obesity (and the
// new weight-loss drugs), and AI taking over work. Each has a measure that drifts with the calendar year and
// moves toward a target that the Health & wellbeing and Technology laws push. They cost workers, money and
// approval; when one gets bad enough it becomes a crisis you have to answer.
import { SOCIAL as S } from './econConfig.js';
import { START_YEAR } from './era.js';
import { EU } from './worldData.js';
import { rand } from './rng.js';
import { helpers as H } from './events.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const band = (perHead) => (perHead > 30000 ? 'rich' : perHead > 8000 ? 'mid' : 'poor');

// Starting values (rounded recent figures, mostly WHO, OECD and national statistics). Others by income.
export const OVERDOSE = {
  USA: 25, CAN: 19, GBR: 7, IRL: 7, EST: 9, SWE: 5, NOR: 7, ISL: 8, FIN: 5, DNK: 4, AUS: 7, NZL: 4,
  DEU: 2.6, AUT: 2, CHE: 2, NLD: 2, BEL: 2, FRA: 1, ESP: 1.5, ITA: 0.6, PRT: 0.6, JPN: 0.3, KOR: 0.3,
  MEX: 2, RUS: 4, UKR: 3, IRN: 4, LTU: 3, LVA: 3, SVN: 3, CZE: 0.5, POL: 0.7, HUN: 0.4, SGP: 0.3, CHN: 0.3,
};
export const MIND = {
  USA: 22, GBR: 24, CAN: 22, AUS: 23, NZL: 22, IRL: 22, SWE: 20, NOR: 20, DNK: 19, FIN: 20, ISL: 20,
  NLD: 18, DEU: 16, FRA: 16, KOR: 18, JPN: 14, ITA: 14, ESP: 15,
};
export const OBESITY = {
  USA: 40, MEX: 36, CHL: 34, ARG: 30, CAN: 30, GBR: 28, AUS: 31, NZL: 32, SAU: 35, KWT: 37, QAT: 35,
  ARE: 30, EGY: 32, TUR: 32, IRN: 25, IRQ: 30, JOR: 35, LBN: 32, ZAF: 28, BRA: 26, COL: 22, PER: 25,
  VEN: 25, DEU: 22, FRA: 17, ITA: 20, ESP: 24, NLD: 16, SWE: 20, NOR: 22, DNK: 19, FIN: 24, POL: 25,
  CZE: 26, HUN: 28, RUS: 25, UKR: 22, ISR: 26, CHN: 8, IND: 4, JPN: 4.5, KOR: 6, VNM: 2, BGD: 4, NGA: 9,
  ETH: 4, KEN: 8, IDN: 8, PHL: 7, THA: 11, MYS: 16, PAK: 9,
};
const DEFAULT = { overdose: { rich: 2, mid: 1, poor: 0.5 }, mind: { rich: 17, mid: 13, poor: 10 }, obesity: { rich: 22, mid: 20, poor: 8 } };
// A 1990 start: before fentanyl, smartphones and most of the obesity rise (rough shares of today's level).
const THEN = { overdose: 0.3, mind: 0.7, obesity: 0.6 };
const THEN_EXACT = { overdose: { USA: 3.4, CAN: 2, GBR: 2.5 }, obesity: { USA: 23, GBR: 14, MEX: 20, CAN: 15, AUS: 11 } };

/** The modern laws countries start with (none in a 1990 game: these problems hadn't arrived). */
const MODERN_LAWS = {
  USA: { harmReduction: 1 }, CAN: { harmReduction: 2 }, PRT: { harmReduction: 2, addictionCare: 2, sugarTax: 1 },
  CHE: { harmReduction: 2, addictionCare: 2 }, NLD: { harmReduction: 2, phoneBan: 1 }, DEU: { harmReduction: 2 },
  NOR: { harmReduction: 2, addictionCare: 2, sugarTax: 1 }, DNK: { harmReduction: 2, phoneBan: 1 }, ESP: { harmReduction: 2 },
  AUS: { harmReduction: 2, socialMediaAge: 2, phoneBan: 1 }, FRA: { phoneBan: 1, socialMediaAge: 1, sugarTax: 1 },
  GBR: { sugarTax: 1 }, IRL: { sugarTax: 1 }, MEX: { sugarTax: 2 }, CHL: { sugarTax: 2 }, HUN: { sugarTax: 2 },
  SAU: { sugarTax: 1 }, ARE: { sugarTax: 1 }, PHL: { sugarTax: 1 }, ZAF: { sugarTax: 1 },
  ITA: { phoneBan: 1 }, FIN: { phoneBan: 1 }, BRA: { phoneBan: 1 }, CHN: { phoneBan: 1, socialMediaAge: 1, aiRules: 1 },
  KOR: { phoneBan: 1, aiRules: 1 }, SGP: { retraining: 2 }, JPN: { harmReduction: 0 },
};
export function modernLaws(iso3, perHead) {
  if (START_YEAR < 2010) return {};
  const b = band(perHead);
  const base = b === 'rich' ? { harmReduction: 1, addictionCare: 1, mentalHealth: 1, weightDrugs: 1, retraining: 1 } : {};
  if (EU.includes(iso3)) base.aiRules = 1; // the EU's AI Act
  return { ...base, ...(MODERN_LAWS[iso3] || {}) };
}

const startValue = (kind, table, iso3, perHead) => {
  if (START_YEAR < 2000) return THEN_EXACT[kind]?.[iso3] ?? (table[iso3] ?? DEFAULT[kind][band(perHead)]) * THEN[kind];
  return table[iso3] ?? DEFAULT[kind][band(perHead)];
};
const logistic = (y) => 1 / (1 + Math.exp(-(y - S.ai.mid) / S.ai.width));
/** How much of the work AI could do by this year, before laws slow it. */
function aiPotential(year, b) {
  if (year < S.ai.from) return 0;
  const l0 = logistic(S.ai.from);
  return S.ai.cap[b] * Math.max(0, (logistic(year) - l0) / (1 - l0));
}
export const calendarYear = (e) => START_YEAR + (e.month || 0) / 12;

export function initSituations(e, iso3) {
  const perHead = e.gdp / Math.max(1, e.population);
  const b = band(perHead);
  const mk = (v) => ({ v, v0: v, base: v });
  const a = aiPotential(START_YEAR, b) * aiBrake(e.policy);
  e.social = {
    band: b,
    overdose: mk(startValue('overdose', OVERDOSE, iso3, perHead)),
    mind: mk(startValue('mind', MIND, iso3, perHead)),
    obesity: mk(startValue('obesity', OBESITY, iso3, perHead)),
    ai: { a, a0: a, displaced: 0, pause: 0 },
  };
}
const aiBrake = (p) => at(S.ai.rules, p.aiRules) * at(S.ai.robotTax, p.robotTax);

/** Weight-loss drugs: available from 2021, reaching people over a few years. */
export const drugsAvailable = (year) => clamp((year - S.obesity.drugsFrom) / S.obesity.drugsFull, 0, 1);

/** What each problem's policies do (log-points vs the start). */
export function socialPush(e, kind) {
  const p = e.policy;
  const st = e.start.policy;
  const d = (k) => (p[k] ?? 0) - (st[k] ?? 0);
  const cfg = S[kind];
  let x = 0;
  for (const [k, w] of Object.entries(cfg.policy)) x += w * d(k) * (k === 'weightDrugs' ? drugsAvailable(calendarYear(e)) : 1);
  return x;
}

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const LK = S.links;
const lim = (v) => clamp(v, -LK.clamp, LK.clamp);
/** How the low-paid are doing: log of their real take-home against a normal 1.5% a year rise (negative = poorer). */
export function povertyGap(e) {
  const soc = e.society;
  if (!soc?.takeHome0) return 0;
  return Math.log(soc.takeHome('low', e) / (soc.takeHome0.low * 1.015 ** (e.month / 12)));
}
/** Home prices against incomes, vs the start (log). */
export const housingGap = (e) => (e.society?.priceToIncome0 ? Math.log(e.society.priceToIncome / e.society.priceToIncome0) : 0);
const aiOut = (e) => e.social?.ai.displaced || 0;
const mindUp = (e) => (e.social ? e.social.mind.v - e.social.mind.v0 : 0);

/** Why each problem is where it is (log-points of its target, vs its trend). Shown in the Country tab. */
export function overdoseDrivers(e) {
  return {
    policy: socialPush(e, 'overdose'),
    jobs: S.overdose.unemployment * (e.unemployment - e.start.unemployment),
    ai: lim(LK.aiOverdose * aiOut(e)),
    mind: lim(LK.mindOverdose * mindUp(e)),
    poverty: lim(LK.povertyOverdose * povertyGap(e)),
  };
}
export function mindDrivers(e) {
  return {
    policy: socialPush(e, 'mind'),
    jobs: S.mind.unemployment * (e.unemployment - e.start.unemployment),
    ai: lim(LK.aiMind * aiOut(e)),
    housing: lim(LK.housingMind * housingGap(e)),
    poverty: lim(LK.povertyMind * povertyGap(e)),
  };
}
export function obesityDrivers(e) {
  return {
    policy: socialPush(e, 'obesity'),
    poverty: lim(LK.povertyObesity * povertyGap(e)),
  };
}
/** Anxious, depressed young adults have fewer children (log-points of fertility). */
export const mindBirths = (e) => lim(LK.mindBirths * mindUp(e));

/** Monthly: each problem drifts and moves toward its target; AI spreads, raising output and displacing workers. */
export function stepSituations(e) {
  const s = e.social;
  if (!s) return;
  const year = calendarYear(e);
  // Overdoses: prescriptions and then fentanyl pushed deaths up for years (waves of new drugs are events).
  const od = s.overdose;
  if (year < S.overdose.drift.until && s.band !== 'poor' && od.base > 1) od.base *= 1 + S.overdose.drift.before / 12;
  const odT = od.base * Math.exp(sum(overdoseDrivers(e)));
  od.v += (odT - od.v) * S.speed;
  // Young people's mental health: worse each year while smartphones and social media spread.
  const mi = s.mind;
  if (year >= S.mind.drift.from && year < S.mind.drift.until) mi.base *= 1 + S.mind.drift[s.band] / 12;
  mi.base = Math.min(mi.base, 45);
  const miT = mi.base * Math.exp(sum(mindDrivers(e)));
  mi.v += (miT - mi.v) * S.speed;
  // Obesity: up every year; the new drugs can turn it around.
  const ob = s.obesity;
  ob.base = Math.min(60, ob.base * (1 + (S.obesity.drift[s.band] * (year < 2010 ? 2.5 : 1)) / 12)); // faster in the 1990s and 2000s
  const obT = ob.base * Math.exp(sum(obesityDrivers(e)));
  ob.v += (obT - ob.v) * S.speed;
  // AI: spreads along an S-curve; laws and a tax slow it. Once a job is automated it stays automated.
  const ai = s.ai;
  if (ai.pause > 0) ai.pause -= 1;
  else {
    const target = aiPotential(year, s.band) * aiBrake(e.policy);
    const step = Math.max(0, target - ai.a) / 6;
    ai.a += step;
    e.productivity *= 1 + S.ai.productivity * step;
    ai.displaced += S.ai.displace * step;
  }
  ai.displaced *= 1 - S.ai.rehire * at(S.ai.retraining, e.policy.retraining);
}

/** Effects on the economy and approval (added to policyEffects). */
export function socialEffects(e) {
  const s = e.social;
  if (!s) return { growth: 0, unemployment: 0, labour: 1, middle: 0, common: 0 };
  const od = s.overdose.v - s.overdose.v0;
  const mi = s.mind.v - s.mind.v0;
  const ob = s.obesity.v - s.obesity.v0;
  return {
    growth: S.mind.growth * mi + S.ai.rulesGrowth * ((e.policy.aiRules ?? 0) - (e.start.policy.aiRules ?? 0)),
    unemployment: s.ai.displaced * 100,
    labour: clamp(1 - (S.overdose.labour * od) / 1e5 - S.mind.labour * mi - S.obesity.labour * ob, 0.8, 1.1),
    middle: -S.mind.middleMood * mi,
    common: clamp(-S.overdose.mood * od, -8, 4),
  };
}
/** Crime from addiction (log-points vs the start). */
export const socialCrime = (e) => (e.social ? S.overdose.crime * (e.social.overdose.v - e.social.overdose.v0) : 0);
/** Yearly health costs of more (or less) obesity than at the start. */
export const obesityCost = (e) => (e.social ? (e.gdp * S.obesity.health * (e.social.obesity.v - e.social.obesity.v0)) / 100 : 0);
/** Weight-loss drugs get cheaper as patents run out (and after a deal with the makers). */
export const drugPrice = (e) => (calendarYear(e) >= 2032 ? 0.4 : 1) * (e.social?.drugDeal ? 0.6 : 1);

/** Game side: the crises, and new drugs reaching the streets. */
export const SocialMethods = {
  stepSocialEvents() {
    const e = this.economy;
    const s = e.social;
    if (!s) return;
    this.socialState ??= { overdose: -24, mind: -24, obesity: -24, ai: -24, wave: -24 };
    const ss = this.socialState;
    if (this.prompts.length) return;
    const m = this.month;
    const year = calendarYear(e);
    const ready = (k, gap) => m >= 6 && m - ss[k] >= gap;
    const od = s.overdose;
    if (year >= 2014 && s.band !== 'poor' && od.v > 2 && ready('wave', 48) && rand() < S.overdose.wave.chance * (od.v > 10 ? 2 : 1)) {
      ss.wave = m;
      this.prompts.push(this.newDrug());
      return;
    }
    const crises = [
      ['overdose', od.v > S.overdose.crisis || (od.v > 3 && od.v > od.v0 * 1.3), 36, 0.04, () => this.overdoseCrisis()],
      ['mind', s.mind.v > S.mind.crisis || s.mind.v > s.mind.v0 * 1.15, 36, 0.03, () => this.youthCrisis()],
      ['obesity', s.obesity.v > S.obesity.crisis || s.obesity.v > s.obesity.v0 + 3, 48, 0.02, () => this.obesityCrisis()],
      ['ai', s.ai.displaced > S.ai.crisis, 24, 0.06, () => this.aiLayoffs()],
    ];
    for (const [k, on, gap, chance, make] of crises) {
      if (on && ready(k, gap) && rand() < chance) { ss[k] = m; this.prompts.push(make()); return; }
    }
  },

  newDrug() {
    const od = this.economy.social.overdose;
    const [lo, hi] = S.overdose.wave.size;
    const size = lo + rand() * (hi - lo);
    od.base *= 1 + size;
    const drug = ['nitazenes', 'carfentanil', 'xylazine-laced fentanyl', 'a new synthetic opioid'][Math.floor(rand() * 4)];
    return {
      type: 'event', id: 'newDrug', icon: '💊', tone: 'bad', title: 'A deadlier drug hits the streets',
      text: `Hospitals are seeing a wave of overdoses from ${drug}, far stronger than what users expect. Doctors warn that deaths could rise by about ${Math.round(size * 100)}% unless something is done.`,
      choices: [
        { label: 'Flood the streets with naloxone and test kits', run: () => { H.spend(this, 0.03); od.base /= 1 + size * 0.4; return 'Pharmacies, police and outreach workers hand out the antidote by the million. Fewer of the overdoses are fatal.'; } },
        { label: 'Go after the suppliers', run: () => { od.base /= 1 + size * 0.15; H.mood(this, { middle: 1 }); return 'Police raid labs and seize shipments. Dealers switch to new routes within months.'; } },
        { label: 'Warn the public and wait', run: () => 'A public warning goes out. Most of the people at risk never see it.' },
      ],
    };
  },

  overdoseCrisis() {
    const e = this.economy;
    const od = e.social.overdose;
    const deaths = (od.v * e.population) / 1e5;
    return {
      type: 'event', id: 'overdoseCrisis', icon: '💉', tone: 'bad', title: 'An overdose crisis',
      text: `${fmt(deaths)} people died of drug overdoses this year, ${od.v.toFixed(1)} for every 100,000 people. Families who lost children are marching on the capital. Harm reduction and addiction treatment are in the Policy tab, under Health & wellbeing.`,
      choices: [
        { label: 'Declare a public health emergency', run: () => { H.spend(this, 0.1); od.base *= 0.93; H.mood(this, { low: 1, middle: 1 }); return 'Emergency money goes to treatment beds and outreach. Doctors can prescribe treatment without the usual red tape.'; } },
        { label: 'Launch a war on dealers', run: () => { od.base *= 0.97; e.crime = Math.max(30, e.crime - 2); H.mood(this, { middle: 1, low: -1 }); return 'Police sweep open-air drug markets. Arrests soar; users scatter and some die alone.'; } },
        { label: 'Blame the countries the drugs come from', run: () => { H.mood(this, { middle: 0.5 }); return 'Your speech plays well at home. Abroad it is shrugged off, and the drugs keep coming.'; } },
        { label: 'Say people make their own choices', run: () => { H.mood(this, { low: -1.5, middle: -1 }); H.scandal(this, 2); return 'Grieving parents call it heartless. The clip goes viral.'; } },
      ],
    };
  },

  youthCrisis() {
    const e = this.economy;
    const mi = e.social.mind;
    return {
      type: 'event', id: 'youthCrisis', icon: '📱', tone: 'bad', title: 'A generation in crisis',
      text: `Surveys find that ${Math.round(mi.v)}% of young people suffer from depression or anxiety${mi.v > mi.v0 + 0.5 ? `, up from ${Math.round(mi.v0)}% when you took office` : ''}. Waiting lists for therapy run to a year. Parents blame phones and social media. Laws on phones in schools, social media and mental health care are in the Policy tab, under Technology and Health & wellbeing.`,
      choices: [
        { label: 'Fund a national youth mental health campaign', run: () => { H.spend(this, 0.05); mi.base *= 0.97; H.mood(this, { middle: 1 }); return 'Counsellors in every school and a helpline for teenagers. It helps, a little.'; } },
        { label: 'Sue the social media companies', run: () => { mi.base *= 0.98; H.sector(this, 'tech', -2, 6); H.mood(this, { middle: 1.5 }); return 'The government joins parents in suing the platforms over addictive design. Tech shares fall; parents cheer.'; } },
        { label: 'Say it is up to parents', run: () => { H.mood(this, { middle: -1 }); return 'Parents say they can\'t fight billion-dollar apps alone.'; } },
      ],
    };
  },

  obesityCrisis() {
    const e = this.economy;
    const s = e.social;
    const ob = s.obesity;
    const drugs = drugsAvailable(calendarYear(e)) > 0;
    const choices = [
      { label: 'Run a national healthy eating campaign', run: () => { H.spend(this, 0.03); ob.base *= 0.99; return 'Adverts, school meals and cooking classes. Change will be slow.'; } },
    ];
    if (drugs && !s.drugDeal) choices.push({ label: 'Negotiate cheaper weight-loss drugs', run: () => { H.spend(this, 0.05); s.drugDeal = true; return 'The drug makers agree to a lower price for a bulk order. Covering the drugs now costs 40% less.'; } });
    choices.push({ label: 'Call it a matter of personal choice', run: () => { H.mood(this, { middle: -0.5 }); return 'Doctors\' groups say the bill will land on the health service anyway.'; } });
    return {
      type: 'event', id: 'obesityCrisis', icon: '🍔', tone: 'bad', title: 'Obesity is overwhelming the health service',
      text: `${Math.round(ob.v)}% of adults are now obese. Diabetes, heart disease and joint replacements fill hospital beds and push up the health bill. ${drugs ? 'The new weight-loss injections work, but they are expensive. ' : ''}A sugar tax${drugs ? ' and covering the drugs' : ''} are in the Policy tab, under Health & wellbeing.`,
      choices,
    };
  },

  aiLayoffs() {
    const e = this.economy;
    const ai = e.social.ai;
    const people = ai.displaced * e.laborForce;
    return {
      type: 'event', id: 'aiLayoffs', icon: '🤖', tone: 'bad', title: 'AI is taking jobs',
      text: `Banks, call centres, law firms and software companies are replacing staff with AI. About ${fmt(people)} people who lost their jobs to it are still looking for work. Output per worker is rising fast, but the gains go to shareholders. Retraining, AI rules and a tax on automation are in the Policy tab, under Technology; a basic income is under Work & welfare.`,
      choices: [
        { label: 'Fund emergency retraining', run: () => { H.spend(this, 0.15); ai.displaced *= 0.8; H.mood(this, { low: 1, middle: 1 }); return 'Hundreds of thousands start courses with their wages part-paid. Many will find new work.'; } },
        { label: 'Lean on companies to slow down', run: () => { ai.pause = 12; H.sector(this, 'tech', -3, 9); H.mood(this, { rich: -1 }); return 'Big employers agree to a year-long pause on new AI layoffs. Investors are not pleased.'; } },
        { label: 'Say this is progress', run: () => { H.mood(this, { low: -2, middle: -1.5 }); return 'You say new jobs will come, as they always have. Those who lost theirs are not convinced.'; } },
      ],
    };
  },
};
