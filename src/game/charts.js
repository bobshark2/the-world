// Small SVG line charts for the economy tab, with markers where laws passed and major events hit.
import { dateOf, START_YEAR } from './era.js';
import { fmtMonth, esc } from '../format.js';
import { POLICY, formatPolicy } from './policies.js';

// What the charts mark and highlight. The UI sets this before drawing (the game's timeline and history).
const ctx = { timeline: [], history: [], highlight: null, onChange: null };
const CHART_KINDS = new Set(['bill', 'event', 'rating']);
/** timeline: [{ month, kind, icon, title, imp, changes? }], history: the game's monthly records. */
export function setChartContext(timeline, history, onChange) { ctx.timeline = timeline || []; ctx.history = history || []; ctx.onChange = onChange; }
export const chartHighlight = () => ctx.highlight;

const MARK_COLORS = { bill: '#ffbe0b', rating: '#c9a7ff', good: '#7bd88f', event: '#ff7b7b' };
const GOOD_EVENTS = new Set(['techBoom', 'discovery', 'breakthrough', 'newPlant']);
const markColor = (t) => (t.kind === 'event' && GOOD_EVENTS.has(t.id) ? MARK_COLORS.good : MARK_COLORS[t.kind] || MARK_COLORS.event);
const MARK_GAP = 10; // markers closer than this (in chart units) merge into one

const W = 340;
const H = 120;
const PAD = { l: 34, r: 8, t: 8, b: 18 };

/**
 * series: [{ key, label, color }]; history: [{ month, [key]: number }]
 * opts: { unit: '%', min, max, band: [lo, hi] (shaded target band) }
 */
export function lineChart(history, series, opts = {}) {
  if (history.length < 2) return `<div class="muted small chart-empty">Data appears as time passes.</div>`;
  const vals = history.flatMap((h) => series.map((s) => h[s.key])).filter(Number.isFinite); // older saves lack newer series
  if (!vals.length) return `<div class="muted small chart-empty">Data appears as time passes.</div>`;
  let min = Math.min(...vals, opts.min ?? Infinity);
  let max = Math.max(...vals, opts.max ?? -Infinity);
  if (max - min < 1) { const mid = (max + min) / 2; min = mid - 0.5; max = mid + 0.5; }
  const pad = (max - min) * 0.08;
  min -= pad; max += pad;
  const m0 = history[0].month;
  const m1 = history[history.length - 1].month;
  const x = (m) => PAD.l + ((m - m0) / Math.max(1, m1 - m0)) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
  const unit = opts.unit ?? '%';
  const fmt = (v) => `${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}${unit}`;

  // Thin the points so long games stay light.
  const stepEvery = Math.max(1, Math.floor(history.length / 160));
  const pts = history.filter((_, i) => i % stepEvery === 0 || i === history.length - 1);

  const lines = series.map((s) => {
    let pen = 'M';
    const d = pts.map((h) => {
      if (!Number.isFinite(h[s.key])) { pen = 'M'; return ''; }
      const seg = `${pen}${x(h.month).toFixed(1)},${y(h[s.key]).toFixed(1)}`;
      pen = 'L';
      return seg;
    }).join('');
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.8" stroke-linejoin="round"/>`;
  }).join('');
  let band = '';
  if (opts.band) {
    const top = Math.max(PAD.t, y(opts.band[1]));
    const bottom = Math.min(H - PAD.b, y(opts.band[0]));
    if (bottom > top) band = `<rect x="${PAD.l}" y="${top.toFixed(1)}" width="${W - PAD.l - PAD.r}" height="${(bottom - top).toFixed(1)}" fill="rgba(123,216,143,0.12)"/>`;
  }
  const zero = min < 0 && max > 0 ? `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(255,255,255,0.25)" stroke-dasharray="3 3"/>` : '';
  const last = history[history.length - 1];
  const legend = series.map((s) => `<span><i class="dot" style="background:${s.color}"></i>${s.label} <b>${Number.isFinite(last[s.key]) ? fmt(last[s.key]) : '–'}</b></span>`).join('');
  const date = (m) => fmtMonth(dateOf(m));
  const marks = opts.markers === false ? '' : markerSvg(m0, m1, x);
  let hl = '';
  if (ctx.highlight !== null && ctx.highlight >= m0 && ctx.highlight <= m1) {
    const h = history.find((p) => p.month === ctx.highlight);
    const hx = x(ctx.highlight).toFixed(1);
    hl = `<line x1="${hx}" x2="${hx}" y1="${PAD.t}" y2="${H - PAD.b}" class="ch-hl"/>`;
    if (h) hl += series.map((s) => (Number.isFinite(h[s.key]) ? `<circle cx="${hx}" cy="${y(h[s.key]).toFixed(1)}" r="2.6" fill="${s.color}" stroke="#0b1520" stroke-width="1"/>` : '')).join('');
    if (h && series.length === 1 && Number.isFinite(h[series[0].key])) {
      const right = x(ctx.highlight) > W / 2;
      hl += `<text x="${(x(ctx.highlight) + (right ? -4 : 4)).toFixed(1)}" y="${PAD.t + 9}" text-anchor="${right ? 'end' : 'start'}" class="axis ch-hl-val">${fmt(h[series[0].key])} · ${date(ctx.highlight)}</text>`;
    }
  }

  return `
    <div class="chart">
      <div class="chart-legend">${legend}</div>
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg">
        ${band}
        <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${PAD.t}" y2="${PAD.t}" class="grid"/>
        <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${H - PAD.b}" y2="${H - PAD.b}" class="grid"/>
        ${zero}
        ${hl}
        ${lines}
        ${marks}
        <text x="${PAD.l - 4}" y="${PAD.t + 4}" text-anchor="end" class="axis">${fmt(max - pad)}</text>
        <text x="${PAD.l - 4}" y="${H - PAD.b}" text-anchor="end" class="axis">${fmt(min + pad)}</text>
        <text x="${PAD.l}" y="${H - 4}" class="axis">${date(m0)}</text>
        <text x="${W - PAD.r}" y="${H - 4}" text-anchor="end" class="axis">${date(m1)}</text>
      </svg>
    </div>`;
}

