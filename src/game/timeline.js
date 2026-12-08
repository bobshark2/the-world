// What happened when: laws passed and major events, for the chart markers and the globe's ripples.
// The game adds entries as things happen; the UI and the globe only read them.

/**
 * Major events: importance (1 minor .. 3 major), and the ripple they send across the globe.
 * origin: 'self' (your country), 'event' (the country the event names), 'oil' (a big oil producer), 'world' (a big economy).
 * contagion: the ripple briefly lights up your biggest trade partners (or the origin's neighbours in trade).
 */
export const EVENT_INFO = {
  // Booms, busts and crises
  stockCrash: { imp: 3, kind: 'crash', origin: 'self', contagion: true },
  housingBust: { imp: 3, kind: 'crash', origin: 'self', contagion: true },
  bankingCrisis: { imp: 3, kind: 'crash', origin: 'self', contagion: true },
  bankFailure: { imp: 3, kind: 'crash', origin: 'self', contagion: true },
  currencyAttack: { imp: 3, kind: 'currency', origin: 'self', contagion: true },
  currencyPlunge: { imp: 3, kind: 'currency', origin: 'self', contagion: true },
  debtCrisis: { imp: 3, kind: 'currency', origin: 'self', contagion: true },
  globalSlowdown: { imp: 3, kind: 'crash', origin: 'world', contagion: true },
  oilSpike: { imp: 2, kind: 'oil', origin: 'oil', contagion: true },
  oilCrash: { imp: 2, kind: 'oil', origin: 'oil', contagion: true },
  foodPrices: { imp: 2, kind: 'oil', origin: 'self' },
  // Disasters and society
  disaster: { imp: 2, kind: 'disaster', origin: 'self' },
  flu: { imp: 1, kind: 'disaster', origin: 'self' },
  nuclearIncident: { imp: 3, kind: 'disaster', origin: 'self', contagion: true },
  strike: { imp: 2, kind: 'unrest', origin: 'self' },
  strike2: { imp: 2, kind: 'unrest', origin: 'self' },
  sectorStrike: { imp: 1, kind: 'unrest', origin: 'self' },
  energyProtest: { imp: 1, kind: 'unrest', origin: 'self' },
  farmProtest: { imp: 1, kind: 'unrest', origin: 'self' },
  factoryClosure: { imp: 1, kind: 'unrest', origin: 'self' },
  crime: { imp: 1, kind: 'unrest', origin: 'self' },
  suburbRiots: { imp: 2, kind: 'unrest', origin: 'self' },
  backlash: { imp: 2, kind: 'unrest', origin: 'self' },
  minorityMarch: { imp: 1, kind: 'unrest', origin: 'self' },
  shockingCrime: { imp: 1, kind: 'unrest', origin: 'self' },
  // Good news
  techBoom: { imp: 2, kind: 'good', origin: 'self' },
  discovery: { imp: 2, kind: 'good', origin: 'self' },
  breakthrough: { imp: 2, kind: 'good', origin: 'self' },
  newPlant: { imp: 1, kind: 'good', origin: 'self' },
  // Abroad
  tradeWar: { imp: 2, kind: 'trade', origin: 'event' },
  embargo: { imp: 2, kind: 'trade', origin: 'event' },
  troopsMassing: { imp: 2, kind: 'war', origin: 'event' },
  foreignWar: { imp: 3, kind: 'war', origin: 'event', contagion: true },
  memberBailout: { imp: 2, kind: 'currency', origin: 'event' },
  refugees: { imp: 1, kind: 'disaster', origin: 'event' },
  refugeeCrisis: { imp: 1, kind: 'disaster', origin: 'event' },
  independenceDemand: { imp: 2, kind: 'unrest', origin: 'self' },
  kinMistreated: { imp: 1, kind: 'unrest', origin: 'world' },
  kinClaim: { imp: 2, kind: 'war', origin: 'world' },
  refugeeAttack: { imp: 2, kind: 'unrest', origin: 'self' },
  foreignCampaign: { imp: 2, kind: 'unrest', origin: 'self' },
  migrantsPushed: { imp: 2, kind: 'unrest', origin: 'event' },
  coupAttempt: { imp: 3, kind: 'war', origin: 'self' },
  courtRuling: { imp: 2, kind: 'unrest', origin: 'self' },
  prisonRiot: { imp: 2, kind: 'unrest', origin: 'self' },
  rightsReport: { imp: 1, kind: 'unrest', origin: 'self' },
  birthCrisis: { imp: 2, kind: 'unrest', origin: 'self' },
  schoolClosures: { imp: 1, kind: 'unrest', origin: 'self' },
  newDrug: { imp: 1, kind: 'disaster', origin: 'self' },
  overdoseCrisis: { imp: 2, kind: 'unrest', origin: 'self' },
  youthCrisis: { imp: 1, kind: 'unrest', origin: 'self' },
  obesityCrisis: { imp: 1, kind: 'unrest', origin: 'self' },
  aiLayoffs: { imp: 2, kind: 'unrest', origin: 'self' },
};

/** Ripple colours by kind. */
export const RIPPLE_COLORS = {
  crash: '#ff4d6d', currency: '#ff8f3d', oil: '#ffb703', disaster: '#ff6b35', unrest: '#e5989b',
  good: '#7bd88f', trade: '#ffb347', war: '#ff2e2e',
};

const MAX_ENTRIES = 400;

/** Where a ripple starts, as a country code. */
function originOf(game, info, prompt) {
  const me = game.country.stats.iso3;
  if (info.origin === 'event' && prompt.origin) return prompt.origin;
  if (info.origin === 'oil') return me === 'SAU' ? 'RUS' : 'SAU';
  if (info.origin === 'world') return me === 'USA' ? 'CHN' : 'USA';
  return me;
}

/** Add an entry to the game's timeline (and a ripple on the globe, for major events). */
export function markEvent(game, prompt) {
  const id = prompt.type === 'debtCrisis' ? 'debtCrisis' : prompt.id;
  const info = EVENT_INFO[id];
  if (!info) return;
  const title = prompt.type === 'debtCrisis' ? 'Debt crisis' : prompt.title;
  const icon = prompt.type === 'debtCrisis' ? '💸' : prompt.icon || '•';
  const iso = originOf(game, info, prompt);
  push(game, { month: game.month, kind: 'event', id, icon, title, imp: info.imp, iso });
  game.fx.push({ type: 'ripple', iso, kind: info.kind, imp: info.imp, contagion: !!info.contagion, color: RIPPLE_COLORS[info.kind] });
}

/** A law changed: by your bill, a bill you signed, an executive order or an overridden veto. */
export function markLaw(game, name, changes, how) {
  const n = Object.keys(changes).length;
  push(game, { month: game.month, kind: 'bill', icon: '📜', title: name || 'New law', how, changes: { ...changes }, imp: n >= 3 ? 3 : 2 });
}

export function markOther(game, entry) { push(game, { month: game.month, ...entry }); }

function push(game, entry) {
  game.timeline ??= [];
  game.timeline.push(entry);
  if (game.timeline.length > MAX_ENTRIES) game.timeline.splice(0, game.timeline.length - MAX_ENTRIES);
}
