// History from 1990: the events that remade the world after the Cold War, as likely pressures rather than a
// script. Each has a window and a chance: it usually happens around its real date, but may come early, late
// or never, and when your country is involved you decide (and can hold it off, at a price).
//
// State lives in game.w90.events: { [id]: { done, refused, wait, ... } }. What an event changes in the
// shared tables (blocs, sanctions, names of leaders) is replayed from that state whenever the world is
// applied (a new game, a loaded save), so the tables always match the game being played.
import { rand } from './rng.js';
import { helpers as H } from './events.js';
import { BLOCS, BLOC, SANCTIONS, TITLES } from './worldData.js';
import { ANCHORS } from './currency.js';
import { BLOCS_1990, SANCTIONS_1990 } from './data1990.js';
import { applyWorld, onWorldChange, worldState, S1990, eraName } from './world1990.js';
import { COUNTRIES } from './diplomacy.js';
import GEO from '../data/geo.json' with { type: 'json' };
import { markOther } from './timeline.js';
import STATS from '../data/countryStats.json' with { type: 'json' };

/** Today's name of every country (members of a union have no other name while they are absorbed). */
const NAME_OF = Object.fromEntries(Object.entries(STATS).filter(([, s]) => s.iso3).map(([name, s]) => [s.iso3, name]));
const nameOf = (iso) => eraName(iso) || COUNTRIES[iso]?.name || NAME_OF[iso] || iso;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- The events ----------
// from / peak / to: game months (0 = January 1990). chance: how likely by `to` (the hazard ramps up to
// the peak and holds). after: another event that must have happened first.
const ev = (id, spec) => ({ id, ...spec });
export const HISTORY = [
  ev('unifyYemen', { title: 'Yemeni unification', from: 2, peak: 4, to: 16, chance: 0.85, merge: { core: 'YEM', part: 'YMD', name: 'Yemen' } }),
  ev('unifyGermany', { title: 'German reunification', from: 3, peak: 9, to: 24, chance: 0.9, merge: { core: 'DEU', part: 'DDR', name: 'Germany' } }),
  ev('kuwait', { title: 'Iraq invades Kuwait', from: 5, peak: 7, to: 16, chance: 0.55, once: true, needs: ['IRQ', 'KWT'] }),
  ev('gulfWar', { title: 'The Gulf War', after: 'kuwait', from: 4, peak: 6, to: 14, chance: 0.85, relative: true, once: true }),
  ev('mercosur', { title: 'Mercosur', from: 10, peak: 14, to: 40, chance: 0.75, bloc: { id: 'MERCOSUR', members: ['ARG', 'BRA', 'PRY', 'URY'] } }),
  ev('comecon', { title: 'The end of Comecon', from: 10, peak: 17, to: 32, chance: 0.85, ends: 'COMECON' }),
  ev('warsaw', { title: 'The end of the Warsaw Pact', from: 10, peak: 18, to: 32, chance: 0.85, ends: 'WARSAW' }),
  ev('apartheid', { title: 'The end of apartheid', from: 12, peak: 40, to: 60, chance: 0.85, needs: ['ZAF'] }),
  ev('baltics', { title: 'Baltic independence', from: 12, peak: 20, to: 36, chance: 0.75, leave: { core: 'RUS', parts: ['EST', 'LVA', 'LTU'] } }),
  ev('yugoslavia', { title: 'The breakup of Yugoslavia', from: 14, peak: 17, to: 36, chance: 0.8, leave: { core: 'SRB', parts: ['SVN', 'HRV', 'MKD', 'BIH'] } }),
  ev('ussrEnd', { title: 'The end of the Soviet Union', from: 16, peak: 23, to: 42, chance: 0.75, leave: { core: 'RUS', parts: ['UKR', 'BLR', 'MDA', 'GEO', 'ARM', 'AZE', 'KAZ', 'UZB', 'TKM', 'KGZ', 'TJK', 'EST', 'LVA', 'LTU'], rename: 'Russia' } }),
  ev('maastricht', { title: 'The European Union', from: 20, peak: 46, to: 60, chance: 0.9 }),
  ev('czech', { title: 'The Velvet Divorce', from: 28, peak: 36, to: 54, chance: 0.75, leave: { core: 'CZE', parts: ['SVK'], rename: 'Czech Republic' } }),
  ev('eritrea', { title: 'Eritrean independence', from: 30, peak: 40, to: 64, chance: 0.8, leave: { core: 'ETH', parts: ['ERI'] } }),
  ev('zaire', { title: 'Zaire becomes the Democratic Republic of the Congo', from: 80, peak: 89, to: 110, chance: 0.7, renames: { COD: null } }),
  ev('swaziland', { title: 'Swaziland becomes Eswatini', from: 320, peak: 340, to: 380, chance: 0.6, renames: { SWZ: null } }),
  ev('macedonia', { title: 'Macedonia becomes North Macedonia', after: 'yugoslavia', from: 330, peak: 349, to: 380, chance: 0.6, renames: { MKD: null } }),
  ev('nafta', { title: 'NAFTA', from: 36, peak: 48, to: 72, chance: 0.75, bloc: { id: 'NAFTA', members: ['USA', 'CAN', 'MEX'] } }),
  ev('efta95', { title: 'Austria, Finland and Sweden join the EU', after: 'maastricht', from: 50, peak: 60, to: 84, chance: 0.75, joins: { id: 'EU', members: ['AUT', 'FIN', 'SWE'] } }),
  ev('euro', { title: 'The euro', after: 'maastricht', from: 96, peak: 108, to: 132, chance: 0.8 }),
  ev('natoEast', { title: 'NATO takes in Central Europe', after: 'warsaw', from: 90, peak: 110, to: 144, chance: 0.7, joins: { id: 'NATO', members: ['POL', 'CZE', 'HUN'] } }),
  ev('eastTimor', { title: 'East Timor', from: 100, peak: 116, to: 156, chance: 0.55, leave: { core: 'IDN', parts: ['TLS'] } }),
  ev('euEast', { title: 'The EU expands east', after: 'maastricht', from: 150, peak: 172, to: 204, chance: 0.7, joins: { id: 'EU', members: ['POL', 'CZE', 'SVK', 'HUN', 'SVN', 'EST', 'LVA', 'LTU', 'CYP', 'MLT'] } }),
  ev('montenegro', { title: 'Montenegrin independence', after: 'yugoslavia', from: 180, peak: 197, to: 236, chance: 0.5, leave: { core: 'SRB', parts: ['MNE'], rename: 'Serbia' } }),
  ev('kosovo', { title: 'Kosovo', after: 'yugoslavia', from: 200, peak: 217, to: 264, chance: 0.45, leave: { core: 'SRB', parts: ['XKX'] } }),
  ev('southSudan', { title: 'South Sudan', from: 230, peak: 258, to: 300, chance: 0.5, leave: { core: 'SDN', parts: ['SSD'] } }),
];
const BY_ID = Object.fromEntries(HISTORY.map((e) => [e.id, e]));

