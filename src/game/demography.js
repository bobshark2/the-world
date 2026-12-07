// An ageing population: the share of people aged 65 and over rises a little every year (faster in
// rich countries), which needs more health spending and more pensions, and shrinks the workforce.
// Raising the retirement age offsets part of it; immigration (mostly young) slows it.
import { AGEING } from './econConfig.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Share of people aged 65+ (%), rounded recent UN / World Bank figures. Others are estimated from income.
const OLD65 = {
  JPN: 29, ITA: 24, PRT: 24, FIN: 23, GRC: 23, DEU: 23, HRV: 23, BGR: 23, FRA: 22, LVA: 22, LTU: 21, SVN: 21,
  ESP: 21, EST: 21, SWE: 20, DNK: 20, CZE: 21, HUN: 21, NLD: 20, BEL: 20, AUT: 20, CHE: 19, ROU: 20, POL: 20,
  GBR: 19, CAN: 19, KOR: 19, NOR: 18, USA: 18, AUS: 17, NZL: 17, ISL: 15, IRL: 16, UKR: 18, RUS: 17, SRB: 21,
  CHN: 14, TWN: 18, SGP: 16, THA: 15, ISR: 12, ARG: 12, CHL: 13, URY: 16, BRA: 11, TUR: 10, MEX: 9, COL: 10,
  VNM: 9, IND: 7, IDN: 7, IRN: 8, EGY: 5, ZAF: 6, PHL: 6, MYS: 8, SAU: 3, ARE: 2, QAT: 1, KWT: 3, NGA: 3,
  ETH: 3, KEN: 3, PAK: 4, BGD: 6, MAR: 8, DZA: 7,
};

/** Over-65 share (%) in 2026 for a country. `stats.old65` wins if the data has it. */
export function old65Start(stats) {
  if (stats.old65) return stats.old65;
  if (OLD65[stats.iso3]) return OLD65[stats.iso3];
  const w = clamp(Math.log10(Math.max(1, stats.gdp / Math.max(1, stats.population)) / 1000) / 2, 0, 1);
  return 3 + 15 * w ** 1.5;
}

/** Monthly: the over-65 share drifts up (rich countries faster), slowed by immigration. */
export function stepAgeing(e, immigrationChange) {
  const w = clamp(e.old650 / 25, 0, 1);
  const [lo, hi] = AGEING.drift;
  const drift = lo + (hi - lo) * w - AGEING.immigration * immigrationChange;
  e.old65 = clamp(e.old65 + drift / 12, 1, 45);
}

/** Points of ageing since 2026 that the pension system feels (raising the retirement age offsets some). */
export const pensionPressure = (e) => (e.old65 - e.old650)
  - e.old65 * (e.family?.adultsGap || 0) / Math.max(1, e.population) // babies not born twenty years ago: fewer workers per pensioner
  - AGEING.retirement * (e.old65 / 20) * ((e.policy.retirementAge ?? 65) - (e.start.policy.retirementAge ?? 65)); // a later retirement saves more where there are more pensioners
