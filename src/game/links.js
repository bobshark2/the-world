// How problems feed each other. Each driver function (crime, births, overdoses, mental health, obesity)
// splits its target into causes; this file gathers the ones that come from another problem, so the
// Country tab can show the chains (AI layoffs → anxious young people → fewer births) and the news can
// say when one first starts to bite. It only reads the game: nothing here changes the economy.
import { crimeDrivers, programCosts } from './programs.js';
import { fertilityDrivers } from './births.js';
import { overdoseDrivers, mindDrivers, obesityDrivers } from './situations.js';

const LABEL = {
  jobs: 'Unemployment', poverty: 'Low pay', ai: 'AI layoffs', mind: 'Anxious young people', housing: 'Home prices',
  integration: 'Newcomers left behind', prisons: 'Prisons', addiction: 'Addiction', policy: 'Your laws',
  police: 'Policing', courts: 'Courts and drug laws', welfare: 'Benefits', tempo: 'Births brought forward',
};
/** "Unemployment +4% · Your laws −6%" for a set of drivers (log-points), biggest first. */
export function whyLine(dr, min = 0.005) {
  return Object.entries(dr)
    .filter(([, v]) => Math.abs(v) >= min)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([k, v]) => ({ k, label: LABEL[k] || k, v }));
}

const OUT = { crime: 'crime', births: 'births', overdose: 'overdose deaths', mind: 'anxious young people', obesity: 'obesity' };
// Which causes are themselves problems (not laws or one-offs) and so make a chain worth showing.
const CHAIN = new Set(['jobs', 'poverty', 'ai', 'mind', 'housing', 'integration', 'prisons', 'addiction']);

/** The active links from one problem to another, biggest first: { key, from, to, v (share), good }. */
export function connections(g) {
  const e = g.economy;
  const out = [];
  const add = (to, dr) => {
    for (const [k, v] of Object.entries(dr)) {
      if (!CHAIN.has(k) || Math.abs(v) < 0.01) continue;
      out.push({ key: `${k}>${to}`, from: LABEL[k], to: OUT[to], v: Math.expm1(v), good: v < 0 === (to !== 'births') });
    }
  };
  add('crime', crimeDrivers(e));
  if (e.family) add('births', fertilityDrivers(e));
  if (e.social) {
    add('overdose', overdoseDrivers(e));
    add('mind', mindDrivers(e));
    add('obesity', obesityDrivers(e));
    // Problems that cost money or workers.
    const pc = programCosts(e);
    const bill = (k, from) => { if (pc[k] && Math.abs(pc[k]) / e.gdp >= 0.001) out.push({ key: `${k}>bill`, from, to: 'the health and pensions bill', v: pc[k] / e.gdp, good: pc[k] < 0, gdp: true }); };
    bill('obesity', 'Obesity');
    bill('ageing', 'An older population');
  }
  // Slumps and booms abroad, through what you sell them.
  for (const x of e.foreignFx?.parts || []) {
    if (Math.abs(x.v) < 0.002) continue;
    const st = g.diplomacy.nations[x.iso]?.econ?.state;
    out.push({ key: `world:${x.iso}`, from: `${x.v < 0 ? (st === 'crisis' ? 'Crisis' : st === 'default' ? 'Default' : 'Slump') : 'Boom'} in ${x.name}`, to: 'your output', v: x.v, good: x.v > 0 });
  }
  return out.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}

/** News once a year when a link first grows strong, so players learn the chains as they appear. */
export const LinkMethods = {
  stepLinks() {
    if (this.month % 12 !== 6) return;
    this.linksSeen ??= {};
    for (const c of connections(this)) {
      if (c.gdp || c.key.startsWith('world:')) continue; // shown elsewhere
      if (Math.abs(c.v) < 0.05 || this.linksSeen[c.key]) continue;
      this.linksSeen[c.key] = this.month;
      const up = c.v > 0;
      this.log(`Researchers link ${c.from.toLowerCase()} to ${up ? 'more' : 'fewer'} ${c.to}: about ${Math.round(Math.abs(c.v) * 100)}% ${up ? 'more' : 'fewer'} than there would otherwise be.`, c.good ? 'good' : 'bad');
    }
  },
};