/** This month's chance of an event, given when its window opened. */
function hazard(e, m, opened) {
  const from = opened + e.from, peak = opened + e.peak, to = opened + e.to;
  if (m < from) return 0;
  const k = -Math.log(1 - e.chance) / ((peak - from) / 2 + (to - peak));
  const ramp = clamp((m - from) / Math.max(1, peak - from), 0, 1);
  // Late: wars of the moment don't come back years later; slower changes may still come, for a while.
  if (m > to) return e.once || m > to + (to - from) ? 0 : k * 0.15;
  return k * Math.max(0.15, ramp);
}

// ---------- What events change in the shared tables (replayed from the state) ----------
const PRISTINE = new Map(BLOCS_1990.map((b) => [b, { name: b.name, short: b.short, blurb: b.blurb, members: [...b.members] }]));
const NEW_BLOCS = {
  MERCOSUR: { id: 'MERCOSUR', name: 'Southern Common Market', short: 'Mercosur', kind: 'customs', blurb: 'A South American customs union.', benefits: { trade: 'customs' }, joining: { who: (s) => s.subregion === 'South America', why: 'Only South American countries can join.', months: 24, unanimous: true, objects: 0 } },
  NAFTA: { id: 'NAFTA', name: 'North American Free Trade Agreement', short: 'NAFTA', kind: 'trade', blurb: 'Free trade across North America.', benefits: { trade: 'free' }, joining: { who: (s) => ['USA', 'CAN', 'MEX'].includes(s.iso3), why: 'Only the United States, Canada and Mexico.', months: 24, unanimous: true, objects: 0 } },
};
const tablesSwapped = () => BLOCS.includes(BLOCS_1990[0]);
function rebuildBlocIndex() { for (const k of Object.keys(BLOC)) delete BLOC[k]; for (const b of BLOCS) BLOC[b.id] = b; }

/** Put the 1990 tables back as they started, then apply what has happened in `state`. */
export function replayHistory(state) {
  for (const [b, p] of PRISTINE) Object.assign(b, { ...p, members: [...p.members] });
  if (!tablesSwapped()) return; // the 2026 tables are in force (or not swapped in yet)
  BLOCS.splice(0, BLOCS.length, ...BLOCS_1990);
  SANCTIONS.splice(0, SANCTIONS.length, ...SANCTIONS_1990);
  ANCHORS.EUR = 'Deutsche Mark';
  TITLES.RUS = 'General Secretary';
  const done = (id) => state?.events[id]?.done != null;
  const ex = (id) => new Set(state?.events[id]?.without || []); // countries that said no
  const bloc = (id) => BLOCS.find((b) => b.id === id);
  if (state) {
    for (const id of ['comecon', 'warsaw']) if (done(id)) BLOCS.splice(BLOCS.indexOf(bloc(BY_ID[id].ends)), 1);
    for (const id of ['mercosur', 'nafta']) if (done(id)) {
      const spec = BY_ID[id].bloc;
      BLOCS.push({ ...NEW_BLOCS[spec.id], era: '1990', members: spec.members.filter((m) => !ex(id).has(m)) });
    }
    if (done('maastricht')) Object.assign(bloc('EU'), { name: 'European Union', short: 'EU', blurb: 'A single market with free movement, common rules and a shared tariff, building toward one currency.' });
    for (const id of ['efta95', 'natoEast', 'euEast']) if (done(id)) {
      const { id: bid, members } = BY_ID[id].joins;
      const joined = members.filter((m) => !ex(id).has(m));
      bloc(bid).members.push(...joined.filter((m) => !bloc(bid).members.includes(m)));
      if (bid === 'EU') { const efta = bloc('EFTA'); if (efta) efta.members = efta.members.filter((m) => !joined.includes(m)); }
    }
    if (done('apartheid')) {
      for (let i = SANCTIONS.length - 1; i >= 0; i--) if (SANCTIONS[i][1] === 'ZAF') SANCTIONS.splice(i, 1);
      if (!bloc('AU').members.includes('ZAF')) bloc('AU').members.push('ZAF');
    }
    if (done('euro')) ANCHORS.EUR = 'euro';
    if (done('ussrEnd')) TITLES.RUS = 'President';
  }
  rebuildBlocIndex();
}
onWorldChange((state) => replayHistory(state));