/**
 * Markers along the bottom of a chart for laws and events between months m0 and m1. Nearby ones merge;
 * a merged marker shows its most important entry's colour and how many it holds.
 */
function markerSvg(m0, m1, x) {
  const list = [];
  // Charts mark laws, major events and rating changes (the Timeline tab shows the rest).
  ctx.timeline.forEach((t, i) => { if (t.month >= m0 && t.month <= m1 && CHART_KINDS.has(t.kind)) list.push({ t, i, x: x(t.month) }); });
  if (!list.length) return '';
  // Long games: keep the minor ones off when the chart is crowded.
  const minImp = list.length > 40 ? 2 : 1;
  const kept = list.filter((m) => m.t.imp >= minImp).sort((a, b) => a.x - b.x);
  const groups = [];
  for (const m of kept) {
    const g = groups[groups.length - 1];
    if (g && m.x - g.x0 < MARK_GAP) g.items.push(m); else groups.push({ x0: m.x, items: [m] });
  }
  const yb = H - PAD.b;
  return groups.map((g) => {
    const items = g.items.sort((a, b) => b.t.imp - a.t.imp || b.t.month - a.t.month);
    const top = items[0].t;
    const cx = items.reduce((a, m) => a + m.x, 0) / items.length;
    const r = items.length > 1 ? 5 : 3.2 + 0.6 * top.imp;
    const ids = items.map((m) => m.i).join(',');
    const sel = ctx.highlight !== null && items.some((m) => m.t.month === ctx.highlight);
    return `<g class="ch-mk${sel ? ' sel' : ''}" data-mk="${ids}" tabindex="0">
      <line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${PAD.t}" y2="${yb}" class="ch-mk-line" stroke="${markColor(top)}"/>
      <circle cx="${cx.toFixed(1)}" cy="${yb}" r="${r}" fill="${markColor(top)}" stroke="#0b1520" stroke-width="1.2"/>
      ${items.length > 1 ? `<text x="${cx.toFixed(1)}" y="${yb + 2.6}" text-anchor="middle" class="ch-mk-n">${items.length}</text>` : ''}
      <rect x="${(cx - 5).toFixed(1)}" y="${PAD.t}" width="10" height="${yb - PAD.t + 6}" fill="transparent"/>
    </g>`;
  }).join('');
}

