// Births. The fertility rate (children per woman) drifts down year after year, faster in poorer countries,
// toward a floor; family policies (childcare, parental leave, tax breaks, homes for young families, IVF,
// baby bonuses) and the economy (jobs, home prices) push it up or down. Extra or missing babies change the
// population at once but only join the workforce twenty years later; when they don't, fewer workers pay
// for more pensioners.
import { mindBirths } from './situations.js';
import { FAMILY as F } from './econConfig.js';
import { rand } from './rng.js';
import { helpers as H } from './events.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// Children per woman (rounded recent UN / World Bank figures). Others are estimated from income.
export const TFR = {
  KOR: 0.72, TWN: 0.87, HKG: 0.75, MAC: 0.7, SGP: 0.97, CHN: 1.0, JPN: 1.2, ITA: 1.2, ESP: 1.12, POL: 1.16,
  UKR: 1.0, FIN: 1.26, CAN: 1.26, GRC: 1.3, DEU: 1.35, GBR: 1.44, FRA: 1.62, USA: 1.6, RUS: 1.4, THA: 1.0,
  CHL: 1.1, BRA: 1.6, MEX: 1.6, TUR: 1.5, ISR: 2.9, IND: 2.0, PAK: 3.5, NGA: 5.0, NER: 6.6, COD: 6.0,
  ETH: 4.0, EGY: 2.8, SLV: 1.8, ARG: 1.4, COL: 1.6, PER: 1.9, AUS: 1.5, NZL: 1.6, SWE: 1.45, NOR: 1.4,
  DNK: 1.5, NLD: 1.43, BEL: 1.47, AUT: 1.32, CHE: 1.33, PRT: 1.38, IRL: 1.5, HUN: 1.38, CZE: 1.45, ROU: 1.7,
  BGR: 1.7, SRB: 1.5, HRV: 1.4, SVK: 1.5, LTU: 1.2, LVA: 1.3, EST: 1.3, BLR: 1.3, KAZ: 2.9, UZB: 3.0,
  IRN: 1.7, IRQ: 3.3, SAU: 2.3, ARE: 1.4, QAT: 1.7, KWT: 2.0, VNM: 1.9, IDN: 2.1, PHL: 1.9, MYS: 1.6,
  BGD: 1.9, LKA: 1.9, MMR: 2.1, NPL: 1.9, AFG: 4.8, ZAF: 2.3, KEN: 3.2, TZA: 4.6, UGA: 4.4, AGO: 5.0,
  MOZ: 4.5, GHA: 3.5, CIV: 4.3, CMR: 4.3, SDN: 4.4, DZA: 2.7, MAR: 2.3, TUN: 1.8, CUB: 1.4, VEN: 2.1,
  ECU: 1.8, BOL: 2.5, GTM: 2.3, HND: 2.3, URY: 1.3, PRK: 1.8, MNG: 2.6, SOM: 6.1, TCD: 6.1, MLI: 5.6,
};
/** Family laws countries start with (on top of the defaults in startingLaws). */
export const FAMILY_LAWS = {
  HUN: { familyTax: 3, familyHousing: 2, babyBonus: 1 },
  KOR: { babyBonus: 2, parentalLeave: 3, childcare: 2, ivf: 2 },
  JPN: { babyBonus: 1, childcare: 2 },
  SWE: { parentalLeave: 4, childcare: 3 }, NOR: { parentalLeave: 4, childcare: 3 }, DNK: { parentalLeave: 3, childcare: 3 },
  FRA: { childcare: 3, familyTax: 2 },
  DEU: { parentalLeave: 3, childcare: 2 },
  SGP: { babyBonus: 2, ivf: 1, familyHousing: 2 },
  RUS: { babyBonus: 2, familyHousing: 1 },
  USA: { parentalLeave: 0, childcare: 0 },
  CAN: { childcare: 2 },
  ISR: { ivf: 2 },
  POL: { familyTax: 2 },
  CHN: { familyHousing: 1 },
};
export const familyLaws = (iso3) => ({ ...(FAMILY_LAWS[iso3] || {}) });

export function tfrStart(iso3, perHead) {
  if (TFR[iso3]) return TFR[iso3];
  return perHead > 30000 ? 1.5 : perHead > 8000 ? 1.9 : perHead > 3000 ? 2.6 : 4.2;
}
const band = (perHead) => (perHead > 30000 ? 'rich' : perHead > 8000 ? 'mid' : 'poor');

export function initFamily(e, iso3) {
  const perHead = e.gdp / Math.max(1, e.population);
  const tfr = tfrStart(iso3, perHead);
  e.family = { tfr, tfr0: tfr, base: tfr, trend: F.trend[band(perHead)], tempo: 0, bonusAt: e.policy.babyBonus ?? 0,
    cohorts: [], year: 0, kids: 0, adultsGap: 0, low: tfr, months: 0 };
}

/** Policy push on fertility (log-points), capped: no set of policies doubles the birth rate. */
export function familyPush(e) {
  const p = e.policy;
  const st = e.start.policy;
  const x = Object.entries(F.policy).reduce((a, [k, w]) => a + w * ((p[k] ?? 0) - (st[k] ?? 0)), 0);
  return F.policyCap * Math.tanh(x / F.policyCap);
}
/** Where fertility is heading, and why (log-points). */
export function fertilityDrivers(e) {
  const f = e.family;
  const soc = e.society;
  const housing = soc?.priceToIncome0 ? clamp(F.housing * Math.log(soc.priceToIncome / soc.priceToIncome0), -0.15, 0.15) : 0;
  return {
    policy: familyPush(e),
    jobs: clamp(F.unemployment * (e.unemployment - e.start.unemployment), -0.15, 0.1),
    housing,
    tempo: f.tempo,
    mind: mindBirths(e),
  };
}

