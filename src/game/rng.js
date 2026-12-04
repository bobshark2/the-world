// The game's random numbers: one seeded stream (mulberry32), so the same seed and the same decisions
// replay the same months. The stream's state lives on the Game ({ seed, state }) and is saved with it.
// Only the simulation uses it; purely visual randomness (globe effects) stays on Math.random.

let stream = { seed: 1, state: 1 };

/** A fresh seed from the clock and Math.random (for new games and old saves). */
export const newSeed = () => (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;
export const makeStream = (seed = newSeed()) => ({ seed: seed >>> 0, state: seed >>> 0 });

/** Draw from this stream from now on (a game's own stream, or a forecast's throwaway one). */
export function useStream(s) { const old = stream; stream = s; return old; }
export const currentStream = () => stream;

/** Uniform in [0, 1). */
export function rand() {
  let t = (stream.state = (stream.state + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Standard normal. */
export function gauss() {
  const u = Math.max(1e-12, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}
