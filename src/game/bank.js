// The national bank: sets the policy interest rate.
//
// Independent mode: the governor follows a Taylor-style rule, weighted by their stance.
// Government mode: the player sets the rate; the bank has less credibility, so inflation
// expectations are harder to anchor.

export const TARGET_INFLATION = 2;
export const NEUTRAL_REAL_RATE = 1.5;
export const GOVERNOR_TERM = 60; // months

export const STANCES = {
  hawk: { label: 'Hawk', blurb: 'Fights inflation hard, even at the cost of jobs.', inflation: 0.9, jobs: 0.2, compliance: 0.2 },
  centrist: { label: 'Centrist', blurb: 'Balances inflation and jobs.', inflation: 0.5, jobs: 0.5, compliance: 0.5 },
  dove: { label: 'Dove', blurb: 'Protects jobs; tolerates some inflation.', inflation: 0.3, jobs: 0.85, compliance: 0.8 },
};

export const BANK_MODES = {
  independent: { label: 'Independent', blurb: 'An appointed governor sets rates. You nominate the governor (the legislature confirms) and can pressure the bank.' },
  government: { label: 'Government-controlled', blurb: 'You set interest rates yourself, but the bank has less credibility, so inflation is harder to control.' },
};

import { CRISIS, BALANCE, BANK } from './econConfig.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MAX_RATE = 200;
const quarter = (v) => Math.round(v * 4) / 4;

export class Bank {
  constructor(mode, startInflation, governor) {
    this.mode = mode;
    this.rate = clamp(quarter(NEUTRAL_REAL_RATE + startInflation), 0, MAX_RATE);
    const base = clamp(0.85 - Math.max(0, startInflation - 3) * 0.02, 0.2, 0.85);
    this.credibility = mode === 'government' ? base * 0.6 : base;
    this.governor = governor; // { name, stance, termEnds }
    this.pressure = 0; // pending push from the leader, in rate points (negative = cut)
    this.qe = 0; // government bonds the bank holds, share of GDP (quantitative easing)
    this.lastMove = 0;
  }

  /** What the governor's rule says the rate should be. */
  ruleRate(inflation, unemployment, naturalUnemployment, expected = inflation) {
    const s = STANCES[this.governor?.stance || 'centrist'];
    // The real rate is set against the inflation people expect, so the rate falls as fast as
    // expectations do when a programme or new governor wins trust.
    const r = NEUTRAL_REAL_RATE + expected
      + s.inflation * Math.min(inflation - TARGET_INFLATION, 3) // don't crush the economy in high inflation
      - s.jobs * (unemployment - naturalUnemployment);
    return clamp(r, 0, MAX_RATE);
  }

  /** Monthly decision (independent mode). */
  decide(inflation, unemployment, naturalUnemployment, expected = inflation) {
    if (this.mode === 'government') { this.lastMove = 0; return; }
    let target = this.ruleRate(inflation, unemployment, naturalUnemployment, expected);
    if (this.pressure) {
      target += this.pressure * STANCES[this.governor.stance].compliance;
      this.pressure = 0;
    }
    // Don't tighten into falling inflation that is already near target.
    const last = this.recent?.length ? this.recent[this.recent.length - 1] : inflation;
    if (target > this.rate && inflation < last && inflation < TARGET_INFLATION + BANK.calm) target = this.rate;
    const maxStep = Math.max(0.5, this.rate * BANK.maxStep); // bigger moves when rates are very high
    // Small adjustments are made gradually; big gaps are closed as fast as the step limit allows.
    const gap = target - this.rate;
    const step = clamp(Math.abs(gap) < BANK.gradual ? gap * BANK.smooth : gap, -maxStep, maxStep);
    const next = clamp(quarter(this.rate + step), 0, MAX_RATE);
    this.lastMove = next - this.rate;
    this.rate = next;
  }

  setRate(rate) {
    this.lastMove = rate - this.rate;
    this.rate = clamp(quarter(rate), 0, MAX_RATE);
  }

  /**
   * Credibility drifts up while inflation is near target, or clearly falling toward it,
   * and down when it is high and not improving.
   */
  update(inflation) {
    const miss = Math.abs(inflation - TARGET_INFLATION);
    // Holding piles of government bonds while prices run hot looks like financing the government.
    if (this.qe > 0 && inflation > TARGET_INFLATION + 1) this.credibility = Math.max(0.1, this.credibility - BALANCE.qe.credibility * (this.qe / BALANCE.qe.max));
    // A bank that was made to print money takes years to be believed again (scar).
    this.scar = (this.scar || 0) * CRISIS.scarDecay;
    const ceiling = (this.mode === 'government' ? 0.55 : 0.9) - this.scar;
    this.recent = [...(this.recent || []), inflation].slice(-12);
    const progress = this.recent.length === 12 && this.recent[0] - inflation > Math.max(1, miss * 0.15);
    const change = miss < 1.5 ? 0.004 : progress ? 0.004 : -0.002 * Math.min(miss, 10);
    this.credibility = clamp(this.credibility + change, 0.1, Math.max(0.1, ceiling));
  }

  fillDefaults() { this.qe ??= 0; }

  /** Buy (+1) or sell (−1) one step of government bonds. Returns the change made. */
  bonds(direction) {
    const q = BALANCE.qe;
    const next = clamp(this.qe + direction * q.step, 0, q.max);
    const d = next - this.qe;
    this.qe = next;
    return d;
  }

  lean(direction) {
    this.pressure += direction * 0.5;
    this.credibility = clamp(this.credibility - 0.04, 0.1, 0.9);
  }
}
