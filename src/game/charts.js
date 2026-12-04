// Small SVG line charts for the economy tab.
import { fmtMonth } from '../format.js';

const W = 340;
const H = 120;
const PAD = { l: 34, r: 8, t: 8, b: 18 };

/**
 * series: [{ key, label, color }]; history: [{ month, [key]: number }]
 * opts: { unit: '%', min, max, band: [lo, hi] (shaded target band) }
 */
export function lineChart(history, series, opts = {}) {
  if (history.length < 2) return `<div class="muted small chart-empty">Data appears as time passes.</div>`;
  const vals = history.flatMap((h) => series.map((s) => h[s.key]));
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
    const d = pts.map((h, i) => `${i ? 'L' : 'M'}${x(h.month).toFixed(1)},${y(h[s.key]).toFixed(1)}`).join('');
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
  const legend = series.map((s) => `<span><i class="dot" style="background:${s.color}"></i>${s.label} <b>${fmt(last[s.key])}</b></span>`).join('');
  const date = (m) => fmtMonth(new Date(Date.UTC(2026, m, 1)));

  return `
    <div class="chart">
      <div class="chart-legend">${legend}</div>
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg">
        ${band}
        <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${PAD.t}" y2="${PAD.t}" class="grid"/>
        <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${H - PAD.b}" y2="${H - PAD.b}" class="grid"/>
        ${zero}
        ${lines}
        <text x="${PAD.l - 4}" y="${PAD.t + 4}" text-anchor="end" class="axis">${fmt(max - pad)}</text>
        <text x="${PAD.l - 4}" y="${H - PAD.b}" text-anchor="end" class="axis">${fmt(min + pad)}</text>
        <text x="${PAD.l}" y="${H - 4}" class="axis">${date(m0)}</text>
        <text x="${W - PAD.r}" y="${H - 4}" text-anchor="end" class="axis">${date(m1)}</text>
      </svg>
    </div>`;
}
