export function compact(n, digits = 1) {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1e12) return `${sign}${(a / 1e12).toFixed(digits + 1)}T`;
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e4) return `${sign}${(a / 1e3).toFixed(0)}K`;
  return `${sign}${Math.round(a).toLocaleString()}`;
}
export const money = (n, digits) => (n < 0 ? `−$${compact(-n, digits)}` : `$${compact(n, digits)}`);
export const pct = (n, d = 1) => `${n.toFixed(d)}%`;
export const fmtDate = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const fmtMonth = (d) => d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function delta(now, start, { goodWhenUp = true, unit = '' } = {}) {
  if (!start) return '';
  const diff = unit === 'pp' ? now - start : ((now - start) / Math.abs(start)) * 100;
  if (Math.abs(diff) < 0.05) return '';
  const good = diff > 0 === goodWhenUp;
  const txt = unit === 'pp' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts` : `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}%`;
  return `<span class="delta ${good ? 'good' : 'bad'}">${txt}</span>`;
}

export const row = (label, value, extra = '') => `<div class="row"><span>${label}</span><span>${value}${extra}</span></div>`;

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** An exchange rate, with sensible precision: 0.885, 7.19, 87.2, 1,518. */
export function fxRate(v) {
  if (v >= 1000) return Math.round(v).toLocaleString('en-US');
  if (v >= 100) return v.toFixed(1);
  if (v >= 10) return v.toFixed(2);
  return v.toPrecision(3);
}
