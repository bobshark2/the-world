// Which world the game starts in: January 2026 (the default) or January 1990. Month 0 is January of
// START_YEAR. setEra() is called when a game starts or is loaded (and when the start screen switches);
// every date and "since <year>" label reads START_YEAR.
//
// A 1990 world swaps the shared data tables in place (stats, geography, blocs, regimes, leaders...) and
// puts the 2026 ones back when you switch again, so the rest of the game reads the same objects either way.
export let ERA = '2026';
export let START_YEAR = 2026;
export const ERAS = {
  2026: { label: '2026', blurb: 'The world as it is today.' },
  1990: { label: '1990', blurb: 'The Cold War is ending. The Soviet Union, Yugoslavia and Czechoslovakia still stand, Germany and Yemen are divided, and history may or may not go the way it did.' },
};
const hooks = [];
/** Run fn(era) whenever the era changes (data modules use it to swap their tables). */
export function onEra(fn) { hooks.push(fn); if (ERA !== '2026') fn(ERA); }
export function setEra(era) {
  const next = String(era) === '1990' ? '1990' : '2026';
  if (next === ERA) return;
  ERA = next;
  START_YEAR = Number(ERA);
  for (const fn of hooks) fn(ERA);
}
/** The first day of game month m. */
export const dateOf = (m) => new Date(Date.UTC(START_YEAR, m, 1));

/**
 * Swap an object's entries for another era's: `over` maps keys to new values (undefined deletes the key).
 * The originals are kept and put back when the era returns to 2026.
 */
export function swapEntries(target, over, era = '1990') {
  const saved = new Map();
  onEra((e) => {
    if (e === era) {
      for (const k of Object.keys(over)) {
        if (!saved.has(k)) saved.set(k, Object.prototype.hasOwnProperty.call(target, k) ? { v: target[k] } : null);
        if (over[k] === undefined) delete target[k]; else target[k] = over[k];
      }
    } else {
      for (const [k, s] of saved) { if (s) target[k] = s.v; else delete target[k]; }
      saved.clear();
    }
  });
}
/** Swap an array's contents for another era's (the same array object stays in use). */
export function swapArray(target, items, era = '1990') {
  let saved = null;
  onEra((e) => {
    if (e === era) { saved ??= [...target]; target.splice(0, target.length, ...items); }
    else if (saved) { target.splice(0, target.length, ...saved); saved = null; }
  });
}
