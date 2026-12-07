// Prisons and due process. Prisoners are a stock: arrests flow in and releases flow out, and January of the
// start year is the steady state. Taking away due process (long detention, mass hearings, a state of
// exception), fast-track courts and an anti-gang law lock up more people for longer. Where crime is mostly
// organised gangs, locking up the people doing it makes crime fall a lot (El Salvador after 2022); but
// innocent people are swept up too, prisons overflow without new places, and courts, rights groups and
// democracies abroad push back.
import { JUSTICE as J } from './econConfig.js';
import { rand } from './rng.js';
import { helpers as H } from './events.js';
import { markOther } from './timeline.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (t, i) => t[clamp(Math.round(i ?? 0), 0, t.length - 1)];
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// Prisoners per 100,000 people (rounded recent World Prison Brief figures). Others are estimated from income.
export const PRISON_RATE = {
  SLV: 1600, CUB: 794, RWA: 620, TKM: 576, USA: 530, PAN: 400, BRA: 390, URY: 400, THA: 390, NIC: 330,
  CRI: 360, BLR: 340, RUS: 300, ISR: 230, TUR: 380, PER: 290, COL: 230, CHL: 230, ARG: 230, MEX: 170,
  ZAF: 250, IRN: 230, KAZ: 180, NZL: 190, AUS: 160, POL: 190, CZE: 180, HUN: 190, UKR: 130, GBR: 130,
  ESP: 120, FRA: 115, ITA: 95, CAN: 100, DEU: 70, NLD: 55, SWE: 75, NOR: 55, DNK: 70, FIN: 50, JPN: 35,
  IND: 40, IDN: 100, PAK: 45, NGA: 35, BGD: 50, PHL: 200, VNM: 130, CHN: 120, KOR: 110, EGY: 120,
  SAU: 200, ETH: 100, HND: 230, GTM: 150, ECU: 200, VEN: 190, JAM: 130, HTI: 100, DOM: 230, PRK: 600,
};
// How much of crime is organised gangs (locking people up does most where gangs run neighbourhoods).
const GANGS_HIGH = new Set(['SLV', 'HND', 'GTM', 'MEX', 'COL', 'ECU', 'VEN', 'BRA', 'JAM', 'HTI', 'ZAF', 'NGA', 'PHL', 'TTO', 'BLZ', 'PER', 'DOM', 'PAN', 'CRI']);
const GANGS_LOW = new Set(['JPN', 'SGP', 'NOR', 'CHE', 'DNK', 'ISL', 'FIN', 'AUT', 'NLD', 'KOR', 'TWN', 'HKG', 'SWE', 'LUX', 'QAT', 'ARE']);
export const gangsOf = (iso) => (GANGS_HIGH.has(iso) ? 1.6 : GANGS_LOW.has(iso) ? 0.6 : 1);

/** Crime and justice laws countries start with (the default is in startingLaws). */
export const JUSTICE_LAWS = {
  SLV: { dueProcess: 3, prisons: 3, gangLaw: 1, courtFastLane: 1 },
  HND: { dueProcess: 1, gangLaw: 1 },
  ECU: { dueProcess: 1 },
  PHL: { dueProcess: 1 },
  USA: { prisons: 2 },
  RUS: { dueProcess: 1 }, TUR: { dueProcess: 1 }, EGY: { dueProcess: 2 }, IRN: { dueProcess: 2 }, SAU: { dueProcess: 2 },
};
export function justiceLaws(iso3, regimeType) {
  const base = regimeType === 'totalitarian' ? { dueProcess: 3, prisons: 2 } : regimeType === 'oneParty' ? { dueProcess: 2 } : {};
  return { ...base, ...(JUSTICE_LAWS[iso3] || {}) };
}

/** Arrests and releases as multiples, at a policy set (only their ratio to the start matters). */
const arrestMul = (p) => at(J.arrests.dueProcess, p.dueProcess) * at(J.arrests.gangLaw, p.gangLaw) * at(J.arrests.courtFastLane, p.courtFastLane) * (1 + J.arrests.police * ((p.policeSize ?? 2) - 2));
const releaseMul = (p) => at(J.release.dueProcess, p.dueProcess) * at(J.release.courtFastLane, p.courtFastLane);
const innocentShare = (p) => clamp(at(J.innocent.dueProcess, p.dueProcess) + J.innocent.gangLaw * (p.gangLaw || 0) + J.innocent.courtFastLane * (p.courtFastLane || 0), 0.01, 0.6);