// ---------- Game methods ----------
export const HistoryMethods = {
  /** Monthly: roll for each event whose time may have come. */
  stepHistory() {
    const st = this.w90;
    if (!st || this.over) return;
    st.player = this.country.stats.iso3;
    const m = this.month;
    for (const e of HISTORY) {
      const s = (st.events[e.id] ||= {});
      if (s.done != null || (s.wait != null && m < s.wait)) continue;
      let opened = 0;
      if (e.after) { const a = st.events[e.after]; if (a?.done == null) continue; if (e.relative) opened = a.done; }
      if (!this.historyPossible(e)) continue;
      let h = hazard(e, m, opened) * (s.refused ? 0.6 : 1);
      if (e.id === 'ussrEnd' && st.events.baltics?.done != null) h *= 1.5;
      // Pressure you held off doesn't go away: it comes back every couple of years.
      if (s.refused && !e.once) h = Math.max(h, 0.04);
      // Moscow's alliances can't outlive the Soviet Union.
      if (e.ends && st.events.ussrEnd?.done != null) h = Math.max(h, 0.25);
      if (e.leave && e.leave.core === st.player) h *= this.separatistPressure(e.leave.parts);
      if (rand() < h) this.historyHappens(e, s);
    }
  },

  /** Is the event still possible (the countries it needs still exist, as they were)? */
  historyPossible(e) {
    const st = this.w90;
    const here = (iso) => iso === st.player || !!this.diplomacy.nations[iso];
    if (e.needs && !e.needs.every(here)) return false;
    if (e.merge) return st.divided.includes(e.merge.part) && here(e.merge.core) && here(e.merge.part);
    if (e.leave) return here(e.leave.core) && e.leave.parts.some((p) => st.absorbed[p] === e.leave.core);
    if (e.ends) return BLOCS.some((b) => b.id === e.ends);
    if (e.id === 'gulfWar') return !!st.events.kuwait?.held;
    if (e.id === 'kuwait') return !this.activeWars.some((w) => [w.attacker, w.defender].some((x) => x === 'KWT' || x === 'IRQ'));
    return true;
  },

  /** How much the peoples who would leave want out (your own country): their grievances and how they are treated. */
  separatistPressure(parts) {
    const gs = (this.peoples?.groups || []).filter((g) => parts.includes(g.part));
    if (!gs.length) return 1;
    const griev = gs.reduce((a, g) => a + g.griev * g.share, 0) / gs.reduce((a, g) => a + g.share, 0);
    const harsh = gs.some((g) => g.status === 'persecuted') ? 1.3 : gs.every((g) => ['equal', 'protected'].includes(g.status)) ? 0.85 : 1;
    return clamp((0.4 + griev / 70) * harsh, 0.3, 2);
  },

  /** An event's time has come: it happens, or you are asked. */
  historyHappens(e, s) {
    const me = this.w90.player;
    const ask = (p) => { s.wait = this.month + 3; this.prompts.push({ type: 'event', ...p }); };
    if (e.merge) {
      const { core, part, name } = e.merge;
      if (me === core) return ask(this.mergePrompt(e, s));
      if (me === part) return ask(this.joinPrompt(e, s));
      return this.doMerge(e, s);
    }
    if (e.leave) {
      if (me === e.leave.core) return ask(this.leavePrompt(e, s));
      return this.doLeave(e, s);
    }
    if (e.id === 'kuwait') {
      if (me === 'IRQ') return ask(this.kuwaitPrompt(s));
      return this.doKuwait(s);
    }
    if (e.id === 'gulfWar') return this.doGulfWar(s);
    if (e.ends) {
      if (me === 'RUS' && !s.refused) return ask(this.pactPrompt(e, s));
      return this.doEndBloc(e, s);
    }
    if (e.bloc || e.joins) {
      const list = (e.bloc || e.joins).members;
      if (list.includes(me) && !this.diplomacy.member((e.bloc || e.joins).id)) return ask(this.blocPrompt(e, s));
      return this.doBlocs(e, s);
    }
    if (e.id === 'apartheid' && me === 'ZAF') return ask(this.apartheidPrompt(s));
    return this.doSimple(e, s);
  },

  /** Apply the world state to the shared tables, keep every country's neighbours and names right. */
  historyApply() {
    applyWorld(this.w90);
    const d = this.diplomacy;
    const mine = GEO[this.w90.player]?.n || [];
    for (const n of Object.values(d.nations)) {
      n.neighbor = mine.includes(n.iso);
      const nm = eraName(n.iso) || COUNTRIES[n.iso]?.name;
      if (nm && !n.born) n.name = nm;
    }
    const own = eraName(this.w90.player) || COUNTRIES[this.w90.player]?.name;
    if (own) this.country.name = own;
    // Your copies of blocs follow the real ones (members, names); blocs that ended are gone.
    d.blocs = d.blocs.filter((b) => b.custom || BLOC[b.id]);
    for (const b of d.blocs) {
      if (b.custom) continue;
      const real = BLOC[b.id];
      b.name = real.name; b.short = real.short; b.blurb = real.blurb;
      b.members = [...new Set([...real.members.filter((x) => x === this.w90.player || d.nations[x]), this.w90.player])];
    }
    d.refreshBases();
  },

  historyNews(e, text, tone = '', imp = 3, kind = 'diplo') {
    this.log(text, tone);
    markOther(this, { kind, icon: '📜', title: e.title, detail: text, imp });
  },

  // ----- Two countries become one -----
  mergePrompt(e, s) {
    const { part } = e.merge;
    const n = this.diplomacy.nations[part];
    return {
      icon: '🤝', title: `${n.name} asks to join`,
      text: `${n.name}'s parliament has voted to join your country. Its ${(n.stats.population / 1e6).toFixed(1)} million people would become your citizens. Its factories are outdated, and rebuilding it will cost a great deal for years.`,
      choices: [
        { label: 'Unite now, generously', run: () => { this.doMerge(e, s, 'generous'); return `${n.name} has joined your country. Its people's savings are converted one for one, and huge transfers flow east.`; } },
        { label: 'Unite, at a cautious rate', run: () => { this.doMerge(e, s, 'cautious'); return `${n.name} has joined your country, on terms that protect your budget. Many of its people feel short-changed.`; } },
        { label: 'Not yet', run: () => { s.refused = (s.refused || 0) + 1; s.wait = this.month + 12; return `You ask for time. ${n.name}'s people are impatient, and some of them start moving to your country anyway.`; } },
      ],
    };
  },
  joinPrompt(e, s) {
    const { core } = e.merge;
    const n = this.diplomacy.nations[core];
    return {
      icon: '🤝', title: `Unity with ${n.name}?`,
      text: `Crowds are calling for unity with ${n.name}, which is ready to take your country in. If you sign, your country ceases to exist and your time as its leader ends. If you refuse, the pressure will grow.`,
      choices: [
        { label: 'Sign the treaty of unity', run: () => { this.doMerge(e, s); this.over = true; this.prompts.push({ type: 'gameover', reason: `You signed the treaty of unity. Your country has joined ${n.name}, peacefully, and your work as its leader is done.` }); return 'History is made.'; } },
        { label: 'Stay independent', run: () => { s.refused = (s.refused || 0) + 1; s.wait = this.month + 12; H.scandal(this, 3); H.mood(this, { low: -2, middle: -2, upper: -1 }); return 'You refuse. Many people are bitterly disappointed, and some leave for the other side.'; } },
      ],
    };
  },
  doMerge(e, s, how = 'normal') {
    const { core, part, name } = e.merge;
    const d = this.diplomacy;
    const p = d.nations[part];
    const me = this.w90.player;
    if (me === core && p) {
      this.economy.absorb(p.stats.population, p.stats.gdp, how === 'cautious' ? 0.3 : 0.4);
      H.spend(this, how === 'generous' ? 4 : 2.5);
      H.growth(this, how === 'generous' ? 1 : -0.5, 24);
      H.mood(this, how === 'generous' ? { low: 4, middle: 4, upper: 2, rich: 1 } : { low: -1, middle: 1, upper: 2, rich: 2 });
    } else if (p && d.nations[core]) {
      this.growNation(d.nations[core], p, 1);
    }
    if (p) this.removeNation(part);
    const st = this.w90;
    st.divided = st.divided.filter((x) => x !== part);
    delete st.names[part];
    st.names[core] = name;
    s.done = this.month;
    this.historyApply();
    this.fx.push({ type: 'pulse', iso: me === part ? core : core, color: '#5ad0ff' });
    this.historyNews(e, me === core ? `Your country is united: ${name} is one country again.` : `${name} is one country again.`, me === core ? 'good' : '');
  },

  // ----- Parts of a union leave -----
  leavePrompt(e, s) {
    const { parts } = e.leave;
    const left = parts.filter((p) => this.w90.absorbed[p] === e.leave.core);
    const names = left.map(nameOf);
    const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(' and ');
    const share = this.leaveShare(left);
    const third = (s.refused || 0) >= 2;
    return {
      icon: '🏳️', title: `${list} declare${left.length > 1 ? '' : 's'} independence`,
      text: `${list} ${left.length > 1 ? 'have' : 'has'} declared independence. Letting go would cost your country about ${Math.round(share.pop * 100)}% of its people and ${Math.round(share.gdp * 100)}% of its output.${third ? ' After two refusals, holding on means force: the army is restless and the world is watching.' : ' You can try to hold the union together, but it will cost you.'}`,
      choices: [
        { label: 'Let them go in peace', run: () => { this.doLeave(e, s); return 'They are independent. Your country is smaller, but it parts with its neighbours on good terms.'; } },
        { label: third ? 'Send in the army' : 'Hold the union together', run: () => {
          s.refused = (s.refused || 0) + 1;
          s.wait = this.month + (third ? 18 : 10);
          H.growth(this, third ? -3 : -1.5, 12);
          H.scandal(this, third ? 8 : 4);
          for (const p of ['USA', 'DEU', 'GBR', 'FRA']) this.diplomacy.nudge(p, third ? -15 : -6);
          if (this.peoples) for (const g of this.peoples.groups) if (left.includes(g.part)) g.griev = Math.min(100, g.griev + (third ? 20 : 10));
          if (third && rand() < 0.35) { this.doLeave(e, s); return 'The troops would not fire on the crowds. The republics are gone anyway, and your authority with them.'; }
          return third ? 'Tanks roll into the capitals. The independence movements go underground, angrier than ever.' : 'You offer a new union treaty and more autonomy. For now the republics stay, grudgingly.';
        } },
      ],
    };
  },
  /** The share of a union's people and output that would leave with these parts. */
  leaveShare(parts) {
    const core = this.w90.absorbed[parts[0]];
    const c0 = S1990[core] || {};
    const pop = parts.reduce((a, p) => a + (S1990[p]?.population || 0), 0);
    const gdp = parts.reduce((a, p) => a + (S1990[p]?.gdp || 0), 0);
    // Shares of the union as it was at the start, of what is left of it now.
    const leftPop = (c0.population || 1) - Object.entries(S1990).filter(([iso, s]) => s.partOf === core && !this.w90.absorbed[iso]).reduce((a, [, s]) => a + s.population, 0);
    const leftGdp = (c0.gdp || 1) - Object.entries(S1990).filter(([iso, s]) => s.partOf === core && !this.w90.absorbed[iso]).reduce((a, [, s]) => a + s.gdp, 0);
    return { pop: clamp(pop / Math.max(1, leftPop), 0, 0.9), gdp: clamp(gdp / Math.max(1, leftGdp), 0, 0.9) };
  },
  doLeave(e, s) {
    const { core, parts, rename } = e.leave;
    const st = this.w90;
    const d = this.diplomacy;
    const me = st.player;
    const left = parts.filter((p) => st.absorbed[p] === core);
    if (!left.length) return;
    const share = this.leaveShare(left);
    // How the union's economy has grown since 1990 carries over to the new countries.
    const c0 = S1990[core];
    let popFx = 1, gdpFx = 1;
    if (me === core) {
      const e0 = this.economy;
      const now = { pop: e0.population, gdp: e0.gdp };
      const was = { pop: c0.population * (1 - this.leftShareSoFar(core).pop), gdp: c0.gdp * (1 - this.leftShareSoFar(core).gdp) };
      popFx = now.pop / Math.max(1, was.pop); gdpFx = now.gdp / Math.max(1, was.gdp);
      // Your country shrinks: fewer people, and output in proportion to the output that leaves.
      const fp = share.pop, fg = share.gdp;
      e0.cede(fp);
      e0.productivity *= (1 - fg) / Math.max(0.05, 1 - fp);
      e0.gdp *= (1 - fg) / Math.max(0.05, 1 - fp);
      if (this.peoples) {
        const groups = this.peoples.groups;
        this.peoples.groups = groups.filter((g) => !left.includes(g.part));
        for (const g of this.peoples.groups) g.share = Math.min(0.9, g.share / Math.max(0.1, 1 - fp));
      }
      if (this.military?.troops) this.military.troops *= 1 - fp;
    } else if (d.nations[core]) {
      const n = d.nations[core];
      const was = { pop: c0.population * (1 - this.leftShareSoFar(core).pop), gdp: c0.gdp * (1 - this.leftShareSoFar(core).gdp) };
      popFx = n.stats.population / Math.max(1, was.pop); gdpFx = n.stats.gdp / Math.max(1, was.gdp);
      n.stats = { ...n.stats, population: n.stats.population * (1 - share.pop), gdp: n.stats.gdp * (1 - share.gdp) };
      n.gdp = n.stats.gdp;
      n.forces = this.nationForcesOf(n);
    }
    for (const p of left) delete st.absorbed[p];
    if (rename) { if (rename === 'Russia') delete st.names[core]; else st.names[core] = rename; }
    s.done = this.month;
    this.historyApply();
    // The new countries.
    for (const p of left) {
      const base = COUNTRIES[p]?.stats || S1990[p];
      const stats = { ...base, iso3: p, population: (S1990[p]?.population || base.population) * popFx, gdp: (S1990[p]?.gdp || base.gdp) * gdpFx };
      const relation = me === core ? (s.refused ? -20 : 25) : 0;
      this.addEraNation(p, stats, relation);
    }
    if (e.id === 'yugoslavia' && me !== 'SRB') this.yugoslavWars();
    const names = left.map((p) => d.nations[p]?.name || p);
    const text = me === core
      ? `${names.join(', ')} ${left.length > 1 ? 'are' : 'is'} now independent. Your country has lost about ${Math.round(share.pop * 100)}% of its people.`
      : `${names.join(', ')} ${left.length > 1 ? 'are' : 'is'} now independent.${rename ? ` What is left is now called ${eraName(core) || COUNTRIES[core]?.name}.` : ''}`;
    this.historyNews(e, text, me === core ? 'bad' : '');
    for (const p of left) this.fx.push({ type: 'pulse', iso: p, color: '#5ad0ff' });
  },
  /** Shares of a union's 1990 people and output that have already left. */
  leftShareSoFar(core) {
    const c0 = S1990[core];
    const gone = Object.entries(S1990).filter(([iso, s]) => s.partOf === core && !this.w90.absorbed[iso]);
    return { pop: gone.reduce((a, [, s]) => a + s.population, 0) / c0.population, gdp: gone.reduce((a, [, s]) => a + s.gdp, 0) / c0.gdp };
  },
  /** A country that was part of a union takes its seat in the world. */
  addEraNation(iso, stats, relation) {
    const d = this.diplomacy;
    if (d.nations[iso]) return d.nations[iso];
    const n = {
      iso, name: nameOf(iso), stats, gdp: stats.gdp, territory: null,
      distance: d.distanceFrom(d.home, iso), neighbor: (GEO[this.w90.player]?.n || []).includes(iso),
      base0: relation, base: 0, deal: false, sanctioned: false, sanctionsUs: false,
      tariff: 0, theirTariff: 0, lastVisit: -99, expelledUntil: -1, pending: null, leader: null,
    };
    d.nations[iso] = n;
    d.refreshBases();
    n.relation = n.base;
    d.newLeader(iso);
    n.forces = this.nationForcesOf(n);
    n.intel = 40;
    return n;
  },
  /** Serbia fights to keep Serbs in Croatia and Bosnia inside its borders. */
  yugoslavWars() {
    for (const [def, p] of [['HRV', 0.6], ['BIH', 0.5]]) {
      if (def === this.w90.player) {
        if (rand() < p) {
          const w = this.newWar({ attacker: 'SRB', defender: 'player', goal: 'territory', commit: 'major', label: 'War of independence' });
          w.aid.defender = 40;
          this.prompts.push({ type: 'info', urgent: true, title: 'War', text: 'The Yugoslav army and Serb militias have attacked to keep Serb-held land. See the Military tab.' });
        }
      } else if (this.diplomacy.nations.SRB && this.diplomacy.nations[def] && rand() < p) {
        this.newWar({ attacker: 'SRB', defender: def, goal: 'territory', commit: 'major', label: def === 'HRV' ? 'Croatian War of Independence' : 'Bosnian War' });
      }
    }
  },

  // ----- Iraq and Kuwait -----
  kuwaitPrompt(s) {
    return {
      icon: '🛢️', title: 'Kuwait',
      text: 'Kuwait is pumping more oil than agreed, driving prices down, and it wants its war loans repaid. Your generals say it can be taken in two days. The world would not stand by.',
      choices: [
        { label: 'Invade Kuwait', run: () => { s.done = this.month; s.held = false; const w = this.newWar({ attacker: 'player', defender: 'KWT', goal: 'annex', commit: 'major', label: 'Invasion of Kuwait' }); w.aid.defender = 120; this.world.commodities.oil *= 1.5; this.historyNews(BY_ID.kuwait, 'Your army has crossed into Kuwait.', 'bad', 3, 'occupation'); return 'The tanks roll. The United Nations condemns the invasion, and an American-led coalition begins to gather.'; } },
        { label: 'Negotiate over the oil', run: () => { s.done = this.month; s.held = false; s.peace = true; this.diplomacy.nudge('KWT', 10); this.diplomacy.nudge('SAU', 5); return 'You settle for a deal on oil quotas. Your generals are disappointed.'; } },
      ],
    };
  },
  doKuwait(s) {
    s.done = this.month;
    if (this.w90.player === 'KWT') {
      const w = this.newWar({ attacker: 'IRQ', defender: 'player', goal: 'annex', commit: 'major', label: 'Invasion of Kuwait' });
      w.aid.defender = 200; // the coalition
      this.world.commodities.oil *= 1.5;
      this.prompts.push({ type: 'info', urgent: true, title: 'Iraq has invaded', text: 'Iraqi tanks have crossed the border. The world condemns the invasion and an American-led coalition is gathering to help you. See the Military tab.' });
      this.historyNews(BY_ID.kuwait, 'Iraq has invaded your country.', 'bad', 3, 'occupation');
      return;
    }
    // Between other countries: Iraq holds Kuwait until someone throws it out.
    s.held = true;
    this.mapChanges.push({ type: 'annex', iso: 'KWT', by: 'IRQ', f: 1 });
    this.world.commodities.oil *= 1.6;
    if (this.diplomacy.nations.IRQ) this.diplomacy.nudge('IRQ', -15);
    const me = this.w90.player;
    const leads = me === 'USA';
    const joins = ['GBR', 'FRA', 'SAU', 'EGY', 'ITA', 'CAN', 'SYR', 'TUR', 'ARE', 'QAT', 'BHR', 'OMN', 'MAR', 'PAK', 'AUS', 'ESP', 'NLD', 'DNK', 'KOR', 'ARG', 'DEU', 'JPN'].includes(me);
    this.historyNews(BY_ID.kuwait, 'Iraq has invaded and annexed Kuwait. Oil prices are soaring.', 'bad', 3, 'occupation');
    if (leads || joins) {
      this.prompts.push({ type: 'event', icon: '🛡️', title: leads ? 'Kuwait has been invaded' : 'A coalition for Kuwait',
        text: leads ? 'Iraq has seized Kuwait and its oil. The United Nations has demanded it withdraw. You could lead a coalition to throw Iraq out, or rely on sanctions.'
          : 'The United States is gathering a coalition to free Kuwait and asks your country to take part, with troops or with money.',
        choices: leads ? [
          { label: 'Lead a coalition to free Kuwait', run: () => { s.coalition = 'yes'; H.spend(this, 0.6); this.diplomacy.nudge('SAU', 15); this.diplomacy.nudge('KWT', 30); return 'Half a million troops are heading to the Gulf. The coalition gives Iraq a deadline.'; } },
          { label: 'Sanctions only', run: () => { s.coalition = 'no'; this.diplomacy.nudge('SAU', -10); this.diplomacy.nudge('KWT', -15); return 'You stick to sanctions. Iraq digs in, and the Gulf states ask whether you can be relied on.'; } },
        ] : [
          { label: 'Send troops', run: () => { H.spend(this, 0.2); H.mood(this, { middle: 1, upper: 1 }); this.diplomacy.nudge('USA', 10); this.diplomacy.nudge('KWT', 20); this.diplomacy.nudge('SAU', 10); this.diplomacy.nudge('IRQ', -30); return 'Your troops join the coalition.'; } },
          { label: 'Pay toward the cost', run: () => { H.spend(this, 0.3); this.diplomacy.nudge('USA', 6); this.diplomacy.nudge('KWT', 10); return 'Your country helps pay for the war, without sending soldiers.'; } },
          { label: 'Stay out', run: () => { this.diplomacy.nudge('USA', -8); this.diplomacy.nudge('KWT', -10); return 'You stay out. The coalition goes ahead without you.'; } },
        ] });
    }
  },
  doGulfWar(s) {
    const k = this.w90.events.kuwait;
    // Without American leadership, the coalition may never form.
    if (k.coalition === 'no' && rand() < 0.75) { s.wait = this.month + 12; return; }
    s.done = this.month;
    k.held = false;
    this.mapChanges = this.mapChanges.filter((c) => !(c.type === 'annex' && c.iso === 'KWT' && c.by === 'IRQ'));
    this.world.commodities.oil *= 0.75;
    const iq = this.diplomacy.nations.IRQ;
    if (iq) { iq.stats = { ...iq.stats, gdp: iq.stats.gdp * 0.6 }; iq.gdp = iq.stats.gdp; iq.forces = this.nationForcesOf(iq); }
    if (this.w90.player === 'USA') { H.mood(this, { low: 3, middle: 5, upper: 4, rich: 3 }); }
    this.historyNews(BY_ID.gulfWar, 'A US-led coalition has driven Iraq out of Kuwait in a short war. Iraq is left under sanctions.', '', 3, 'occupation');
  },

  // ----- Blocs end, form and grow -----
  pactPrompt(e, s) {
    const b = BLOC[e.ends];
    return {
      icon: '🧱', title: `${b.short} is falling apart`,
      text: `Your allies' new governments want out of ${b.name}. You could let it go, or lean on them to stay.`,
      choices: [
        { label: 'Let it end', run: () => { this.doEndBloc(e, s); return `${b.name} is dissolved. Eastern Europe is free to choose its own way.`; } },
        { label: 'Lean on them to stay', run: () => { s.refused = 1; s.wait = this.month + 12; for (const m of b.members) this.diplomacy.nudge(m, -15); this.diplomacy.nudge('USA', -8); return 'You buy time with cheap oil and threats. They resent it.'; } },
      ],
    };
  },
  doEndBloc(e, s) {
    s.done = this.month;
    const b = BLOC[e.ends];
    this.historyApply();
    this.historyNews(e, `${b?.name || e.title} has been dissolved.`);
  },
  blocPrompt(e, s) {
    const spec = e.bloc || e.joins;
    const name = e.bloc ? NEW_BLOCS[spec.id].name : BLOC[spec.id]?.name;
    return {
      icon: '🌐', title: e.title,
      text: e.bloc ? `Your neighbours are founding the ${name}, and want your country in it from the start.` : `The ${name} has invited your country to join in the next enlargement.`,
      choices: [
        { label: 'Join', run: () => { this.doBlocs(e, s, true); return `Your country is now part of the ${name}.`; } },
        { label: 'Stay out', run: () => { s.without = [this.w90.player]; this.doBlocs(e, s, false); return `Your country stays out of the ${name}, for now.`; } },
      ],
    };
  },
  doBlocs(e, s, mine = false) {
    s.done = this.month;
    const me = this.w90.player;
    const spec = e.bloc || e.joins;
    // The player joins through the usual path, so their copy of the bloc is set up properly.
    s.without = [...new Set([...(s.without || []), me])];
    this.historyApply();
    if (mine && BLOC[spec.id] && !this.diplomacy.member(spec.id)) {
      if (spec.id === 'EU') this.diplomacy.blocs = this.diplomacy.blocs.filter((b) => b.id !== 'EFTA'); // EU members leave EFTA
      for (const x of this.diplomacy.join(spec.id)) this.log(x);
    }
    this.historyApply();
    const who = spec.members.filter((m) => m !== me && (this.diplomacy.nations[m])).map((m) => this.diplomacy.nations[m].name);
    this.historyNews(e, e.bloc ? `${who.join(', ')}${mine ? ' and your country' : ''} have founded ${NEW_BLOCS[spec.id].short}.` : `${who.join(', ')}${mine ? ' and your country' : ''} have joined ${BLOC[spec.id]?.name}.`, mine ? 'good' : '');
  },

  // ----- Apartheid -----
  apartheidPrompt(s) {
    return {
      icon: '🕊️', title: 'Negotiate an end to apartheid?',
      text: 'Sanctions are strangling the economy, and the townships are in revolt. You could free the jailed opposition leaders and negotiate a new constitution with one person, one vote.',
      choices: [
        { label: 'Release the prisoners and negotiate', run: () => { this.doSimple(BY_ID.apartheid, s); for (const n of Object.values(this.diplomacy.nations)) if (n.sanctionsUs) { n.sanctionsUs = false; this.diplomacy.nudge(n.iso, 20); } H.growth(this, 1.5, 24); return 'The prisoners walk free. Talks on a new constitution begin, and sanctions are being lifted.'; } },
        { label: 'Hold the line', run: () => { s.refused = (s.refused || 0) + 1; s.wait = this.month + 12; H.scandal(this, 4); H.growth(this, -1, 12); return 'The state of emergency goes on. Sanctions stay, and the unrest grows.'; } },
      ],
    };
  },

  doSimple(e, s) {
    s.done = this.month;
    let renamed = '';
    for (const [iso, nm] of Object.entries(e.renames || {})) {
      const was = nameOf(iso);
      if (nm) this.w90.names[iso] = nm; else delete this.w90.names[iso];
      renamed = iso === this.w90.player ? `Your country is now called ${nm || NAME_OF[iso]}.` : `${was} is now called ${nm || NAME_OF[iso]}.`;
    }
    this.historyApply();
    const me = this.w90.player;
    const d = this.diplomacy;
    const text = {
      apartheid: 'South Africa has ended apartheid. Sanctions against it are being lifted.',
      maastricht: 'The European Community has become the European Union, with plans for a single currency.',
      euro: 'The euro has been launched, replacing the Deutsche Mark, the franc and other European currencies.',
    }[e.id] || renamed || `${e.title}.`;
    if (e.id === 'apartheid' && d.nations.ZAF?.sanctioned) { d.nations.ZAF.sanctioned = false; d.nudge('ZAF', 15); }
    this.historyNews(e, text, '', 2);
    return me;
  },
};

