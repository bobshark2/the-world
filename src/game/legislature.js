// The legislature: 100 named legislators, how they vote, and elections.
import { rand } from './rng.js';
import { PARTIES, PARTY, POLICIES, BUDGET_KEYS, partyIdeals, policyScale, clampPolicy, partyBase } from './policies.js';

export const SEATS = 100;
const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5; // roughly -1..1, centred

let nextId = 1;
/** After loading a save: new ids start above every id in it. */
export function bumpLegislatorIds(min) { nextId = Math.max(nextId, min); }

export function createLegislator(partyId, nameGen, start, startBudget) {
  const party = PARTY[partyId];
  const base = partyIdeals(party, start);
  const ideals = {};
  for (const p of POLICIES) {
    // Individual members drift a little from the party line.
    ideals[p.key] = clampPolicy(p.key, base[p.key] + gauss() * 0.6 * policyScale(p.key, start));
  }
  // How much they'd like to spend on each budget area (% of GDP).
  const budgetIdeals = {};
  for (const k of BUDGET_KEYS) budgetIdeals[k] = Math.max(0, startBudget[k] * party.budget[k] * (1 + gauss() * 0.15));
  return {
    id: nextId++,
    budgetIdeals,
    name: nameGen(),
    party: partyId,
    ideals,
    loyalty: 0.45 + rand() * 0.45, // how closely they follow the party line
    corruptibility: rand() ** 2.2, // most are honest
    relationship: 0, // -1 (hates you) .. 1 (loyal ally)
    credit: 0, // favours owed for laws they wanted that you passed (spent backing your bills they dislike)
    known: false, // you've met them: stance and price are visible
    lastMet: -99,
    bribedUntil: -1,
    pet: null, // { key, dir } the change they care most about
    promise: null, // { key, dir, from, deadline }
    betrayed: false,
  };
}

/** The policy change a legislator cares most about, given the current policy. */
export function petPolicy(leg, policy, start) {
  let best = null;
  let bestGap = 0;
  for (const p of POLICIES) {
    const gap = (leg.ideals[p.key] - policy[p.key]) / policyScale(p.key, start);
    if (Math.abs(gap) > Math.abs(bestGap)) { bestGap = gap; best = p.key; }
  }
  return best && Math.abs(bestGap) > 0.4 ? { key: best, dir: Math.sign(bestGap) } : null;
}

/** How much closer (positive) or further (negative) a change brings policy to a set of ideals. */
function gain(ideals, policy, changes, start) {
  let g = 0;
  for (const [key, value] of Object.entries(changes)) {
    const s = policyScale(key, start);
    g += (Math.abs(policy[key] - ideals[key]) - Math.abs(value - ideals[key])) / s;
  }
  return g;
}

/**
 * A legislator's support for a bill: > 0 means yes.
 * ctx: { policy, start, partyIdeals, approval, month, leaderParty, byLeader, noise }
 */
/** How much a legislator's beliefs (their own and their party's) favour a bill, -1.5..1.5. */
export function ideologyScore(leg, changes, ctx) {
  const personal = gain(leg.ideals, ctx.policy, changes, ctx.start);
  const partyLine = gain(ctx.partyIdeals[leg.party], ctx.policy, changes, ctx.start);
  const score = leg.loyalty * partyLine + (1 - leg.loyalty) * personal;
  return Math.max(-1.5, Math.min(1.5, score)); // keep ideology from swamping everything else
}

/** Most favours a legislator can owe you. */
export const MAX_CREDIT = 1.5;
/**
 * How much of a legislator's objection to a bill their goodwill can cover. Your own party
 * also gives its leader the benefit of the doubt: their objections count for less.
 */
export function creditCover(leg, ideology, ctx) {
  if (ideology >= 0) return 0;
  return Math.min(leg.credit || 0, -ideology);
}

export function billSupport(leg, changes, ctx) {
  let score = ideologyScore(leg, changes, ctx);

  if (ctx.byLeader) {
    const own = leg.party === ctx.leaderParty;
    // You lead their party: they lean your way, and objections to your bills count for less.
    if (own && score < 0) score *= 0.7;
    // Favours they owe you for passing things they wanted.
    score += creditCover(leg, score, ctx);
    score += 0.45 * leg.relationship;
    score += 0.35 * ((ctx.approval - 50) / 50);
    if (own) score += 0.45;
    if (leg.bribedUntil >= ctx.month) score += 0.7;
    if (leg.pressured && leg.pressured.until >= ctx.month) score += leg.pressured.bonus; // arm-twisting
    // Promises: they back bills that deliver their pet change.
    if (leg.promise && changes[leg.promise.key] !== undefined) {
      const moved = Math.sign(changes[leg.promise.key] - ctx.policy[leg.promise.key]);
      if (moved === leg.promise.dir) score += 0.8;
    }
  }
  // A bill from another party: members are wary of handing rivals a win (more so the more loyal they are),
  // and back their own party's bills unless they really object.
  if (ctx.sponsor && !ctx.byLeader) score += leg.party === ctx.sponsor ? PARTISAN.own : -PARTISAN.rival * leg.loyalty;
  return score + (ctx.noise?.[leg.id] ?? 0);
}