/** The starting prison system (the steady state of the start's laws). */
export function initJustice(e, iso3) {
  const pop = e.population;
  const perHead = e.gdp / Math.max(1, pop);
  const rate = PRISON_RATE[iso3] ?? (perHead > 30000 ? 100 : perHead > 8000 ? 160 : 110);
  const prisoners = (pop * rate) / 1e5;
  const occ = perHead > 30000 ? 0.95 : perHead > 8000 ? 1.2 : 1.5;
  const p = e.policy;
  const s = innocentShare(p);
  const ir = at(J.innocentRelease, p.dueProcess);
  // Inflow so that guilty + innocent at their own release rates add up to today's prisoners.
  const inflow = prisoners / (J.stay * ((1 - s) + s / ir));
  const innocent = (inflow * s * J.stay) / ir;
  e.justice = {
    guilty: prisoners - innocent, innocent, guilty0: prisoners - innocent, innocent0: innocent,
    inflow0: inflow, capacity: prisoners / occ, capacity0: prisoners / occ, occ0: occ, gangs: gangsOf(iso3),
    arrests: inflow * 12, releases: inflow * 12,
  };
}
export const prisonersOf = (j) => j.guilty + j.innocent;
export const occupancy = (j) => prisonersOf(j) / Math.max(1, j.capacity);

/** Monthly: arrests, releases, and prison places being built (or closing). */
export function stepJustice(e) {
  const j = e.justice;
  if (!j) return;
  const p = e.policy;
  const st = e.start.policy;
  const occ = occupancy(j);
  // Places: build toward the level's capacity (takes over a year), relative to what the country started with.
  const capTarget = j.capacity0 * at(J.capacity, p.prisons) / at(J.capacity, st.prisons) * (e.population / e.start.population);
  j.capacity += (capTarget - j.capacity) / J.buildMonths;
  // Arrests follow crime: fewer crimes, fewer arrests.
  const inflow = j.inflow0 * (e.population / e.start.population) * Math.max(0.05, e.crime / 100) ** J.arrests.crimeElasticity * arrestMul(p) / arrestMul(st);
  // Packed prisons let people out early; a state of exception doesn't, until it physically can't hold more.
  const R = J.release;
  const from = (p.dueProcess ?? 0) >= 3 ? R.suspendedAt : R.crowdedAt;
  const early = Math.max(0, occ - Math.max(from, j.occ0)) * R.crowdedEarly;
  const rel = (1 / J.stay) * (releaseMul(p) / releaseMul(st)) * (1 + early);
  const s = innocentShare(p);
  const ir = at(J.innocentRelease, p.dueProcess);
  const outG = j.guilty * rel;
  const outI = j.innocent * rel * ir;
  j.guilty = Math.max(0, j.guilty + inflow * (1 - s) - outG);
  j.innocent = Math.max(0, j.innocent + inflow * s - outI);
  j.arrests = inflow * 12;
  j.releases = (outG + outI) * 12;
}

/** Crime from prisons (log-points vs the start): the guilty off the streets, and packed prisons as gang schools. */
export function justiceCrime(e) {
  const j = e.justice;
  if (!j || j.guilty0 <= 0) return 0;
  const locked = Math.log(Math.max(0.2, j.guilty / j.guilty0) / (e.population / e.start.population));
  const lock = -J.incapacitation * j.gangs * (1 + J.gangLawBoost * (e.policy.gangLaw || 0)) * locked;
  const crowd = J.crowdedCrime * (Math.max(0, occupancy(j) - J.crowdedFrom) - Math.max(0, j.occ0 - J.crowdedFrom));
  return lock + crowd;
}

/** Yearly cost of extra prisoners and places compared with the start (2026 dollars). */
export function prisonCost(e) {
  const j = e.justice;
  if (!j) return 0;
  const perHead = e.gdp / Math.max(1, e.population);
  const grow = e.population / e.start.population;
  return (prisonersOf(j) - (j.guilty0 + j.innocent0) * grow) * J.costPerPrisoner * perHead + (j.capacity - j.capacity0 * grow) * J.costPerPlace * perHead;
}
/** Workers lost to extra prisoners. */
export const prisonLabour = (e) => (e.justice ? J.labour * Math.max(0, prisonersOf(e.justice) - (e.justice.guilty0 + e.justice.innocent0) * (e.population / e.start.population)) : 0);
/** Low earners' approval lost to innocent people held (their neighbourhoods are where the sweeps happen). */
export const innocentMood = (e) => (e.justice ? -J.innocentMood * Math.max(0, e.justice.innocent - e.justice.innocent0 * (e.population / e.start.population)) / e.population * 1000 : 0);

