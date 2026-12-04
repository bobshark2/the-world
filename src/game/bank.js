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

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const quarter = (v) => Math.round(v * 4) / 4;

export class Bank {
  constructor(mode, startInflation, governor) {
    this.mode = mode;
    this.rate = clamp(quarter(NEUTRAL_REAL_RATE + startInflation), 0, 60);
    const base = clamp(0.85 - Math.max(0, startInflation - 3) * 0.02, 0.2, 0.85);
    this.credibility = mode === 'government' ? base * 0.6 : base;
    this.governor = governor; // { name, stance, termEnds }
    this.pressure = 0; // pending push from the leader, in rate points (negative = cut)
    this.lastMove = 0;
  }

  /** What the governor's rule says the rate should be. */
  ruleRate(inflation, unemployment, naturalUnemployment) {
    const s = STANCES[this.governor?.stance || 'centrist'];
    const r = NEUTRAL_REAL_RATE + inflation
      + s.inflation * Math.min(inflation - TARGET_INFLATION, 6) // don't crush the economy in high inflation
      - s.jobs * (unemployment - naturalUnemployment);
    return clamp(r, 0, 60);
  }

  /** Monthly decision (independent mode). */
  decide(inflation, unemployment, naturalUnemployment) {
    if (this.mode === 'government') { this.lastMove = 0; return; }
    let target = this.ruleRate(inflation, unemployment, naturalUnemployment);
    if (this.pressure) {
      target += this.pressure * STANCES[this.governor.stance].compliance;
      this.pressure = 0;
    }
    const step = clamp(target - this.rate, -0.5, 0.5);
    const next = clamp(quarter(this.rate + step), 0, 60);
    this.lastMove = next - this.rate;
    this.rate = next;
  }

  setRate(rate) {
    this.lastMove = rate - this.rate;
    this.rate = clamp(quarter(rate), 0, 60);
  }

  /** Credibility drifts up slowly while inflation is near target, down when it isn't. */
  update(inflation) {
    const miss = Math.abs(inflation - TARGET_INFLATION);
    const ceiling = this.mode === 'government' ? 0.55 : 0.9;
    this.credibility = clamp(this.credibility + (miss < 1.5 ? 0.004 : -0.002 * Math.min(miss, 10)), 0.1, ceiling);
  }

  lean(direction) {
    this.pressure += direction * 0.5;
    this.credibility = clamp(this.credibility - 0.04, 0.1, 0.9);
  }
}