/** Partisanship on the legislature's own bills (support points). */
export const PARTISAN = { own: 0.15, rival: 0.3 };

export function makeNoise(members, size = 0.15) {
  return Object.fromEntries(members.map((m) => [m.id, (rand() - 0.5) * 2 * size]));
}

export function tally(members, scoreFn) {
  const result = { yes: 0, no: 0, byParty: {}, votes: {} };
  for (const m of members) {
    const s = scoreFn(m);
    const yes = s > 0;
    result.votes[m.id] = s;
    result[yes ? 'yes' : 'no'] += 1;
    const bp = (result.byParty[m.party] ||= { yes: 0, no: 0 });
    bp[yes ? 'yes' : 'no'] += 1;
  }
  return result;
}

/** Whip count: how sure we are of each vote. */
export function whipCount(members, scoreFn) {
  const out = { yes: 0, leanYes: 0, leanNo: 0, no: 0 };
  for (const m of members) {
    const s = scoreFn(m);
    if (s > 0.25) out.yes++;
    else if (s > 0) out.leanYes++;
    else if (s > -0.25) out.leanNo++;
    else out.no++;
  }
  return out;
}

/** Split 100 seats in proportion to vote shares (largest remainder). */
export function allocateSeats(shares) {
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const exact = Object.entries(shares).map(([id, v]) => [id, (v / total) * SEATS]);
  const seats = Object.fromEntries(exact.map(([id, v]) => [id, Math.floor(v)]));
  let left = SEATS - Object.values(seats).reduce((a, b) => a + b, 0);
  const eligible = exact.filter(([, v]) => v > 0).sort((a, b) => (b[1] % 1) - (a[1] % 1));
  for (let i = 0; left > 0; i = (i + 1) % eligible.length, left--) seats[eligible[i][0]] += 1;
  return seats;
}

/** Random starting popularity, with the leader's party the largest but short of a majority. */
export function startingPopularity(leaderParty) {
  const shares = {};
  for (const p of PARTIES) shares[p.id] = 0.08 + rand() * 0.22;
  const others = Object.entries(shares).filter(([id]) => id !== leaderParty);
  const otherSum = others.reduce((a, [, v]) => a + v, 0);
  const leaderShare = 0.3 + rand() * 0.1;
  for (const [id, v] of others) shares[id] = (v / otherSum) * (1 - leaderShare);
  shares[leaderParty] = leaderShare;
  return shares;
}

// How strongly each party appeals to each income group (used to see who picks up unhappy voters).
const AFFINITY = {
  workers: { low: 0.40, middle: 0.25, upper: 0.12, rich: 0.05 },
  liberty: { low: 0.08, middle: 0.17, upper: 0.30, rich: 0.45 },
  green: { low: 0.12, middle: 0.18, upper: 0.22, rich: 0.15 },
  national: { low: 0.25, middle: 0.22, upper: 0.14, rich: 0.15 },
  centre: { low: 0.15, middle: 0.18, upper: 0.22, rich: 0.20 },
};
const VOTE = { low: 0.36, middle: 0.31, upper: 0.27, rich: 0.06 };

/**
 * Vote shares at an election. groupApproval: approval of the leader in each income group.
 * Groups that like the leader move toward the leader's party; unhappy groups go to the
 * opposition parties that appeal to them most.
 */
export function electionResult(basePopularity, leaderParty, groupApproval, campaign) {
  const shares = {};
  // Small parties move less in absolute terms than big ones.
  for (const p of PARTIES) shares[p.id] = Math.max(0.01, basePopularity[p.id] * (1 + (rand() - 0.5) * 0.15) + (rand() - 0.5) * 0.015);
  let swing = 0;
  for (const [g, w] of Object.entries(VOTE)) swing += w * 0.4 * ((groupApproval[g] - 50) / 100) * (1 + AFFINITY[partyBase(leaderParty)][g]);
  shares[leaderParty] = Math.max(0.03, basePopularity[leaderParty] + swing + campaign);
  const others = PARTIES.filter((p) => p.id !== leaderParty);
  for (const p of others) {
    let pull = 0;
    for (const [g, w] of Object.entries(VOTE)) pull += 4 * AFFINITY[partyBase(p.id)][g] * w * Math.max(0, (50 - groupApproval[g]) / 50);
    shares[p.id] *= 1 + pull;
  }
  const otherSum = others.reduce((a, p) => a + shares[p.id], 0);
  for (const p of others) shares[p.id] = (shares[p.id] / otherSum) * Math.max(0.05, 1 - shares[leaderParty]);
  const total = Object.values(shares).reduce((a, v) => a + v, 0);
  for (const id in shares) shares[id] /= total;
  return shares;
}

/** Replace members to match new seat counts. Incumbents with better ties to voters survive. */
export function reseat(members, seats, nameGen, start, startBudget) {
  const out = [];
  for (const p of PARTIES) {
    const mine = members.filter((m) => m.party === p.id).sort(() => rand() - 0.5);
    const keep = mine.slice(0, seats[p.id] || 0);
    out.push(...keep);
    for (let i = keep.length; i < (seats[p.id] || 0); i++) out.push(createLegislator(p.id, nameGen, start, startBudget));
  }
  return out;
}