/** Who an event touches directly. */
function involved(e) {
  if (e.merge) return [e.merge.core, e.merge.part];
  if (e.leave) return [e.leave.core, ...e.leave.parts];
  if (e.bloc || e.joins) return (e.bloc || e.joins).members;
  if (e.ends) return BLOC[e.ends]?.members || [];
  return { kuwait: ['IRQ', 'KWT'], gulfWar: ['IRQ', 'KWT', 'USA'], apartheid: ['ZAF'] }[e.id] || [];
}

/**
 * For the World tab: what has happened, and what may come in the next two years.
 * Returns { past: [{ title, year }], coming: [{ title, when, mine, held }] }.
 */
export function historyOutlook(g) {
  const st = g.w90;
  if (!st) return null;
  const m = g.month;
  const past = [], coming = [];
  for (const e of HISTORY) {
    const s = st.events[e.id] || {};
    if (s.done != null) { past.push({ title: e.title, year: 1990 + Math.floor(s.done / 12), month: s.done }); continue; }
    let opened = 0;
    if (e.after) { const a = st.events[e.after]; if (a?.done == null) continue; if (e.relative) opened = a.done; }
    if (!g.historyPossible(e)) continue;
    const from = opened + e.from, to = opened + e.to;
    const tail = e.once ? to : to + (to - from);
    if (m > tail && !s.refused) continue;
    if (from > m + 24) continue;
    const when = s.refused ? 'held off, for now' : m < from ? 'in the next few years' : m <= opened + e.peak + 6 ? 'any time now' : 'possible';
    coming.push({ title: e.title, when, mine: involved(e).includes(st.player), held: !!s.refused });
  }
  past.sort((a, b) => b.month - a.month);
  return { past: past.slice(0, 6), coming };
}

/** Is a 1990 world in force? */
export const inHistory = () => !!worldState();