const DELTA_KEYS = [['growth', 'Growth', '%'], ['inflation', 'Inflation', '%'], ['unemployment', 'Unemployment', '%'], ['debtPct', 'Debt', '% GDP'], ['approval', 'Approval', '%']];
/** Tooltip for one marker: what happened, and how the main numbers moved over the next six months. */
export function markerTip(ids) {
  const items = ids.split(',').map(Number).map((i) => ctx.timeline[i]).filter(Boolean).sort((a, b) => b.imp - a.imp);
  if (!items.length) return '';
  const date = (m) => fmtMonth(dateOf(m));
  const rows = items.slice(0, 4).map((t) => {
    const how = t.kind === 'bill' ? { bill: 'Your bill passed', signed: 'You signed it', override: 'Passed over your veto', decree: 'Executive order' }[t.how] || 'Became law' : '';
    const changes = t.changes ? Object.entries(t.changes).slice(0, 3).map(([k, v]) => `<div class="tip-change">${esc(POLICY[k]?.label || k)} → <b>${esc(formatPolicy(k, v))}</b></div>`).join('') : '';
    return `<div class="tip-item"><div><span class="tip-dot" style="background:${markColor(t)}"></span>${t.icon || ''} <b>${esc(t.title)}</b> <span class="muted">${date(t.month)}</span></div>${how ? `<div class="muted small">${how}</div>` : ''}${changes}</div>`;
  }).join('');
  const more = items.length > 4 ? `<div class="muted small">…and ${items.length - 4} more</div>` : '';
  // Change from just before to six months after (or to now).
  const month = Math.min(...items.map((t) => t.month));
  const h = ctx.history;
  const before = h.find((p) => p.month === month - 1) || h.find((p) => p.month === month);
  const lastMonth = h.length ? h[h.length - 1].month : month;
  const afterMonth = Math.min(month + 6, lastMonth);
  const after = h.find((p) => p.month === afterMonth);
  let deltas = '';
  if (before && after && afterMonth > month) {
    const cells = DELTA_KEYS.map(([k, label, unit]) => {
      const d = after[k] - before[k];
      if (!Number.isFinite(d)) return '';
      const goodUp = k === 'growth' || k === 'approval';
      const cls = Math.abs(d) < 0.05 ? '' : (d > 0) === goodUp ? 'good' : 'bad';
      return `<span>${label} <b class="${cls}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}</b>${unit === '% GDP' ? ' pts' : ''}</span>`;
    }).join('');
    deltas = `<div class="tip-deltas"><div class="muted small">Over the ${afterMonth - month} month${afterMonth - month === 1 ? '' : 's'} after:</div>${cells}</div>`;
  }
  return `${rows}${more}${deltas}<div class="muted small tip-hint">Click to ${ctx.highlight === month ? 'clear the highlight' : 'highlight this month on every chart'}.</div>`;
}

/** Hovering and clicking markers, for any container holding charts. Call once. */
let tipEl = null;
export function bindChartMarkers(root = document) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'chart-tip'; tipEl.hidden = true; document.body.appendChild(tipEl); }
  const show = (mk, ev) => {
    tipEl.innerHTML = markerTip(mk.dataset.mk);
    tipEl.hidden = false;
    const r = mk.getBoundingClientRect();
    const tw = tipEl.offsetWidth;
    const left = Math.min(window.innerWidth - tw - 8, Math.max(8, r.left + r.width / 2 - tw / 2));
    const top = r.top - tipEl.offsetHeight - 8;
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top < 8 ? r.bottom + 8 : top}px`;
  };
  root.addEventListener('mouseover', (ev) => { const mk = ev.target.closest?.('.ch-mk'); if (mk) show(mk, ev); });
  root.addEventListener('mouseout', (ev) => { const mk = ev.target.closest?.('.ch-mk'); if (mk && !mk.contains(ev.relatedTarget)) tipEl.hidden = true; });
  root.addEventListener('click', (ev) => {
    const mk = ev.target.closest?.('.ch-mk');
    if (!mk) { if (!ev.target.closest?.('#chart-tip')) tipEl.hidden = true; return; }
    const ids = mk.dataset.mk.split(',').map(Number);
    const month = Math.min(...ids.map((i) => ctx.timeline[i]?.month ?? Infinity));
    ctx.highlight = ctx.highlight === month ? null : month;
    ctx.onChange?.();
    // Charts were redrawn: point the tooltip at the new marker (touch screens have no hover).
    const again = document.querySelector(`.ch-mk[data-mk="${mk.dataset.mk}"]`);
    if (again) show(again, ev); else tipEl.hidden = true;
  });
}
export function clearChartHighlight() { ctx.highlight = null; if (tipEl) tipEl.hidden = true; }
