// Phone layout: detects small touch screens and runs the slide-up dashboard panel.

// Phones (and narrow windows) get the phone layout. Decided at load for the texture size;
// the layout itself follows the window as it resizes.
const phoneQuery = window.matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 950px)');
export const TOUCH = window.matchMedia('(pointer: coarse)').matches;
export const isPhone = () => phoneQuery.matches;

const SHEET_STATES = ['peek', 'half', 'full'];
let sheetState = 'peek';

export function initMobile() {
  const apply = () => document.body.classList.toggle('mobile', phoneQuery.matches);
  apply();
  phoneQuery.addEventListener('change', apply);

  const dash = document.getElementById('dashboard');
  const handle = document.getElementById('sheet-handle');
  setSheet('peek');

  // Tap the handle to cycle sizes; drag it to resize.
  let start = null;
  handle.addEventListener('pointerdown', (e) => {
    start = { y: e.clientY, h: dash.getBoundingClientRect().height, t: performance.now() };
    handle.setPointerCapture(e.pointerId);
    dash.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!start) return;
    const h = Math.max(60, Math.min(window.innerHeight - 60, start.h + (start.y - e.clientY)));
    dash.style.height = `${h}px`;
  });
  const end = (e) => {
    if (!start) return;
    const moved = Math.abs(e.clientY - start.y);
    const h = dash.getBoundingClientRect().height;
    dash.classList.remove('dragging');
    dash.style.height = '';
    start = null;
    if (moved < 8) {
      setSheet(SHEET_STATES[(SHEET_STATES.indexOf(sheetState) + 1) % SHEET_STATES.length]);
      return;
    }
    // Snap to the nearest size.
    const vh = window.innerHeight;
    const targets = { peek: 0, half: vh * 0.5, full: vh * 0.85 };
    const best = SHEET_STATES.reduce((a, s) => (Math.abs(targets[s] - h) < Math.abs(targets[a] - h) ? s : a), 'peek');
    setSheet(best);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

export function setSheet(state) {
  sheetState = state;
  const dash = document.getElementById('dashboard');
  for (const s of SHEET_STATES) dash.classList.toggle(`sheet-${s}`, s === state);
}

/** Called when a tab is chosen: make sure the panel is open enough to read it. */
export function expandSheet() {
  if (isPhone() && sheetState === 'peek') setSheet('half');
}
