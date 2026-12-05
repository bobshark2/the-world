// Credit rating: how much lenders trust the government to repay its debt.
//
// Ratings agencies look at debt compared with what a country of that income can carry, the deficit,
// inflation, growth, and any recent default. Worse ratings make borrowing more expensive.

import { BALANCE } from './econConfig.js';

export const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'D'];
export const RATING_NOTES = [
  'Top rating: lenders treat your debt as completely safe.',
  'Very safe.',
  'Safe.',
  'Lowest "investment grade": still considered safe.',
  'Junk: risky. Lenders charge extra.',
  'Junk: very risky.',
  'Close to default. A crisis could come at any time.',
  'In default: the government has stopped paying its debts.',
];
/** Extra interest (percentage points) lenders charge at each rating. */
export const PREMIUM = [0, 0.1, 0.25, 0.5, 1.2, 2.5, 5, 10];
export const CCC = 6;
export const DEFAULTED = 7;
export const REVIEW_EVERY = 6; // months
const NOTCH = 0.9; // risk points per rating step
const MARGIN = 0.15; // agencies wait until the case for a change is clear

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wealth = (gdpPerPerson) => clamp(Math.log10(Math.max(1, gdpPerPerson) / 2000) / 1.5, 0, 1);

/** How much more (or less) debt a country carries because its own savers hold it. */
export const debtRoom = (iso) => 1 + BALANCE.homeRoom * ((BALANCE.homeHeld[iso] ?? BALANCE.homeDefault) - BALANCE.homeDefault);

/** Rate points saved (or, below the usual share, paid) because the debt is held at home. */
export const homeYield = (iso) => BALANCE.homeYield * ((BALANCE.homeHeld[iso] ?? BALANCE.homeDefault) - BALANCE.homeDefault);

/** Debt (% of GDP) a country of this income can carry comfortably. */
export const debtCapacity = (gdpPerPerson, room = 1) => (40 + 120 * wealth(gdpPerPerson)) * room;

/** Risk score: higher is worse. About 0.9 points per rating step. */
export function creditRisk({ debtPct, deficitPct, inflation, growth, gdpPerPerson, defaultPenalty = 0, room = 1 }) {
  return 1.8 * Math.max(0, debtPct) / debtCapacity(gdpPerPerson, room)
    + 0.3 * Math.max(0, deficitPct - 2)
    + 0.6 * Math.log2(Math.max(1, inflation / 4))
    + 1.5 * (1 - wealth(gdpPerPerson))
    - 0.15 * clamp(growth - 2, -4, 4)
    + defaultPenalty;
}

/** The rating a risk score deserves (never D: that only comes from a default). */
export const ratingFor = (risk) => clamp(Math.floor(risk / NOTCH), 0, CCC);

/**
 * One review. Moves at most one step, and only when the case is clear.
 * Returns { rating, outlook: 'positive' | 'stable' | 'negative', crisis }.
 */
export function review(current, risk) {
  let rating = current;
  if (risk >= (current + 1) * NOTCH + MARGIN) rating = Math.min(CCC, current + 1);
  else if (risk <= current * NOTCH - MARGIN) rating = Math.max(0, current - 1);
  const crisis = current >= CCC - 1 && risk >= (CCC + 1) * NOTCH; // worse than CCC deserves
  return { rating, outlook: outlook(rating, risk), crisis };
}

export function outlook(rating, risk) {
  if (rating >= DEFAULTED) return 'stable';
  if (risk >= (rating + 1) * NOTCH - 0.3) return 'negative';
  if (rating > 0 && risk <= rating * NOTCH + 0.3) return 'positive';
  return 'stable';
}
