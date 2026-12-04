// Visual settings for the globe, kept in this browser (not in saves): heavy effects can be turned off,
// and reduced motion keeps things still (no camera nudges, no expanding rings, no moving particles).
const KEY = 'the-world:visuals';
const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS = { dayNight: true, lanes: true, ripples: true, reducedMotion: prefersReduced };

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export const visuals = load();
export function setVisual(key, value) {
  visuals[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(visuals)); } catch { /* private mode: keep it for this visit */ }
  for (const f of listeners) f(key, value);
}
const listeners = [];
export function onVisualsChange(f) { listeners.push(f); }

export const VISUAL_OPTIONS = [
  ['dayNight', 'Day and night, with city lights', 'A night side where cities glow; lights dim in recessions and flicker in energy shocks.'],
  ['lanes', 'Trade lanes', 'Shipping lanes to your biggest trade partners. Tariffs, sanctions and trade wars show on them.'],
  ['ripples', 'Event ripples', 'Rings spreading from where big events start, lighting up the countries most exposed.'],
  ['reducedMotion', 'Reduced motion', 'No camera moves, expanding rings or moving particles.'],
];