/** Game side: the courts, prison riots, and what the world says. */
export const JusticeMethods = {
  stepJusticeEvents() {
    const e = this.economy;
    const j = e.justice;
    if (!j) return;
    this.justiceState ??= { foreignAt: e.start.policy.dueProcess ?? 0, courtAt: -99, riotAt: -99, reportAt: -99 };
    const js = this.justiceState;
    const dp = e.policy.dueProcess ?? 0;
    const st = e.start.policy.dueProcess ?? 0;
    // Democracies abroad cool on you once for each level of due process you take away (and warm if you restore it).
    if (dp !== js.foreignAt) {
      const delta = dp - js.foreignAt;
      for (const n of Object.values(this.diplomacy.nations)) {
        if (n.territory || !this.isFree(n.iso)) continue;
        n.base0 = (n.base0 || 0) - J.foreign * delta;
        this.diplomacy.nudge(n.iso, -J.foreign * delta);
      }
      this.diplomacy.refreshBases();
      if (delta > 0) this.log('Free countries criticise your crackdown on civil rights.', 'bad');
      js.foreignAt = dp;
    }
    if (this.prompts.length) return;
    const m = this.month;
    const occ = occupancy(j);
    // The supreme court strikes down a state of exception (democracies, where the courts are still independent).
    if (!this.regime && dp > Math.max(1, st) && m - js.courtAt > 24 && rand() < 0.03 * (dp - 1)) {
      js.courtAt = m;
      this.prompts.push(this.courtRuling());
      return;
    }
    // Riots: rare where prisons have always been this full, likely once you pack them beyond it.
    const packed = occ - Math.max(1.3, j.occ0);
    if (occ > 1.4 && m - js.riotAt > 12 && rand() < (packed > 0.05 ? 0.1 * packed : 0.002)) {
      js.riotAt = m;
      this.prompts.push(this.prisonRiot(occ));
      return;
    }
    const held = j.innocent - j.innocent0 * (e.population / e.start.population);
    if (held / e.population > 0.0005 && m - js.reportAt > 18 && rand() < 0.06) {
      js.reportAt = m;
      this.prompts.push(this.rightsReport(held));
    }
  },

  courtRuling() {
    const e = this.economy;
    const dp = e.policy.dueProcess;
    const lower = Math.max(e.start.policy.dueProcess ?? 0, 1);
    return {
      type: 'event', id: 'courtRuling', icon: '⚖️', tone: 'bad', title: 'The supreme court rules against your crackdown',
      text: `The supreme court has ruled that holding people without trial breaks the constitution. It orders the government to restore due process. Your own supporters are furious with the judges; lawyers and rights groups are celebrating.`,
      choices: [
        { label: 'Obey the ruling', run: () => { e.policy.dueProcess = Math.min(dp, lower); H.mood(this, { low: 1 }); markOther(this, { kind: 'law', icon: '⚖️', title: 'Court ruling restores due process', imp: 2 }); return 'Due process is partly restored. Thousands of detainees get hearings.'; } },
        { label: 'Replace the judges with loyal ones', run: () => { H.scandal(this, 8); this.justiceState.courtAt = this.month + 60; for (const n of Object.values(this.diplomacy.nations)) if (!n.territory && this.isFree(n.iso)) this.diplomacy.nudge(n.iso, -8); H.relate(this, ['liberty', 'green', 'centre'], -0.15); markOther(this, { kind: 'law', icon: '⚖️', title: 'Supreme court judges replaced', imp: 3 }); return 'Your majority removes the judges and appoints new ones. The courts will not stand in your way again; the opposition calls it the end of the rule of law.'; } },
        { label: 'Ignore it', run: () => { H.scandal(this, 5); H.relate(this, ['liberty', 'green'], -0.1); return 'You say the court has no right to tie the hands of a government fighting gangs. The ruling is not enforced.'; } },
      ],
    };
  },

  prisonRiot(occ) {
    const e = this.economy;
    const j = e.justice;
    const dead = Math.round(5 + rand() * 40 * occ);
    return {
      type: 'event', id: 'prisonRiot', icon: '🔥', tone: 'bad', title: 'Riot in an overcrowded prison',
      text: `Prisoners have taken over a wing of a prison holding ${Math.round(occ * 100)}% of the people it was built for. ${dead} people are dead. Gangs run the prison from inside.`,
      choices: [
        { label: 'Send in the army', run: () => { H.scandal(this, 2); H.mood(this, { middle: 1, upper: 1 }); return 'Soldiers retake the prison within a day. More people died in the assault.'; } },
        { label: 'Release low-risk prisoners early', run: () => { const out = j.guilty * 0.05; j.guilty -= out; e.crime += 2; return `${fmt(out)} prisoners serving short sentences are let out early. Crowding eases a little.`; } },
        { label: 'Fund emergency prison places', run: () => { H.spend(this, 0.08); j.capacity *= 1.08; return 'Temporary blocks and a reopened old prison add places within months.'; } },
      ],
    };
  },

  rightsReport(held) {
    const e = this.economy;
    return {
      type: 'event', id: 'rightsReport', icon: '📄', tone: 'bad', title: 'Rights groups: thousands held without cause',
      text: `A report by rights groups estimates that about ${fmt(held)} people in your prisons have done nothing wrong. It lists deaths in custody and families who can't find out where their sons are.`,
      choices: [
        { label: 'Set up a review board to free the innocent', run: () => { const f = e.justice.innocent * 0.3; e.justice.innocent -= f; H.spend(this, 0.02); H.mood(this, { low: 1 }); return `The board frees ${fmt(f)} people in its first months.`; } },
        { label: 'Call it propaganda for the gangs', run: () => { H.mood(this, { low: -1 }); H.scandal(this, 1); return 'Your supporters cheer. The report is read abroad.'; } },
      ],
    };
  },
};