/** Monthly: the fertility rate moves toward its target. Returns the change in population growth (a year). */
export function stepBirths(e) {
  const f = e.family;
  if (!f) return 0;
  f.base = Math.max(F.floor, f.base * (1 - f.trend / 12));
  // A baby bonus brings births forward when it rises (and back when it's cut); that fades.
  const bonus = e.policy.babyBonus ?? 0;
  if (bonus !== f.bonusAt) { const d = bonus - f.bonusAt; f.tempo += d > 0 ? F.tempo.up * d : F.tempo.down * -d; f.bonusAt = bonus; }
  f.tempo *= 1 - F.tempo.fade;
  const x = Object.values(fertilityDrivers(e)).reduce((a, b) => a + b, 0);
  const target = f.base * Math.exp(x);
  f.tfr += (target - f.tfr) * F.speed;
  f.low = Math.min(f.low, f.tfr);
  // Babies born beyond (or short of) the start's rate: children for twenty years, then workers.
  const extra = (e.population * F.birthsPerChild * (f.tfr - f.tfr0)) / 12;
  f.year += extra;
  f.months += 1;
  if (f.months % 12 === 0) {
    f.cohorts.push(f.year);
    f.year = 0;
    if (f.cohorts.length > F.adultAge) f.adultsGap += f.cohorts.shift();
  }
  f.kids = f.cohorts.reduce((a, b) => a + b, 0) + f.year;
  return F.birthsPerChild * (f.tfr - f.tfr0);
}

export const birthsPerYear = (e) => (e.family ? e.population * F.birthsPerChild * e.family.tfr : 0);
/** Extra (or missing, negative) children, kept out of the workforce until they grow up. */
export const extraKids = (e) => e.family?.kids || 0;

/** Game side: record lows, a birth crisis, closing schools. */
export const BirthMethods = {
  stepBirthEvents() {
    const e = this.economy;
    const f = e.family;
    if (!f) return;
    this.birthState ??= { crisisAt: -24, schoolsDone: false, lowLogged: f.tfr0 };
    const bs = this.birthState;
    const m = this.month;
    if (m % 12 === 11 && f.tfr < bs.lowLogged - 0.02) {
      bs.lowLogged = f.tfr;
      this.log(`Births hit a record low: ${f.tfr.toFixed(2)} children per woman.`, f.tfr < F.crisis ? 'bad' : undefined);
    }
    if (this.prompts.length) return;
    const crisis = f.tfr < F.crisis || f.tfr < f.tfr0 * 0.85;
    if (crisis && m >= 6 && m - bs.crisisAt >= 36 && rand() < 0.04) {
      bs.crisisAt = m;
      this.prompts.push(this.birthCrisis());
      return;
    }
    if (!bs.schoolsDone && birthsPerYear(e) < 0.8 * e.start.population * F.birthsPerChild * f.tfr0 && rand() < 0.05) {
      bs.schoolsDone = true;
      this.prompts.push(this.schoolClosures());
    }
  },

  birthCrisis() {
    const e = this.economy;
    const f = e.family;
    const births = birthsPerYear(e);
    const fall = Math.round((1 - f.tfr / f.tfr0) * 100);
    return {
      type: 'event', id: 'birthCrisis', icon: '👶', tone: 'bad', title: 'A birth crisis',
      text: `Only ${fmt(births)} babies were born this year: ${f.tfr.toFixed(2)} children per woman${fall > 2 ? `, ${fall}% fewer than when you took office` : ''}, far below the 2.1 that keeps a population steady. Maternity wards are closing. Economists warn that in twenty years there will be too few workers to pay for the pensions. Laws that help families are in the Policy tab, under Family & births.`,
      choices: [
        { label: 'Declare a national demographic emergency', run: () => { H.spend(this, 0.3); f.tempo += 0.03; H.mood(this, { middle: 1, low: 1 }); return 'A national campaign, a new ministry for families and money for maternity wards. Some couples bring their plans forward.'; } },
        { label: 'Commission a study', run: () => { H.mood(this, { middle: -0.5 }); return 'Experts will report in two years. Commentators say the country has studied this for twenty.'; } },
        { label: 'Bring in young workers from abroad', run: () => { e.population *= 1.003; H.relate(this, ['national'], -0.1); H.mood(this, { low: -0.5 }); return 'You open more work visas to young foreigners. Nationalists say it replaces the people rather than helping them have children.'; } },
        { label: 'Say it is a private matter', run: () => { H.mood(this, { middle: -1 }); return 'You say the state should not tell people when to have children. Some agree; others call it giving up.'; } },
      ],
    };
  },

  schoolClosures() {
    return {
      type: 'event', id: 'schoolClosures', icon: '🏫', title: 'Schools are emptying',
      text: 'With far fewer children being born, hundreds of primary schools have half-empty classrooms. Towns want to keep theirs open.',
      choices: [
        { label: 'Merge and close schools', run: () => { H.spend(this, -0.05); H.mood(this, { low: -1, middle: -0.5 }); return 'Hundreds of village and neighbourhood schools close. The savings are real; so is the anger.'; } },
        { label: 'Keep them open with smaller classes', run: () => { H.spend(this, 0.05); H.mood(this, { middle: 0.5 }); return 'Classes get smaller. Parents are pleased.'; } },
      ],
    };
  },
};
