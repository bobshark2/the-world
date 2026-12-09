// Game interface: top bar, dashboard tabs (Country / Policy / Legislature), pop-ups.
import { dateOf, START_YEAR } from './era.js';
import { historyOutlook } from './history1990.js';
import { billName } from './billNames.js';
import { Game, COSTS, DECREE_LIMIT, OUSTER_OPTIONS, MODE_OPTIONS, SHUTDOWN_ACTIONS, describeChanges, FORECAST_TOL } from './game.js';
import { RATINGS, RATING_NOTES, PREMIUM } from './credit.js';
import { REGIME_TYPES } from './regimes.js';
import { POLICE_LEVELS, POLICE_BLURBS, CENSOR_LEVELS, CENSOR_BLURBS } from './regime.js';
import { PLANS } from './regimeEcon.js';
import { HEIRS } from './regimeEnd.js';
import { STATUSES, STATUS_LABEL, STATUS_BLURB, KIND_LABEL } from './peoples.js';
import { CRISIS_WHY, CRISIS_CHOICE } from './migration.js';
import { PARTIES, PARTY, POLICIES, POLICY, POLICY_GROUPS, TAX_KEYS, BUDGET, BUDGET_KEYS, formatPolicy, clampPolicy, setPartySystem, partySystem, seatOrder } from './policies.js';
import { STANCES, BANK_MODES, TARGET_INFLATION } from './bank.js';
import { lineChart, setChartContext, bindChartMarkers, clearChartHighlight } from './charts.js';
import { expandSheet } from '../mobile.js';
import { SEATS } from './legislature.js';
import { GROUPS } from './society.js';
import { FREQUENCY } from './events.js';
import { SECTORS } from './sectors.js';
import { ANCHORS } from './currency.js';
import { the, The } from './worldData.js';
import { WAR_GOALS, COMMIT_LEVELS, COMMANDS, MIL_COSTS, TERRITORY_SIZES } from './warfare.js';
import { TRAITS, gstat, DRAFT, DOCTRINES, SELLERS, ARMS_PACKAGES, PROTECTORS } from './military.js';
import { FUNDING, FOCUS, OPS, SPY_TRAITS, SPY_COSTS, sstat } from './intel.js';
import { HOME_OPS } from './domestic.js';
import { COIN, COIN_ACTIONS, COIN_COSTS, COIN_ENDS } from './insurgency.js';
import { OCC_POLICIES } from './occupation.js';
import { KIN_ACTIONS, CLAIM_ANSWERS, KIN_STATUS_LABEL } from './kin.js';
import { AID_LEVELS, RESIST_COSTS } from './resistance.js';
import { AIDE_TRAITS, APPROACHES, TASKS, STAFF_COSTS, astat } from './staff.js';
import { WORLD_MODES, TARIFF_RATES, TARGETED_LABELS, DIPLO_COSTS, ALLIANCE_BENEFITS, relationLabel, relationColor, describeBenefits } from './diplomacy.js';
import { serialize, deserialize, hasOpenDecision } from './save.js';
import { crimeDrivers, programCosts, PROGRAM_LABELS, REVENUE_LABELS, ADULT_SHARE } from './programs.js';
import { prisonersOf, occupancy } from './justice.js';
import { birthsPerYear, fertilityDrivers } from './births.js';
import { overdoseDrivers, mindDrivers, obesityDrivers } from './situations.js';
import { whyLine, connections } from './links.js';
import { STATE_LABEL } from './worldEcon.js';
import { forecastBill } from './forecast.js';
import { COMMODITY_KEYS, COMMODITY_LABELS, change12 } from './commodities.js';
import { BALANCE, TRADE, CRISIS, REGIME, POP, DEFENCE } from './econConfig.js';
import { compact, money, pct, fmtMonth, delta, row, esc, fxRate } from '../format.js';
import { visuals, setVisual, VISUAL_OPTIONS } from '../visuals.js';

const $ = (id) => document.getElementById(id);
const SECONDS_PER_MONTH = 10; // at normal speed; fast is 3x, fastest 8x

export const settings = { ouster: 'simple', mode: 'endless', bank: 'independent', events: 'normal', cycles: true, world: 'realism', era: '2026',
  // Which kinds of news stop the clock (decisions always do).
  pauseFor: { votes: false, elections: false, war: false, intel: false, insurgency: false, other: false } };

let game = null;
let speed = 1;
let monthClock = 0;
let tab = 'country';
let draft = {}; // policy key -> proposed value
let selectedLeg = null;
let legFilter = 'all';
let policyGroup = 'taxes'; // the Policy tab's open submenu
let legFeedback = '';
let openPrompt = null;
let hooks = {};

// ---------- Modal ----------
function modal(html, { wide = false, keepScroll = false } = {}) {
  $('toast')?.classList.remove('show');
  const root = $('modal');
  const before = keepScroll && !root.hidden ? [root.scrollTop, root.firstElementChild?.scrollTop ?? 0] : null;
  root.innerHTML = `<div class="modal-card ${wide ? 'wide' : ''}">${html}</div>`;
  root.hidden = false;
  if (before) { root.scrollTop = before[0]; root.firstElementChild.scrollTop = before[1]; }
  return root;
}
function closeModal() {
  $('modal').hidden = true;
  $('modal').innerHTML = '';
}

// ---------- Setup: pick a party and settings ----------
export function showSetup(country, onStart) {
  let party = null;
  const real = setPartySystem(country.stats.iso3);
  const totalSeats = real ? real.parties.reduce((a, p) => a + p.seats, 0) : 0;
  const totalPoll = real ? real.parties.reduce((a, p) => a + p.poll, 0) : 0;
  const order = real ? [...real.parties].sort((a, b) => b.seats - a.seats || b.poll - a.poll).map((p) => p.id) : PARTIES.map((p) => p.id);
  const render = () => {
    const root = modal(`
      <h2>Lead ${esc(country.name)}</h2>
      <p class="muted">${real?.regime
        ? `${esc(country.name)} is a ${esc(REGIME_TYPES[real.regime.type].label.toLowerCase())} run by the ${esc(real.regime.ruling)}. There are no elections. Choose the faction of its Central Committee you rise from: you become ${esc(real.regime.title)}, and you rule as long as the Committee, the army and the streets let you.`
        : real
        ? `Choose the party you lead. These are ${esc(country.name)}'s real parties, with their seats in the ${partySystem.chamber} as of January ${START_YEAR} (scaled to 100) and recent polling. Lead the governing party, or take on a harder challenge.${partySystem.threshold ? ` Parties need ${partySystem.threshold}% of the vote to win seats.` : ''}`
        : "Choose the party you lead. You'll start as the largest party, but without a majority."}</p>
      <div class="party-cards">
        ${order.map((id) => PARTY[id]).map((p) => `
          <button class="party-card ${party === p.id ? 'active' : ''}" data-party="${p.id}" style="--party:${p.color}">
            <span class="party-name"><i class="dot" style="background:${p.color}"></i>${esc(p.name)}${p.governing ? ` <span class="badge">${real?.regime ? 'In charge' : 'In government'}</span>` : ''}</span>
            ${real ? `<span class="party-stats">${Math.round((p.seats / totalSeats) * 100)} seats${real.regime ? ' on the Committee' : ` · polling ${Math.round((p.poll / totalPoll) * 100)}%`}</span>` : ''}
            <span class="party-blurb">${esc(p.blurb)}</span>
          </button>`).join('')}
      </div>
      ${modeSetting(true)}
      ${worldSetting(true)}
      ${bankSetting(true)}
      ${eventSetting()}
      ${newsSetting()}
      ${cycleSetting(true)}
      ${ousterSetting()}
      <div class="modal-actions">
        <button class="secondary" data-act="cancel">Back</button>
        <button class="primary" data-act="start" ${party ? '' : 'disabled'}>Take office</button>
      </div>`, { wide: true });
    root.querySelectorAll('[data-party]').forEach((b) => b.addEventListener('click', () => { party = b.dataset.party; render(); }));
    bindOusterSetting(root);
    bindEventSetting(root);
    bindNewsSetting(root);
    root.querySelector('input[name="cycles"]')?.addEventListener('change', (ev) => { settings.cycles = ev.target.checked; });
    root.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', () => { settings.mode = r.value; render(); }));
    root.querySelectorAll('input[name="bank"]').forEach((r) => r.addEventListener('change', () => { settings.bank = r.value; render(); }));
    root.querySelectorAll('input[name="world"]').forEach((r) => r.addEventListener('change', () => { settings.world = r.value; render(); }));
    root.querySelector('[data-act="cancel"]').addEventListener('click', () => {
      closeModal();
      if (game) setPartySystem(game.country.stats.iso3, { free: !!game.freed }); // back to the parties of the game in progress
    });
    root.querySelector('[data-act="start"]').addEventListener('click', () => { closeModal(); onStart(party); });
  };
  render();
}

function modeSetting(editable) {
  if (!editable) {
    const m = MODE_OPTIONS[game.mode];
    return `<div class="setting"><div class="setting-label">Game mode: ${m.label}</div><div class="muted small">${m.blurb} (Chosen when the game starts.)</div></div>`;
  }
  return `
    <div class="setting">
      <div class="setting-label">Game mode</div>
      ${Object.entries(MODE_OPTIONS).map(([k, o]) => `
        <label class="radio"><input type="radio" name="mode" value="${k}" ${settings.mode === k ? 'checked' : ''}/> <b>${o.label}</b> <span class="muted small">${o.blurb}</span></label>`).join('')}
    </div>`;
}

function worldSetting(editable) {
  if (!editable) {
    const m = WORLD_MODES[game.diplomacy.mode];
    return `<div class="setting"><div class="setting-label">World: ${m.label}</div><div class="muted small">${m.blurb} (Chosen when the game starts.)</div></div>`;
  }
  return `
    <div class="setting">
      <div class="setting-label">World</div>
      ${Object.entries(WORLD_MODES).map(([k, o]) => `
        <label class="radio"><input type="radio" name="world" value="${k}" ${settings.world === k ? 'checked' : ''}/> <b>${o.label}</b> <span class="muted small">${o.blurb}</span></label>`).join('')}
    </div>`;
}

function bankSetting(editable) {
  if (!editable) {
    const m = BANK_MODES[game.bankMode];
    return `<div class="setting"><div class="setting-label">National bank: ${m.label}</div><div class="muted small">${m.blurb} (Chosen when the game starts.)</div></div>`;
  }
  return `
    <div class="setting">
      <div class="setting-label">National bank</div>
      ${Object.entries(BANK_MODES).map(([k, o]) => `
        <label class="radio"><input type="radio" name="bank" value="${k}" ${settings.bank === k ? 'checked' : ''}/> <b>${o.label}</b> <span class="muted small">${o.blurb}</span></label>`).join('')}
    </div>`;
}

const NEWS_KINDS = {
  votes: { label: 'Vote results', blurb: 'Bills, treaties, the budget, war votes' },
  elections: { label: 'Election results', blurb: 'The legislature and your own re-election' },
  war: { label: 'War news', blurb: 'Victories, defeats and ceasefires' },
  intel: { label: 'Intelligence reports', blurb: 'Operations that succeed or are exposed' },
  insurgency: { label: 'Insurgency reports', blurb: 'Attacks, raids, your commander\'s reports, the press and polls on occupations' },
  other: { label: 'Other news', blurb: 'Scandals, referendums, bloc talks and the rest' },
};
function newsKind(p) {
  if (p.kind === 'insurgency') return 'insurgency';
  if (p.type === 'vote') return 'votes';
  if (p.type === 'election' || p.type === 'leaderElection') return 'elections';
  if (/^(Operation |A death in politics|The attempt failed)/.test(p.title || '')) return 'intel';
  if (/^(Victory|Defeat|Ceasefire|Peace)$/.test(p.title || '')) return 'war';
  return 'other';
}
function newsSetting() {
  const all = Object.keys(NEWS_KINDS).every((k) => settings.pauseFor[k]);
  return `
    <div class="setting">
      <div class="setting-label">Pause the game for news</div>
      <div class="muted small">Decisions (budgets, bills on your desk, events, crises) always pause the game. Unticked news slides in as a card while time keeps going; tap a card to read it in full.</div>
      <label class="radio"><input type="checkbox" data-news="all" ${all ? 'checked' : ''}/> <b>Every piece of news</b></label>
      ${Object.entries(NEWS_KINDS).map(([k, o]) => `
        <label class="radio sub"><input type="checkbox" data-news="${k}" ${settings.pauseFor[k] ? 'checked' : ''}/> <b>${o.label}</b> <span class="muted small">${o.blurb}</span></label>`).join('')}
    </div>`;
}
function bindNewsSetting(root) {
  const boxes = [...root.querySelectorAll('input[data-news]')];
  const sync = () => { boxes.find((b) => b.dataset.news === 'all').checked = Object.keys(NEWS_KINDS).every((k) => settings.pauseFor[k]); };
  for (const b of boxes) b.addEventListener('change', () => {
    if (b.dataset.news === 'all') {
      for (const k of Object.keys(NEWS_KINDS)) settings.pauseFor[k] = b.checked;
      for (const x of boxes) x.checked = b.checked;
    } else { settings.pauseFor[b.dataset.news] = b.checked; sync(); }
  });
}
function eventSetting() {
  return `
    <div class="setting">
      <div class="setting-label">Random events</div>
      ${Object.entries(FREQUENCY).map(([k, o]) => `
        <label class="radio"><input type="radio" name="events" value="${k}" ${settings.events === k ? 'checked' : ''}/> <b>${o.label}</b> <span class="muted small">${o.blurb}</span></label>`).join('')}
      <div class="muted small">Disasters, strikes, scandals, media stories, oil shocks and more, each with a decision to make.</div>
    </div>`;
}
function bindEventSetting(root) {
  root.querySelectorAll('input[name="events"]').forEach((r) => r.addEventListener('change', () => {
    settings.events = r.value;
    if (game) game.log(`Random events: ${FREQUENCY[r.value].label}.`);
  }));
}
function cycleSetting(editable) {
  if (!editable) {
    return `<div class="setting"><div class="setting-label">Booms and busts: ${game.economy.cycle.on ? 'On' : 'Off'}</div><div class="muted small">(Chosen when the game starts.)</div></div>`;
  }
  return `
    <div class="setting">
      <label class="radio"><input type="checkbox" name="cycles" ${settings.cycles ? 'checked' : ''}/> <b>Booms and busts</b> <span class="muted small">The economy swings through good and bad times on its own, and bubbles can burst into crashes.</span></label>
    </div>`;
}

function ousterSetting() {
  return `
    <div class="setting">
      <div class="setting-label">Votes needed to remove you from office</div>
      ${Object.entries(OUSTER_OPTIONS).map(([k, o]) => `
        <label class="radio"><input type="radio" name="ouster" value="${k}" ${settings.ouster === k ? 'checked' : ''}/> ${o.label}</label>`).join('')}
      <div class="muted small">If your approval drops below 30%, the opposition can call a no-confidence vote.</div>
    </div>`;
}
function bindOusterSetting(root) {
  root.querySelectorAll('input[name="ouster"]').forEach((r) => r.addEventListener('change', () => {
    settings.ouster = r.value;
    if (game) {
      game.log(`Rules changed: removing the leader now needs ${OUSTER_OPTIONS[r.value].votes} votes.`);
      render();
    }
  }));
}

// The globe's effects: kept in this browser, not in saves.
function visualSetting() {
  return `<div class="setting">
      <div class="setting-label">Globe effects <span class="muted small">(saved in this browser; turn heavy ones off if the globe runs slowly)</span></div>
      ${VISUAL_OPTIONS.map(([k, label, blurb]) => `
        <label class="radio"><input type="checkbox" data-visual="${k}" ${visuals[k] ? 'checked' : ''}/> <b>${label}</b> <span class="muted small">${blurb}</span></label>`).join('')}
    </div>`;
}

function showSettings() {
  const prev = speed;
  setSpeed(0);
  const root = modal(`
    <h2>Settings</h2>
    ${modeSetting(false)}
    ${worldSetting(false)}
    ${bankSetting(false)}
    ${cycleSetting(false)}
    ${eventSetting()}
    ${newsSetting()}
    ${ousterSetting()}
    ${visualSetting()}
    <div class="modal-actions"><button class="primary" data-act="close">Done</button></div>`);
  bindOusterSetting(root);
  root.querySelectorAll('input[data-visual]').forEach((b) => b.addEventListener('change', () => setVisual(b.dataset.visual, b.checked)));
  bindEventSetting(root);
  bindNewsSetting(root);
  root.querySelector('[data-act="close"]').addEventListener('click', () => { closeModal(); setSpeed(prev || 1); });
}

// ---------- Saving and loading ----------
// Saves live in this browser: an autosave and three slots. A save can also be downloaded as a file.
const SLOTS = { auto: 'Autosave', 1: 'Slot 1', 2: 'Slot 2', 3: 'Slot 3' };
const AUTOSAVE_EVERY = 3; // months
const saveKey = (slot) => `the-world:save:${slot}`;
const metaKey = (slot) => `the-world:meta:${slot}`;
let loader = null;
/** main.js tells us how to put a loaded game on the globe. */
export function setLoader(fn) { loader = fn; }
function slotMeta(slot) { try { return JSON.parse(localStorage.getItem(metaKey(slot))); } catch { return null; } }
/** Saved games in this browser, newest first. */
export function savedGames() {
  return Object.keys(SLOTS).map((slot) => ({ slot, meta: slotMeta(slot) })).filter((x) => x.meta).sort((a, b) => b.meta.savedAt - a.meta.savedAt);
}
function saveMeta() {
  return { country: game.country.name, iso: game.country.stats.iso3, party: PARTY[game.leaderParty]?.name || '', date: game.date.toISOString(), savedAt: Date.now() };
}
function writeSlot(slot) {
  const meta = saveMeta();
  const text = serialize(game, meta);
  try {
    localStorage.setItem(saveKey(slot), text);
    localStorage.setItem(metaKey(slot), JSON.stringify(meta));
  } catch {
    throw new Error('This browser has no room left for saves. Delete an old save, or download this game as a file.');
  }
}
function autosave() {
  if (!game || game.over || hasOpenDecision(game)) return;
  try { writeSlot('auto'); } catch { /* a full browser store only stops the autosave */ }
}
window.addEventListener('pagehide', autosave);
document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
function loadText(text) {
  const { game: g } = deserialize(text);
  closeModal();
  loader(g);
}
/** Load a save from this browser. */
export function loadSlot(slot) {
  const text = localStorage.getItem(saveKey(slot));
  if (!text) { toast('That save is gone.'); return; }
  try { loadText(text); } catch (e) { toast(`Could not load the save: ${e.message}`); }
}
function describeSave(meta) {
  const d = new Date(meta.date).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const mins = Math.round((Date.now() - meta.savedAt) / 60000);
  const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : mins < 60 * 24 ? `${Math.round(mins / 60)} h ago` : new Date(meta.savedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  return `<b>${esc(meta.country)}</b> · ${esc(d)}<br><span class="muted small">${esc(meta.party)} · saved ${esc(ago)}</span>`;
}
function fileName() {
  const d = game.date;
  return `the-world-${game.country.name.replace(/[^A-Za-z0-9]+/g, '-')}-${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}.json`;
}
/** The save and load dialog. From the start screen (no game yet) it only loads. */
export function showSaves() {
  const prev = speed;
  if (game) setSpeed(0);
  const open = game && hasOpenDecision(game);
  const canSave = game && !game.over && !open;
  const root = modal(`
    <h2>${game ? 'Save and load' : 'Load a game'}</h2>
    ${open ? '<p class="note">Answer the open decision before saving.</p>' : ''}
    <div class="save-slots">
      ${Object.entries(SLOTS).map(([slot, label]) => {
        const m = slotMeta(slot);
        return `<div class="save-slot">
          <div class="save-name"><span class="muted small">${label}</span><div>${m ? describeSave(m) : '<span class="muted">Empty</span>'}</div></div>
          <div class="btns">
            ${slot !== 'auto' && game ? `<button class="secondary" data-save="${slot}" ${canSave ? '' : 'disabled'}>Save here</button>` : ''}
            ${m ? `<button class="primary" data-load="${slot}">Load</button><button class="secondary" data-del="${slot}" title="Delete this save">✕</button>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
    <div class="btns">
      ${game ? `<button class="secondary" data-act="download" ${canSave ? '' : 'disabled'}>Download this game</button>` : ''}
      <button class="secondary" data-act="upload">Load from a file</button>
      <input type="file" accept=".json,application/json" data-act="file" hidden />
    </div>
    <p class="muted small">Saves are kept in this browser. The game also saves itself every ${AUTOSAVE_EVERY} months and when you leave. Download a game to keep it safe or to carry on on another device.</p>
    <div class="modal-actions"><button class="primary" data-act="close">Done</button></div>`);
  const done = () => { closeModal(); if (game) setSpeed(prev); };
  const again = () => { closeModal(); showSaves(); };
  root.querySelector('[data-act="close"]').addEventListener('click', done);
  root.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => {
    const slot = b.dataset.save;
    const write = () => { try { writeSlot(slot); toast(`Saved to ${SLOTS[slot]}.`); } catch (e) { toast(e.message); } again(); };
    if (slotMeta(slot)) confirmSave(`Overwrite ${SLOTS[slot]}?`, describeSaveText(slotMeta(slot)), 'Overwrite', write, again);
    else write();
  }));
  root.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
    const slot = b.dataset.load;
    if (game && !game.over) confirmSave('Load this game?', 'Anything since your last save of the current game will be lost.', 'Load', () => loadSlot(slot), again);
    else loadSlot(slot);
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const slot = b.dataset.del;
    confirmSave(`Delete ${SLOTS[slot]}?`, describeSaveText(slotMeta(slot)), 'Delete', () => { localStorage.removeItem(saveKey(slot)); localStorage.removeItem(metaKey(slot)); again(); }, again, true);
  }));
  root.querySelector('[data-act="download"]')?.addEventListener('click', () => {
    const blob = new Blob([serialize(game, saveMeta())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  const file = root.querySelector('[data-act="file"]');
  root.querySelector('[data-act="upload"]').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try { loadText(await f.text()); } catch (e) { toast(`Could not load that file: ${e.message}`); }
  });
}
function describeSaveText(m) {
  return m ? `${m.country}, ${new Date(m.date).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}.` : '';
}
/** A yes/no question inside the save dialog (it reopens the dialog when cancelled). */
function confirmSave(title, text, yes, run, back, danger = false) {
  const m = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="${danger ? 'danger' : 'primary'}" data-act="yes">${esc(yes)}</button></div>`);
  m.querySelector('[data-act="no"]').addEventListener('click', back);
  m.querySelector('[data-act="yes"]').addEventListener('click', run);
}

// ---------- Start ----------
/** Start a new game, or carry on with a loaded one. */
export function startGame(country, party, h, loaded = null) {
  clearChartHighlight();
  hooks = h;
  monthClock = 0;
  $('news-cards')?.replaceChildren();
  if (loaded) {
    // The loaded game's settings become the live ones (the settings dialog edits this object).
    const pauseFor = { ...settings.pauseFor, ...(loaded.settings?.pauseFor || {}) };
    Object.assign(settings, loaded.settings || {}, { pauseFor });
    loaded.settings = settings;
    game = loaded;
    openPrompt = null;
  } else game = new Game(country, party, settings);
  draft = {};
  selectedLeg = null;
  tab = 'country';
  $('hud').hidden = false;
  $('dashboard').hidden = false;
  buildTabs();
  setSpeed(loaded ? 0 : 1); // a loaded game waits for you to press play
  render();
  return game;
}

export function getGame() { return game; }
export function getSpeed() { return speed; }
/** True while months are ticking by (not paused, no dialog open). */
export function isRunning() { return !!game && speed > 0 && !game.over && !game.prompts.length && $('modal').hidden; }
export function toggleMap() {
  hooks.setMapMode?.('toggle');
  render();
}
/** Show the relations map (World tab button), or go back to the plain map. */
export function toggleRelationsMap() {
  hooks.setMapMode?.(hooks.getMapMode?.() === 'relations' ? 'normal' : 'relations');
  render();
}
export function refresh() { render(); }

// ---------- Clock ----------
export function tick(dt) {
  if (!game) return;
  // News that needs no answer becomes a card; only decisions stop the clock.
  if (!openPrompt) while (game.prompts.length && isPassive(game.prompts[0])) notify(game.prompts.shift());
  if (game.prompts.length) {
    if (!openPrompt) showPrompt(game.prompts[0]);
    return;
  }
  if (speed === 0 || game.over || !$('modal').hidden) return;
  monthClock += (dt * speed) / SECONDS_PER_MONTH;
  if (monthClock >= 1) {
    monthClock = 0;
    if (game.month % AUTOSAVE_EVERY === 0 && game.month > 0) autosave();
    game.step();
    render({ monthly: true });
  } else showDay();
}

// ---------- The calendar: days tick by within a month ----------
let shownDay = 0;
function showDay() {
  const d = game.date;
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(days, 1 + Math.floor(monthClock * days));
  if (day === shownDay) return;
  shownDay = day;
  const el = $('hud-date');
  el.querySelector('.day').textContent = `${day} ${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}`;
  el.querySelector('.yr').textContent = d.getUTCFullYear();
  el.title = d.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  el.querySelector('.month-bar i').style.width = `${((day - 1) / (days - 1 || 1)) * 100}%`;
}

// ---------- News cards ----------
const PASSIVE = new Set(['vote', 'election', 'info']);
function isPassive(p) {
  if (p.expanded || p.urgent) return false;
  if (p.type === 'leaderElection' && !p.won) return false;
  if (!PASSIVE.has(p.type) && p.type !== 'leaderElection') return false;
  return !settings.pauseFor[newsKind(p)];
}
const GOOD_NEWS = /Victory|succeeded|survived|Yes wins|Ready to join|confirmed|authorised/;
const BAD_NEWS = /Defeat|exposed|Scandal|No wins|rejected/;
function newsSummary(p) {
  if (p.type === 'vote') return { tone: p.passed ? 'good' : 'bad', icon: '🗳', title: p.name ? `${p.title}: ${p.name}` : p.title, text: `${p.result.yes}–${p.result.no}${p.lines?.[0] ? ` · ${p.lines[0]}` : ''}` };
  if (p.type === 'election') {
    const mine = p.seats[game.leaderParty];
    const diff = mine - p.before[game.leaderParty];
    return { tone: mine > 50 ? 'good' : diff < 0 ? 'bad' : '', icon: '🏛', title: 'Election results', text: `Your party won ${mine} seats (${diff >= 0 ? '+' : ''}${diff}). ${mine > 50 ? 'A majority!' : 'No majority: you\'ll need allies.'}` };
  }
  if (p.type === 'leaderElection') return { tone: 'good', icon: '🎉', title: p.founding ? 'You won the first free election!' : 'You were re-elected!', text: `You won ${pct(p.share)} of the vote.` };
  const t = p.text || '';
  return { tone: GOOD_NEWS.test(p.title) ? 'good' : BAD_NEWS.test(p.title) ? 'bad' : '', icon: '📰', title: p.title, text: t.length > 150 ? `${t.slice(0, 147).replace(/\s+\S*$/, '')}…` : t };
}
function notify(p) {
  let box = $('news-cards');
  if (!box) { box = document.createElement('div'); box.id = 'news-cards'; document.body.appendChild(box); }
  const n = newsSummary(p);
  const el = document.createElement('div');
  el.className = `news-card ${n.tone}`;
  el.innerHTML = `<button class="nc-x" title="Dismiss">×</button><div class="nc-title">${n.icon} ${esc(n.title)}</div><div class="nc-text">${esc(n.text)}</div>`;
  const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.nc-x').addEventListener('click', (ev) => { ev.stopPropagation(); remove(); });
  el.addEventListener('click', () => {
    remove();
    p.expanded = true;
    game.prompts.splice(openPrompt ? 1 : 0, 0, p); // shown next, as a full dialog
  });
  box.prepend(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const max = document.body.classList.contains('mobile') ? 2 : 4;
  [...box.children].slice(max).forEach((x) => x.remove());
  setTimeout(remove, 9000);
}

function setSpeed(s) {
  speed = s;
  for (const b of document.querySelectorAll('#hud [data-speed]')) b.classList.toggle('active', +b.dataset.speed === s);
}

export function bindHud() {
  for (const b of document.querySelectorAll('#hud [data-speed]')) b.addEventListener('click', () => setSpeed(+b.dataset.speed));
  $('hud-settings').addEventListener('click', showSettings);
  bindChartMarkers(document);
  $('hud-save').addEventListener('click', showSaves);
  window.addEventListener('keydown', (e) => {
    if (!game || ['INPUT', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
  });
}

// ---------- Rendering ----------
function buildTabs() {
  for (const b of document.querySelectorAll('#dash-tabs [data-tab]')) {
    b.onclick = () => { tab = b.dataset.tab; render(); $('dash-body').scrollTop = 0; expandSheet(); };
  }
}

function render({ monthly = false } = {}) {
  if (!game) return;
  setChartContext(game.timeline, game.history, rerenderCharts);
  renderHud();
  for (const b of document.querySelectorAll('#dash-tabs [data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
  const legTab = document.querySelector('#dash-tabs [data-tab="legislature"]');
  legTab.classList.toggle('alert', !!game.noConfidence);
  const ctlTab = document.querySelector('#dash-tabs [data-tab="control"]');
  ctlTab.hidden = !game.ctrl;
  ctlTab.classList.toggle('alert', !!game.ctrl && game.unrest >= REGIME.unrest.warn);
  if (tab === 'control' && !game.ctrl) tab = 'country';
  if (tab === 'country') renderCountry();
  if (tab === 'economy') renderEconomy();
  if (tab === 'budget') renderBudget();
  if (tab === 'policy') renderPolicy(monthly);
  if (tab === 'legislature') renderLegislature();
  if (tab === 'world') renderWorld();
  if (tab === 'military') renderMilitary();
  if (tab === 'intel') renderIntel();
  if (tab === 'control') renderControl();
  if (tab === 'people') renderPeople();
  if (tab === 'timeline') renderTimeline();
  hooks.onUpdate?.({ monthly });
}
/** Redraw after a chart marker was clicked, keeping the scroll position. */
function rerenderCharts() {
  const body = $('dash-body');
  const top = body.scrollTop;
  render();
  body.scrollTop = top;
}

function renderHud() {
  const g = game;
  const hd = $('hud-date');
  if (!hd.querySelector('.day')) hd.innerHTML = '<span class="day"></span><span class="yr"></span><i class="month-bar"><i></i></i>';
  shownDay = 0;
  showDay();
  const nc = g.noConfidence ? `<span class="chip bad">⚠ ${g.regime ? 'Plenum against you' : 'No-confidence vote'} ${fmtMonth(dateOf(g.noConfidence.voteAt))}</span>` : '';
  const est = g.regime ? g.moodEstimate : null;
  $('hud-stats').innerHTML = `
    <span class="chip" title="Political capital: spend it on meetings, promises, executive orders and campaigning">⚡ ${Math.floor(g.capital)}</span>
    ${est
    ? `<span class="chip ${est.mid < 30 ? 'bad' : est.mid >= 55 ? 'good' : ''}" title="Public mood: an estimate from your officials and informants. Nobody can poll a frightened people, so the truth may be lower.">👁 ~${Math.round(est.lo)}–${Math.round(est.hi)}%</span>${g.unrest >= 20 ? `<span class="chip ${g.unrest >= 60 ? 'bad' : ''}" title="Unrest: at 100 the country rises against you">🔥 Unrest ${Math.round(g.unrest)}</span>` : ''}`
    : `<span class="chip ${g.approval < 30 ? 'bad' : g.approval >= 55 ? 'good' : ''}" title="Public approval">👍 ${pct(g.approval, 0)}</span>`}
    ${g.shutdown ? `<span class="chip bad" title="Government shutdown: no budget has passed">⛔ Shutdown · ${g.shutdownMonths + 1} mo</span>` : ''}
    ${g.economy.rating >= 6 ? `<span class="chip bad" title="Credit rating">💳 ${g.rating}</span>` : ''}
    <span class="chip ${g.economy.inflation > 6 ? 'bad' : ''}" title="Inflation · national bank interest rate">📈 ${pct(g.economy.inflation)} · 🏦 ${g.bank.rate.toFixed(2)}%</span>
    ${g.nextElection != null ? `<span class="chip" title="Next legislative election">🗳 ${fmtMonth(dateOf(g.nextElection))}</span>` : `<span class="chip" title="${esc(g.regimeType.blurb)}">★ ${esc(g.regimeTitle)}</span>`}
    ${g.nextLeaderElection !== null ? `<span class="chip ${g.monthsToLeaderElection <= 6 ? 'bad' : ''}" title="Leader election: lose it and the game is over">🏛 You face voters ${fmtMonth(dateOf(g.nextLeaderElection))}</span>` : ''}
    ${nc}`;
  // Keep the dashboard just below the top bar, however many lines the chips take (PC layout).
  const dash = $('dashboard');
  if (document.body.classList.contains('mobile')) { dash.style.top = ''; dash.style.maxHeight = ''; return; }
  const bottom = $('hud').getBoundingClientRect().bottom + 8;
  dash.style.top = `${bottom}px`;
  dash.style.maxHeight = `calc(100vh - ${bottom + 20}px)`;
}

function renderCountry() {
  $('dash-body').dataset.tab = 'country';
  const e = game.economy;
  const st = e.start;
  const inc = e.income;
  const balance = inc.total - e.spending;
  $('dash-body').innerHTML = `
    <div class="title">${esc(game.country.name)}</div>
    <div class="status" style="color:${PARTY[game.leaderParty].color}">Led by you · ${PARTY[game.leaderParty].name}</div>
    <div class="section">Overview</div>
    ${row('Population', compact(e.population, 2), delta(e.population, st.population))}
    ${row('Employment rate', pct(e.employmentRate), delta(e.employmentRate, 100 - st.unemployment, { unit: 'pp' }))}
    ${row('Unemployment', pct(e.unemployment), delta(e.unemployment, st.unemployment, { unit: 'pp', goodWhenUp: false }))}
    ${row('Employed people', compact(e.employed, 2))}
    ${row('GDP', money(e.gdp, 2), delta(e.gdp, st.gdp))}
    ${game.regime ? row('Public mood (estimate)', `${Math.round(game.moodEstimate.lo)}–${Math.round(game.moodEstimate.hi)}%`) + row('Unrest', `${Math.round(game.unrest)} of 100`) : row('Approval', pct(e.approval, 0), delta(e.approval, 55, { unit: 'pp' }))}
    ${e.old65 !== undefined ? row('Aged 65 and over', pct(e.old65, 1), delta(e.old65, e.old650, { unit: 'pp', goodWhenUp: false })) : ''}
    ${e.compliance !== undefined ? row('Taxes owed that get paid', pct(e.compliance * 100, 0), delta(e.compliance * 100, 85, { unit: 'pp' })) : ''}
    <div class="muted small">An older population needs more health care and pensions and leaves fewer people working; a later retirement age and immigration slow it. Tax inspectors and a well-funded tax office raise what gets paid; scandals and bribes wear it down.</div>
    ${familyRows(e)}
    ${prisonRows(e)}
    ${socialRows(e)}
    ${connectionRows(game)}
    <div class="section">Income groups</div>
    ${groupTable(e)}
    <div class="muted small">Yearly income per worker. Take-home is after taxes, plus benefits and pensions. Each group votes, and their approval decides elections.</div>
    <div class="section">Industries</div>
    ${sectorTable(e)}
    <div class="muted small">Share of the economy's output and of jobs, and output growth over the last year. Mood is how each industry feels about your government; happy industries donate.</div>
    <div class="section">Housing</div>
    ${housingRows(e)}
    <div class="section">Money</div>
    ${row('Tax income', `${money(inc.total, 2)}/yr`, delta(inc.total, st.income.total))}
    ${row('Government spending', `${money(e.spending, 2)}/yr`)}
    ${row('Budget balance', `<span class="${balance >= 0 ? 'good' : 'bad'}">${money(balance, 2)}/yr</span>`)}
    ${row('Government debt', `${money(e.debt, 2)} (${pct(e.debtPct, 0)} of GDP)`)}
    ${row('Inflation', pct(e.inflation))}
    ${row(`Crime <span class="muted">(${START_YEAR} = 100)</span>`, `<span class="${e.crime > 105 ? 'bad' : e.crime < 95 ? 'good' : ''}">${Math.round(e.crime)}</span>`)}
    ${(() => { const w = whyHtml(crimeDrivers(e), false); return w ? `<div class="muted small why">Why: ${w}</div>` : ''; })()}
    ${row('Interest rate', `${game.bank.rate.toFixed(2)}%`)}
    ${e.currency.isAnchor ? '' : row('GDP at today\'s exchange rate', money(e.gdp * e.currency.q, 2))}
    <div class="muted small">Money is shown in 2026 US dollars${START_YEAR !== 2026 ? ' (adjusted for inflation since ' + START_YEAR + ')' : ''}, at January ${START_YEAR} exchange rates.</div>
    <div class="section">Approval and crime</div>
    ${lineChart(game.history, [{ key: 'approval', label: 'Approval', color: '#ffd166' }, { key: 'crime', label: `Crime (${START_YEAR} = 100)`, color: '#e5989b' }], { unit: '' })}
    <div class="muted small">Markers show laws passed (gold) and major events (red, or green for good news). Hover or tap one to see what changed; click to highlight that month on every chart.</div>
    <div class="section">News</div>
    <div class="news">${game.news.slice(0, 12).map((n) => `<div class="news-item ${n.tone}"><span>${fmtMonth(dateOf(n.month))}</span> ${esc(n.text)}</div>`).join('')}</div>`;
}

/** Births: the fertility rate, why it is moving, and the workers it will (or won't) give in twenty years. */
function familyRows(e) {
  const f = e.family;
  if (!f) return '';
  const dr = fertilityDrivers(e);
  const why = whyHtml(dr, true);
  const kids = f.kids + (f.adultsGap || 0);
  return `<div class="section">Births</div>
    ${row('Children per woman', `<span class="${f.tfr < 1.3 ? 'bad' : ''}">${f.tfr.toFixed(2)}</span>`, delta(f.tfr, f.tfr0, { goodWhenUp: true }))}
    ${row('Babies born a year', compact(birthsPerYear(e)))}
    ${Math.abs(kids) >= 1000 ? row(kids > 0 ? 'Extra children since you took office' : 'Children not born since you took office', compact(Math.abs(kids))) : ''}
    ${why ? `<div class="muted small why">Why: ${why}</div>` : ''}
    <div class="muted small">2.1 keeps a population steady. Births drift down year after year as countries get richer; childcare, parental leave, tax breaks, homes for young families, fertility treatment and baby bonuses (Policy tab, Family &amp; births) push them up, a bit. Babies join the workforce twenty years later.</div>`;
}

/** Modern social problems: overdoses, young people's mental health, obesity and AI. */
function socialRows(e) {
  const s = e.social;
  if (!s) return '';
  const why = (dr) => { const w = whyHtml(dr, false); return w ? `<div class="muted small why">Why: ${w}</div>` : ''; };
  const ai = s.ai;
  return `<div class="section">Social problems</div>
    ${row('Overdose deaths', `<span class="${s.overdose.v > 15 ? 'bad' : ''}">${s.overdose.v.toFixed(1)}</span> <span class="muted small">per 100,000 a year</span>`, delta(s.overdose.v, s.overdose.v0, { goodWhenUp: false }))}
    ${why(overdoseDrivers(e))}
    ${row('Young people with depression or anxiety', `<span class="${s.mind.v > 25 ? 'bad' : ''}">${pct(s.mind.v, 0)}</span>`, delta(s.mind.v, s.mind.v0, { goodWhenUp: false, unit: 'pp' }))}
    ${why(mindDrivers(e))}
    ${row('Adults who are obese', `<span class="${s.obesity.v > 35 ? 'bad' : ''}">${pct(s.obesity.v, 0)}</span>`, delta(s.obesity.v, s.obesity.v0, { goodWhenUp: false, unit: 'pp' }))}
    ${why(obesityDrivers(e))}
    ${row('Work done by AI', pct(ai.a * 100, 1), delta(ai.a * 100, ai.a0 * 100, { unit: 'pp' }))}
    ${ai.displaced * 100 >= 0.05 ? row('Lost jobs to AI, still looking', `<span class="${ai.displaced > 0.008 ? 'bad' : ''}">${pct(ai.displaced * 100, 1)}</span> <span class="muted small">of workers</span>`) : ''}
    <div class="muted small">New drugs, phones and social media, junk food and AI change the country whatever you do. Laws under Health &amp; wellbeing and Technology in the Policy tab push back: overdoses cost lives, workers and approval; anxious young people study and work less; obesity fills hospitals; AI raises output per worker but puts people out of work until they retrain.</div>`;
}

/** "Why: Unemployment +4% · Your laws −6%" — each cause's push on a problem (good is down, or up for births). */
function whyHtml(dr, upIsGood) {
  return whyLine(dr).slice(0, 5).map(({ label, v }) => `${esc(label)} <span class="${(v > 0) === upIsGood ? 'good' : 'bad'}">${v > 0 ? '+' : '−'}${Math.abs(Math.expm1(v) * 100).toFixed(0)}%</span>`).join(' · ');
}

/** The chains running right now: one problem feeding another, and the world feeding you. */
function connectionRows(g) {
  const list = connections(g).slice(0, 8);
  return `<div class="section">How things are connected</div>
    ${list.length ? list.map((c) => row(`${esc(c.from)} → ${esc(c.to)}`, `<span class="${c.good ? 'good' : 'bad'}">${c.v > 0 ? '+' : '−'}${Math.abs(c.v * 100).toFixed(c.gdp || Math.abs(c.v) < 0.1 ? 1 : 0)}%${c.gdp ? ' of GDP' : ''}</span>`)).join('') : '<div class="muted small">Nothing is feeding anything else much yet.</div>'}
    <div class="muted small">Problems feed each other: AI layoffs and unemployment leave young people anxious and push up overdoses; anxious young adults have fewer children; low pay brings crime, drugs and obesity; obesity and an older population raise the health bill; slumps abroad cut what you sell. The "Why" lines above show every cause.</div>`;
}

/** Prisons: how many are held, how packed, and how many did nothing. */
function prisonRows(e) {
  const j = e.justice;
  if (!j) return '';
  const held = prisonersOf(j);
  const per = (held / e.population) * 1e5;
  const per0 = ((j.guilty0 + j.innocent0) / e.start.population) * 1e5;
  const occ = occupancy(j);
  return `<div class="section">Prisons</div>
    ${row('Prisoners', `${compact(held)} <span class="muted small">(${Math.round(per)} per 100,000)</span>`, delta(per, per0, { goodWhenUp: false }))}
    ${row('Prison places filled', `<span class="${occ > 1.3 ? 'bad' : ''}">${Math.round(occ * 100)}%</span>`)}
    ${row('Held who did nothing (est.)', `<span class="${j.innocent > j.innocent0 * 1.5 ? 'bad' : ''}">${compact(j.innocent)}</span>`)}
    ${row('Arrests a year', compact(j.arrests))}
    <div class="muted small">Less due process, fast-track courts and an anti-gang law lock up more people for longer. Where gangs run neighbourhoods crime can collapse, but innocent people are swept up and packed prisons breed new gangs. Mega-prisons take over a year to build.</div>`;
}

function sectorTable(e) {
  const sec = e.sectors;
  const face = (m) => (m > 0.25 ? '😊' : m < -0.25 ? '😠' : '😐');
  const rows = SECTORS.map((s) => {
    const gr = sec.growth(s.key, e);
    return `<tr><td title="${esc(s.note || '')}">${s.icon} ${s.label}</td><td>${pct(sec.share[s.key])}</td><td>${pct(sec.jobs[s.key])}</td>
      <td class="${gr >= 0 ? 'good' : 'bad'}">${gr >= 0 ? '+' : ''}${gr.toFixed(1)}%</td><td>${face(sec.mood[s.key])}</td></tr>`;
  }).join('');
  return `<table class="group-table"><thead><tr><th>Industry</th><th>Output</th><th>Jobs</th><th>Growth</th><th>Mood</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function groupTable(e) {
  const soc = e.society;
  const rows = GROUPS.map((g) => {
    const th = soc.takeHome(g.key, e);
    const ch = (th / soc.takeHome0[g.key] - 1) * 100;
    const a = e.groupApproval[g.key];
    return `<tr>
      <td>${g.short} <span class="muted">${Math.round(g.pop * 100)}%</span></td>
      <td>${money(soc.pre[g.key])}</td>
      <td>${money(th)} <span class="${ch >= 0 ? 'good' : 'bad'} small">${ch >= 0 ? '+' : ''}${ch.toFixed(1)}%</span></td>
      <td class="${a < 35 ? 'bad' : a >= 55 ? 'good' : ''}">${pct(a, 0)}</td>
    </tr>`;
  }).join('');
  return `<table class="group-table"><thead><tr><th>Group</th><th title="Before tax, per worker a year, in 2026 money">Income</th><th title="After tax and benefits, in 2026 money: adjusted for inflation, so it falls when prices rise faster than pay. The change is since you took office.">Take-home <span class="muted small">(real, ${START_YEAR} $)</span></th><th>Approve</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function housingRows(e) {
  const soc = e.society;
  return `
    ${row('Average home price', money(soc.price), delta(soc.price, soc.price0, { goodWhenUp: false }))}
    ${row('Price to middle income', `${soc.priceToIncome.toFixed(1)}×`)}
    ${row('Average rent', `${money(soc.rent)}/mo`, delta(soc.rent, soc.rent0, { goodWhenUp: false }))}
    ${row('Mortgage rate', pct(soc.mortgageRateFor(e.effectiveRate), 2))}
    ${row('Home ownership', pct(soc.ownership, 0), delta(soc.ownership, soc.ownership0, { unit: 'pp' }))}
    ${row('Homes built', `${compact(soc.built, 1)}/yr`)}`;
}

// ---- Economy tab ----
const GROUP_COLORS = ['#ff7b7b', '#ffbe0b', '#8ecae6', '#c9a7ff'];
const credLabel = (c) => (c > 0.7 ? 'High' : c > 0.45 ? 'Medium' : 'Low');

function renderEconomy() {
  const g = game;
  const e = g.economy;
  const bank = g.bank;
  const body = $('dash-body');
  body.dataset.tab = 'economy';
  const move = bank.lastMove > 0 ? `<span class="bad">▲ ${bank.lastMove.toFixed(2)}</span>` : bank.lastMove < 0 ? `<span class="good">▼ ${(-bank.lastMove).toFixed(2)}</span>` : '';
  const advice = bank.ruleRate(e.inflation, e.unemployment, e.naturalUnemployment, e.expectedInflation);
  const gov = bank.governor;
  const cur = e.currency;
  const forced = cur.regime !== 'float' && !cur.isAnchor;
  const bankControls = forced ? forcedRateNote(g)
    : g.bankMode === 'independent'
    ? `${row('Governor', `${esc(gov.name)} · <b>${STANCES[gov.stance].label}</b>`)}
       ${row('Term ends', fmtMonth(dateOf(gov.termEnds)))}
       <div class="btns">
         <button class="secondary" data-lean="-1" ${g.capital >= COSTS.pressure ? '' : 'disabled'}>Push for a cut (${COSTS.pressure}⚡)</button>
         <button class="secondary" data-lean="1" ${g.capital >= COSTS.pressure ? '' : 'disabled'}>Push for a rise (${COSTS.pressure}⚡)</button>
       </div>
       <div class="muted small">A ${STANCES[gov.stance].label.toLowerCase()} governor ${gov.stance === 'dove' ? 'usually listens' : gov.stance === 'hawk' ? 'rarely listens' : 'sometimes listens'}. Every push costs the bank credibility.</div>`
    : `<div class="rate-set">
         <input type="range" id="rate-slider" min="0" max="${Math.max(30, Math.ceil(bank.rate + 10))}" step="0.25" value="${bank.rate}" />
         <span id="rate-val">${bank.rate.toFixed(2)}%</span>
         <button class="primary" id="rate-apply">Set rate</button>
       </div>
       <div class="muted small">The bank's economists recommend about ${advice.toFixed(2)}%.</div>`;
  body.innerHTML = `
    <div class="title">Economy</div>
    <div class="box">
      <div class="box-title">🏦 National bank · ${BANK_MODES[g.bankMode].label}</div>
      ${row('Interest rate', `<b>${bank.rate.toFixed(2)}%</b> ${move}`)}
      ${row('Inflation', `${pct(e.inflation)} <span class="muted">(target ${TARGET_INFLATION}%)</span>`)}
      ${row('Credibility', credLabel(bank.credibility))}
      ${bankControls}
      ${qeControls(g)}
    </div>
    ${currencyBox(g)}
    <div class="section">Indicators</div>
    ${row('Inflation expected by the public', pct(e.expectedInflation))}
    ${row('Borrowing costs felt by the economy', pct(e.effectiveRate, 2), ' <span class="muted small" title="Rate changes take about 7 months to fully take effect">ⓘ</span>')}
    ${row('Unemployment (normal level)', `${pct(e.unemployment)} (${pct(e.naturalUnemployment)})`)}
    ${row('GDP growth', pct(e.gdpGrowth))}
    ${row('Government debt', `${pct(e.debtPct, 0)} of GDP`)}
    ${row('Interest on the debt', `${money(e.interest, 2)}/yr`, ` <span class="muted small" title="In 2026 dollars: the interest paid beyond what inflation wipes off the debt">ⓘ</span>`)}
    <div class="section">Inflation and interest rate</div>
    ${lineChart(g.history, [{ key: 'inflation', label: 'Inflation', color: '#ff7b7b' }, { key: 'rate', label: 'Interest rate', color: '#8ecae6' }], { band: [1, 3] })}
    ${cur.regime === 'union' ? '' : `<div class="section">Currency value abroad (start = 100, after inflation)</div>
    ${lineChart(g.history, [{ key: 'fx', label: cur.code, color: '#5ec8c0' }], { unit: '' })}
    <div class="section">Reserves (months of imports)</div>
    ${lineChart(g.history, [{ key: 'reserves', label: 'Reserves', color: '#e0a458' }], { unit: '' })}`}
    ${commodityBox(g)}
    <div class="section">Unemployment</div>
    ${lineChart(g.history, [{ key: 'unemployment', label: 'Unemployment', color: '#ffbe0b' }])}
    <div class="section">GDP growth</div>
    ${lineChart(g.history.slice(3), [{ key: 'growth', label: 'Growth (yearly)', color: '#7bd88f' }])}
    <div class="section">Government debt</div>
    ${lineChart(g.history, [{ key: 'debtPct', label: 'Debt, % of GDP', color: '#c9a7ff' }])}
    <div class="section">Approval by income group</div>
    ${lineChart(g.history, [{ key: 'approval', label: 'Overall', color: '#ffd166' }, ...GROUPS.map((gr, i) => ({ key: `appr_${gr.key}`, label: gr.short, color: GROUP_COLORS[i] }))], { min: 0, max: 100 })}
    <div class="section">Take-home income (start = 100)</div>
    ${lineChart(g.history, GROUPS.map((gr, i) => ({ key: `inc_${gr.key}`, label: gr.short, color: GROUP_COLORS[i] })), { unit: '' })}
    <div class="section">Home prices and rents (start = 100)</div>
    ${lineChart(g.history, [{ key: 'price', label: 'Home prices', color: '#ff9f6b' }, { key: 'rent', label: 'Rents', color: '#9bd0ff' }], { unit: '' })}
    <div class="section">Output by industry (start = 100)</div>
    ${lineChart(g.history, SECTORS.map((s) => ({ key: `sec_${s.key}`, label: s.label, color: s.color })), { unit: '' })}
    <div class="section">Stock market (start = 100)</div>
    ${lineChart(g.history, [{ key: 'stocks', label: 'Stock index', color: '#5ec8c0' }], { unit: '' })}
    <div class="section">Home ownership</div>
    ${lineChart(g.history, [{ key: 'ownership', label: 'Ownership', color: '#7bd88f' }])}`;
  body.querySelectorAll('[data-lean]').forEach((b) => b.addEventListener('click', () => { g.leanOnBank(+b.dataset.lean); render(); }));
  body.querySelectorAll('[data-qe]').forEach((b) => b.addEventListener('click', () => { const msg = g.bankBonds(+b.dataset.qe); if (msg) toast(msg); render(); }));
  body.querySelectorAll('[data-fx]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.fx;
    const a = g.currencyActions().find((x) => x.id === id);
    if (!a) return;
    if (a.danger || id === 'float' || id.startsWith('peg')) { confirmCurrency(a); return; }
    const msg = g.currencyAct(id);
    if (msg) toast(msg);
    render();
  }));
  const slider = $('rate-slider');
  if (slider) {
    slider.addEventListener('input', () => { $('rate-val').textContent = `${(+slider.value).toFixed(2)}%`; });
    $('rate-apply').addEventListener('click', () => { g.setRate(+slider.value); render(); });
  }
}

function forcedRateNote(g) {
  const cur = g.economy.currency;
  const bankName = cur.anchor === 'EUR' ? 'European Central Bank' : 'US Federal Reserve';
  const anchorRate = g.world.rate(cur.anchor);
  if (cur.regime === 'union' && cur.member) {
    return `<div class="note">Your country uses the euro, so interest rates are set by the ${bankName} for the whole euro area (${anchorRate.toFixed(2)}% for the area). Your inflation counts for about ${Math.max(1, Math.round(cur.ecbWeight * 100))}% of its decisions.</div>`;
  }
  if (cur.regime === 'union') return `<div class="note">Your country uses the ${ANCHORS[cur.anchor]}, so interest rates follow the ${bankName} (${anchorRate.toFixed(2)}%).</div>`;
  const extra = g.bank.rate - anchorRate;
  return `<div class="note">${esc(The(cur, 'name'))} is fixed to the ${ANCHORS[cur.anchor]}, so the bank must follow the ${bankName} (${anchorRate.toFixed(2)}%), plus ${extra.toFixed(2)} points${cur.defense ? ' (raised to defend the currency)' : ''}. To set your own rates, let the currency float.</div>`;
}

function currencyBox(g) {
  const e = g.economy;
  const cur = e.currency;
  const regime = cur.isAnchor ? "Floating: the world's main reserve currency"
    : cur.regime === 'float' ? 'Floating: markets set its value'
    : cur.regime === 'peg' ? `Fixed to the ${ANCHORS[cur.anchor]}`
    : cur.member ? 'Shared: the euro' : `Uses the ${ANCHORS[cur.anchor]}`;
  const change = (cur.q - 1) * 100;
  const year = (Math.exp(-cur.fall12) - 1) * 100;
  const sign = (v) => `<span class="${v >= 0 ? 'good' : 'bad'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
  const pressure = cur.pressure < -0.08 ? '<span class="bad">High</span>' : cur.pressure < -0.03 ? '<span class="warn">Moderate</span>' : '<span class="good">Low</span>';
  const actions = g.currencyActions();
  return `<div class="box">
    <div class="box-title">💱 Currency · ${esc(cur.name)} (${esc(cur.code)})</div>
    ${row('Set-up', regime)}
    ${cur.isAnchor ? '' : row('Exchange rate', `<b>${fxRate(cur.perUsd)}</b> per US dollar`)}
    ${cur.regime === 'union' ? '' : row('Value abroad, after inflation', `${sign(change)} since ${START_YEAR} · ${sign(year)} this year`)}
    ${cur.regime === 'union' ? '' : row('Reserves', `${money(cur.reserves)} (${cur.reserveMonths(e).toFixed(1)} months of imports)`)}
    ${cur.regime === 'peg' ? row('Pressure on the peg', pressure) : ''}
    ${cur.regime === 'union' && !cur.imports ? '' : row('Trade balance', `<span class="${cur.tradeBalance < TRADE.deficitWarn ? 'bad' : cur.tradeBalance >= 0 ? 'good' : ''}">${cur.tradeBalance >= 0 ? '+' : ''}${cur.tradeBalance.toFixed(1)}% of GDP</span> <span class="muted">(${(cur.tradeGap || 0) >= 0 ? '+' : ''}${(cur.tradeGap || 0).toFixed(1)} since ${START_YEAR})</span>`)}
    ${cur.fxDebt >= 0.05 ? row('Government debt owed in foreign currency', pct(cur.fxDebt * 100, 0)) : ''}
    <div class="muted small">${cur.regime === 'union'
      ? 'No exchange rate of your own: if prices rise faster here than in the rest of the euro area, your goods get dearer abroad and the economy slows until they catch up.'
      : 'A cheaper currency makes imports dearer (prices rise) and helps exporters, farming and tourism. It also makes foreign-currency debt heavier.'}
      ${cur.regime === 'union' ? '' : ' Trade deficits drain reserves under a peg and weigh on a floating currency; booms suck in imports, tariffs cut them, dear oil helps exporters and hurts importers.'}</div>
    ${actions.length ? `<div class="btns">${actions.map((a) => `<button class="${a.danger ? 'danger' : 'secondary'}" data-fx="${a.id}" ${a.ok ? '' : 'disabled'} title="${esc(a.blurb)}">${esc(a.label)}</button>`).join('')}</div>
    <div class="muted small">One currency move a month.</div>` : ''}
  </div>`;
}

function confirmCurrency(a) {
  const prev = speed;
  setSpeed(0);
  const root = modal(`<h2>${esc(a.label)}?</h2><p>${esc(a.blurb)}</p>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="${a.danger ? 'danger' : 'primary'}" data-act="yes">${esc(a.label)}</button></div>`);
  root.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  root.querySelector('[data-act="yes"]').addEventListener('click', () => {
    closeModal();
    const msg = game.currencyAct(a.id);
    if (msg) toast(msg);
    setSpeed(prev);
    render();
  });
}

// ---- World tab ----
const relSpan = (v) => `<span style="color:${relationColor(v)}">${relationLabel(v)} (${v >= 0 ? '+' : ''}${Math.round(v)})</span>`;

function tradeStatus(d, n) {
  const bits = [];
  if (d.sharesBloc(n.iso, ['customs'])) bits.push(`<span class="good">${d.customsUnion?.short ?? 'Customs union'}</span>`);
  else if (d.sharesBloc(n.iso)) bits.push('<span class="good">Free trade (bloc)</span>');
  else if (n.deal) bits.push('<span class="good">Trade deal</span>');
  if (n.sanctioned) bits.push('<span class="bad">You sanction them</span>');
  if (n.sanctionsUs) bits.push('<span class="bad">They sanction you</span>');
  if (n.tariff) bits.push(`<span class="warn">Your tariffs ${TARGETED_LABELS[n.tariff]}</span>`);
  if (n.theirTariff) bits.push(`<span class="bad">Their tariffs ${TARGETED_LABELS[n.theirTariff]}</span>`);
  return bits.join(' · ') || '<span class="muted">Normal trade</span>';
}

const STATE_CLS = { recession: 'bad', crisis: 'bad', default: 'bad', slow: 'warn', boom: 'good', normal: '' };
/** "Growing 2.4%" style label for another country's economy. */
function econLabel(n) {
  const x = n.econ;
  if (!x) return '';
  return `<span class="${STATE_CLS[x.state] || ''}">${STATE_LABEL[x.state] || ''} ${pct(x.growth * 100, 1)}</span>`;
}
function econRow(n) {
  return n.econ ? row('Their economy', `${econLabel(n)}${n.econ.defaulted ? ' <span class="muted small">· has defaulted on its debts</span>' : ''}`) : '';
}
/** The world economy: how the big economies and your partners are doing, and what it does to you. */
function worldEconHtml(g, partners) {
  const w = g.world;
  const all = Object.values(g.diplomacy.nations).filter((n) => n.econ);
  if (!all.length) return '';
  const big = [...all].sort((a, b) => b.gdp - a.gdp).slice(0, 6);
  const trouble = all.filter((n) => ['recession', 'crisis', 'default'].includes(n.econ.state));
  const fx = g.economy.foreignFx;
  const gapTxt = w.gap < -0.02 ? '<span class="bad">World recession</span>' : w.gap < -0.008 ? '<span class="warn">Slowing</span>' : w.gap > 0.01 ? '<span class="good">Booming</span>' : 'Steady';
  const parts = (fx?.parts || []).filter((x) => Math.abs(x.v) >= 0.0005).slice(0, 4);
  return `<div class="section">World economy</div>
    ${row('World economy', `${gapTxt} <span class="muted small">(${pct((w.gap || 0) * 100, 1)} vs normal)</span>`)}
    ${fx ? row('Effect on your output', `<span class="${fx.level < -0.002 ? 'bad' : fx.level > 0.002 ? 'good' : ''}">${pct(fx.level * 100, 1)}</span>`) : ''}
    ${parts.length ? `<div class="muted small">Biggest effects: ${parts.map((x) => `${esc(x.name)} ${x.v > 0 ? '+' : ''}${(x.v * 100).toFixed(1)}%`).join(', ')}</div>` : ''}
    ${row('Countries in recession or crisis', `${trouble.length}${trouble.length ? ` <span class="muted small">(${trouble.sort((a, b) => b.gdp - a.gdp).slice(0, 5).map((n) => esc(n.name)).join(', ')}${trouble.length > 5 ? '…' : ''})</span>` : ''}`)}
    <table class="group-table nations"><thead><tr><th>Biggest economies</th><th>Last year</th></tr></thead><tbody>${big.map((n) => `
      <tr data-iso="${n.iso}" class="clickable"><td>${esc(n.name)}</td><td>${econLabel(n)}</td></tr>`).join('')}</tbody></table>
    <table class="group-table nations"><thead><tr><th>Your partners</th><th>Last year</th></tr></thead><tbody>${partners.slice(0, 6).filter((n) => n.econ).map((n) => `
      <tr data-iso="${n.iso}" class="clickable"><td>${esc(n.name)}</td><td>${econLabel(n)}</td></tr>`).join('')}</tbody></table>
    <div class="muted small">When your trading partners slump they buy less from you; when they boom you sell more. The more you export, the more it matters. Crises in big or nearby economies also shake lenders and send people your way. Sanctions and wars hurt the countries they hit.</div>`;
}

function nationRows(list, d, withShare = true) {
  return `<table class="group-table nations"><thead><tr><th>Country</th>${withShare ? '<th>Trade</th>' : ''}<th>Relations</th></tr></thead><tbody>${list.map((n) => `
    <tr data-iso="${n.iso}" class="clickable"><td>${esc(n.name)}<div class="muted small">${tradeStatus(d, n)}</div></td>${withShare ? `<td>${pct(n.share * 100)}</td>` : ''}<td>${relSpan(n.relation)}</td></tr>`).join('')}</tbody></table>`;
}

// ---------- Timeline: your time in office, and the world's wars ----------
const TL_CATS = [['all', 'All'], ['laws', '📜 Laws'], ['wars', '⚔️ Wars & occupations'], ['diplomacy', '🤝 Diplomacy'], ['elections', '🗳️ Politics'], ['events', '⚡ Events']];
let tlFilter = 'all';
const HOW_LAW = { bill: 'Your bill passed the legislature', signed: 'You signed it into law', override: 'Passed over your veto', decree: 'Executive order' };
/** Everything worth remembering, newest first: { month, cat, icon, title, detail, imp, tone }. */
function timelineEntries(g) {
  const out = [];
  const CAT = { bill: 'laws', event: 'events', rating: 'events', diplo: 'diplomacy', election: 'elections', office: 'elections', occupation: 'wars', people: 'elections' };
  for (const t of g.timeline || []) {
    if (t.kind === 'event' && (t.id === 'war' || t.imp < 2)) continue; // wars come from the war records below
    let detail = t.detail || '';
    if (t.kind === 'bill') {
      const ch = Object.entries(t.changes || {});
      detail = `${HOW_LAW[t.how] || 'Became law'}${ch.length ? ': ' : '.'}${ch.slice(0, 4).map(([k, v]) => `${POLICY[k]?.label || k} → ${formatPolicy(k, v)}`).join('; ')}${ch.length > 4 ? `; and ${ch.length - 4} more` : ''}`;
    }
    const tone = t.tone ?? (t.good === true || t.kind === 'office' ? 'good' : t.kind === 'rating' ? (t.icon === '🔻' ? 'bad' : 'good') : '');
    out.push({ month: t.month, cat: CAT[t.kind] || 'events', icon: t.icon, title: t.title, detail, imp: t.imp || 1, tone });
  }
  // Saves from before the timeline: start it when the game's record starts.
  if (!out.some((x) => x.title.startsWith('Took office'))) out.push({ month: g.history[0]?.month ?? 0, cat: 'elections', icon: '🎖️', title: `Took office as leader of ${g.country.name}`, detail: '', imp: 3, tone: 'good' });
  const first = g.history[0]?.month ?? 0;
  const deaths = (w) => (w.killed ? w.killed.attacker + w.killed.defender + w.killed.civilians : 0);
  for (const w of g.wars || []) {
    const mine = !!w.playerSide;
    const att = g.sideName(w.attacker);
    const def = g.sideName(w.defender);
    const name = g.warName(w);
    const goal = WAR_GOALS[w.goal]?.label?.toLowerCase();
    out.push({ month: Math.max(first, w.start ?? first), cat: 'wars', icon: '⚔️', title: (w.start ?? first) <= first ? `${name} under way` : `${name} began`,
      detail: `${att} against ${def}${goal ? `: ${goal}` : ''}.${mine ? ' Your country is at war.' : ''}`, imp: mine ? 3 : 2, tone: mine ? 'bad' : '' });
    if (w.over) {
      const won = w.playerSide && w.result === w.playerSide;
      const lost = w.playerSide && (w.result === 'attacker' || w.result === 'defender') && !won;
      const title = { attacker: `${att} won the ${name}`, defender: `${def} held off ${att}`, peace: `Peace: the ${name} is over`, ceasefire: `Ceasefire in the ${name}` }[w.result] || `The ${name} ended`;
      out.push({ month: w.end ?? (w.start ?? first) + (w.months || 0), cat: 'wars', icon: w.result === 'peace' || w.result === 'ceasefire' ? '🕊️' : '🏳️', title,
        detail: `After ${w.months || 0} month${w.months === 1 ? '' : 's'}. About ${compact(deaths(w))} killed, ${compact(w.killed?.civilians || 0)} of them civilians.`, imp: mine ? 3 : 2, tone: won ? 'good' : lost ? 'bad' : '' });
    }
  }
  out.push(...occupationEntries(g, first));
  return out.sort((a, b) => b.month - a.month || b.imp - a.imp);
}

/** Occupations after wars: yours, your client states and other countries'. */
function occupationEntries(g, first) {
  const out = [];
  const after = (from, to, s) => {
    const n = Math.max(0, to - from);
    const bits = [];
    if (s?.killed) bits.push(`${compact(s.killed)} of your soldiers`);
    if (s?.civilians) bits.push(`${compact(s.civilians)} civilians`);
    return `After ${n} month${n === 1 ? '' : 's'}.${bits.length ? ` ${bits.join(' and ')} died there.` : ''}`;
  };
  const cap = (x) => x[0].toUpperCase() + x.slice(1);
  // Yours: land you annexed or took.
  for (const o of g.occupied || []) {
    const from = o.nation?.name ?? g.diplomacy.nations[o.iso]?.name ?? o.iso;
    const place = o.kind === 'annex' ? from : o.region ? cap(o.region) : `${from}'s border region`;
    out.push({ month: Math.max(first, o.since ?? first), cat: 'wars', icon: '🪖', title: `The Occupation of ${place} began`, imp: 3, tone: '',
      detail: o.kind === 'annex' ? `You annexed ${from}. Your forces hold it against its people.` : `Your forces hold ${o.region ? `${place}, taken from ${from},` : `a border region of ${from}`} with about ${compact(o.pop)} people.` });
    if (o.territoryAt != null) out.push({ month: o.territoryAt, cat: 'wars', icon: '🏛️', title: `${place} became a self-governing territory`, imp: 2, tone: 'good',
      detail: `The Occupation of ${place} gave way to self-rule under your flag. ${after(o.since, o.territoryAt, o)}` });
    if (o.lost && o.ended != null) {
      const t = { independence: [`The Occupation of ${place} ended: it is independent`, '🕊️', 'good'], pullout: [`You pulled out of ${place}: the Occupation is over`, '🏳️', 'bad'],
        broke: [`${place} broke free: the Occupation is over`, '🏳️', 'bad'], retaken: [`${from} took back ${place}: the Occupation is over`, '🏳️', 'bad'] }[o.endHow] || [`The Occupation of ${place} ended`, '🏳️', ''];
      out.push({ month: o.ended, cat: 'wars', icon: t[1], title: t[0], detail: after(o.since, o.ended, o), imp: 3, tone: t[2] });
    }
  }
  // Client states from older saves, with no record of when the occupation began.
  for (const n of Object.values(g.diplomacy.nations)) {
    if (!n.puppet || (g.timeline || []).some((t) => t.kind === 'occupation' && t.iso === n.iso && !t.end)) continue;
    out.push({ month: Math.max(first, n.puppet.since ?? first), cat: 'wars', icon: '🪖', title: `The Occupation of ${n.name} began`, detail: 'Your forces toppled its government and installed one of your choosing.', imp: 3, tone: '' });
  }
  // Other countries' occupations.
  for (const o of g.foreignOcc || []) {
    const taker = g.diplomacy.nations[o.by]?.name ?? o.by;
    const yours = o.kind === 'yours';
    const people = g.occPeople(o).name;
    const place = yours ? `part of ${g.country.name}` : o.kind === 'annex' ? people : `part of ${people}`;
    const title = `${taker}'s occupation of ${place}`;
    out.push({ month: Math.max(first, o.since ?? first), cat: 'wars', icon: '🪖', title: `${cap(title)} began`, imp: yours ? 3 : 2, tone: yours ? 'bad' : '',
      detail: yours ? `About ${compact(o.pop)} of your people now live under ${taker}'s rule. Resistance: the ${o.movement}.` : `${o.kind === 'annex' ? `${taker} annexed ${people}.` : `${taker} holds land taken from ${people}.`} Resistance: the ${o.movement}.` });
    if (o.territoryAt != null) out.push({ month: o.territoryAt, cat: 'wars', icon: '🏛️', title: `${cap(title)} became self-rule`, detail: `${taker} made it a self-governing territory.`, imp: yours ? 3 : 1, tone: '' });
    if (o.over && o.ended != null) {
      const how = { independence: 'it is independent', driven: `the ${o.movement} drove ${taker} out`, liberated: 'your forces freed it', abandon: `${taker} pulled out`, gone: `${taker} itself was conquered` }[o.over] || 'it is over';
      out.push({ month: o.ended, cat: 'wars', icon: '🕊️', title: `${cap(title)} ended: ${how}`, detail: `After ${Math.max(0, o.ended - (o.since ?? o.ended))} months.`, imp: yours ? 3 : 2, tone: yours || o.over === 'liberated' ? 'good' : '' });
    }
  }
  return out;
}

function renderTimeline() {
  const body = $('dash-body');
  body.dataset.tab = 'timeline';
  const g = game;
  const all = timelineEntries(g);
  const count = (c) => (c === 'all' ? all.length : all.filter((x) => x.cat === c).length);
  const list = (tlFilter === 'all' ? all : all.filter((x) => x.cat === tlFilter)).slice(0, 400);
  const start = all.find((x) => x.title.startsWith('Took office'))?.month ?? 0;
  const years = Math.max(0, g.month - start) / 12;
  let html = '';
  let year = null;
  for (const x of list) {
    const dt = dateOf(x.month);
    const y = dt.getUTCFullYear();
    if (y !== year) { year = y; html += `<div class="tl-year">${y}</div>`; }
    html += `<div class="tl-row imp${x.imp} ${x.tone}">
      <span class="tl-date">${dt.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</span>
      <span class="tl-icon">${x.icon || '•'}</span>
      <div class="tl-text"><div class="tl-title">${esc(x.title)}</div>${x.detail ? `<div class="muted small">${esc(x.detail)}</div>` : ''}</div>
    </div>`;
  }
  body.innerHTML = `
    <div class="title">Timeline</div>
    <div class="status">${esc(g.country.name)} since ${fmtMonth(dateOf(start))} · ${years < 1 ? `${Math.max(0, g.month - start)} months` : `${years.toFixed(1)} years`} in office</div>
    <div class="tl-sum">
      <span class="chip">📜 ${count('laws')} laws</span>
      <span class="chip">⚔️ ${(g.wars || []).filter((w) => w.playerSide).length} wars of yours · ${(g.wars || []).filter((w) => !w.playerSide).length} elsewhere</span>
      ${(g.occupied || []).length || (g.foreignOcc || []).length || Object.values(g.diplomacy.nations).some((n) => n.puppet) ? `<span class="chip">🪖 ${(() => { const n = (g.occupied || []).filter((o) => !o.lost).length + Object.values(g.diplomacy.nations).filter((x) => x.puppet).length; return `${n} occupation${n === 1 ? '' : 's'} of yours`; })()} · ${(g.foreignOcc || []).filter((o) => !o.over).length} elsewhere</span>` : ''}
      <span class="chip">🤝 ${count('diplomacy')} diplomatic moves</span>
    </div>
    <div class="tl-filters">${TL_CATS.map(([k, label]) => `<button class="${tlFilter === k ? 'primary' : 'secondary'}" data-tl="${k}">${label} <span class="muted">${count(k)}</span></button>`).join('')}</div>
    <div class="tl-list">${html || '<div class="muted small">Nothing yet.</div>'}</div>`;
  body.querySelectorAll('[data-tl]').forEach((b) => b.addEventListener('click', () => { tlFilter = b.dataset.tl; renderTimeline(); }));
}

// ---------- Control (dictatorships): the plan, markets and food; the patron, sanctions and the bomb ----------
function regimeEconHtml(g) {
  const c = g.ctrl;
  if (c.food === undefined) return '';
  const K = REGIME.econ;
  const plan = PLANS[c.plan];
  const left = Math.max(0, 60 - (g.month - c.planSince));
  const foodCls = c.famine ? 'bad' : c.food < K.famine.warn ? 'warn' : 'good';
  return `
    <div class="section">📋 Five-year plan</div>
    ${row('Priority', `${plan.icon} ${esc(plan.label)}`)}
    <div class="muted small">${esc(plan.blurb)} ${left ? `${Math.ceil(left / 12)} year${Math.ceil(left / 12) === 1 ? '' : 's'} left: a new plan before then wastes half-built projects.` : 'The plan has run its course: time for a new one.'}</div>
    <div class="btns">${Object.entries(PLANS).map(([k, p]) => `<button class="${k === c.plan ? 'primary' : 'secondary'}" data-plan="${k}" ${k === c.plan || g.capital < K.planCapital ? 'disabled' : ''} title="${esc(p.blurb)}">${p.icon} ${esc(p.label)}</button>`).join('')}</div>
    <div class="muted small">A new plan costs ⚡${K.planCapital}. Each faction prefers its own priority.</div>
    <div class="section">🛒 Markets</div>
    ${row('Black market', `${Math.round(c.black * 100)}% of what people buy`)}
    ${row('Private markets', c.markets ? 'Legal' : 'Banned')}
    <div class="muted small">The black market feeds people (approval) but dodges taxes, and hardliners hate it. It grows when the state owns everything, the plan neglects the shops, or people are hungry.</div>
    <div class="btns"><button class="secondary" data-mkt="crackdown" ${g.capital >= K.markets.crackCapital ? '' : 'disabled'}>Raid the markets (⚡${K.markets.crackCapital})</button>
      ${c.markets ? `<button class="secondary" data-mkt="close" ${g.capital >= K.markets.crackCapital ? '' : 'disabled'}>Ban private trade again (⚡${K.markets.crackCapital})</button>` : `<button class="primary" data-mkt="legalise" ${g.capital >= K.markets.legalCapital ? '' : 'disabled'}>Make markets legal (⚡${K.markets.legalCapital})</button>`}</div>
    <div class="section">🌾 Food</div>
    ${row('Food security', `<span class="${foodCls}">${c.famine ? 'Famine' : c.food < K.famine.warn ? 'Hungry' : c.food < 0.6 ? 'Tight' : 'Enough'}</span> (${Math.round(c.food * 100)} of 100)`)}
    <div class="progress ${foodCls}"><i style="width:${Math.round(c.food * 100)}%"></i></div>
    <div class="muted small">Famine below ${Math.round(K.famine.at * 100)}: people die, unrest builds and the cult fades. Wealth, an agricultural plan, legal markets, the black market and aid help; sanctions and bad harvests hurt. ${c.harvest < 0 ? '<b class="bad">This year\u2019s harvest was poor.</b>' : c.harvest > 0 ? 'This year\u2019s harvest was good.' : ''}</div>
    ${c.famineDeaths ? row('Famine deaths', compact(c.famineDeaths)) : ''}
    ${c.fled >= 100 ? row('Fled abroad', compact(c.fled)) : ''}`;
}
function regimeWorldHtml(g) {
  const c = g.ctrl;
  if (c.food === undefined) return '';
  const K = REGIME.econ;
  const n = g.patronNation;
  const cands = g.patronCandidates();
  const sanc = Object.values(g.diplomacy.nations).filter((x) => x.sanctionsUs);
  const N = K.nuke;
  const nukeLabel = ['None', 'Secret programme', 'Tested', 'Arsenal'][c.nuke];
  return `
    <div class="section">🤝 Patron</div>
    ${n ? `${row('Patron', `<a class="link" data-iso="${n.iso}">${esc(n.name)}</a> · relations ${Math.round(n.relation)}`)}
      ${row('Aid', `${g.aidFlow}% of GDP a year${g.aidFlow < c.aid ? ` <span class="bad">(cut from ${c.aid}%)</span>` : ''}`)}
      <div class="muted small">Aid flows in full while relations stay at ${K.patron.full} or above, half down to ${K.patron.cut}, and stops below. It also brings food.</div>
      <div class="btns"><button class="secondary" data-pat="ask" ${g.capital >= K.patron.askCapital && g.month - c.askedAt >= 12 ? '' : 'disabled'} title="Once a year. They will want something in return.">Ask for more aid (⚡${K.patron.askCapital})</button></div>`
    : '<div class="muted small">No patron: you stand alone.</div>'}
    ${cands.length ? `<div class="muted small">Could back you instead (relations ${K.patron.switchRelation}+): </div><div class="btns">${cands.map((x) => `<button class="secondary" data-pat="switch" data-k="${x.iso}" ${g.capital >= K.patron.switchCapital ? '' : 'disabled'}>Turn to ${esc(x.name)} (⚡${K.patron.switchCapital})</button>`).join('')}</div>` : ''}
    <div class="section">🚫 Sanctions</div>
    ${row('Countries sanctioning you', `${sanc.length} · ${Math.round(g.sanctionShare * 100)}% of the world economy`)}
    <div class="muted small">${sanc.length ? esc(sanc.sort((a, b) => b.gdp - a.gdp).slice(0, 8).map((x) => x.name).join(', ')) + (sanc.length > 8 ? ' and others. ' : '. ') : ''}Sanctions cost about ${(K.sanctionDrag * g.sanctionShare * 100 * (c.smuggle ? 0.5 : 1)).toFixed(2)} points of growth a year and some food.</div>
    ${row('Smuggling', c.smuggle ? 'Running' : 'Off')}
    <div class="btns">${c.smuggle ? '<button class="secondary" data-smug="0">Wind it down</button>' : `<button class="secondary" data-smug="1" ${g.capital >= K.smuggle.capital && sanc.length ? '' : 'disabled'}>Smuggle round sanctions (⚡${K.smuggle.capital})</button>`}</div>
    <div class="muted small">Front companies, ship-to-ship transfers and stolen cryptocurrency: about ${K.smuggle.income}% of GDP a year, and halves the sanctions' bite. Each month there is a ${Math.round(K.smuggle.risk * 100)}% chance it is exposed, and more countries sanction you.</div>
    <div class="section">☢️ The bomb</div>
    ${row('Nuclear weapons', nukeLabel)}
    ${c.nuke === 1 ? row('Device ready', g.canTest ? 'Now' : `in about ${N.build - (g.month - c.nukeSince)} months`) : ''}
    ${c.nuke ? row('Leverage abroad', `${Math.round(c.leverage)} of 100`) : ''}
    ${g.month < c.freezeUntil ? `<div class="note warn">You promised to freeze testing until ${fmtMonth(dateOf(c.freezeUntil))}. Testing before then breaks the deal.</div>` : ''}
    <div class="btns">
      ${c.nuke ? '' : `<button class="secondary" data-nuke="start" ${g.capital >= N.startCapital ? '' : 'disabled'}>Start a secret programme (⚡${N.startCapital})</button>`}
      ${c.nuke ? `<button class="danger" data-nuke="test" ${g.canTest && g.capital >= N.testCapital ? '' : 'disabled'}>${c.nuke === 1 ? 'Test a nuclear device' : 'Nuclear and missile tests'} (⚡${N.testCapital})</button>` : ''}
      ${c.nuke ? `<button class="secondary" data-nuke="talks" ${c.leverage >= N.talkLeverage && g.capital >= N.talkCapital ? '' : 'disabled'} title="Needs leverage ${N.talkLeverage}+">Talks: a freeze for aid (⚡${N.talkCapital})</button>` : ''}
      ${c.nuke ? `<button class="secondary" data-nuke="disarm" ${g.capital >= N.disarmCapital ? '' : 'disabled'}>Give up the bomb (⚡${N.disarmCapital})</button>` : ''}
    </div>
    <div class="muted small">${c.nuke ? `Tests rally the country (cult +${N.cult}, unrest −${N.rally}) and build leverage, but bring sanctions and anger your patron. Spend leverage at talks: aid and some sanctions lifted for a two-year freeze. Giving up the bomb ends all sanctions, but the army and hardliners may never forgive you.` : `A programme costs ${N.programCost}% of GDP a year and takes about ${Math.round(N.build / 12)} years. Nuclear powers are rarely invaded.`}</div>`;
}
function regimeEndHtml(g) {
  const r = g.ruler;
  const t = g.transition;
  const K = REGIME.end;
  const heir = r?.heir;
  const step = !t ? 0 : t.stage;
  return `
    ${r ? `<div class="section">👑 Succession</div>
    ${row('Your age', `${r.age}`)}
    ${row('Health', `<span class="${r.health < 0.5 ? 'bad' : r.health < 0.8 ? 'warn' : ''}">${g.rulerHealthLabel}</span>`)}
    ${r.generation > 1 ? row('Generation', `${r.generation}${r.generation === 2 ? 'nd' : r.generation === 3 ? 'rd' : 'th'} ruler of your line`) : ''}
    ${row('Heir', heir ? `${esc(heir.name)} · ${heir.type === 'family' ? 'your child' : 'a protégé'}` : '<span class="warn">None</span>')}
    <div class="muted small">When you die, your heir takes over and you play on as them. Die without one and the factions fight over what you leave: you may lose everything. ${heir ? '' : 'The old ruler\u2019s chance of dying grows every year.'}</div>
    <div class="btns">${Object.entries(HEIRS).map(([k, h]) => `<button class="secondary" data-heir="${k}" ${g.capital >= K.heir.capital && heir?.type !== k ? '' : 'disabled'} title="${esc(h.blurb)}">${heir ? 'Instead: ' : 'Name '}${esc(h.label.toLowerCase())} (⚡${K.heir.capital})</button>`).join('')}
      ${heir ? `<button class="secondary" data-end="retire" ${g.capital >= K.heir.capital ? '' : 'disabled'}>Retire and hand over power</button>` : ''}</div>` : ''}
    <div class="section">🕊️ The way out</div>
    <div class="muted small">Lead your country to democracy: first open up, then legalise opposition parties, then hold free elections. Each step angers hardliners, the secret police and the army, who may try a coup. If you get there, the Committee's factions become ordinary parties and you face the voters.</div>
    ${t ? row('Stage', ['', 'Openness', 'Free elections set', 'Democracy'][step]) : ''}
    ${t?.electionAt != null && step === 2 ? row('Free elections', `${fmtMonth(dateOf(t.electionAt))} (${t.electionAt - g.month} months)`) : ''}
    <div class="btns">
      ${!t ? `<button class="primary" data-end="open" ${g.capital >= K.reform.openCapital ? '' : 'disabled'}>1. Open up: free the press and the internet (⚡${K.reform.openCapital})</button>` : ''}
      ${step === 1 ? `<button class="primary" data-end="parties" ${g.capital >= K.reform.partiesCapital && g.month - t.since >= K.reform.gap ? '' : 'disabled'} title="${g.month - t.since < K.reform.gap ? `Possible in ${K.reform.gap - (g.month - t.since)} months` : ''}">2. Legalise opposition parties and call elections (⚡${K.reform.partiesCapital})</button>` : ''}
    </div>
    ${step === 1 && g.month - t.since < K.reform.gap ? `<div class="muted small">Step 2 is possible in ${K.reform.gap - (g.month - t.since)} months.</div>` : ''}`;
}
function bindRegimeEnd(body) {
  const g = game;
  body.querySelectorAll('[data-heir]').forEach((b) => b.addEventListener('click', () => confirmDialog(`Heir: ${HEIRS[b.dataset.heir].label.toLowerCase()}?`, HEIRS[b.dataset.heir].blurb, 'Name them', false, () => g.nameHeir(b.dataset.heir))));
  body.querySelectorAll('[data-end]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.end;
    if (k === 'retire') return confirmDialog('Retire?', `Hand power to ${g.ruler.heir.name} and retire. This ends your game, on your own terms.`, 'Retire', true, () => g.stepDown());
    if (k === 'open') return confirmDialog('Open up?', 'Censors go home, the press may criticise you, foreign websites are unblocked. Unrest rises at first as people speak out; reformers and the free world cheer; hardliners, the secret police and the army are alarmed.', 'Open up', false, () => g.reformOpen());
    if (k === 'parties') return confirmDialog('Legalise opposition parties?', `Free elections in ${REGIME.end.reform.electionIn} months. If you lose, your game ends, but as the one who brought freedom. Hardliners may try a coup before then.`, 'Call elections', true, () => g.reformParties());
  }));
}

function bindRegimeEcon(body) {
  const g = game;
  const done = (msg) => { if (msg) toast(msg); render(); };
  body.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => { const p = PLANS[b.dataset.plan]; confirmDialog(`New plan: ${p.label}?`, `${p.blurb}${g.month - g.ctrl.planSince < 60 ? ' The current plan isn\u2019t finished: switching now wastes half-built projects (growth falls for a year).' : ''}`, 'Adopt the plan', false, () => g.setPlan(b.dataset.plan)); }));
  body.querySelectorAll('[data-mkt]').forEach((b) => b.addEventListener('click', () => done(g.marketAction(b.dataset.mkt))));
  body.querySelectorAll('[data-pat]').forEach((b) => b.addEventListener('click', () => done(b.dataset.pat === 'ask' ? g.askPatron() : g.switchPatron(b.dataset.k))));
  body.querySelectorAll('[data-smug]').forEach((b) => b.addEventListener('click', () => done(g.setSmuggling(b.dataset.smug === '1'))));
  body.querySelectorAll('[data-nuke]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.nuke;
    if (k === 'start') return confirmDialog('A nuclear programme?', `Build the bomb in secret: ${REGIME.econ.nuke.programCost}% of GDP a year for about ${Math.round(REGIME.econ.nuke.build / 12)} years before a device can be tested.`, 'Begin', true, () => g.startNukes());
    if (k === 'test') return confirmDialog('Test?', 'A test rallies the country and builds leverage abroad. Free countries will add sanctions, and your patron will be angry.', 'Test', true, () => g.weaponsTest());
    if (k === 'talks') return confirmDialog('Nuclear talks?', 'Trade your leverage for aid, food and some sanctions relief, and promise to freeze testing for two years. The generals won\u2019t like it.', 'Go to the summit', false, () => g.nuclearTalks());
    if (k === 'disarm') return confirmDialog('Give up the bomb?', 'All sanctions end and the world warms to you. The army and the hardliners will be furious: a coup or a purge becomes much likelier. And without the bomb, you can be invaded.', 'Disarm', true, () => g.disarm());
  }));
  body.querySelectorAll('[data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
}

// ---------- Control (dictatorships): secret police, censorship, the cult, camps and purges ----------
// ---------- People: minorities, immigrants and integration ----------
const PEOPLE_COLORS = ['#8ecae6', '#ffb703', '#e5989b', '#7bd88f', '#c77dff', '#ff8f3d', '#4cc9f0', '#f4a261', '#90be6d'];
const PEOPLE_LAW_KEYS = ['immigration', 'skilledVisas', 'refugees', 'migrantBenefits', 'integration', 'citizenship', 'integrationModel', 'borderEnforcement', 'workplaceChecks', 'deportations'];
function renderPeople() {
  const g = game;
  const p = g.peoples;
  const e = g.economy;
  const body = $('dash-body');
  body.dataset.tab = 'people';
  if (!p) { body.innerHTML = '<div class="title">People</div>'; return; }
  const meter = (v, cls = '') => `<div class="progress ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div>`;
  const groups = p.groups.filter((x) => x.share > 0.0005);
  const minority = groups.reduce((a, x) => a + x.share, 0);
  const comp = [{ name: p.majority.name, share: Math.max(0, 1 - minority), color: '#3a506b' }, ...groups.map((x, i) => ({ name: x.name, share: x.share, color: PEOPLE_COLORS[i % PEOPLE_COLORS.length] }))];
  const dT = p.tension - p.tension0;
  const cap = g.absorbCapacity();
  const over = p.rate > cap * 1.05;
  const lvl = (k) => esc(formatPolicy(k, e.policy[k]));
  const statusBtns = (x) => `<div class="btns status-btns">${STATUSES.map((st) => {
    const chk = g.statusCheck(x.id, st);
    if (st === 'persecuted' && !g.regime && x.status !== st) return '';
    const cur = st === x.status;
    return `<button class="${cur ? 'primary' : STATUSES.indexOf(st) >= 3 ? 'danger' : 'secondary'}" data-status="${st}" data-gid="${x.id}" ${cur || !chk.ok ? 'disabled' : ''} title="${esc(cur ? STATUS_BLURB[st] : chk.ok ? `${STATUS_BLURB[st]} (⚡${chk.cost})` : chk.why || STATUS_BLURB[st])}">${esc(STATUS_LABEL[st])}${cur || !chk.cost ? '' : ` ⚡${chk.cost}`}</button>`;
  }).join('')}</div>`;
  const card = (x, i) => {
    const color = PEOPLE_COLORS[i % PEOPLE_COLORS.length];
    const dI = x.integ - x.integ0;
    const dG = x.griev - x.griev0;
    const arrow = (d, goodUp) => (Math.abs(d) < 1 ? '' : ` <span class="${(d > 0) === goodUp ? 'good' : 'bad'}">${d > 0 ? '▲' : '▼'}${Math.abs(Math.round(d))}</span>`);
    const home = x.home && g.diplomacy.nations[x.home] ? g.diplomacy.nations[x.home].name : null;
    return `<div class="bloc"><div class="bloc-head"><i class="dot" style="background:${color}"></i> <b>${esc(x.name)}</b> <span class="muted small">${pct(x.share * 100, x.share < 0.01 ? 1 : 0)} · ${esc(KIND_LABEL[x.kind] || '')}${x.dir ? ` · mostly ${esc(DIR_WORDS[x.dir] || '')}` : ''}${home ? ` · kin in ${esc(home)}` : ''}${x.occ ? ' · <span class="warn">under occupation</span>' : x.annexed ? ' · in land you took' : ''}</span></div>
      ${row(x.kind === 'imm' ? 'Integration' : 'Belonging', `${Math.round(x.integ)} of 100${arrow(dI, true)}`)}
      ${meter(x.integ, x.integ < 35 ? 'bad' : '')}
      ${row('Grievance', `<span class="${x.griev >= 50 ? 'bad' : ''}">${Math.round(x.griev)} of 100</span>${arrow(dG, false)}`)}
      ${meter(x.griev, x.griev >= 50 ? 'bad' : '')}
      ${row('In middle or higher incomes', pct(x.skill * 100, 0))}
      ${row('Out of work (est.)', pct(x.gu ?? e.unemployment, 1))}
      ${x.occ ? '<div class="muted small">Ruled under your occupation policy (Military tab). Once the land is made part of the country they are treated like any other minority.</div>' : `<div class="muted small">Treated as: <b>${esc(STATUS_LABEL[x.status])}</b>${x.status !== x.status0 ? ` (was ${esc(STATUS_LABEL[x.status0].toLowerCase())} ${x.annexed ? 'when the land became yours' : `in ${START_YEAR}`})` : ''}</div>
      ${statusBtns(x)}`}</div>`;
  };
  body.innerHTML = `
    <div class="title">People</div>
    <div class="status">${esc(p.majority.name)} and ${groups.length} other group${groups.length === 1 ? '' : 's'}</div>
    <div class="comp-bar">${comp.map((c) => `<i style="width:${(c.share * 100).toFixed(2)}%;background:${c.color}" title="${esc(c.name)}: ${pct(c.share * 100, 1)}"></i>`).join('')}</div>
    <div class="muted small">${esc(p.majority.name)}: ${pct(Math.max(0, 1 - minority) * 100, 0)} · immigrants and their children: ${pct(g.immigrantShare * 100, 1)}</div>

    <div class="section">Social tension</div>
    ${row('Tension', `<span class="${p.tension >= 50 ? 'bad' : ''}">${Math.round(p.tension)} of 100</span> <span class="muted small">(${START_YEAR}: ${Math.round(p.tension0)})</span>`)}
    ${meter(p.tension, p.tension >= 50 ? 'bad' : '')}
    <div class="muted small">Rises with newcomers who haven't settled in and are poor and out of work, with angry minorities, with crime, and when arrivals come faster than people are used to. ${dT > 3 ? `Nationalist parties are drawing about ${Math.round((g.tensionVote('national') - 1) * 100)}% more votes than they would.` : ''}</div>
    ${row('Unsettled, low-income people', `${p.unint.toFixed(1)} per 100 <span class="muted small">(${START_YEAR}: ${p.unint0.toFixed(1)})</span>`)}
    ${row('Crime from failed integration', `<span class="${(e.peopleFx?.crime || 0) > 0.02 ? 'bad' : (e.peopleFx?.crime || 0) < -0.02 ? 'good' : ''}">${(e.peopleFx?.crime || 0) >= 0 ? '+' : ''}${Math.round((e.peopleFx?.crime || 0) * 100)}%</span>`)}

    <div class="section">Arrivals</div>
    ${row('New arrivals a year', `<span class="${over ? 'bad' : ''}">${pct(p.rate * 100, 2)}</span> of the population`)}
    ${row('What the country can absorb', `about ${pct(cap * 100, 2)} a year`)}
    <div class="muted small">${over ? 'Arrivals are outpacing integration: newcomers settle in more slowly, and the backlog will show up as crime and tension in a few years.' : 'Newcomers are arriving at a pace the country can absorb.'} Skilled arrivals earn more, find work and settle in fast; low-income arrivals and refugees take longer. Integration programs raise what the country can absorb; a recession lowers it.</div>
    ${PEOPLE_LAW_KEYS.map((k) => row(esc(POLICY[k].label), lvl(k))).join('')}
    <div class="btns"><button class="secondary" data-go-policy>Change these laws (Policy → Immigration &amp; integration)</button></div>

    ${migrationHtml(g)}
    ${kinHtml(g)}

    <div class="section">Groups</div>
    <div class="muted small">How you treat a group is your choice. Protecting it costs money and angers nationalists; discriminating against it pleases them, but the group's grievance grows, it integrates more slowly, some of it emigrates, and other countries notice. ${g.regime ? 'A dictatorship can also persecute it.' : ''}</div>
    ${groups.map(card).join('')}`;
  body.querySelector('[data-go-policy]')?.addEventListener('click', () => { policyGroup = 'people'; tab = 'policy'; render(); });
  body.querySelector('[data-amnesty]')?.addEventListener('click', () => {
    const chk = g.amnestyCheck();
    confirmDialog('Declare an amnesty?', `Everyone living here without papers (about ${pct(g.undocShare * 100, 2)} of the population) can work legally, pay taxes and settle in. Crime and tension from people without papers fall as they integrate, but word spreads and more will come for years, and nationalists will be furious. Costs ⚡${chk.cost}.`, 'Declare it', false, () => g.declareAmnesty());
  });
  body.querySelectorAll('[data-deal]').forEach((b) => b.addEventListener('click', () => {
    const o = g.dealOptions().find((x) => x.iso === b.dataset.deal);
    if (!o) return;
    confirmDialog(`Border deal with ${o.name}?`, `${o.name} holds the border for ${POP.illegal.deal.months / 12} years: about ${Math.round(POP.illegal.deal.cut * 100)}% fewer people cross from or through it. You pay about ${(o.cost / e.gdp * 100).toFixed(3)}% of GDP a year, and rights groups will say you are paying others to do the dirty work. Costs ⚡${POP.illegal.deal.capital}.`, 'Sign it', false, () => g.borderDeal(o.iso));
  }));
  body.querySelectorAll('.bloc [data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
  body.querySelectorAll('[data-kin]').forEach((b) => b.addEventListener('click', () => {
    const a = g.kinAbroad(+b.dataset.kin);
    const A = KIN_ACTIONS[b.dataset.k];
    const n = g.diplomacy.nations[a.iso];
    const war = b.dataset.k === 'claim' ? ` A war to take it would get about ${g.warVoteEstimate?.(a.iso, 'territory') ?? '?'} votes today, more once you claim it.` : '';
    confirmDialog(`${A.label}: the ${a.name} in ${n.name}?`, `${A.blurb}${war} Costs ⚡${A.capital}.`, A.label, b.dataset.k === 'claim' || b.dataset.k === 'passports', () => g.kinAction(+b.dataset.kin, b.dataset.k));
  }));
  body.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => {
    const A = CLAIM_ANSWERS[b.dataset.k];
    const n = g.diplomacy.nations[b.dataset.claim];
    confirmDialog(`${A.label} with ${n.name}?`, `${A.blurb} Costs ⚡${A.capital}.`, A.label, false, () => g.answerClaim(b.dataset.claim, b.dataset.k));
  }));
  body.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
    const x = g.peopleGroup(+b.dataset.gid);
    const st = b.dataset.status;
    const chk = g.statusCheck(x.id, st);
    confirmDialog(`${x.name}: ${STATUS_LABEL[st].toLowerCase()}?`, `${STATUS_BLURB[st]} Costs ⚡${chk.cost}.`, st === 'protected' ? 'Protect them' : STATUSES.indexOf(st) > STATUSES.indexOf(x.status) ? 'Do it' : 'Restore their rights', STATUSES.indexOf(st) >= 3, () => g.setGroupStatus(x.id, st));
  }));
}
/** Your people abroad, and other countries' claims on your land (kin.js). */
function kinHtml(g) {
  const k = g.kin;
  if (!k) return '';
  const d = g.diplomacy;
  const abroad = k.abroad.map((a, i) => ({ a, i, n: d.nations[a.iso] })).filter((x) => x.n && !x.n.removed && x.a.share >= 0.001);
  const claims = k.claims.filter((c) => c.declared && !c.treaty && d.nations[c.iso]);
  const brewing = k.claims.filter((c) => !c.declared && !c.treaty && c.heat >= 40 && d.nations[c.iso]);
  if (!abroad.length && !claims.length && !brewing.length) return '';
  const bad = (st) => st === 'discriminated' || st === 'persecuted';
  return `<div class="section">Your people abroad</div>
    ${abroad.length ? `<div class="muted small">Minorities in other countries whose homeland is yours. Nationalists expect you to stand up for them; their hosts resent it. Claiming the land they live on makes a war for it easier to win at home and less outrageous abroad.</div>
    ${abroad.map(({ a, i, n }) => `<div class="bloc"><div class="bloc-head"><b>${esc(a.name)}</b> <span class="muted small">in <a class="link" data-iso="${n.iso}">${esc(n.name)}</a> · ${pct(a.share * 100, a.share < 0.01 ? 1 : 0)} of its people · about ${num(a.share * n.stats.population)}${a.dir ? ` · ${esc(DIR_WORDS[a.dir] || '')}` : ''}</span></div>
      <div class="small">Treated as: <b class="${bad(a.status) ? 'bad' : a.status === 'tolerated' ? 'warn' : 'good'}">${esc(KIN_STATUS_LABEL[a.status])}</b> · Grievance <span class="${a.griev >= 55 ? 'bad' : ''}">${Math.round(a.griev)}</span>${a.passports ? ' · hold your passports' : ''}${g.month < a.fundedUntil ? ' · you fund them' : ''}${a.claim ? ' · <b class="warn">you claim their land</b>' : ''}</div>
      <div class="btns">${Object.entries(KIN_ACTIONS).filter(([key]) => (key === 'renounce') === !!a.claim || (key !== 'claim' && key !== 'renounce')).map(([key, A]) => { const c = g.kinCheck(i, key); return `<button class="${key === 'claim' || key === 'passports' ? 'danger' : 'secondary'}" data-kin="${i}" data-k="${key}" ${c.ok ? '' : 'disabled'} title="${esc(c.ok ? A.blurb : c.why || A.blurb)}">${esc(A.label)} ⚡${A.capital}</button>`; }).join('')}</div></div>`).join('')}` : '<div class="muted small">No sizeable minorities of your people live in other countries.</div>'}
    ${claims.length || brewing.length ? `<div class="section">Claims on your land</div>
    <div class="muted small">Neighbours whose kin live in your country can claim the land they live on: faster the worse you treat them and the worse relations are. A country with a claim is readier to go to war for exactly that land. Treat the minority as equals (Groups, below) and a claim fades; with decent relations you can sign a border treaty.</div>
    ${claims.map((c) => { const n = d.nations[c.iso]; const x = g.peopleGroup(c.group); const r = g.claimRegion(c.iso); return `<div class="bloc"><div class="bloc-head"><b class="bad">${esc(n.name)}</b> <span class="muted small">claims ${esc(r.name)}, home to the ${esc(x?.name ?? '')}</span></div>
      <div class="small">Strength of the claim: ${Math.round(c.heat)} of 100 · Relations ${Math.round(n.relation)} · ${esc(x?.name ?? '')}: ${esc(STATUS_LABEL[x?.status] ?? '')}, grievance ${Math.round(x?.griev ?? 0)}</div>
      <div class="btns">${Object.entries(CLAIM_ANSWERS).map(([key, A]) => { const ch = g.claimAnswerCheck(c.iso, key); return `<button class="secondary" data-claim="${c.iso}" data-k="${key}" ${ch.ok ? '' : 'disabled'} title="${esc(ch.ok ? A.blurb : ch.why || A.blurb)}">${esc(A.label)} ⚡${A.capital}</button>`; }).join('')}</div></div>`; }).join('')}
    ${brewing.map((c) => { const n = d.nations[c.iso]; const x = g.peopleGroup(c.group); return `<div class="row small"><span>${esc(n.name)} <span class="muted">may claim the land of the ${esc(x?.name ?? '')}</span></span><span class="warn">${Math.round(c.heat)} of ${POP.kin.declare}</span></div>`; }).join('')}` : ''}`;
}
/** Where people come from, people without papers, refugee crises and emigration (migration.js). */
function migrationHtml(g) {
  const p = g.peoples;
  if (!p.undoc) return '';
  const e = g.economy;
  const nat = (iso) => g.diplomacy.nations[iso]?.name ?? iso;
  const u = g.undocShare;
  const du = u - (p.undoc0 || 0);
  const top = p.undoc.filter((x) => x.share > 0.00005).slice(0, 5);
  const maxU = Math.max(1e-9, ...top.map((x) => x.share));
  const am = g.amnestyCheck();
  const deals = g.dealOptions().slice(0, 3);
  const live = p.crises.filter((c) => !c.over);
  const past = p.crises.filter((c) => c.over).slice(-3).reverse();
  const dr = p.drain;
  const drainUp = dr.rate - dr.rate0;
  const crisisRow = (c) => {
    const fl = g.crisisFlow(c);
    const ch = c.choice || c.fallback;
    return `<div class="bloc"><div class="bloc-head"><b>🧳 ${esc(c.name)}</b> <span class="muted small">${esc(CRISIS_WHY[c.why])} · since ${esc(g.monthLabel(c.start))}</span></div>
      ${row('Your response', `${esc(CRISIS_CHOICE[ch])}${c.choice ? '' : ' <span class="muted small">(your refugee law, until you decide)</span>'}${ch === 'pay' && c.third ? ` (${esc(nat(c.third))})` : ''}${c.vetted ? ' · vetting everyone' : ''}`)}
      ${c.over ? '' : row('Arriving now', `${pct(fl.legal * 100, 2)} of the population a year${fl.leak > 0 ? ` · ${pct(fl.leak * 100, 2)} coming without papers` : ''}`)}
      ${row('Taken in so far', pct(c.taken * 100, 2))}</div>`;
  };
  return `<div class="section">Where newcomers come from</div>
    <div class="muted small">Legal arrivals, roughly: ${p.sources.map((x) => `${esc(x.name)} ${pct(x.share * 100, 0)}`).join(' · ')}. Neighbours, poorer countries, places with family already here, and places in turmoil send the most.</div>

    <div class="section">Without papers</div>
    ${row('Undocumented people', `<span class="${du > 0.002 ? 'bad' : du < -0.002 ? 'good' : ''}">${pct(u * 100, 2)}</span> of the population <span class="muted small">(${START_YEAR}: ${pct((p.undoc0 || 0) * 100, 2)})</span>`)}
    ${row('Arriving illegally', `about ${pct((p.illegalRate || 0) * 100, 2)} a year`)}
    ${row('Leaving, deported or getting papers', `about ${pct(g.undocLeaveRate() * 100, 0)} of them a year`)}
    ${top.map((x) => `<div class="row small"><span style="width:38%">${esc(x.name)}</span><span style="flex:1">${`<div class="progress"><i style="width:${(x.share / maxU) * 100}%"></i></div>`}</span><span style="margin-left:8px">${pct(x.share * 100, 2)}</span></div>`).join('')}
    <div class="muted small">They come across land borders from poorer neighbours (and through them), less by sea; more when war, famine or repression push them out, and when legal routes close. They work off the books, pay no tax, get no help and can't settle in, so they weigh heavily on crime and on native anxiety. Border enforcement, workplace checks and deportations cut their numbers; checks and raids also cost farms and building sites workers.</div>
    <div class="btns"><button class="secondary" data-amnesty ${am.ok ? '' : `disabled title="${esc(am.why)}"`}>📄 Declare an amnesty (⚡${am.cost})</button></div>
    ${deals.length ? `<div class="muted small" style="margin-top:6px">Pay a neighbour to hold the border:</div>${deals.map((o) => { const c = g.dealCheck(o.iso); return `<div class="row small"><span style="flex:1">${esc(o.name)}: ${pct(o.flow * 100, 3)} a year cross from or through it${o.active ? ' · <span class="good">deal in force</span>' : ''}</span><button class="secondary" data-deal="${o.iso}" ${c.ok ? '' : `disabled title="${esc(c.why)}"`}>🤝 Deal (${(o.cost / e.gdp * 100).toFixed(3)}% of GDP a year)</button></div>`; }).join('')}` : ''}

    <div class="section">Refugee crises</div>
    ${live.length ? live.map(crisisRow).join('') : '<div class="muted small">No refugee crisis near you right now. Wars, famines, coups and crackdowns in nearby countries send people your way; you decide how many to take.</div>'}
    ${past.length ? `<div class="muted small">Earlier: ${past.map((c) => `${esc(c.name)} (${esc(CRISIS_WHY[c.why])}, ${esc(g.monthLabel(c.start))}): took in ${pct(c.taken * 100, 2)}`).join(' · ')}</div>` : ''}

    <div class="section">Emigration</div>
    ${row('Skilled people leaving', `<span class="${drainUp > 0.0005 ? 'bad' : ''}">${pct(dr.rate * 100, 2)}</span> of them a year <span class="muted small">(${START_YEAR}: ${pct(dr.rate0 * 100, 2)})</span>`)}
    ${row('People living abroad', pct(dr.abroad * 100, 1))}
    ${Math.abs(dr.remit) > 0.0002 ? row(`Money sent home (change since ${START_YEAR})`, `${dr.remit >= 0 ? '+' : ''}${(dr.remit * 100).toFixed(2)}% of GDP`) : ''}
    <div class="muted small">Doctors, engineers and the young leave poor, repressive or war-torn countries, and when minorities are persecuted or jobs dry up. Every one lost costs productivity; those abroad send money home, which softens the blow.</div>`;
}
const DIR_WORDS = { N: 'in the north', NE: 'in the north-east', E: 'in the east', SE: 'in the south-east', S: 'in the south', SW: 'in the south-west', W: 'in the west', NW: 'in the north-west' };

function renderControl() {
  const g = game;
  const c = g.ctrl;
  const e = g.economy;
  const body = $('dash-body');
  body.dataset.tab = 'control';
  const est = g.moodEstimate;
  const meter = (v, cls = '') => `<div class="progress ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div>`;
  const P = REGIME.purge2;
  const levelBtns = (kind, names, blurbs) => `<div class="btns">${names.map((n, i) => `<button class="${i === c[kind] ? 'primary' : 'secondary'}" data-ctl="${kind}" data-k="${i}" ${i === c[kind] || g.capital < REGIME[kind].capital ? 'disabled' : ''} title="${esc(blurbs[i])}">${esc(n)}</button>`).join('')}</div>
    <div class="muted small">${esc(blurbs[c[kind]])} Changing it costs ⚡${REGIME[kind].capital}.</div>`;
  const factions = PARTIES.filter((p) => g.seats[p.id] > 0).sort((a, b) => g.factionLoyalty(a.id) - g.factionLoyalty(b.id));
  const rivals = (g.home?.rivals || []).filter((r) => r.status === 'active');
  const purgeBtn = (fid, scope, label) => {
    const chk = g.purgeCheck(fid, scope);
    return `<button class="${scope === 'faction' ? 'danger' : 'secondary'}" data-purge="${fid}" data-scope="${scope}" ${chk.ok ? '' : 'disabled'} title="${esc(chk.ok ? `${chk.by === 'army' ? 'The army' : 'The secret police'} carries it out${chk.obeys ? '' : ', and may not obey'}` : chk.why)}">${label} (⚡${P[scope].capital})</button>`;
  };
  body.innerHTML = `
    <div class="title">Control</div>
    <div class="status">${esc(g.regimeTitle)} · ${esc(g.regimeType.label)}</div>
    <div class="section">The state of the country</div>
    ${row('Public mood (your officials\u2019 estimate)', `${Math.round(est.lo)}–${Math.round(est.hi)}%`)}
    <div class="muted small">${c.police >= 2 ? 'Your informants keep the reports fairly honest.' : 'Officials tell you what you want to hear.'} ${c.censor >= 3 ? 'With the country sealed off, even you hear less of the truth.' : ''}</div>
    ${row('Unrest', `<span class="${g.unrest >= REGIME.unrest.warn ? 'bad' : ''}">${Math.round(g.unrest)} of 100</span>`)}
    ${meter(g.unrest, g.unrest >= REGIME.unrest.warn ? 'bad' : '')}
    <div class="muted small">Builds while the public mood is below about ${REGIME.unrest.below}%. Your tools slow it to ${Math.round(g.controlDamp * 100)}% of its pace. At 100 the country rises.</div>
    ${row('Fear', `${Math.round(g.fear * 100)}%`)}
    ${row('Fear in the Committee', `${Math.round(c.terror * 100)}%`)}
    <div class="muted small">A frightened Committee plots less and is slower to vote against you. It fades a little every month.</div>
    ${row(e.regimeCost >= 0 ? 'Net cost of control, minus aid' : 'Net income: aid and smuggling, minus control', `${money(Math.abs(e.regimeCost))}/yr (${pct((Math.abs(e.regimeCost) / e.gdp) * 100, 2)} of GDP)`)}
    ${regimeEconHtml(g)}

    <div class="section">🕵️ Secret police</div>
    ${levelBtns('police', POLICE_LEVELS, POLICE_BLURBS)}
    <div class="muted small">Each level: more fear, slower unrest, a ${Math.round(REGIME.police.detect * 100)}% chance of finding plots early, fewer army plots, and more honest reports. It costs ${REGIME.police.cost[c.police]}% of GDP a year. From "Large" up, its officers take seats on the Committee: the security faction holds ${g.seats.security ?? 0} now.</div>

    <div class="section">📵 Censorship</div>
    ${levelBtns('censor', CENSOR_LEVELS, CENSOR_BLURBS)}
    <div class="muted small">Each level: more fear and slower unrest, but about ${(REGIME.censor.growth * 100).toFixed(2)} points less growth a year. Now costing about ${(e.regimeDrag * 100).toFixed(2)} points.</div>

    <div class="section">🖼️ Cult of personality</div>
    ${row('Cult', `${Math.round(c.cult)} of 100`)}
    ${meter(c.cult)}
    <div class="muted small">Adds about +${(c.cult * REGIME.cult.mood).toFixed(1)} to approval, slows unrest and makes the Committee slower to turn on you. It fades by ${REGIME.cult.decay} a month, and crushing an uprising costs ${REGIME.cult.crisis}. Reformers and technocrats find it embarrassing.</div>
    <div class="btns"><button class="secondary" data-ctl="cult" ${g.capital >= REGIME.cult.capital && c.cult < 100 ? '' : 'disabled'}>Portraits, statues and parades (⚡${REGIME.cult.capital})</button></div>

    <div class="section">⛓️ Camps</div>
    ${row('Political prisoners', Math.round(c.prisoners).toLocaleString('en'))}
    <div class="muted small">Each prisoner costs about half a person's yearly output to hold. Big camps risk exposure abroad.</div>
    <div class="btns"><button class="danger" data-ctl="arrest" ${g.capital >= REGIME.camps.capital ? '' : 'disabled'}>Mass arrests (⚡${REGIME.camps.capital})</button>
      <button class="secondary" data-ctl="amnesty" ${g.capital >= REGIME.camps.capital && c.prisoners >= 10 ? '' : 'disabled'}>Amnesty (⚡${REGIME.camps.capital})</button></div>
    <div class="muted small">Arrests: about ${compact(e.population * REGIME.camps.arrest)} people taken, unrest −${REGIME.camps.unrestCut}, more fear; free countries condemn you. Amnesty frees half: people and reformers are grateful, hardliners and the secret police are not.</div>

    <div class="section">🩸 Purges</div>
    <div class="muted small">Your loyalists take the seats of those purged. Purging cows the rest of the Committee, but wiping out a whole faction alarms everyone. ${c.purged ? `${c.purged} purged so far.` : ''}</div>
    ${factions.map((f) => { const l = g.factionLoyalty(f.id); return `<div class="bloc"><div class="bloc-head"><i class="dot" style="background:${f.color}"></i> <b>${esc(f.name)}</b>${f.id === g.leaderParty ? ' <span class="badge">Yours</span>' : ''} <span class="muted small">${g.seats[f.id]} seats · loyalty <span class="${l < -0.15 ? 'bad' : l > 0.2 ? 'good' : ''}">${l >= 0 ? '+' : ''}${Math.round(l * 100)}</span></span></div>
      <div class="btns">${purgeBtn(f.id, 'member', 'Its most hostile member')}${f.id === g.leaderParty ? '' : purgeBtn(f.id, 'leaders', 'Its leaders') + purgeBtn(f.id, 'faction', 'The whole faction')}</div></div>`; }).join('')}

    <div class="section">⚖️ Show trials</div>
    ${rivals.length ? rivals.map((r) => `<div class="bloc"><div class="bloc-head"><b>${esc(r.name)}</b> <span class="muted small">${esc(g.rivalRole(r.role).label)} · ${esc(PARTY[r.party]?.name || '')} · clout ${Math.round(r.clout)}</span></div>
      <div class="btns"><button class="secondary" data-trial="${r.id}" ${g.capital >= REGIME.trial.capital ? '' : 'disabled'}>Put on trial (⚡${REGIME.trial.capital})</button> <span class="muted small">${Math.round(g.trialChance * 100)}% chance they confess</span></div></div>`).join('') : '<div class="muted small">No rivals right now.</div>'}
    <div class="muted small">A confession removes them and feeds the cult. If they refuse, they become a hero.</div>
    ${regimeWorldHtml(g)}
    ${regimeEndHtml(g)}`;
  bindRegimeEcon(body);
  bindRegimeEnd(body);
  body.querySelectorAll('[data-ctl]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.ctl;
    if (k === 'police' || k === 'censor') return confirmDialog(`${k === 'police' ? 'Secret police' : 'Censorship'}: ${(k === 'police' ? POLICE_LEVELS : CENSOR_LEVELS)[+b.dataset.k]}?`, (k === 'police' ? POLICE_BLURBS : CENSOR_BLURBS)[+b.dataset.k], 'Do it', false, () => g.setControl(k, +b.dataset.k));
    if (k === 'cult') { const msg = g.buildCult(); if (msg) toast(msg); return render(); }
    if (k === 'arrest') return confirmDialog('Mass arrests?', `Night raids will take about ${compact(e.population * REGIME.camps.arrest)} people to the camps. Unrest falls at once; free countries will condemn you.`, 'Order the raids', true, () => g.massArrests());
    if (k === 'amnesty') return confirmDialog('An amnesty?', `Free about ${compact(c.prisoners * REGIME.camps.amnesty)} political prisoners. The public and reformers will welcome it; hardliners and the secret police will not.`, 'Free them', false, () => g.amnesty());
  }));
  body.querySelectorAll('[data-purge]').forEach((b) => b.addEventListener('click', () => {
    const f = PARTY[b.dataset.purge];
    const scope = b.dataset.scope;
    const chk = g.purgeCheck(f.id, scope);
    const what = { member: `its most hostile member`, leaders: `its ${P.leaders.n} most hostile members`, faction: 'two thirds of its members' }[scope];
    confirmDialog(`Purge ${f.name.toLowerCase()}?`, `Arrest ${what} and give their seats to your loyalists. ${chk.obeys ? '' : `Warning: ${chk.by === 'army' ? 'the army' : 'the secret police'} is disloyal and may refuse, and the faction would find out. `}${f.id === 'army' && scope !== 'member' ? 'Your generals will be worse at war. ' : ''}${f.id === 'tech' ? 'The economy will lose skilled planners. ' : ''}`, 'Purge them', true, () => g.purge(f.id, scope));
  }));
  body.querySelectorAll('[data-trial]').forEach((b) => b.addEventListener('click', () => { const msg = g.showTrial(+b.dataset.trial); if (msg) toast(msg); render(); }));
}

/** A 1990 game: what history has done, and what it may do next. */
function historyHtml(g) {
  const h = historyOutlook(g);
  if (!h || (!h.past.length && !h.coming.length)) return '';
  return `<div class="section">History in the making</div>
    ${h.coming.map((x) => row(`${esc(x.title)}${x.mine ? ' <span class="tag">involves you</span>' : ''}`, `<span class="${x.held ? 'bad' : x.when === 'any time now' ? 'warn' : 'muted'}">${x.when}</span>`)).join('')}
    ${h.past.map((x) => row(`<span class="muted">${esc(x.title)}</span>`, `<span class="muted">${x.year}</span>`)).join('')}
    <div class="muted small">Likely, not certain: each usually comes around its real date, but may come early, late or not at all. When your country is involved, you decide.</div>`;
}

function renderWorld() {
  $('dash-body').dataset.tab = 'world';
  const g = game;
  const d = g.diplomacy;
  const e = g.economy;
  const p = e.policy;
  const all = Object.values(d.nations);
  const partners = d.partners(p, 12);
  const friends = [...all].sort((a, b) => b.relation - a.relation).slice(0, 6);
  const rivals = [...all].sort((a, b) => a.relation - b.relation).slice(0, 6);
  const special = all.filter((n) => n.sanctioned || n.sanctionsUs || n.tariff || n.theirTariff);
  const deals = all.filter((n) => n.deal);
  const mapOn = hooks.getMapMode?.() === 'relations';
  const summitWait = 12 - (g.month - d.summitAt);
  const rev = d.tariffRevenue(e);
  $('dash-body').innerHTML = `
    <div class="title">The world</div>
    <div class="status">${WORLD_MODES[d.mode].label} world · ${all.length} countries</div>
    <div class="btns"><button class="${mapOn ? 'primary' : 'secondary'}" data-act="map">🗺 ${mapOn ? 'Hide' : 'Show'} relations map</button>
      <button class="secondary" data-act="summit" ${g.capital >= DIPLO_COSTS.summit && summitWait <= 0 ? '' : 'disabled'} title="Invite neighbours and partners. Once a year.">🏛 Host a summit (⚡${DIPLO_COSTS.summit})</button></div>
    <div class="muted small">${summitWait > 0 ? `Next summit possible in ${summitWait} months. ` : ''}Tap a country on the globe, or in a list below, to see your relations and act.</div>
    ${historyHtml(g)}
    <div class="section">Standing</div>
    ${row('Standing in the world', relSpan(d.standing))}
    ${row(`Trade, compared with ${START_YEAR}`, pct(d.tradeVolume(p) * 100, 0))}
    ${row('Tariffs on imports', `${d.customsUnion ? `${d.customsUnion.short} common tariff: ` : ''}${p.tariffs ?? 0}%`)}
    ${row('Tariff income', `${money(rev)}/yr (${pct((rev / e.gdp) * 100, 2)} of GDP)`)}
    ${row('Share of imports paying tariffs', pct(d.tariffBase(p) * 100, 0))}
    <div class="muted small">Trade deals and blocs remove tariffs between members. More trade lifts output a little; tariffs protect factories and farms but make imports dearer.</div>
    ${worldEconHtml(g, partners)}
    <div class="section">Your blocs and alliances</div>
    ${blocsHtml(g)}
    <div class="section">Join a bloc</div>
    ${joinHtml(g)}
    <div class="section">Main trading partners</div>
    ${nationRows(partners, d)}
    <div class="section">Closest friends</div>
    ${nationRows(friends, d, false)}
    <div class="section">Biggest rivals</div>
    ${nationRows(rivals, d, false)}
    ${special.length ? `<div class="section">Sanctions and tariffs</div>${nationRows(special, d, false)}` : ''}
    <div class="section">Friendship treaties (${all.filter((n) => n.treaty).length})</div>
    <div class="muted small">${all.some((n) => n.treaty) ? all.filter((n) => n.treaty).map((n) => esc(n.name)).join(', ') : 'None yet. Once relations are good (35+), propose one from a country\'s panel: it keeps relations much warmer for as long as it holds.'}</div>
    <div class="section">Trade deals (${deals.length})</div>
    <div class="muted small">${deals.length ? deals.map((n) => esc(n.name)).join(', ') : 'None outside your blocs.'}</div>
    <div class="section">History</div>
    <div class="muted small">Standing in the world</div>
    ${lineChart(g.history, [{ key: 'standing', label: 'Standing', color: '#7bd88f' }], { unit: '' })}
    <div class="muted small">Trade (${START_YEAR} = 100)</div>
    ${lineChart(g.history, [{ key: 'trade', label: 'Trade', color: '#8ecae6' }], { unit: '' })}`;
  const body = $('dash-body');
  body.querySelector('[data-act="map"]').addEventListener('click', toggleRelationsMap);
  body.querySelector('[data-act="summit"]').addEventListener('click', () => { const msg = g.hostSummit(); if (msg) toast(msg); render(); });
  body.querySelectorAll('[data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
  bindBlocs(body);
}

// ---- Blocs and alliances ----
const benefitChips = (k) => describeBenefits(k).map((x) => `<span class="tag">${esc(x)}</span>`).join('');
const nameLinks = (list) => list.map((n) => `<a class="link" data-iso="${n.iso}">${esc(n.name)}</a>`).join(', ');

function blocsHtml(g) {
  const d = g.diplomacy;
  const e = g.economy;
  const net = d.blocBudget(e);
  const rows = d.blocs.map((b) => {
    const exit = d.exits.find((x) => x.id === b.id);
    const members = b.members.filter((m) => d.nations[m]).map((m) => d.nations[m]);
    const head = `<div class="bloc-head"><b>${esc(b.name)}</b>${b.custom ? ' <span class="badge">Yours</span>' : ''} <span class="muted small">${b.members.length} member${b.members.length === 1 ? '' : 's'}</span></div>
      <div>${benefitChips(b.benefits)}</div>`;
    let body = '';
    if (b.custom) {
      body = `<div class="muted small">${members.length ? `Members: ${nameLinks(members)}` : 'No other members yet: invite some.'}</div>
        <div class="btns"><button class="primary" data-bloc="invite" data-id="${b.id}">Invite countries</button>
        <button class="secondary" data-bloc="reform" data-id="${b.id}" ${g.capital >= DIPLO_COSTS.reform ? '' : 'disabled'}>Change terms (⚡${DIPLO_COSTS.reform})</button>
        <button class="danger" data-bloc="dissolve" data-id="${b.id}">Dissolve</button></div>`;
    } else if (exit) {
      body = `<div class="note bad">Leaving in ${exit.at - g.month} months.</div>`;
    } else {
      body = `<div class="muted small">${esc(b.blurb)}</div>
        <div class="btns"><button class="secondary" data-bloc="leave" data-id="${b.id}" ${g.capital >= DIPLO_COSTS.leave ? '' : 'disabled'}>Leave ${esc(the(b))} (⚡${DIPLO_COSTS.leave})</button></div>`;
    }
    return `<div class="bloc">${head}${body}</div>`;
  }).join('');
  const short = Math.max(0, 2 - e.budget.defence);
  return `${rows || '<div class="muted small">Your country belongs to no blocs.</div>'}
    ${net ? row(net > 0 ? 'Money from shared budgets' : 'Net payments to shared budgets', `<span class="${net > 0 ? 'good' : 'bad'}">${money(Math.abs(net))}/yr (${pct((Math.abs(net) / e.gdp) * 100, 2)} of GDP)</span>`) : ''}
    ${d.migration ? row('Free movement', `<span>${d.migration > 0 ? '+' : '−'}${compact(Math.abs(d.migration * e.population))} people a year</span>`) : ''}
    ${short && d.blocs.some((b) => b.benefits?.defence) ? `<div class="note bad">Defence allies expect 2% of GDP on defence; you spend ${pct(e.budget.defence, 1)}. It hurts relations with them (Budget tab).</div>` : ''}
    <div class="btns"> <button class="secondary" data-bloc="found" ${g.capital >= DIPLO_COSTS.found ? '' : 'disabled'}>➕ Found an alliance (⚡${DIPLO_COSTS.found})</button></div>`;
}

function joinHtml(g) {
  const list = g.blocStatus().filter((x) => !x.member);
  if (g.diplomacy.mode === 'equal') return '<div class="muted small">There are no blocs in an Equal world. Found your own alliance instead.</div>';
  return list.map(({ b, app, ready, can, objectors, blocked }) => {
    let status;
    if (ready) {
      status = `<div class="note good">Talks are complete. Ask the country:</div>
        <div class="btns"><button class="primary" data-bloc="ratify" data-how="vote" data-id="${b.id}">Legislature vote (about ${g.treatyEstimate(b.benefits, 1)} yes)</button>
        <button class="secondary" data-bloc="ratify" data-how="referendum" data-id="${b.id}">Referendum</button></div>`;
    } else if (app) {
      const done = Math.min(1, (g.month - app.start) / (app.end - app.start));
      status = `<div class="progress"><i style="width:${Math.round(done * 100)}%"></i></div>
        <div class="muted small">Talks: ${Math.max(0, app.end - g.month)} months to go.
        ${objectors.length ? `<span class="bad">${blocked ? 'Blocked by' : 'Opposed by'} ${nameLinks(objectors.slice(0, 6))}${objectors.length > 6 ? ` and ${objectors.length - 6} more` : ''}.</span> Improve relations with them (visits, aid) before talks end.` : 'Every member is on board so far.'}</div>
        <div class="btns"><button class="secondary" data-bloc="withdraw" data-id="${b.id}">Withdraw</button></div>`;
    } else {
      status = `<div class="btns"><button class="secondary" data-bloc="apply" data-id="${b.id}" ${can.ok && g.capital >= DIPLO_COSTS.apply ? '' : 'disabled'}>Apply (⚡${DIPLO_COSTS.apply})</button>
        ${can.ok ? (objectors.length ? `<span class="muted small">Would be opposed by ${nameLinks(objectors.slice(0, 4))}${objectors.length > 4 ? '…' : ''}</span>` : `<span class="muted small">Talks take ${b.joining.months} months.</span>`) : `<span class="muted small">${esc(can.why)}</span>`}</div>`;
    }
    return `<div class="bloc"><div class="bloc-head"><b>${esc(b.name)}</b> <span class="muted small">${b.members.length} members</span></div><div>${benefitChips(b.benefits)}</div>${status}</div>`;
  }).join('');
}

function bindBlocs(root) {
  root.querySelectorAll('[data-bloc]').forEach((btn) => btn.addEventListener('click', () => {
    const { bloc: act, id, how } = btn.dataset;
    const g = game;
    if (act === 'found') return allianceForm(null);
    if (act === 'reform') return allianceForm(g.diplomacy.member(id));
    if (act === 'invite') return invitePicker(id);
    if (act === 'leave') return leaveDialog(id);
    let msg = null;
    if (act === 'apply') msg = g.applyToBloc(id);
    if (act === 'withdraw') msg = g.withdrawApplication(id);
    if (act === 'ratify') msg = g.ratifyJoin(id, how);
    if (act === 'dissolve') {
      const b = g.diplomacy.member(id);
      return confirmDialog(`Dissolve ${the(b, 'name')}?`, 'Every member loses the benefits, and they will be disappointed.', 'Dissolve', true, () => g.leaveBloc(id));
    }
    if (msg && !g.prompts.length) toast(msg);
    render();
  }));
}

function confirmDialog(title, text, yes, danger, run) {
  const prev = speed;
  setSpeed(0);
  const m = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="${danger ? 'danger' : 'primary'}" data-act="yes">${esc(yes)}</button></div>`);
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelector('[data-act="yes"]').addEventListener('click', () => {
    closeModal();
    const msg = run();
    if (msg && !game.prompts.length) toast(msg);
    setSpeed(prev);
    render();
  });
}

function leaveDialog(id) {
  const g = game;
  const b = g.diplomacy.member(id);
  const prev = speed;
  setSpeed(0);
  const months = id === 'EU' ? 24 : 6;
  const m = modal(`<h2>Leave ${esc(the(b, 'name'))}?</h2>
    <p>You lose ${esc(describeBenefits(b.benefits).join(', ').toLowerCase())}. Members will be upset. If they still like you when you go, they'll offer a basic trade deal.
    Leaving takes ${months} months once approved.</p>
    <p class="muted small">Costs ⚡${DIPLO_COSTS.leave}. The legislature would vote about ${g.treatyEstimate(b.benefits, -1)} to ${SEATS - g.treatyEstimate(b.benefits, -1)} in favour; a referendum is up to voters.</p>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button>
      <button class="secondary" data-act="ref">Hold a referendum</button>
      <button class="danger" data-act="vote">Legislature vote</button></div>`);
  const go = (how) => { closeModal(); const msg = g.leaveBloc(id, how); if (msg && !g.prompts.length) toast(msg); setSpeed(prev); render(); };
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelector('[data-act="ref"]').addEventListener('click', () => go('referendum'));
  m.querySelector('[data-act="vote"]').addEventListener('click', () => go('vote'));
}

/** Found an alliance (b = null) or change an existing one's terms. */
function allianceForm(b) {
  const g = game;
  const prev = speed;
  setSpeed(0);
  const k = { trade: null, defence: false, movement: false, currency: false, dues: 0, ...(b?.benefits || {}) };
  let name = b?.name || '';
  let short = b?.short || '';
  const otherCustoms = g.diplomacy.customsUnion && g.diplomacy.customsUnion !== b;
  const draw = () => {
    const est = g.treatyEstimate(k, 1);
    const m = modal(`
      <h2>${b ? `Change the terms of ${esc(the(b, 'name'))}` : 'Found an alliance'}</h2>
      ${b ? '' : `<label class="field">Name <input type="text" name="name" maxlength="48" value="${esc(name)}" placeholder="e.g. Northern Pact" /></label>
      <label class="field">Short name <input type="text" name="short" maxlength="10" value="${esc(short)}" placeholder="e.g. NP" /></label>`}
      <div class="setting"><div class="setting-label">${ALLIANCE_BENEFITS.trade.label}</div>
        ${ALLIANCE_BENEFITS.trade.options.map(([v, l]) => `<label class="radio"><input type="radio" name="trade" value="${v ?? ''}" ${k.trade === v ? 'checked' : ''} ${v === 'customs' && otherCustoms ? 'disabled' : ''}/> ${l}</label>`).join('')}
        <div class="muted small">${ALLIANCE_BENEFITS.trade.blurb}${otherCustoms ? ` You are already in ${esc(the(g.diplomacy.customsUnion))}, so a customs union isn't possible.` : ''}</div></div>
      ${['defence', 'movement', 'currency'].map((key) => `<div class="setting"><label class="radio"><input type="checkbox" name="${key}" ${k[key] ? 'checked' : ''}/> <b>${ALLIANCE_BENEFITS[key].label}</b></label><div class="muted small">${ALLIANCE_BENEFITS[key].blurb}</div></div>`).join('')}
      <div class="setting"><div class="setting-label">${ALLIANCE_BENEFITS.dues.label}</div>
        ${ALLIANCE_BENEFITS.dues.options.map(([v, l]) => `<label class="radio"><input type="radio" name="dues" value="${v}" ${k.dues === v ? 'checked' : ''}/> ${l}</label>`).join('')}
        <div class="muted small">${ALLIANCE_BENEFITS.dues.blurb}</div></div>
      <p class="muted small">The legislature must approve${b ? ' the new terms' : ' the charter'}: about <b>${est}</b> of ${SEATS} would vote yes. Costs ⚡${b ? DIPLO_COSTS.reform : DIPLO_COSTS.found}.${b ? ' Members who dislike the new terms may walk out.' : ''}</p>
      <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="primary" data-act="yes" ${b || (name.trim() && short.trim()) ? '' : 'disabled'}>${b ? 'Put to a vote' : 'Found it'}</button></div>`, { wide: true, keepScroll: true });
    m.querySelector('[name="name"]')?.addEventListener('input', (ev) => { name = ev.target.value; if (!short || short === initials(name.slice(0, -1))) short = initials(name); m.querySelector('[name="short"]').value = short; m.querySelector('[data-act="yes"]').disabled = !(name.trim() && short.trim()); });
    m.querySelector('[name="short"]')?.addEventListener('input', (ev) => { short = ev.target.value; m.querySelector('[data-act="yes"]').disabled = !(name.trim() && short.trim()); });
    m.querySelectorAll('[name="trade"]').forEach((r) => r.addEventListener('change', () => { k.trade = r.value || null; draw(); }));
    m.querySelectorAll('[name="dues"]').forEach((r) => r.addEventListener('change', () => { k.dues = +r.value; draw(); }));
    for (const key of ['defence', 'movement', 'currency']) m.querySelector(`[name="${key}"]`).addEventListener('change', (ev) => { k[key] = ev.target.checked; draw(); });
    m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
    m.querySelector('[data-act="yes"]').addEventListener('click', () => {
      closeModal();
      const benefits = { trade: k.trade, defence: k.defence, movement: k.movement, currency: k.currency, dues: k.dues };
      const msg = b ? g.reformAlliance(b.id, benefits) : g.foundAlliance({ name: name.trim(), short: short.trim(), benefits });
      if (msg && !g.prompts.length) toast(msg);
      setSpeed(prev);
      render();
    });
  };
  draw();
}
const initials = (s) => s.split(/\s+/).filter((w) => w && !/^(of|the|and|for)$/i.test(w)).map((w) => w[0].toUpperCase()).join('').slice(0, 6);

function invitePicker(id) {
  const g = game;
  const d = g.diplomacy;
  const b = d.member(id);
  const prev = speed;
  setSpeed(0);
  const draw = () => {
    const list = Object.values(d.nations).filter((n) => !n.territory && !b.members.includes(n.iso))
      .map((n) => ({ n, ...d.joinChance(b, n.iso) })).filter((x) => !x.why)
      .sort((a, c) => c.chance * Math.log10(c.n.gdp) - a.chance * Math.log10(a.n.gdp)).slice(0, 20);
    const m = modal(`<h2>Invite countries to ${esc(the(b, 'name'))}</h2>
      <p class="muted small">Best prospects, by their chance of saying yes. Each invitation costs ⚡${DIPLO_COSTS.invite} (you have ${Math.floor(g.capital)}); they answer within a couple of months. You can also invite any country from its panel on the globe.</p>
      <table class="group-table"><thead><tr><th>Country</th><th>Relations</th><th>Chance</th><th></th></tr></thead><tbody>
      ${list.map(({ n, chance }) => `<tr><td>${esc(n.name)}</td><td>${relSpan(n.relation)}</td><td>${Math.round(chance * 100)}%</td>
        <td>${n.invite ? '<span class="muted small">Invited</span>' : `<button class="secondary small-btn" data-inv="${n.iso}" ${g.capital >= DIPLO_COSTS.invite ? '' : 'disabled'}>Invite</button>`}</td></tr>`).join('')}
      </tbody></table>
      <div class="modal-actions"><button class="primary" data-act="done">Done</button></div>`, { wide: true, keepScroll: true });
    m.querySelectorAll('[data-inv]').forEach((btn) => btn.addEventListener('click', () => { g.inviteToAlliance(id, btn.dataset.inv); draw(); }));
    m.querySelector('[data-act="done"]').addEventListener('click', () => { closeModal(); setSpeed(prev); render(); });
  };
  draw();
}

/** Diplomacy section for another country's info panel. */
export function diplomacyHtml(iso) {
  if (!game) return '';
  const d = game.diplomacy;
  const n = d.nations[iso];
  if (!n) return '';
  if (n.territory) {
    return `<div class="section">Relations</div>
      ${row('Share of your trade', pct(d.shareOf(iso, game.economy.policy) * 100, 2))}
      <div class="muted small">A territory of ${esc(n.territory)}: its foreign affairs are handled by ${esc(n.territory)}.</div>`;
  }
  const leader = d.leader(iso);
  const blocs = d.blocs.filter((b) => b.members.includes(iso));
  const theirBlocs = d.blocsOf(iso).filter((b) => !blocs.some((x) => x.id === b.id));
  const share = d.shareOf(iso, game.economy.policy);
  const actions = game.nationActions(iso);
  return `
    <div class="section">Relations</div>
    ${row('Leader', `${esc(leader.title)} ${esc(leader.name)}`)}
    ${row('Relations', relSpan(n.relation))}
    ${econRow(n)}
    ${(() => { const m = game.month; const ties = [n.treaty && '🕊️ Friendship treaty', m < (n.exchangeUntil ?? -1) && '🎭 Cultural exchange', m < (n.exerciseUntil ?? -1) && '🎖️ Joint exercises'].filter(Boolean); return ties.length ? row('Ties', ties.join(' · ')) : ''; })()}
    ${row('Share of your trade', pct(share * 100, share < 0.01 ? 2 : 1))}
    ${row('Trade', tradeStatus(d, n))}
    ${blocs.length ? row('Blocs you share', blocs.map((b) => esc(b.short)).join(', ')) : ''}
    ${theirBlocs.length ? row('Their other blocs', theirBlocs.map((b) => b.short).join(', ')) : ''}
    ${n.pending ? '<div class="muted small">⏳ Waiting for their response to your last move.</div>' : ''}
    <div class="btns diplo">${actions.map((a) => `<button class="${a.danger ? 'danger' : 'secondary'}" data-diplo="${a.id}" ${a.ok ? '' : 'disabled'} title="${esc(a.why || a.blurb)}">${esc(a.label)}${a.cost ? ` ⚡${a.cost}` : ''}</button>`).join('')}</div>
    ${actions.some((a) => !a.ok && a.why) ? `<div class="muted small">${[...new Set(actions.filter((a) => !a.ok && a.why).map((a) => a.why))].map(esc).join(' ')}</div>` : ''}
    ${militaryInfoHtml(iso)}
    ${intelInfoHtml(iso)}`;
}

// ---------- Resistance in land other countries hold ----------
function resistLabel(u) { return u > 0.7 ? 'Fierce' : u > 0.4 ? 'Active' : u > 0.1 ? 'Simmering' : 'Crushed'; }
function resistanceHtml(list) {
  const g = game;
  return list.map((o) => {
    const t = g.occTaker(o);
    const since = fmtMonth(dateOf(o.since));
    return `<div class="bloc"><div class="bloc-head"><b>${esc(o.movement)}</b> <span class="muted small">led by ${esc(o.chief)}</span></div>
      <div class="small">${o.kind === 'yours' ? '<b>Land taken from you</b>' : esc(g.occPeople(o).name) + (o.kind === 'annex' ? ' (annexed)' : ': an occupied region')}, held by ${t ? `<a class="link" data-iso="${t.iso}">${esc(t.name)}</a>` : 'a foreign power'} since ${since}${o.status === 'territory' ? ' · now a self-governing territory' : ''} · ${compact(o.pop)} people</div>
      <div class="row"><span>Resistance</span><span>${resistLabel(o.unrest)}</span></div>
      <div class="progress"><i style="width:${Math.round(o.unrest * 100)}%"></i></div>
      <div class="btns">${AID_LEVELS.map((a, i) => `<button class="${i === o.aid ? 'primary' : 'secondary'}" data-aid="${o.id}" data-k="${i}" ${i === o.aid || (i > o.aid && g.capital < RESIST_COSTS.aid) ? 'disabled' : ''} title="${esc(a.blurb)}">${esc(a.label)}${i > (o.aid || 0) ? ` ⚡${RESIST_COSTS.aid}` : ''}</button>`).join('')}</div>
      <div class="muted small">${o.aid ? `Your help costs about ${money(g.aidCost(o))} a year. If ${esc(t?.name ?? 'the occupier')} finds out, it will be furious.` : `Arming them keeps the fight going; occupiers that face years of it may give up the land.${t && g.warGoalCheck(t.iso, 'liberate').ok ? ` Or go to war to free it.` : ''}`}</div>
    </div>`;
  }).join('');
}
/** In a country's panel: land it lost, or land it holds, during the game. */
export function occupationInfoHtml(iso) {
  if (!game?.foreignOccupations) return '';
  const lost = game.occupationsOf(iso);
  const held = game.occupationsBy(iso);
  if (!lost.length && !held.length) return '';
  return `<div class="section">Occupied land</div>${resistanceHtml([...lost, ...held.filter((o) => !lost.includes(o))])}`;
}
export function bindResistance(root, refresh) {
  if (root !== $('dash-body')) root.querySelectorAll('a.link[data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
  root.querySelectorAll('[data-aid]').forEach((b) => b.addEventListener('click', () => {
    const o = game.foreignOccupation(+b.dataset.aid);
    const k = +b.dataset.k;
    const run = () => { const msg = game.setResistanceAid(o.id, k); refresh?.(); return msg; };
    if (k > (o.aid || 0)) confirmDialog(`${AID_LEVELS[k].label}: ${o.movement}?`, `${AID_LEVELS[k].blurb} About ${money(game.aidCost(o, k))} a year. ${game.occTaker(o)?.name ?? 'The occupier'} will be furious if it finds out; a good spy chief keeps it hidden longer. Costs ⚡${RESIST_COSTS.aid}.`, AID_LEVELS[k].label, false, run);
    else { const msg = run(); if (msg) toast(msg); render(); }
  }));
}

export function bindDiplomacy(root, iso, refresh) {
  root.querySelector('[data-mil-plan]')?.addEventListener('click', () => campaignPlanner(iso));
  root.querySelector('[data-base-ask]')?.addEventListener('click', () => {
    const c = game.abroadCheck(iso);
    confirmDialog(`Ask ${game.diplomacy.nations[iso].name} for a military base?`, `About ${Math.round(c.chance * 100)}% chance they agree. The base is ready in 6 months, costs about ${money(game.baseUpkeep())} a year, and lets you launch campaigns from there. Their rivals won't like it. Costs ⚡${MIL_COSTS.baseAbroad}.`, 'Ask them', false, () => { const m = game.openBaseAbroad(iso); refresh?.(); return m; });
  });
  root.querySelector('[data-op-plan]')?.addEventListener('click', () => opPlanner(iso));
  root.querySelectorAll('[data-diplo]').forEach((b) => b.addEventListener('click', () => {
    const a = game.nationActions(iso).find((x) => x.id === b.dataset.diplo);
    if (!a) return;
    const prev = speed;
    setSpeed(0);
    const m = modal(`<h2>${esc(a.label)}?</h2><p>${esc(a.blurb)}</p>${a.cost ? `<p class="muted small">Costs ⚡${a.cost} political capital (you have ${Math.floor(game.capital)}).</p>` : ''}
      <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="${a.danger ? 'danger' : 'primary'}" data-act="yes">${esc(a.label)}</button></div>`);
    m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
    m.querySelector('[data-act="yes"]').addEventListener('click', () => {
      closeModal();
      const msg = game.nationAct(iso, a.id);
      if (msg && !game.prompts.length) toast(msg);
      setSpeed(prev);
      render();
      refresh?.();
    });
  }));
}

// ---- Budget tab ----
function renderBudget() {
  const g = game;
  const e = g.economy;
  const body = $('dash-body');
  body.dataset.tab = 'budget';
  const inc = e.income;
  const year = g.date.getUTCFullYear();
  const status = g.budgetDebate
    ? `<div class="box">Your ${year} budget is being debated. The legislature returns it in ${fmtMonth(dateOf(g.budgetDebate.returnAt))}.</div>`
    : `<div class="muted small">You propose a new budget every January. Next: January ${year + 1}.</div>`;
  const healthShort = e.budget.health < e.healthNeed * 0.97;
  const r = e.rating;
  const outlookTxt = { positive: '<span class="good">positive ▲</span>', negative: '<span class="bad">negative ▼</span>', stable: 'stable' }[g.outlook];
  const nextReview = g.month + (((3 - (g.month % 6) + 6) % 6) || 6); // reviews in April and October
  body.innerHTML = `
    <div class="title">Budget ${year}</div>
    ${g.shutdown ? shutdownBox(g) : status}
    <div class="box">
      <div class="box-title">💳 Credit rating: <span class="rating r${r}">${g.rating}</span> · outlook ${outlookTxt}</div>
      <div class="muted small">${RATING_NOTES[r]}</div>
      ${row('Extra interest lenders charge', `${e.debtPremium.toFixed(2)} pts <span class="muted">(${PREMIUM[r]} at this rating)</span>`)}
      ${row('Next review', fmtMonth(dateOf(nextReview)))}
      <div class="rating-scale">${RATINGS.map((x, i) => `<span class="${i === r ? 'on' : ''} r${i}">${x}</span>`).join('')}</div>
      <div class="muted small">Agencies look at debt for a country of your income, the deficit, inflation and growth. Downgrades raise borrowing costs; below B, a debt crisis can strike.</div>
    </div>
    <div class="section">Borrowing</div>
    ${lineChart(g.history, [{ key: 'balance', label: 'Budget balance, % of GDP', color: '#7bd88f' }])}
    ${lineChart(g.history, [{ key: 'debtPct', label: 'Debt, % of GDP', color: '#c9a7ff' }])}
    ${debtBox(g)}
    <div class="section">Spending</div>
    ${BUDGET.map((b) => row(b.label, `${pct(e.budget[b.key], 2)} · ${money((e.gdp * e.budget[b.key]) / 100)}/yr`)).join('')}
    ${e.subsidyCost ? row('First-time buyer subsidy', `${money(e.subsidyCost)}/yr`) : ''}
    ${e.industryCost ? row('Farm subsidies & industrial policy', `${money(e.industryCost)}/yr`) : ''}
    ${e.blocDues ? row('Net payments to shared bloc budgets', `${money(e.blocDues)}/yr`) : ''}
    ${Object.entries(programCosts(e)).map(([k, v]) => row(`${PROGRAM_LABELS[k]} <span class="muted">(change since ${START_YEAR})</span>`, `${v < 0 ? '−' : '+'}${money(Math.abs(v))}/yr`)).join('')}
    ${row('Intelligence agency', `${money(e.agencyCost)}/yr`)}
    ${e.basesCost ? row('New bases abroad', `${money(e.basesCost)}/yr`) : ''}
    ${g.eventSpend?.year === year && g.eventSpend.total ? row('One-off spending from your decisions this year', `${g.eventSpend.total < 0 ? '−' : ''}${money(Math.abs(g.eventSpend.total))} <span class="muted">(on the debt)</span>`) : ''}
    ${row('Interest on the debt', `${money(e.interest)}/yr`)}
    ${row('<b>Total spending</b>', `<b>${money(e.spending, 2)}/yr</b>`)}
    ${healthShort ? `<div class="note bad">Healthcare is underfunded for a ${POLICY.healthcare.levels[e.policy.healthcare].toLowerCase()} system (needs about ${pct(e.healthNeed, 2)} of GDP). Voters notice.</div>` : ''}
    <div class="section">Income</div>
    ${TAX_KEYS.map((k) => row(`${POLICY[k].label} (${pct(e.policy[k])})`, `${money(inc.byTax[k])}/yr`)).join('')}
    ${inc.byTax.topTax ? row(`Top earners surcharge (${pct(e.policy.topTax, 0)})`, `${money(inc.byTax.topTax)}/yr`) : ''}
    ${row(`Property tax (${e.policy.propertyTax.toFixed(1)}%)`, `${money(inc.byTax.propertyTax || 0)}/yr`)}
    ${inc.byTax.carbonTax ? row('Carbon tax', `${money(inc.byTax.carbonTax)}/yr`) : ''}
    ${inc.byTax.fund ? row('Transfer from the national fund', `${money(inc.byTax.fund)}/yr`) : ''}
    ${inc.byTax.commodities ? row(`Oil & mining royalties <span class="muted">(vs ${START_YEAR} prices)</span>`, `${inc.byTax.commodities < 0 ? '−' : '+'}${money(Math.abs(inc.byTax.commodities))}/yr`) : ''}
    ${inc.byTax.tariffs ? row('Tariffs', `${money(inc.byTax.tariffs)}/yr`) : ''}
    ${Object.entries(inc.newTaxes || {}).map(([k, v]) => row(`${REVENUE_LABELS[k]} <span class="muted">(change since ${START_YEAR})</span>`, `${v < 0 ? '−' : '+'}${money(Math.abs(v))}/yr`)).join('')}
    ${inc.byTax.blocFunds ? row('Money from shared bloc budgets', `${money(inc.byTax.blocFunds)}/yr`) : ''}
    ${row('<b>Tax income</b>', `<b>${money(inc.total, 2)}/yr</b>`)}
    <div class="section">Balance</div>
    ${row('Budget balance', `<span class="${e.balance >= 0 ? 'good' : 'bad'}">${money(e.balance, 2)}/yr (${pct((e.balance / e.gdp) * 100)} of GDP)</span>`)}
    ${row('Government debt', `${money(e.debt, 2)} (${pct(e.debtPct, 0)} of GDP)`)}
    <div class="muted small">Spending is set as a share of GDP. Money is shown in 2026 dollars.</div>`;
  body.querySelector('#debt-mix')?.addEventListener('change', (ev) => { g.setDebtMix(+ev.target.value / 100); render(); });
  body.querySelector('#debt-mix')?.addEventListener('input', (ev) => { $('debt-mix-val').textContent = `${ev.target.value}%`; });
  body.querySelectorAll('[data-fund]').forEach((b) => b.addEventListener('change', () => { g.setFundRule(b.dataset.fund, b.checked); render(); }));
  body.querySelectorAll('[data-sd]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sd;
    if (k === 'budget') g.requestNewBudget();
    else { const msg = g.shutdownAct(k); if (msg) toast(msg); }
    render();
  }));
}

/** Bond buying by the bank (quantitative easing): a dial between doing nothing and printing in a crisis. */
function qeControls(g) {
  const b = g.bank;
  const e = g.economy;
  if (e.currency.regime === 'union') return '';
  const q = BALANCE.qe;
  const indep = b.mode === 'independent';
  const cost = indep ? ` (${COSTS.pressure}⚡)` : '';
  const can = !indep || g.capital >= COSTS.pressure;
  return `${row('Government bonds the bank holds', `<b>${(b.qe * 100).toFixed(0)}%</b> of GDP <span class="muted">(at most ${q.max * 100}%)</span>`)}
    <div class="btns">
      <button class="secondary" data-qe="1" ${can && b.qe < q.max ? '' : 'disabled'}>${indep ? 'Ask it to buy bonds' : 'Buy bonds'} (+${q.step * 100}%)${cost}</button>
      <button class="secondary" data-qe="-1" ${can && b.qe > 0 ? '' : 'disabled'}>${indep ? 'Ask it to sell' : 'Sell bonds'} (−${q.step * 100}%)${cost}</button>
    </div>
    <div class="muted small">Buying bonds holds down long-term borrowing costs (now ${(q.rateCut * b.qe).toFixed(2)} pts lower) and loosens credit, but adds to inflation, weakens the currency, and costs the bank credibility while prices run hot.</div>`;
}

/** How the debt is financed: short or long, and the national fund. */
function debtBox(g) {
  const e = g.economy;
  const [lo, hi] = BALANCE.shortRange;
  const fund = e.fund || 0;
  const inc = e.income;
  return `<div class="box">
    <div class="box-title">🏛️ Managing the debt</div>
    ${row('Interest rate on the debt (after inflation)', `${pct(e.debtRate, 2)} <span class="muted">(short ${pct(e.shortRate, 2)} · long ${pct(e.longRate, 2)})</span>`)}
    ${row('Short-term debt', `${Math.round(e.shortShare * 100)}% <span class="muted">→ aiming for</span> <b id="debt-mix-val">${Math.round(e.shortTarget * 100)}%</b>`)}
    <input type="range" id="debt-mix" min="${lo * 100}" max="${hi * 100}" step="5" value="${Math.round(e.shortTarget * 100)}" />
    <div class="muted small">Short-term debt is usually cheaper, but it reprices within months when rates rise, and lenders worry about rolling over a big pile of it. Long-term debt locks in today's rate for years.</div>
    <div class="section">National fund</div>
    ${row('Sovereign wealth fund', `<b>${money(fund, 2)}</b>${e.fund0 ? ` <span class="muted">(${fund >= e.fund0 ? '+' : '−'}${money(Math.abs(fund - e.fund0))} since ${START_YEAR})</span>` : ''}`)}
    ${inc.saved ? row('Commodity windfall saved this year', `${money(inc.saved)}/yr`) : ''}
    <label class="radio sub"><input type="checkbox" data-fund="save" ${e.fundRule.save ? 'checked' : ''}/> Save commodity windfalls in the fund instead of spending them</label>
    <label class="radio sub"><input type="checkbox" data-fund="draw" ${e.fundRule.draw ? 'checked' : ''} ${fund > 0 ? '' : 'disabled'}/> Spend ${BALANCE.fund.draw * 100}% of the fund each year (${money(fund * BALANCE.fund.draw)}/yr)</label>
    <div class="muted small">The fund earns about ${BALANCE.fund.returnReal}% a year after inflation. Lenders count what it adds as savings against the debt.</div>
  </div>`;
}

/** World prices for oil, food and metals, and what they're doing to this country. */
function commodityBox(g) {
  const c = g.world.commodities;
  if (!c) return '';
  const e = g.economy;
  const fx = e.commodityFx || {};
  const yr = (k) => { const v = (Math.exp(change12(c, k)) - 1) * 100; return `<span class="${Math.abs(v) < 5 ? 'muted' : v > 0 ? 'warn' : 'good'}">${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}% in a year</span>`; };
  const producer = (e.sectors.oilRents || 0) + (e.sectors.miningRents || 0) >= 3;
  const hist = g.history.filter((h) => h.oil !== undefined);
  return `<div class="section">World prices (${START_YEAR} = 100)</div>
    ${COMMODITY_KEYS.map((k) => row(COMMODITY_LABELS[k], `<b>${Math.round(c[k])}</b> ${yr(k)}`)).join('')}
    ${row(producer ? 'Windfall from oil and mining prices' : 'Oil and food prices are adding to inflation', producer
      ? `${(fx.windfallPct ?? 0) >= 0 ? '+' : '−'}${Math.abs(fx.windfallPct ?? 0).toFixed(1)}% of GDP <span class="muted">(${Math.abs(fx.revenuePct ?? 0).toFixed(1)}% to the budget)</span>`
      : `${(fx.inflation ?? 0) >= 0 ? '+' : '−'}${Math.abs(fx.inflation ?? 0).toFixed(1)} pts`)}
    ${(fx.oilShield ?? 1) < 0.95 ? row('Share of oil moves reaching the pumps', `${Math.round((fx.oilShield ?? 1) * 100)}% <span class="muted">(fuel subsidies, renewables)</span>`) : ''}
    ${hist.length > 1 ? lineChart(hist, [{ key: 'oil', label: 'Oil', color: '#e0a458' }, { key: 'food', label: 'Food', color: '#a3c96b' }, { key: 'metals', label: 'Metals', color: '#b0b8c8' }], { unit: '' }) : ''}
    <div class="muted small">${producer ? 'Your country sells oil or minerals: high prices fill the budget and lift the currency, which makes other exports harder to sell.' : 'Your country buys most of its oil: price jumps raise inflation and squeeze incomes. Fuel subsidies and renewables soften them.'}</div>`;
}

function toast(text) {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 3500);
}

function shutdownBox(g) {
  const sd = g.shutdown;
  const you = Math.round(sd.blame * 100);
  const acts = Object.entries(SHUTDOWN_ACTIONS).map(([k, a]) => `
    <button class="secondary shutdown-act" data-sd="${k}" ${g.canShutdownAct(k) ? '' : 'disabled'} title="${esc(a.blurb)}">
      <span>${a.label}</span><span class="muted">${a.cost}⚡</span></button>
    <div class="muted small">${a.blurb}${k === 'relief' && g.month < sd.reliefUntil ? ' <b>Active.</b>' : ''}</div>`).join('');
  return `
    <div class="box shutdown">
      <div class="box-title bad">⛔ Government shutdown · month ${g.shutdownMonths + 1}</div>
      <div class="muted small">No budget has passed, so non-essential services have stopped. Every month costs growth and approval, and the damage grows. Voters punish whoever they blame.</div>
      <div class="blame">
        <div class="blame-bar"><i style="width:${you}%"></i></div>
        <div class="blame-legend"><span class="bad">Voters blame you ${you}%</span><span class="good">the legislature ${100 - you}%</span></div>
      </div>
      <div class="btns"><button class="primary" data-sd="budget" ${g.budgetDebate ? 'disabled' : ''}>${g.budgetDebate ? 'Your new budget is being debated' : 'Send a new budget'}</button></div>
      ${acts}
    </div>`;
}

// ---- Policy tab ----
function draftChanges() {
  const out = {};
  for (const [k, v] of Object.entries(draft)) if (v !== game.policy[k]) out[k] = v;
  return out;
}

function whipBar(w, total = SEATS, needed = 51) {
  const seg = (n, cls) => (n ? `<div class="${cls}" style="flex:${n}"></div>` : '');
  return `
    <div class="whip">
      <div class="whip-bar">${seg(w.yes, 'w-yes')}${seg(w.leanYes, 'w-lyes')}${seg(w.leanNo, 'w-lno')}${seg(w.no, 'w-no')}
        <i class="whip-mark" style="left:${(needed / total) * 100}%"></i></div>
      <div class="whip-legend"><span class="good">${w.yes} yes</span> · ${w.leanYes} leaning yes · ${w.leanNo} leaning no · <span class="bad">${w.no} no</span> <span class="muted">(needs ${needed})</span></div>
    </div>`;
}

function policyControl(p) {
  const cur = game.policy[p.key];
  const locked = game.lockedPolicy(p.key);
  if (locked) {
    return `
    <div class="policy locked" id="pol-${p.key}">
      <div class="policy-head"><span>${p.label}</span><span class="policy-val">${formatPolicy(p.key, cur)} 🔒</span></div>
      <div class="muted small">${esc(locked)}</div>
    </div>`;
  }
  const val = draft[p.key] ?? cur;
  const changed = val !== cur;
  let control;
  if (p.kind === 'level') {
    control = `<div class="seg">${p.levels.map((l, i) => `<button data-key="${p.key}" data-val="${i}" class="${i === val ? 'active' : ''} ${i === cur ? 'current' : ''}">${l}</button>`).join('')}</div>`;
  } else {
    const min = p.min;
    const max = p.kind === 'rate' ? Math.max(p.max, cur) : p.max;
    control = `<input type="range" data-key="${p.key}" min="${min}" max="${max}" step="${p.step}" value="${val}" />`;
  }
  return `
    <div class="policy ${changed ? 'changed' : ''}" id="pol-${p.key}">
      <div class="policy-head">
        <span>${p.label}</span>
        <span class="policy-val">${changed ? `<s>${formatPolicy(p.key, cur)}</s> → <b>${formatPolicy(p.key, val)}</b> <button class="link" data-reset="${p.key}" title="Reset">↺</button>` : formatPolicy(p.key, cur)}</span>
      </div>
      ${control}
      ${p.note ? `<div class="muted small">${p.note}</div>` : ''}
      ${p.key === 'basicIncome' ? `<div class="small policy-cost" id="ubi-cost">${ubiCostLine(val)}</div>` : ''}
    </div>`;
}

/** What a basic income costs: said plainly, because it's the biggest number in the game. */
function ubiCostLine(val) {
  const e = game.economy;
  const yearly = val * 12 * e.population * ADULT_SHARE;
  if (!yearly) return '<span class="muted">Paid to every adult. Costs nothing at $0.</span>';
  const pct = (yearly / e.gdp) * 100;
  const vsTax = (yearly / e.income.total) * 100;
  const tone = pct >= 5 ? 'bad' : pct >= 2 ? 'warn' : 'muted';
  return `<span class="${tone}">Costs ${money(yearly)} a year: ${pct.toFixed(1)}% of GDP, ${vsTax.toFixed(0)}% of all tax income.</span>${pct >= 5 ? ' <span class="muted">People also work less, and money not covered by taxes pushes prices up for as long as it\'s paid.</span>' : ''}`;
}

function renderPolicy(monthly) {
  const body = $('dash-body');
  // Don't rebuild sliders under the user's mouse on a monthly tick; only refresh the summary.
  if (monthly && body.dataset.tab === 'policy') { renderPolicySummary(); return; }
  body.dataset.tab = 'policy';
  const grp = POLICY_GROUPS[policyGroup] ? policyGroup : 'taxes';
  const drafted = draftChanges();
  body.innerHTML = `
    <div class="title">Policy</div>
    <div class="muted small">Draft changes in any of the sections below, then put them all to the legislature as one bill, or use an executive order for a small tax change.</div>
    <div id="bill-box"></div>
    <div id="fc-record">${forecastRecord(game)}</div>
    <div class="subtabs" role="tablist">${Object.entries(POLICY_GROUPS).map(([k, x]) => {
      const n = POLICIES.filter((p) => p.group === k && p.key in drafted).length;
      return `<button class="${k === grp ? 'active' : ''}" data-pgroup="${k}" role="tab" aria-selected="${k === grp}"><span class="ico">${x.icon}</span>${esc(x.label)}${n ? `<i class="badge-n">${n}</i>` : ''}</button>`;
    }).join('')}</div>
    <div class="section">${POLICY_GROUPS[grp].icon} ${esc(POLICY_GROUPS[grp].label)}</div>
    <div class="muted small">${esc(POLICY_GROUPS[grp].blurb)}</div>
    ${POLICIES.filter((p) => p.group === grp).map(policyControl).join('')}
    <div id="draft-box" class="sticky-box"></div>`;
  body.querySelectorAll('[data-pgroup]').forEach((b) => b.addEventListener('click', () => { policyGroup = b.dataset.pgroup; renderPolicy(); }));
  body.querySelectorAll('input[type="range"][data-key]').forEach((el) => el.addEventListener('input', () => {
    draft[el.dataset.key] = clampPolicy(el.dataset.key, +el.value);
    refreshPolicyRow(el.dataset.key);
    renderPolicySummary();
  }));
  body.querySelectorAll('.seg button[data-key]').forEach((b) => b.addEventListener('click', () => {
    draft[b.dataset.key] = +b.dataset.val;
    renderPolicy();
  }));
  bindResets(body);
  renderPolicySummary();
}

function bindResets(scope) {
  scope.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', () => { delete draft[b.dataset.reset]; renderPolicy(); }));
}

function refreshPolicyRow(key) {
  const el = $(`pol-${key}`);
  const cur = game.policy[key];
  const val = draft[key] ?? cur;
  const changed = val !== cur;
  el.classList.toggle('changed', changed);
  if (key === 'basicIncome' && $('ubi-cost')) $('ubi-cost').innerHTML = ubiCostLine(val);
  el.querySelector('.policy-val').innerHTML = changed
    ? `<s>${formatPolicy(key, cur)}</s> → <b>${formatPolicy(key, val)}</b> <button class="link" data-reset="${key}" title="Reset">↺</button>`
    : formatPolicy(key, cur);
  bindResets(el);
}

function favourLine(g, changes, noise) {
  const { tipped, wouldOwe } = g.favourPreview(changes, noise);
  const parts = [];
  if (tipped) parts.push(`⭐ ${tipped} vote${tipped === 1 ? '' : 's'} only because they owe you favours (they'll use them up)`);
  if (wouldOwe) parts.push(`${wouldOwe} legislator${wouldOwe === 1 ? '' : 's'} would owe you a favour if it passes`);
  return parts.length ? `<div class="small muted">${parts.join(' · ')}</div>` : '';
}
function renderPolicySummary() {
  const g = game;
  const bill = g.bill;
  const billBox = $('bill-box');
  if (bill) {
    const w = g.whip(bill.changes, bill.noise);
    const months = bill.voteAt - g.month;
    billBox.innerHTML = `
      <div class="box">
        <div class="box-title">${bill.name ? `<span class="bill-name">${esc(bill.name)}</span> · ` : 'Your bill is being debated · '}vote in ${months} month${months === 1 ? '' : 's'}</div>
        <ul>${describeChanges(bill.changes, g.policy).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        ${whipBar(w)}
        ${favourLine(g, bill.changes, bill.noise)}
        ${g.staff.task?.kind === 'bill' ? taskStatus(g) : '<div class="muted small">Lobby legislators in the Legislature tab to win votes.</div>'}
        <div class="btns"><button class="primary" data-act="vote">Call the vote now</button>${g.staff.chief && g.staff.task?.kind !== 'bill' ? `<button class="secondary" data-aide="bill" ${g.canOrder('bill').ok ? '' : 'disabled'}>Send ${esc(g.staff.chief.name.split(' ')[0])} to win votes (⚡${TASKS.bill.cost})</button>` : ''}<button class="secondary" data-act="withdraw">Withdraw</button></div>
      </div>`;
    billBox.querySelector('[data-act="vote"]').onclick = () => { g.callVote(); render(); };
    billBox.querySelector('[data-act="withdraw"]').onclick = () => { g.withdrawBill(); render(); };
    bindAide(billBox);
  } else {
    billBox.innerHTML = '';
  }
  const rec = $('fc-record');
  if (rec && !rec.querySelector('.fc-rec[open]')) rec.innerHTML = forecastRecord(g);
  rec?.querySelector('.fc-box')?.addEventListener('toggle', (ev) => { fcRecordOpen = ev.target.open; });

  const changes = draftChanges();
  const n = Object.keys(changes).length;
  // Each submenu shows how many of its policies are in the draft.
  document.querySelectorAll('#dash-body .subtabs [data-pgroup]').forEach((b) => {
    const k = POLICIES.filter((p) => p.group === b.dataset.pgroup && p.key in changes).length;
    b.querySelector('.badge-n')?.remove();
    if (k) b.insertAdjacentHTML('beforeend', `<i class="badge-n">${k}</i>`);
  });
  const box = $('draft-box');
  if (!n) {
    box.innerHTML = `<div class="muted small">No changes drafted.</div>`;
    return;
  }
  const w = g.whip(changes);
  const canDecree = g.canDecree(changes);
  const decreeable = n === 1 && TAX_KEYS.includes(Object.keys(changes)[0]);
  box.innerHTML = `
    <div class="box-title">Draft: <span class="bill-name">${esc(billName(changes, g.policy, g.date.getUTCFullYear()))}</span> · ${n} change${n === 1 ? '' : 's'}</div>
    <ul class="draft-list">${Object.entries(changes).map(([k, v]) => `<li><button class="link" data-pgroup-go="${POLICY[k].group}">${POLICY_GROUPS[POLICY[k].group].icon} ${esc(POLICY[k].label)}</button>: ${esc(formatPolicy(k, g.policy[k]))} → <b>${esc(formatPolicy(k, v))}</b> <button class="link" data-reset="${k}" title="Undo this change">↺</button></li>`).join('')}</ul>
    ${whipBar(w)}
    ${favourLine(g, changes)}
    <div id="forecast">${forecastHtml(g, changes)}</div>
    <div class="btns">
      <button class="primary" data-act="introduce" ${bill ? 'disabled title="A bill is already being debated"' : ''}>Introduce bill</button>
      ${decreeable ? `<button class="secondary" data-act="decree" ${canDecree ? '' : 'disabled'} title="Change one tax by up to ${DECREE_LIMIT} points without a vote. Annoys legislators.">Executive order (${COSTS.decree}⚡)</button>` : ''}
      <button class="link" data-act="clear">Clear</button>
    </div>
    ${decreeable && !canDecree ? `<div class="muted small">Executive orders can change one tax by at most ${DECREE_LIMIT} points and cost ${COSTS.decree}⚡.</div>` : ''}`;
  box.querySelector('[data-act="introduce"]').onclick = () => { if (g.introduceBill(changes)) { draft = {}; render(); } };
  box.querySelector('[data-act="decree"]')?.addEventListener('click', () => { if (g.decree(changes)) { draft = {}; render(); } });
  box.querySelector('[data-act="clear"]').onclick = () => { draft = {}; renderPolicy(); };
  box.querySelectorAll('[data-pgroup-go]').forEach((b) => b.addEventListener('click', () => { policyGroup = b.dataset.pgroupGo; renderPolicy(); }));
  bindResets(box);
}

// ---- Bill forecast: a year ahead with and without the draft (computed off the live game, a moment after the last change) ----
let forecastCache = { key: null, fc: null };
let forecastTimer = null;
function forecastHtml(g, changes) {
  const key = `${g.month}|${JSON.stringify(changes)}`;
  if (forecastCache.key !== key) {
    clearTimeout(forecastTimer);
    forecastTimer = setTimeout(() => {
      if (!game || game !== g) return;
      forecastCache = { key, fc: forecastBill(g, changes) };
      const el = $('forecast');
      if (el) el.innerHTML = forecastHtml(g, changes);
    }, 250);
    return '<div class="forecast muted small">Forecasting the next 12 months…</div>';
  }
  const fc = forecastCache.fc;
  const sgn = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
  const tone = (v, goodUp) => (Math.abs(v) < 0.05 ? '' : (v > 0) === goodUp ? 'good' : 'bad');
  const rng = fmtRange;
  const card = (label, x, goodUp, unit, d = 1, flip = 1) => {
    const t = tone(x.change.mid * flip, goodUp);
    return `<div class="fc-item">
      <div><span class="muted">${label}</span> <b>${rng(x, d, unit)}</b> <span class="${t}">(${sgn(x.change.mid * flip, d)})</span></div>
      ${sparkline(x.path, t, flip)}
    </div>`;
  };
  const bal = fc.balance;
  const deficit = bal.mid < 0;
  // Show a deficit as a positive number (and its path flipped), so "up" always means "more".
  const balView = deficit ? { ...bal, lo: -bal.hi, hi: -bal.lo, mid: -bal.mid, change: bal.change, path: bal.path } : bal;
  const crimeMatters = Math.abs(fc.crime.change.mid) >= 0.5;
  return `<div class="forecast">
    <div class="fc-title">In 12 months <span class="muted">(range across possible futures · change vs no bill)</span></div>
    <div class="fc-grid">
      ${card(deficit ? 'Deficit' : 'Surplus', balView, !deficit, '% GDP', 1, deficit ? -1 : 1)}
      ${card('Debt', fc.debtPct, false, '% GDP', 0)}
      ${card('Inflation', fc.inflation, false, '%')}
      ${card('Unemployment', fc.unemployment, false, '%')}
      ${card('Approval', fc.approval, true, '%', 0)}
      ${crimeMatters ? card('Crime', fc.crime, false, '', 0) : ''}
    </div>
    <div class="muted small fc-key"><i class="fc-band"></i> with the bill <i class="fc-base"></i> without it</div>
    <div class="muted small fc-advisor">🧐 ${esc(g.advisorTake(fc, changes))}</div>
  </div>`;
}

/** A tiny chart of the next 12 months: the range with the bill (band), its middle path, and the path without it (dashed). */
function sparkline(path, tone, flip = 1) {
  if (!path) return '';
  const W = 120;
  const H = 26;
  const f = (v) => v * flip;
  const all = [...path.lo, ...path.hi, ...path.base].map(f);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
  const n = path.mid.length - 1;
  const x = (i) => ((i / n) * (W - 2) + 1).toFixed(1);
  const y = (v) => (H - 2 - ((f(v) - lo) / (hi - lo)) * (H - 4)).toFixed(1);
  const line = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
  const top = flip > 0 ? path.hi : path.lo;
  const bottom = flip > 0 ? path.lo : path.hi;
  const band = `${top.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')}${bottom.map((v, i) => `L${x(n - i)},${y(bottom[n - i])}`).join('')}Z`;
  const color = tone === 'good' ? '#7bd88f' : tone === 'bad' ? '#ff7b7b' : '#9fb3c8';
  return `<svg class="fc-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${band}" fill="${color}" opacity="0.22"/>
    <path d="${line(path.base)}" fill="none" stroke="#9fb3c8" stroke-width="1" stroke-dasharray="3 2" opacity="0.8"/>
    <path d="${line(path.mid)}" fill="none" stroke="${color}" stroke-width="1.6"/>
  </svg>`;
}

/** Past laws: what the forecast said a year ahead, and what happened. */
const FC_LABELS = { balance: ['Budget balance', '% GDP', 1], debtPct: ['Debt', '% GDP', 0], inflation: ['Inflation', '%', 1], unemployment: ['Unemployment', '%', 1], crime: ['Crime', '', 0], approval: ['Approval', '%', 0] };
let fcRecordOpen = false;
const sNum = (v, d) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
/** A forecast range: "2.1–2.8%", or "−6.9 to −5.3% GDP" when negative. */
function fmtRange(x, d = 1, unit = '') {
  if (x.lo.toFixed(d) === x.hi.toFixed(d)) return `${sNum(x.mid, d)}${unit}`;
  return x.lo < 0 ? `${sNum(x.lo, d)} to ${sNum(x.hi, d)}${unit}` : `${sNum(x.lo, d)}–${sNum(x.hi, d)}${unit}`;
}
function forecastRecord(g) {
  const list = (g.forecasts || []).slice(-6).reverse();
  if (!list.length) return '';
  const checked = (g.forecasts || []).filter((f) => f.actual);
  const hits = checked.reduce((a, f) => a + f.hits, 0);
  const total = checked.length * Object.keys(FC_LABELS).length;
  const rows = list.map((f) => {
    if (!f.actual) return `<div class="fc-rec"><div><b>${esc(f.name)}</b> <span class="muted small">· checked in ${f.due - g.month} month${f.due - g.month === 1 ? '' : 's'}</span></div></div>`;
    const cells = Object.entries(FC_LABELS).map(([k, [label, unit, d]]) => {
      const p = f.predicted[k];
      const a = f.actual[k];
      const inRange = a >= p.lo - FORECAST_TOL[k] && a <= p.hi + FORECAST_TOL[k];
      return `<tr><td>${label}</td><td>${fmtRange(p, d, unit)}</td><td><b>${sNum(a, d)}${unit}</b></td><td class="${inRange ? 'good' : 'bad'}">${inRange ? '✓' : '✗'}</td></tr>`;
    }).join('');
    return `<details class="fc-rec"><summary><b>${esc(f.name)}</b> <span class="muted small">· ${fmtMonth(dateOf(f.month))} · ${f.hits}/${Object.keys(FC_LABELS).length} right</span></summary>
      <table class="fc-table"><tr><th></th><th>Predicted</th><th>Actual</th><th></th></tr>${cells}</table></details>`;
  }).join('');
  return `<details class="box fc-box" ${fcRecordOpen ? 'open' : ''}>
    <summary class="box-title">🔮 Forecast track record${total ? ` · <span class="${hits / total >= 0.6 ? 'good' : 'warn'}">${Math.round((100 * hits) / total)}%</span> of measures landed in range` : ` · ${list.length} waiting`}</summary>
    ${rows}
    <div class="muted small">When a law passes, your economists forecast the year ahead. A year later you see how close they came. Events they couldn't see coming (disasters, crashes, oil shocks) are the usual reason they miss.</div>
  </details>`;
}

// ---- Legislature tab ----
function hemicycle(members) {
  // 100 seats in 5 curved rows; seats are filled left-to-right by party.
  const rows = 5;
  const radii = Array.from({ length: rows }, (_, i) => 60 + i * 22);
  const totalR = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.round((r / totalR) * members.length));
  counts[rows - 1] += members.length - counts.reduce((a, b) => a + b, 0);
  const seats = [];
  radii.forEach((r, i) => {
    for (let j = 0; j < counts[i]; j++) {
      const a = Math.PI - (Math.PI * (j + 0.5)) / counts[i];
      seats.push({ x: 160 + r * Math.cos(a), y: 165 - r * Math.sin(a), a });
    }
  });
  seats.sort((s1, s2) => s2.a - s1.a);
  const order = seatOrder();
  const sorted = [...members].sort((m1, m2) => order.indexOf(m1.party) - order.indexOf(m2.party) || m2.relationship - m1.relationship);
  return `<svg viewBox="0 0 320 175" class="hemicycle">${sorted.map((m, i) => `
    <circle cx="${seats[i].x.toFixed(1)}" cy="${seats[i].y.toFixed(1)}" r="6.5" fill="${PARTY[m.party].color}"
      class="${m.id === selectedLeg ? 'sel' : ''}" data-leg="${m.id}"><title>${esc(m.name)} (${PARTY[m.party].short})</title></circle>`).join('')}
    <text x="160" y="160" text-anchor="middle" class="hemi-label">${SEATS} seats</text></svg>`;
}

const relLabel = (r) => (r > 0.6 ? 'Ally' : r > 0.25 ? 'Friendly' : r > -0.25 ? 'Neutral' : r > -0.6 ? 'Cool' : 'Hostile');
const favourLabel = (c = 0) => (c >= 1 ? '<span class="good">Owes you a lot</span>' : c >= 0.5 ? '<span class="good">Owes you a few</span>' : c >= 0.15 ? 'Owes you one' : '<span class="muted">None</span>');
const relClass = (r) => (r > 0.25 ? 'good' : r < -0.25 ? 'bad' : '');
function stanceLabel(s) {
  if (s > 0.25) return '<span class="good">Yes</span>';
  if (s > 0) return '<span class="good">Leaning yes</span>';
  if (s > -0.25) return '<span class="bad">Leaning no</span>';
  return '<span class="bad">No</span>';
}

function legislatorCard(m) {
  const g = game;
  const p = PARTY[m.party];
  const honesty = m.corruptibility > 0.5 ? 'Seems open to "gifts"' : m.corruptibility > 0.2 ? 'Might accept a "gift"' : 'Seems incorruptible';
  const loyalty = m.loyalty > 0.75 ? 'Party loyalist' : m.loyalty > 0.6 ? 'Usually follows the party' : 'Independent-minded';
  const pet = m.pet ? `${m.pet.dir > 0 ? 'Raise' : 'Lower'} ${POLICY[m.pet.key].label.toLowerCase()}` : 'Nothing in particular';
  const tags = [
    m.bribedUntil >= g.month ? '💰 On your payroll' : '',
    m.promise ? `🤝 Promised: ${m.promise.dir > 0 ? 'raise' : 'lower'} ${POLICY[m.promise.key].label.toLowerCase()} by ${fmtMonth(dateOf(m.promise.deadline))}${m.promise.byAide ? ` (made by your ${game.aideTitle})` : ''}` : '',
    m.betrayed ? '💔 You broke a promise to them' : '',
  ].filter(Boolean);
  const stances = [];
  if (m.known && g.bill) stances.push(row('On your bill', stanceLabel(g.support(m, g.bill.changes, true, g.bill.noise))));
  if (m.known && g.noConfidence) stances.push(row('No-confidence vote', g.stayScore(m, g.noConfidence.noise) >= 0 ? '<span class="good">Backs you</span>' : '<span class="bad">Wants you out</span>'));
  const canPromise = g.canPromise(m);
  return `
    <div class="box leg-card" style="--party:${p.color}">
      <button class="link close" data-act="close">×</button>
      <div class="leg-name">${esc(m.name)}</div>
      <div class="muted small"><i class="dot" style="background:${p.color}"></i>${p.name}${m.party === g.leaderParty ? ' (your party)' : ''} · ${loyalty}</div>
      ${row('Relationship', `<span class="${relClass(m.relationship)}">${relLabel(m.relationship)}</span>`)}
      ${row('Favours owed', favourLabel(m.credit))}
      <div class="muted small">${m.party === g.leaderParty ? 'You lead their party, so they lean toward your bills and their objections count for less. ' : ''}Passing laws they want banks favours; they spend them backing your bills they would otherwise oppose.</div>
      ${m.known ? row('Cares most about', pet) + row('Integrity', honesty) : row('Cares most about', '<span class="muted">Meet them to find out</span>')}
      ${stances.join('')}
      ${tags.map((t) => `<div class="small">${t}</div>`).join('')}
      <div class="btns">
        <button class="secondary" data-act="meet" ${g.canMeet(m) ? '' : 'disabled'} title="Improves your relationship and reveals what they want">${g.month - m.lastMet < 3 ? 'Met recently' : `Meet (${COSTS.meet}⚡)`}</button>
        <button class="secondary" data-act="promise" ${canPromise ? '' : 'disabled'} title="Promise to make their pet change within a year. Break it and they'll turn on you.">Offer policy (${COSTS.promise}⚡)</button>
        <button class="danger" data-act="bribe" ${g.canBribe(m) ? '' : 'disabled'} title="Works on the corruptible. Honest ones may go to the press.">Bribe (${money(g.bribeCost)})</button>
      </div>
      ${legFeedback ? `<div class="feedback">${legFeedback}</div>` : ''}
    </div>`;
}

function renderLegislature() {
  const g = game;
  const body = $('dash-body');
  body.dataset.tab = 'legislature';
  const seats = g.seats;
  const sel = g.members.find((m) => m.id === selectedLeg);
  if (!sel) selectedLeg = null;
  const relAvg = (pid) => {
    const ms = g.members.filter((m) => m.party === pid);
    return ms.length ? ms.reduce((a, m) => a + m.relationship, 0) / ms.length : 0;
  };
  let list = g.members.filter((m) => legFilter === 'all' || m.party === legFilter);
  list = list.sort((a, b) => b.relationship - a.relationship);

  let nc = '';
  if (g.noConfidence) {
    const w = g.noConfidenceWhip();
    nc = `<div class="box alert-box"><div class="box-title">⚠ No-confidence vote ${fmtMonth(dateOf(g.noConfidence.voteAt))}</div>
      <div>Likely to vote you out: <b class="${w.remove >= w.needed ? 'bad' : 'good'}">${w.remove}</b> (needs ${w.needed})</div>
      <div class="muted small">${g.regime ? 'Win Committee members over before the plenum.' : 'Win legislators over before the vote.'}</div></div>`;
  }

  body.innerHTML = `
    <div class="title">${partySystem.real ? esc(partySystem.chamber) : 'Legislature'}</div>
    <div class="muted small">${g.regime
    ? `${esc(g.regime.ruling)} · ${esc(g.regimeType.label)}. Its factions bargain over every law: bills need 51 votes. There are no elections; removing you takes ${g.ousterVotes} votes at a plenum. Committee loyalty: <b class="${g.eliteLoyalty < -0.15 ? 'bad' : g.eliteLoyalty > 0.2 ? 'good' : ''}">${g.eliteLoyalty >= 0 ? '+' : ''}${Math.round(g.eliteLoyalty * 100)}</b>.`
    : `Bills need 51 votes. Removing you needs ${g.ousterVotes}. Next election ${fmtMonth(dateOf(g.nextElection))} (${g.monthsToElection} months).`}</div>
    ${nc}
    ${aideHtml(g)}
    ${hemicycle(g.members)}
    <div class="parties">
      ${seatOrder().map((pid) => `
        <div class="party-row ${pid === g.leaderParty ? 'mine' : ''}">
          <span><i class="dot" style="background:${PARTY[pid].color}"></i>${PARTY[pid].name}${pid === g.leaderParty ? ' (yours)' : ''}</span>
          <span>${seats[pid]} seats · <span class="${relClass(relAvg(pid))}">${relLabel(relAvg(pid))}</span></span>
        </div>`).join('')}
    </div>
    ${g.campaignOpen ? `<div class="btns"><button class="primary" data-act="campaign" ${g.capital >= COSTS.campaign && g.campaign < 0.06 ? '' : 'disabled'}>Campaign for your party (${COSTS.campaign}⚡)</button></div>` : ''}
    <div id="leg-card">${sel ? legislatorCard(sel) : '<div class="muted small card-hint">Choose a seat or a name to meet a legislator.</div>'}</div>
    <div class="section">Members</div>
    <select id="leg-filter">
      <option value="all">All parties</option>
      ${PARTIES.map((p) => `<option value="${p.id}" ${legFilter === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
    </select>
    <div class="leg-list">
      ${list.map((m) => `
        <div class="leg-row ${m.id === selectedLeg ? 'sel' : ''}" data-leg="${m.id}">
          <i class="dot" style="background:${PARTY[m.party].color}"></i>
          <span class="leg-row-name">${esc(m.name)}</span>
          <span class="leg-icons">${m.bribedUntil >= g.month ? '💰' : ''}${m.promise ? '🤝' : ''}${(m.credit || 0) >= 0.3 ? `<span title="Owes you favours">⭐</span>` : ''}${m.betrayed ? '💔' : ''}${m.known ? '' : '<span class="muted" title="Not met yet">?</span>'}</span>
          <span class="${relClass(m.relationship)} leg-rel">${relLabel(m.relationship)}</span>
        </div>`).join('')}
    </div>`;

  body.querySelectorAll('[data-leg]').forEach((el) => el.addEventListener('click', () => {
    selectedLeg = +el.dataset.leg;
    legFeedback = '';
    renderLegislature();
    $('leg-card').scrollIntoView({ block: 'nearest' });
  }));
  $('leg-filter').onchange = (e) => { legFilter = e.target.value; renderLegislature(); };
  body.querySelector('[data-act="campaign"]')?.addEventListener('click', () => { g.campaignRally(); render(); });
  bindAide(body);

  const card = $('leg-card');
  card.querySelector('[data-act="close"]')?.addEventListener('click', () => { selectedLeg = null; renderLegislature(); });
  card.querySelector('[data-act="meet"]')?.addEventListener('click', () => {
    const r = g.meet(sel);
    legFeedback = r ? `Good meeting. ${sel.name.split(' ')[0]} warms to you.` : '';
    render();
  });
  card.querySelector('[data-act="promise"]')?.addEventListener('click', () => {
    if (g.promise(sel)) legFeedback = `Deal. ${sel.name.split(' ')[0]} expects results within a year.`;
    render();
  });
  card.querySelector('[data-act="bribe"]')?.addEventListener('click', () => {
    const r = g.bribe(sel);
    legFeedback = { accepted: '💰 They pocketed it. They\'ll back your bills for a year (if nobody finds out).', refused: 'They refused, and they\'re offended.', exposed: '📰 They went to the press!' }[r] || '';
    render();
  });
}

// ---------- Prompts (pop-ups that pause the game) ----------
function partyBreakdown(result) {
  return `<div class="breakdown">${seatOrder().filter((pid) => result.byParty[pid]).map((pid) => {
    const bp = result.byParty[pid];
    return `<div class="row"><span><i class="dot" style="background:${PARTY[pid].color}"></i>${PARTY[pid].name}</span><span><span class="good">${bp.yes} yes</span> · <span class="bad">${bp.no} no</span></span></div>`;
  }).join('')}</div>`;
}

function showPrompt(p) {
  openPrompt = p;
  const done = () => {
    game.prompts.shift();
    openPrompt = null;
    closeModal();
    render();
  };
  let html = '';
  let wire = (root) => root.querySelector('[data-act="ok"]').addEventListener('click', done);

  if (p.type === 'vote') {
    html = `<h2 class="${p.passed ? 'good' : 'bad'}">${p.title}</h2>
      ${p.name ? `<p class="bill-name">${esc(p.name)}</p>` : ''}
      <ul>${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <div class="big-vote"><span class="good">${p.result.yes} yes</span> – <span class="bad">${p.result.no} no</span> <span class="muted">(${p.needed} needed${p.override ? ' to override' : ''})</span></div>
      ${partyBreakdown(p.result)}
      <div class="modal-actions"><button class="primary" data-act="ok">OK</button></div>`;
  } else if (p.type === 'desk') {
    const sp = PARTY[p.sponsor];
    // Every party's majority voted for it: say so, rather than make it look like a party-line win.
    const parties = Object.values(p.result.byParty);
    const crossParty = parties.length > 1 && parties.every((v) => v.yes > v.no);
    html = `<h2>A bill is on your desk</h2>
      ${p.name ? `<p class="bill-name">${esc(p.name)}</p>` : ''}
      <p>The legislature passed ${p.name ? 'it' : 'a bill'} from the <b style="color:${sp.color}">${sp.name}</b>, ${p.result.yes}–${p.result.no}${crossParty ? ', with every party backing it (each party’s platform favours this change)' : ''}:</p>
      <ul><li>${esc(p.line)}</li></ul>
      ${partyBreakdown(p.result)}
      <p class="muted small">Sign it into law, or veto it. A veto can be overridden with 67 votes, and ${the(sp, 'name')} won't like it.</p>
      <div class="modal-actions"><button class="danger" data-act="veto">Veto</button><button class="primary" data-act="sign">Sign into law</button></div>`;
    wire = (root) => {
      root.querySelector('[data-act="sign"]').addEventListener('click', () => { game.sign(p); done(); });
      root.querySelector('[data-act="veto"]').addEventListener('click', () => { game.veto(p); done(); });
    };
  } else if (p.type === 'election') {
    html = `<h2>Election results</h2>
      <div class="breakdown">${seatOrder().map((pid) => {
        const diff = p.seats[pid] - p.before[pid];
        return `<div class="row ${pid === game.leaderParty ? 'mine' : ''}"><span><i class="dot" style="background:${PARTY[pid].color}"></i>${PARTY[pid].name}${pid === game.leaderParty ? ' (yours)' : ''}</span>
          <span>${pct(p.shares[pid] * 100)} · <b>${p.seats[pid]} seats</b> <span class="${diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted'}">(${diff >= 0 ? '+' : ''}${diff})</span></span></div>`;
      }).join('')}</div>
      ${hemicycle(game.members)}
      <p class="muted small">${p.seats[game.leaderParty] > 50 ? 'Your party has a majority!' : 'No majority for your party: you\'ll need allies.'} Next election in ${game.electionEvery / 12} years.</p>
      <div class="modal-actions"><button class="primary" data-act="ok">Continue</button></div>`;
  } else if (p.type === 'budget') {
    showBudgetEditor(done);
    return;
  } else if (p.type === 'budgetReturn') {
    const rows = BUDGET.map((b) => {
      const changed = Math.abs(p.amended[b.key] - p.proposal[b.key]) >= 0.01;
      return `<tr class="${changed ? 'changed' : ''}"><td>${b.label}</td><td>${pct(p.proposal[b.key], 2)}</td><td>${changed ? `<b>${pct(p.amended[b.key], 2)}</b>` : pct(p.amended[b.key], 2)}</td></tr>`;
    }).join('');
    const total = (bud) => BUDGET_KEYS.reduce((a, k) => a + bud[k], 0);
    html = p.fromLegislature
      ? `<h2>The legislature passed its own budget</h2>
      <p>To end the shutdown, the legislature passed a budget of its own, ${p.result.yes}–${p.result.no}.</p>
      <table class="budget-table"><tr><th>% of GDP</th><th>Last year</th><th>Legislature</th></tr>${rows}
        <tr class="total"><td>Total programs</td><td>${pct(total(p.proposal), 2)}</td><td>${pct(total(p.amended), 2)}</td></tr></table>
      <p class="muted small">Sign it to end the shutdown. Veto it and the shutdown goes on, and more voters will blame you.</p>`
      : `<h2>The legislature returned your budget</h2>
      <p>${p.changes.length ? `They made ${p.changes.length} change${p.changes.length > 1 ? 's' : ''} and passed it ${p.result.yes}–${p.result.no}.` : `They passed it unchanged, ${p.result.yes}–${p.result.no}.`}</p>
      <table class="budget-table"><tr><th>% of GDP</th><th>You</th><th>Legislature</th></tr>${rows}
        <tr class="total"><td>Total programs</td><td>${pct(total(p.proposal), 2)}</td><td>${pct(total(p.amended), 2)}</td></tr></table>
      <p class="muted small">${game.shutdown ? 'Sign it to end the shutdown, or veto it and the shutdown goes on.' : 'Sign it, or veto it. Without a signed budget, the government shuts down until one passes.'}</p>`;
    html += `
      <div class="modal-actions"><button class="danger" data-act="veto">Veto</button><button class="primary" data-act="sign">Sign the budget</button></div>`;
    wire = (root) => {
      root.querySelector('[data-act="sign"]').addEventListener('click', () => { game.signBudget(p); done(); });
      root.querySelector('[data-act="veto"]').addEventListener('click', () => { game.vetoBudget(p); done(); });
    };
  } else if (p.type === 'shutdown') {
    const you = Math.round(p.blame * 100);
    html = `<h2 class="bad">⛔ The government has shut down</h2>
      <p>${p.cause === 'veto' ? 'You vetoed the budget' : 'The legislature voted down the budget'}, so there is no budget. Non-essential services have stopped. Each month it lasts costs growth and approval, and it gets worse over time.</p>
      <div class="blame"><div class="blame-bar"><i style="width:${you}%"></i></div>
        <div class="blame-legend"><span class="bad">Voters blame you ${you}%</span><span class="good">the legislature ${100 - you}%</span></div></div>
      <p>Voters punish whoever they blame. They judge how reasonable your budget was compared with what the legislature wanted${p.cause === 'veto' ? ', and they saw you veto it' : ''}.</p>
      <p class="muted small">In the <b>Budget</b> tab you can send a new budget, call a vote on a stopgap, give a speech, condemn the legislature, single out a party, or order emergency pay. After a while the legislature may pass its own budget and send it to you.</p>
      <div class="modal-actions"><button class="primary" data-act="ok">Go to the Budget tab</button></div>`;
    wire = (root) => root.querySelector('[data-act="ok"]').addEventListener('click', () => { tab = 'budget'; done(); expandSheet(); });
  } else if (p.type === 'debtCrisis') {
    const e = game.economy;
    html = `<h2 class="bad">💳 Debt crisis</h2>
      <p>Lenders have lost faith in your government (rated <b>${game.rating}</b>, debt ${pct(e.debtPct, 0)} of GDP, interest ${money(e.interest)}/yr). They are refusing to lend except at punishing rates. You must act now.</p>
      <div class="choices">
        <button class="choice" data-c="austerity"><b>Austerity</b><span>Cut every budget area by 12% right away. Lenders calm down and borrowing costs fall, but voters (especially low earners) are furious and growth slows.</span></button>
        ${e.currency.regime === 'union'
          ? `<button class="choice" data-c="rescue"><b>Ask for a rescue</b><span>You can't print ${esc(e.currency.name)}s. Your currency partners and the IMF lend you money and ease some of the debt, but only if you cut every budget area by 10%. Voters resent the outside control, and it costs political capital.</span></button>`
          : `<button class="choice" data-c="imf"><b>Call in the IMF</b><span>A loan and the IMF's backing: lenders calm down, and people trust your bank and currency more, so inflation falls faster. In return every budget area is cut by ${Math.round(CRISIS.imf.cut * 100)}%, inspectors watch your books for three years, and nationalists call it a surrender.</span></button>
            <button class="choice" data-c="print"><b>Print money</b><span>${game.bankMode === 'independent' ? 'Force the national bank to' : 'Have the national bank'} create money to buy a fifth of the debt. Painless today, but inflation jumps by about 10 points for a year and stays higher for three, the currency sags, and the bank and your credit rating carry the stain for years.${e.currency.regime === 'peg' ? ' The fixed exchange rate will come under heavy pressure.' : ''}</span></button>`}
        <button class="choice danger" data-c="default"><b>Default</b><span>Stop paying: lenders get back only ${Math.round((1 - CRISIS.default.haircut) * 100)}% of what they're owed. Banks holding the bonds fail and must be rescued, savers lose, ${e.currency.regime === 'union' ? `people pull their ${esc(e.currency.name)}s out fearing a new currency, and the budget must be cut ${Math.round(CRISIS.unionDefault.cut * 100)}%` : 'the currency crashes'}. You're rated D and cut off for ${Math.round(CRISIS.default.exclusion / 12 * 10) / 10} years, so any deficit must be printed; a deep recession follows, approval takes a big hit, and ratings stay junk for years.</span></button>
      </div>`;
    wire = (root) => root.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { game.resolveDebtCrisis(b.dataset.c); done(); }));
  } else if (p.type === 'event') {
    html = `<h2 class="${p.tone === 'bad' ? 'bad' : ''}">${p.icon ? `${p.icon} ` : ''}${esc(p.title)}</h2>
      <p>${esc(p.text)}</p>
      <div class="choices">${p.choices.map((c, i) => `<button class="choice" data-i="${i}"><b>${esc(c.label)}</b></button>`).join('')}</div>`;
    wire = (root) => root.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
      const choice = p.choices[+b.dataset.i];
      const outcome = game.chooseEvent(p, +b.dataset.i);
      const card = root.querySelector('.modal-card');
      card.innerHTML = `<h2>${p.icon ? `${p.icon} ` : ''}${esc(p.title)}</h2>
        <p class="muted small">You chose: ${esc(choice.label)}</p>
        <p>${esc(outcome || 'Done.')}</p>
        <div class="modal-actions"><button class="primary" data-act="ok">Continue</button></div>`;
      card.querySelector('[data-act="ok"]').addEventListener('click', done);
    }));
  } else if (p.type === 'nominate') {
    const n = game.nomination;
    const options = [...n.candidates];
    if (n.current && game.month < n.current.termEnds + 2) options.push({ ...n.current, reappoint: true });
    html = `<h2>Nominate a national bank governor</h2>
      <p>${esc(n.current.name)}'s term is ending. Choose a nominee; the legislature votes to confirm.</p>
      <div class="nominees">${options.map((c, i) => {
        const w = game.governorWhip(c);
        return `<button class="nominee" data-i="${i}">
          <span><b>${esc(c.name)}</b>${c.reappoint ? ' (reappoint)' : ''}${c.consensus ? ' · 🤝 Cross-party pick' : ''} · ${STANCES[c.stance].label}</span>
          <span class="muted small">${c.consensus ? 'The legislature would reject the others, so party leaders put forward someone respected on all sides. ' : ''}${STANCES[c.stance].blurb}</span>
          <span class="small">Likely votes: <span class="good">${w.yes + w.leanYes} yes</span> · <span class="bad">${w.no + w.leanNo} no</span></span>
        </button>`;
      }).join('')}</div>`;
    wire = (root) => root.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
      const c = options[+b.dataset.i];
      game.prompts.shift();
      openPrompt = null;
      closeModal();
      game.nominate({ name: c.name, stance: c.stance, consensus: c.consensus || 0 });
      render();
    }));
  } else if (p.type === 'leaderElection') {
    const opp = PARTY[p.opponent.party];
    html = `<h2 class="${p.won ? 'good' : 'bad'}">${p.won ? (p.founding ? 'You won the first free election!' : 'You were re-elected!') : 'You lost the election'}</h2>
      <div class="breakdown">
        ${row(`<i class="dot" style="background:${PARTY[game.leaderParty].color}"></i>You (${PARTY[game.leaderParty].short})`, `<b>${pct(p.share)}</b>`)}
        ${row(`<i class="dot" style="background:${opp.color}"></i>${esc(p.opponent.name)} (${opp.short})`, `<b>${pct(100 - p.share)}</b>`)}
      </div>
      <p class="muted small">${p.won ? 'Another 4 years. You gained political capital from your win.' : 'The voters have chosen someone else.'}</p>
      <div class="modal-actions"><button class="primary" data-act="ok">${p.won ? 'Continue' : 'OK'}</button></div>`;
  } else if (p.type === 'gameover') {
    const years = (game.month / 12).toFixed(1);
    html = `<h2 class="bad">Your time in office is over</h2>
      <p>${esc(p.reason)}</p>
      ${row('Time in office', `${years} years`)}
      ${row('Final approval', pct(game.approval, 0))}
      ${row('GDP change', delta(game.economy.gdp, game.economy.start.gdp) || '0%')}
      ${row('Treasury', money(game.economy.treasury, 2))}
      <div class="modal-actions"><button class="primary" data-act="again">Play again</button></div>`;
    wire = (root) => root.querySelector('[data-act="again"]').addEventListener('click', () => location.reload());
  } else {
    html = `<h2>${esc(p.title)}</h2><p>${esc(p.text)}</p><div class="modal-actions"><button class="primary" data-act="ok">OK</button></div>`;
  }
  wire(modal(html, { wide: p.type === 'election' }));
}

// ---------- Budget editor (every January) ----------
function showBudgetEditor(done) {
  const g = game;
  const e = g.economy;
  const draftBudget = { ...e.budget };
  const year = g.date.getUTCFullYear();
  let aideAp = null; // how your Chief of Staff negotiates it (null: you don't send them)
  const viewsFor = (ap) => Object.fromEntries(BUDGET.map((b) => [b.key, g.chamberBudget(b.key, ap && g.staff.chief ? g.aideBudgetPower(ap) : 0)]));
  let views = viewsFor(null);
  const widest = viewsFor(g.staff.chief ? 'deals' : null);
  const ranges = Object.fromEntries(BUDGET.map((b) => {
    const v = widest[b.key];
    return [b.key, Math.max(g.startBudget[b.key] * 2.5, v.hi * 1.4, e.budget[b.key] * 1.5, 0.5)];
  }));
  const aide = g.staff.chief;
  const aideBox = aide ? `
    <div class="section">Your ${esc(g.aideTitle)}</div>
    <div class="muted small">Send ${esc(aide.name)} to negotiate (⚡${TASKS.budget.cost}) and the legislature will accept more: the band widens. Results vary.</div>
    <div class="btns">${[['', 'Handle it yourself'], ...Object.entries(APPROACHES).map(([k, x]) => [k, x.label])].map(([k, l]) => `<button class="${k === '' ? 'primary' : 'secondary'}" data-aide-ap="${k}" ${k && g.capital < TASKS.budget.cost ? 'disabled' : ''} title="${esc(APPROACHES[k]?.blurb || '')}">${esc(l)}</button>`).join('')}</div>` : '';

  const summary = () => {
    const programs = BUDGET_KEYS.reduce((a, k) => a + draftBudget[k], 0);
    const spend = (e.gdp * programs) / 100 + e.subsidyCost + e.industryCost + e.interest;
    const bal = e.income.total - spend;
    return `
      ${row('Programs', `${pct(programs, 2)} of GDP · ${money((e.gdp * programs) / 100, 2)}`)}
      ${row('Interest on the debt', money(e.interest, 2))}
      ${row('Expected tax income', money(e.income.total, 2))}
      ${row('<b>Expected balance</b>', `<b class="${bal >= 0 ? 'good' : 'bad'}">${money(bal, 2)} (${pct((bal / e.gdp) * 100)} of GDP)</b>`)}
      ${row('Debt today', `${pct(e.debtPct, 0)} of GDP`)}`;
  };

  const root = modal(`
    <h2>Budget for ${year}</h2>
    <p class="muted small">Set spending for each area (as % of GDP). The green band shows what the legislature will accept; outside it, they'll amend your numbers when they debate it this month.</p>
    <div class="budget-editor">
      ${BUDGET.map((b) => {
        const v = views[b.key];
        const max = ranges[b.key];
        const left = (v.lo / max) * 100;
        const width = ((v.hi - v.lo) / max) * 100;
        return `
          <div class="bud-row">
            <div class="policy-head"><span title="${esc(b.blurb)}">${b.label}</span><span class="policy-val" id="bv-${b.key}"></span></div>
            <div class="bud-track">
              <div class="bud-band" data-band="${b.key}" style="left:${left}%;width:${width}%"></div>
              <div class="bud-mid" style="left:${(v.median / max) * 100}%"></div>
              <input type="range" data-bkey="${b.key}" min="0" max="${max.toFixed(2)}" step="0.05" value="${draftBudget[b.key]}" />
            </div>
            <div class="muted small">${esc(b.blurb)}${b.key === 'health' ? ` Your ${POLICY.healthcare.levels[e.policy.healthcare].toLowerCase()} system needs about ${pct(e.healthNeed, 2)}.` : ''}</div>
          </div>`;
      }).join('')}
    </div>
    ${aideBox}
    <div class="box" id="bud-summary"></div>
    <div class="modal-actions">
      ${g.shutdown ? '' : `<button class="secondary" data-act="keep">Keep last year's budget</button>`}
      <button class="primary" data-act="submit">Send to the legislature</button>
    </div>`, { wide: true });

  const refresh = () => {
    for (const b of BUDGET) {
      const v = views[b.key];
      const val = draftBudget[b.key];
      const outside = val < v.lo || val > v.hi;
      const band = root.querySelector(`[data-band="${b.key}"]`);
      band.style.left = `${(v.lo / ranges[b.key]) * 100}%`;
      band.style.width = `${((v.hi - v.lo) / ranges[b.key]) * 100}%`;
      $(`bv-${b.key}`).innerHTML = `${pct(val, 2)} · ${money((e.gdp * val) / 100)}${outside ? ' <span class="bad small">likely amended</span>' : ''}`;
    }
    $('bud-summary').innerHTML = summary();
  };
  root.querySelectorAll('[data-bkey]').forEach((el) => el.addEventListener('input', () => {
    draftBudget[el.dataset.bkey] = Math.round(+el.value * 100) / 100;
    refresh();
  }));
  root.querySelectorAll('[data-aide-ap]').forEach((el) => el.addEventListener('click', () => {
    aideAp = el.dataset.aideAp || null;
    views = viewsFor(aideAp);
    root.querySelectorAll('[data-aide-ap]').forEach((x) => { x.className = x === el ? 'primary' : 'secondary'; });
    refresh();
  }));
  root.querySelector('[data-act="submit"]').addEventListener('click', () => {
    g.submitBudget(draftBudget);
    if (aideAp) g.orderAide('budget', aideAp);
    done();
  });
  root.querySelector('[data-act="keep"]')?.addEventListener('click', () => { g.keepBudget(); done(); });
  refresh();
}

// ---------- Military ----------
const STAT_LABELS = { attack: 'Attack', defence: 'Defence', logistics: 'Logistics', leadership: 'Leadership' };
const num = (n) => Math.round(n).toLocaleString('en-US');

/** Your forces compared with the world: rank by fighting power. */
function militaryRank(g) {
  const mine = g.military.power(g.economy);
  const list = Object.values(g.diplomacy.nations).filter((n) => !n.territory && n.forces);
  return 1 + list.filter((n) => n.forces.power > mine).length;
}
function statBar(v) { return `<span class="stat-bar"><i style="width:${Math.min(100, v * 10)}%"></i></span>${v}`; }
function generalHtml(g, gen, { compact: small = false } = {}) {
  if (!gen) return '<div class="muted">Vacant</div>';
  const traits = gen.traits.map((t) => `<span class="tag" title="${esc(TRAITS[t].blurb)}">${esc(TRAITS[t].label)}</span>`).join('');
  const war = g.activeWars.find((w) => w.playerSide && w.commander === gen.id);
  return `<div><b>${esc(gen.rank)} ${esc(gen.name)}</b> <span class="muted small">age ${gen.age}${gen.wars ? ` · ${gen.wins}/${gen.wars} wars won` : ''}</span></div>
    ${war ? `<div class="small warn">Leading the ${esc(g.warName(war))}</div>` : ''}
    <div class="gen-stats small">${Object.entries(STAT_LABELS).map(([k, l]) => `<span>${l} ${statBar(gstat(gen, k))}</span>`).join('')}</div>
    ${small ? '' : `<div class="small">Loyalty to you ${statBar(gen.loyalty)} · Popularity ${Math.round(gen.popularity)}%</div>`}
    <div>${traits}</div>`;
}

function renderMilitary() {
  const g = game;
  const e = g.economy;
  const mil = g.military;
  const body = $('dash-body');
  body.dataset.tab = 'military';
  const mine = g.activeWars.filter((w) => w.playerSide);
  const others = g.activeWars.filter((w) => !w.playerSide);
  const past = g.wars.filter((w) => w.over).slice(-5).reverse();
  const reach = mil.reach();
  body.innerHTML = `
    <div class="title">Armed forces</div>
    <div class="status">${mine.length ? `<span class="bad">At war</span>` : 'At peace'} · ranked #${militaryRank(g)} in the world by strength</div>
    ${row('Fighting strength', `${mil.power(e).toFixed(0)} <span class="muted small">(index)</span>`)}
    ${mil.doctrine !== 'balanced' ? row('Strength at home / abroad', `${(mil.power(e) * mil.doc.def).toFixed(0)} / ${(mil.power(e) * mil.doc.atk).toFixed(0)}`) : ''}
    ${mil.bases.length ? row('Foreign troops here', mil.bases.map((x) => esc(g.diplomacy.nations[x]?.name ?? x)).join(', ')) : ''}
    ${row('Active troops', num(mil.troops))}
    ${row('Defence spending', `${pct(e.budget.defence, 1)} of GDP · ${money((e.budget.defence / 100) * e.gdp)}/yr`)}
    ${row('Equipment', money(mil.equipment, 1))}
    ${row('Reach', reach > 0.8 ? 'Global' : reach > 0.55 ? 'Long range' : reach > 0.3 ? 'Regional' : 'Neighbours only')}
    ${row('Nuclear weapons', mil.nuclear ? 'Yes' : 'No')}
    <div class="muted small">Strength comes from equipment (built up from the defence budget over years), troops and technology. Change defence spending in the Budget tab.</div>
    <div class="btns"><button class="primary" data-mil="plan">⚔ Plan a campaign</button></div>
    ${buildHtml(g)}
    ${mine.length ? `<div class="section">Your wars</div>${mine.map((w) => warHtml(g, w)).join('')}` : ''}
    <div class="section">Commands</div>
    <div class="muted small">Generals' skills count in every war: the commander most, the chiefs of the forces involved a little. Disloyal, popular generals are dangerous.</div>
    ${Object.entries(mil.commands).map(([k, gen]) => `<div class="bloc"><div class="bloc-head"><b>${esc(COMMANDS[k].label)}</b> <span class="muted small">${esc(COMMANDS[k].blurb)}</span></div>
      ${generalHtml(g, gen)}
      <div class="btns"><button class="secondary" data-mil="appoint" data-cmd="${k}" ${g.capital >= MIL_COSTS.appoint ? '' : 'disabled'}>${gen ? 'Replace' : 'Appoint'} (⚡${MIL_COSTS.appoint})</button>
      ${gen ? `<button class="danger" data-mil="dismiss" data-id="${gen.id}" ${g.capital >= MIL_COSTS.dismiss ? '' : 'disabled'}>Dismiss (⚡${MIL_COSTS.dismiss})</button>` : ''}</div></div>`).join('')}
    <div class="section">Officers without a command (${mil.pool.length})</div>
    ${mil.pool.map((gen) => `<div class="bloc">${generalHtml(g, gen, { compact: true })}</div>`).join('')}
    ${insurgencyHtml(g)}
    ${integratedHtml(g)}
    <div class="section">Wars around the world</div>
    ${others.length ? others.map((w) => warHtml(g, w)).join('') : '<div class="muted small">No other wars right now.</div>'}
    ${past.length ? `<div class="section">Past wars</div>${past.map((w) => `<div class="small">${esc(g.warName(w))}: ${esc(warResult(g, w))} · ${num(w.killed.attacker + w.killed.defender)} soldiers and ${num(w.killed.civilians)} civilians killed</div>`).join('')}` : ''}`;
  body.querySelector('[data-mil="plan"]').addEventListener('click', () => campaignPlanner(null));
  body.querySelectorAll('[data-mil="appoint"]').forEach((b) => b.addEventListener('click', () => appointPicker(b.dataset.cmd)));
  body.querySelectorAll('[data-mil="dismiss"]').forEach((b) => b.addEventListener('click', () => {
    const gen = g.military.general(+b.dataset.id);
    confirmDialog(`Dismiss ${gen.name}?`, `${gen.rank} ${gen.name} will leave the armed forces.${gen.popularity > 55 ? ' They are popular: voters will not like it.' : ''}`, 'Dismiss', true, () => g.dismissGeneral(gen.id));
  }));
  bindWars(body);
  bindInsurgency(body);
  bindBuild(body);
  body.querySelectorAll('[data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
}

// ---- Building your forces ----
function buildHtml(g) {
  const mil = g.military;
  const e = g.economy;
  const d = g.diplomacy;
  const sp = mil.split;
  const ib = mil.industryBuild;
  const ind = g.canBuildIndustry();
  const sellers = Object.keys(SELLERS).filter((iso) => d.nations[iso]);
  const okSellers = sellers.filter((iso) => g.sellerCheck(iso).ok);
  const protectors = PROTECTORS.filter((iso) => d.nations[iso] && !mil.bases.includes(iso));
  const arriving = mil.deliveries.reduce((a, x) => a + x.perMonth * x.monthsLeft, 0);
  const licence = mil.industry < 3 ? g.licencePartner() : null;
  return `
    <div class="section">Building your forces</div>
    <div class="bloc"><div class="bloc-head"><b>Military service</b> <span class="muted small">Now: ${esc(DRAFT[mil.draft].label)}${mil.draft0 !== mil.draft ? ` (was ${esc(DRAFT[mil.draft0].label.toLowerCase())})` : ''}</span></div>
      <div class="muted small">${esc(DRAFT[mil.draft].blurb)} Changing it needs a vote.</div>
      <div class="btns">${Object.entries(DRAFT).map(([k, x]) => `<button class="${k === mil.draft ? 'primary' : 'secondary'}" data-build="draft" data-k="${k}" ${k === mil.draft || g.capital < MIL_COSTS.draft ? 'disabled' : ''} title="${esc(x.blurb)}">${esc(x.label)}</button>`).join('')}</div>
      ${e.conscripts > 1000 ? `<div class="muted small">${num(e.conscripts)} more people in uniform than in ${START_YEAR}, out of the workforce.</div>` : ''}</div>
    <div class="bloc"><div class="bloc-head"><b>Where the money goes</b> <span class="muted small">${pct(e.budget.defence, 1)} of GDP on defence</span></div>
      ${row('People (pay, more troops)', pct(sp.personnel * 100, 0))}
      ${row('Equipment (more and newer kit)', pct(sp.equipment * 100, 0))}
      ${row('Training (better troops)', pct(sp.training * 100, 0))}
      <div class="btns"><button class="secondary" data-build="split" ${g.capital >= MIL_COSTS.split ? '' : 'disabled'}>Change the plan (⚡${MIL_COSTS.split})</button></div></div>
    <div class="bloc"><div class="bloc-head"><b>Doctrine</b> <span class="muted small">Now: ${esc(DOCTRINES[mil.doctrine].label)}</span></div>
      <div class="muted small">${esc(DOCTRINES[mil.doctrine].blurb)}</div>
      ${mil.doctrineChange ? `<div class="small warn">Retraining for ${esc(DOCTRINES[mil.doctrineChange.to].label.toLowerCase())}: ready ${fmtMonth(dateOf(mil.doctrineChange.at))}.</div>` : ''}
      <div class="btns">${Object.entries(DOCTRINES).map(([k, x]) => `<button class="${k === mil.doctrine ? 'primary' : 'secondary'}" data-build="doctrine" data-k="${k}" ${k === mil.doctrine || mil.doctrineChange || g.capital < MIL_COSTS.doctrine ? 'disabled' : ''} title="${esc(x.blurb)}">${esc(x.label)}</button>`).join('')}</div></div>
    <div class="bloc"><div class="bloc-head"><b>Arms industry</b> <span class="muted small">Level ${mil.industry} of 3</span></div>
      <div class="muted small">Home-made equipment costs less (each level adds 12% to what your equipment budget buys), factories surge production in wartime, and exports bring in money and friends among your customers.${licence ? ` <b>${esc(licence.name)}</b> would help you build it under licence, at half the price.` : ' Close friends with an arms seller can build it under licence: half the price, and possible for poorer countries.'}</div>
      ${ib ? `<div class="small warn">Building level ${ib.level}${ib.partner ? ` with ${esc(d.nations[ib.partner]?.name ?? ib.partner)}` : ''}: ready ${fmtMonth(dateOf(ib.at))}.</div>` : ''}
      <div class="btns"><button class="secondary" data-build="industry" ${ind.ok ? '' : 'disabled'} title="${esc(ind.why || '')}">Expand it: ${money(g.industryCost() * (licence ? DEFENCE.industry.licenceDiscount : 1))} over 2 years (⚡${MIL_COSTS.industry})</button></div>
      ${!ind.ok && !ib && mil.industry < 3 ? `<div class="muted small">${esc(ind.why)}</div>` : ''}</div>
    <div class="bloc"><div class="bloc-head"><b>Buy weapons abroad</b></div>
      <div class="muted small">Fast, and modern kit from a richer country is worth more than its price. Sellers want good relations; their rivals take note.</div>
      ${mil.deliveries.length ? `<div class="small">On order: ${mil.deliveries.map((x) => `${esc(d.nations[x.from]?.name ?? x.from)} (${x.monthsLeft} months left)`).join(', ')} · ${money(arriving)} of equipment to come</div>` : ''}
      <div class="btns"><button class="secondary" data-build="buy" ${okSellers.length && g.capital >= MIL_COSTS.buy ? '' : 'disabled'}>Shop for weapons (⚡${MIL_COSTS.buy})</button></div>
      ${okSellers.length ? '' : '<div class="muted small">No seller is friendly enough right now.</div>'}</div>
    <div class="bloc"><div class="bloc-head"><b>Foreign troops</b></div>
      <div class="muted small">A great power with troops in your country will almost surely fight for you, attackers count its forces as if they were yours, and it pays rent. Its rivals will hate it, some of your people will protest, and nationalists resent foreign boots on your soil.</div>
      ${mil.bases.length ? mil.bases.map((iso) => `<div class="row"><span>${esc(d.nations[iso]?.name ?? iso)} has troops here <span class="muted small">· pays ${money(g.baseRent(iso))}/yr</span></span><span><button class="danger small-btn" data-build="close" data-k="${iso}" ${g.capital >= MIL_COSTS.closeBase ? '' : 'disabled'}>Ask them to leave (⚡${MIL_COSTS.closeBase})</button></span></div>`).join('') : ''}
      <div class="btns">${protectors.map((iso) => { const c = g.baseCheck(iso); return `<button class="secondary" data-build="base" data-k="${iso}" ${c.ok ? '' : 'disabled'} title="${esc(c.why || `About ${Math.round(c.chance * 100)}% chance they agree`)}">Invite ${esc(d.nations[iso].name)}${c.ok ? ` (${Math.round(c.chance * 100)}%)` : ''}</button>`; }).join('')}</div>
      <div class="muted small">Inviting costs ⚡${MIL_COSTS.base}. Only close friends (relations 50+) say yes.</div></div>
    ${defenceHtml(g)}
    ${abroadHtml(g)}`;
}
/** Reserves, stay-behind networks, a foreign legion and peacekeeping (defence.js). */
function defenceHtml(g) {
  const mil = g.military;
  const d = g.diplomacy;
  const R = DEFENCE.reserves;
  const S = DEFENCE.stayBehind;
  const lvlBtns = (levels, cur, build, kind, check) => `<div class="btns">${levels.map((L, i) => { const c = check(i); const on = i === (build?.level ?? cur); return `<button class="${on ? 'primary' : 'secondary'}" data-build="${kind}" data-k="${i}" ${on || !c.ok ? 'disabled' : ''} title="${esc(`${L.blurb}${L.cost ? ` About ${money(L.cost * g.economy.gdp)} a year.` : ''}${c.ok || on ? '' : ` ${c.why}`}`)}">${esc(L.label)}</button>`; }).join('')}</div>`;
  const lc = g.legionCheck();
  const missions = g.missionOptions();
  const ready = (b) => (b ? `<div class="small warn">Building up to ${esc((b.kind === 'r' ? R : S).levels[b.level].label.toLowerCase())}: ready ${fmtMonth(dateOf(Math.ceil(b.at)))}.</div>` : '');
  return `
    <div class="bloc"><div class="bloc-head"><b>Reserves</b> <span class="muted small">Now: ${esc(R.levels[mil.reserves].label)}${mil.reserves ? ` · about ${num(mil.troops * g.reserveSize())} reservists` : ''}</span></div>
      <div class="muted small">Cheap in peacetime. When you are attacked, reservists are called up over ${R.mobilise} months and the army swells; attackers count them. Called-up reservists leave their jobs. Half as many without conscription.</div>
      ${mil.called > 0 ? `<div class="small warn">${num(mil.called)} reservists called up.</div>` : ''}
      ${ready(mil.reserveBuild && { ...mil.reserveBuild, kind: 'r' })}
      ${lvlBtns(R.levels, mil.reserves, mil.reserveBuild, 'reserves', (i) => g.reserveCheck(i))}</div>
    <div class="bloc"><div class="bloc-head"><b>Stay-behind resistance</b> <span class="muted small">Now: ${esc(S.levels[mil.stayBehind].label)}</span></div>
      <div class="muted small">Secret cells and arms caches. If your land is ever occupied, the resistance is strong from the first day, and would-be invaders know it: they need more strength to attack, and won't try to swallow you whole. Caches are sometimes found, and that makes the news.</div>
      ${ready(mil.stayBuild && { ...mil.stayBuild, kind: 's' })}
      ${lvlBtns(S.levels, mil.stayBehind, mil.stayBuild, 'stay', (i) => g.stayCheck(i))}</div>
    <div class="bloc"><div class="bloc-head"><b>Foreign legion</b> <span class="muted small">${mil.legion || mil.legionTroops > 0 ? `${num(mil.legionTroops)} legionnaires` : 'None'}</span></div>
      <div class="muted small">Immigrants serve for citizenship. More troops without conscription; immigrants settle in faster; nationalists object. Up to ${num(g.legionTarget())} could join, paid about ${money(DEFENCE.legion.pay * g.economy.gdp / Math.max(1, g.economy.population))} a year each.</div>
      <div class="btns"><button class="${mil.legion ? 'danger' : 'secondary'}" data-build="legion" ${lc.ok ? '' : 'disabled'} title="${esc(lc.why || '')}">${mil.legion ? 'Disband it (⚡5)' : `Found a foreign legion (⚡${DEFENCE.legion.capital})`}</button></div></div>
    <div class="bloc"><div class="bloc-head"><b>Peacekeeping</b> <span class="muted small">Combat experience: ${Math.round((mil.experience || 0) * 100)}% · troops ${Math.round(DEFENCE.peace.qualityPer * (mil.experience || 0) * 100)}% better</span></div>
      <div class="muted small">Send troops on UN missions for two years. They come back with experience that makes your whole army better, the UN covers the cost, and the host and the world are grateful. Some may not come back. Winning a war gives experience too.</div>
      ${mil.missions.map((m) => `<div class="row"><span>${num(m.troops)} in ${esc(d.nations[m.iso]?.name ?? m.iso)} <span class="muted small">until ${fmtMonth(dateOf(m.until))}${m.killed ? ` · ${m.killed} killed` : ''}</span></span><span><button class="secondary small-btn" data-build="recall" data-k="${m.iso}">Bring them home</button></span></div>`).join('')}
      ${missions.length ? missions.map((n) => { const cs = g.missionCheck(n.iso, 'small'); const cl = g.missionCheck(n.iso, 'large'); return `<div class="row"><span><a class="link" data-iso="${n.iso}">${esc(n.name)}</a> <span class="muted small">${n.danger >= 1.4 ? 'dangerous' : n.danger >= 0.9 ? 'some risk' : 'quiet'}</span></span><span><button class="secondary small-btn" data-build="mission" data-k="${n.iso}" data-s="small" ${cs.ok ? '' : 'disabled'} title="${esc(cs.why || '')}">${num(g.missionSize('small'))} troops</button> <button class="secondary small-btn" data-build="mission" data-k="${n.iso}" data-s="large" ${cl.ok ? '' : 'disabled'} title="${esc(cl.why || '')}">${num(g.missionSize('large'))}</button></span></div>`; }).join('') : '<div class="muted small">No UN missions need troops right now.</div>'}
      <div class="muted small">Sending a contingent costs ⚡${DEFENCE.peace.capital}.</div></div>`;
}
/** Military tab: occupied land and client states, and how you fight their insurgents. */
function insurgencyHtml(g) {
  const list = g.insurgencies();
  if (!list.length) return '';
  const kindLabel = { annex: 'Annexed', territory: 'Occupied region', puppet: 'Client state' };
  return `<div class="section">Occupied lands and insurgencies</div>
    <div class="muted small">Land you conquer and governments you install face insurgents. Choose how your forces fight them (⚡${COIN_COSTS.approach} to change orders) and who leads the fight, and order one-off actions. If an insurgency stays strong for long, an annexed country or region breaks free, and a client government falls. You can also end an occupation on your own terms.</div>
    ${list.map((x) => {
      const s = x.s;
      const u = s.unrest;
      const level = u <= 0 ? '<span class="good">pacified</span>' : u > 0.6 ? '<span class="bad">strong</span>' : u > 0.25 ? '<span class="warn">active</span>' : '<span class="good">fading</span>';
      const load = g.insurgencyLoad(s, x.iso);
      const appr = s.approach || 'garrison';
      const gen = g.coinCommander(s);
      const cw = s.status === 'commonwealth';
      const sup = Math.round(s.support ?? 60);
      const intel = Math.round(s.intel || 0);
      const actions = Object.entries(COIN_ACTIONS).filter(([k]) => k !== 'autonomy' || (x.kind === 'puppet' && !s.autonomy));
      const actBtn = ([k, a]) => {
        const busy = (k === 'raid' && s.raid) || (k === 'intel' && s.intelOp);
        const label = busy ? (k === 'raid' ? 'Raid under way…' : 'Gathering intelligence…') : `${esc(a.label)}${k === 'raid' ? ` (${Math.round(g.raidOdds(s) * 100)}%)` : ''} ⚡${a.capital}`;
        return `<button class="secondary" data-coin-act="${x.key}" data-k="${k}" ${!busy && g.capital >= a.capital ? '' : 'disabled'} title="${esc(a.blurb)}">${label}</button>`;
      };
      return `<div class="bloc"><div class="bloc-head"><a class="link" data-iso="${s.newIso || x.iso}">${esc(x.name)}</a> <span class="muted small">${cw ? 'Self-governing territory' : kindLabel[x.kind]} since ${fmtMonth(dateOf(s.since))}${s.autonomy && !cw ? ' · self-rule' : ''}</span></div>
        <div class="ins-bar"><i style="width:${Math.round(u * 100)}%" class="${u > 0.6 ? 'bad' : u > 0.25 ? 'warn' : 'good'}"></i></div>
        <div class="small">Insurgency: ${level}${u > 0 ? ` (${Math.round(u * 100)}%)` : ''}${s.movement && u > 0 ? ` · ${esc(s.movement)}, led by ${esc(s.chief)}` : ''}${s.highMonths >= 3 && x.kind !== 'puppet' ? ' · <span class="bad">close to breaking free</span>' : ''}</div>
        ${cw ? `<div class="small">Resentment of your rule: <span class="${s.resent > 0.5 ? 'bad' : s.resent > 0.3 ? 'warn' : 'good'}">${Math.round(s.resent * 100)}%</span> <span class="muted">${s.resent > 0.5 ? '· a demand for an independence vote is coming' : s.resent > 0.35 ? '· protests can turn violent' : '· calm for now, but it builds over time'}</span></div>` : ''}
        ${u > 0 ? `<div class="small muted">${num(load.troops)} troops tied down · ${money(load.cost)} a month</div>` : ''}
        ${s.killed || s.civilians ? `<div class="small muted">${num(s.killed || 0)} of your soldiers and ${num(s.civilians || 0)} civilians killed so far</div>` : ''}
        <div class="small">Support at home: <span class="${sup < 40 ? 'bad' : sup < 55 ? 'warn' : 'good'}">${sup}%</span>${u > 0 ? ` · Intelligence on targets: ${intel ? `${intel}%` : 'none'}` : ''}</div>
        ${x.kind !== 'puppet' && s.groups ? occPeopleHtml(g, x) : ''}
        ${u > 0 ? `<div class="small">Commander: ${gen ? `<b>${esc(gen.rank)} ${esc(gen.name)}</b> ${gen.traits.map((t) => `<span class="tag" title="${esc(TRAITS[t].blurb)}">${esc(TRAITS[t].label)}</span>`).join('')}${s.commander ? '' : ' <span class="muted">(by default)</span>'}` : '<span class="muted">none</span>'} <button class="secondary small-btn" data-coin-gen="${x.key}" ${g.capital >= COIN_COSTS.commander ? '' : 'disabled'}>Choose (⚡${COIN_COSTS.commander})</button></div>
        <div class="btns">${Object.entries(COIN).map(([k, c]) => `<button class="${k === appr ? 'primary' : 'secondary'}" data-coin="${x.key}" data-k="${k}" ${k === appr || g.capital < COIN_COSTS.approach ? 'disabled' : ''} title="${esc(c.blurb)}">${esc(c.label)}</button>`).join('')}</div>
        <div class="muted small">${esc(COIN[appr].blurb)}${appr === 'ironFist' && s.ironMonths > 12 ? ' <b class="bad">It has stopped working.</b>' : ''}</div>
        <div class="btns">${actions.map(actBtn).join('')}</div>` : ''}
        <div class="btns">${Object.entries(COIN_ENDS).map(([k, a]) => { const c = g.coinEndCheck(x.key, k); return k === 'commonwealth' && (x.kind === 'puppet' || cw) ? '' : `<button class="${k === 'abandon' ? 'danger' : 'secondary'}" data-coin-end="${x.key}" data-k="${k}" ${c.ok ? '' : 'disabled'} title="${esc(c.why || a.blurb)}">${esc(k === 'independence' && x.kind === 'puppet' ? 'Let them go' : a.label)} ⚡${a.capital}</button>`; }).join('')}</div>
      </div>`;
    }).join('')}`;
}
/** The people of an occupied territory, how you rule them, and making the land yours. */
function occPeopleHtml(g, x) {
  const s = x.s;
  const e = g.economy;
  const gs = g.occGroups(s);
  const pol = s.policy || 'martial';
  const P = OCC_POLICIES[pol];
  const griev = g.occGrievance(s);
  const people = gs.reduce((a, y) => a + y.share, 0) * e.population;
  const ic = g.integrateCheck(x.key);
  const cc = g.consentCheck(x.key);
  const polBtn = ([k, q]) => {
    const c = g.occPolicyCheck(x.key, k);
    const cur = k === pol;
    if (!cur && (k === 'settle' || k === 'expel') && s.status === 'commonwealth') return '';
    const votes = c.vote ? ` · about ${g.occLawVotes(k)} of 100 votes` : '';
    return `<button class="${cur ? 'primary' : q.vote ? 'danger' : 'secondary'}" data-occ-pol="${x.key}" data-k="${k}" ${cur || !c.ok ? 'disabled' : ''} title="${esc(cur ? q.blurb : c.ok ? `${q.blurb} (⚡${c.cost}${votes})` : c.why)}">${esc(q.label)}${cur || !c.cost ? '' : ` ⚡${c.cost}`}</button>`;
  };
  const vote = 1 - g.landVote(s);
  const prof = g.occProfileSummary(s);
  return `<div class="occ-people">
    ${prof ? `<div class="small">How hard to rule: <b class="${prof.hard >= 1.15 ? 'bad' : prof.hard < 0.85 ? 'good' : 'warn'}">${esc(prof.label)}</b>${prof.why.length ? ` <span class="muted">· ${esc(prof.why.join(', '))}</span>` : ''}</div>` : ''}
    <div class="small"><b>The people there</b> <span class="muted">${num(people)}${s.fled > 1000 ? ` · ${num(s.fled)} fled` : ''}${s.settlers > 1000 ? ` · ${num(s.settlers)} of your settlers` : ''}</span></div>
    ${gs.map((y) => `<div class="row small"><span>${esc(y.name)} <span class="muted">${num(y.share * e.population)}</span></span><span>Grievance <span class="${y.griev >= 60 ? 'bad' : y.griev >= 40 ? 'warn' : 'good'}">${Math.round(y.griev)}</span> · Belonging ${Math.round(y.integ)}${y.prof?.mem >= 0.5 ? ' · <span class="bad" title="They remember: grievance heals slowly and never falls below a floor.">long memory</span>' : ''}</span></div>`).join('')}
    ${gs.length ? `<div class="muted small">${griev > 45 ? `Grievance feeds the insurgency: it recruits ${griev > 70 ? 'freely' : 'steadily'}.` : 'Grievance is low enough that the insurgency struggles to recruit.'} If they voted today, about ${Math.round(vote * 100)}% would choose to stay with you.</div>` : '<div class="muted small">Almost no one is left.</div>'}
    <div class="small">How you rule them: <b>${esc(P.label)}</b></div>
    <div class="btns">${Object.entries(OCC_POLICIES).map(polBtn).join('')}</div>
    <div class="muted small">${esc(P.blurb)}${!g.regime ? ' Settling and expelling are laws the legislature must pass.' : ''}</div>
    <div class="btns"><button class="secondary" data-occ-consent="${x.key}" ${cc.ok ? '' : 'disabled'} title="${esc(cc.ok ? 'Ask the people there whether they want to join your country. A yes makes the legislature and the world far more willing to accept it.' : cc.why)}">Ask them to vote on joining ⚡${POP.occ.consentCapital}</button>
      <button class="secondary" data-occ-join="${x.key}" ${ic.ok ? '' : 'disabled'} title="${esc(ic.ok ? (ic.vote ? `Make it part of your country by law. About ${g.integrateVotes(x.key)} of 100 legislators would vote yes.` : 'Decree that it is part of your country.') : ic.why)}">Make it part of the country ⚡${POP.occ.integrateCapital}</button></div>
    ${s.consent ? `<div class="muted small">They voted ${Math.round(s.consent.yes * 100)}% to join in ${fmtMonth(dateOf(s.consent.month))}.</div>` : ''}
  </div>`;
}
function integratedHtml(g) {
  const list = g.integratedLand;
  if (!list.length) return '';
  return `<div class="section">Land made part of the country</div>
    ${list.map((o) => `<div class="row"><span>${esc(o.name)}</span><span class="muted small">since ${fmtMonth(dateOf(o.integratedAt))}${o.consent?.yes > 0.5 ? ' · by their vote' : ' · not recognised abroad'}</span></div>`).join('')}`;
}
function bindInsurgency(root) {
  const g = game;
  root.querySelectorAll('[data-occ-pol]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    const q = OCC_POLICIES[k];
    const x = g.insurgency(b.dataset.occPol);
    const c = g.occPolicyCheck(x.key, k);
    const vote = c.vote ? ` The legislature must pass it: about ${g.occLawVotes(k)} of 100 would vote yes. Even the debate will be reported abroad.` : '';
    confirmDialog(`${q.label}: ${x.name}?`, `${q.blurb}${vote} Costs ⚡${c.cost}.`, q.label, !!q.vote || k === 'assimilate', () => g.setOccPolicy(x.key, k));
  }));
  root.querySelectorAll('[data-occ-consent]').forEach((b) => b.addEventListener('click', () => {
    const x = g.insurgency(b.dataset.occConsent);
    confirmDialog(`A vote in ${x.name}?`, `The people there vote on joining your country. Polls suggest about ${Math.round((1 - g.landVote(x.s)) * 100)}% would say yes. A no is a setback, and they will resent being asked. Costs ⚡${POP.occ.consentCapital}.`, 'Hold the vote', false, () => g.holdJoinVote(x.key));
  }));
  root.querySelectorAll('[data-occ-join]').forEach((b) => b.addEventListener('click', () => {
    const x = g.insurgency(b.dataset.occJoin);
    const c = g.integrateCheck(x.key);
    const consent = x.s.consent?.yes > 0.5 ? 'They voted to join, so most of the world will accept it.' : 'They have not agreed to it: their old country and much of the world will refuse to recognise it.';
    confirmDialog(`Make ${x.name} part of the country?`, `${c.vote ? `The legislature must pass it: about ${g.integrateVotes(x.key)} of 100 would vote yes. ` : ''}${consent} Its people become one of your own minorities, with the rights your current policy gives them. Costs ⚡${POP.occ.integrateCapital}.`, 'Make it ours', false, () => g.integrateLand(x.key));
  }));
  root.querySelectorAll('[data-coin]').forEach((b) => b.addEventListener('click', () => {
    const msg = g.setCoinApproach(b.dataset.coin, b.dataset.k);
    if (msg) toast(msg);
    render();
  }));
  root.querySelectorAll('[data-coin-act]').forEach((b) => b.addEventListener('click', () => {
    const x = g.insurgency(b.dataset.coinAct);
    const a = COIN_ACTIONS[b.dataset.k];
    const extra = b.dataset.k === 'raid'
      ? ` About ${Math.round(g.raidOdds(x.s) * 100)}% chance of success: better with a strong special forces commander and with intelligence on the targets (${Math.round(x.s.intel || 0)}% now).`
      : b.dataset.k === 'intel' ? ` Your spymaster and the agency's funding decide how much you learn. Raids would go from ${Math.round(g.raidOdds(x.s) * 100)}% to about ${Math.round(g.raidOdds({ intel: Math.min(100, (x.s.intel || 0) + 45) }) * 100)}%.` : '';
    confirmDialog(`${a.label}: ${x.name}?`, `${a.blurb}${extra} Costs ⚡${a.capital}.`, a.label, b.dataset.k === 'autonomy', () => g.coinAction(b.dataset.coinAct, b.dataset.k));
  }));
  root.querySelectorAll('[data-coin-gen]').forEach((b) => b.addEventListener('click', () => coinCommanderPicker(b.dataset.coinGen)));
  root.querySelectorAll('[data-coin-end]').forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.coinEnd;
    const how = b.dataset.k;
    const x = g.insurgency(key);
    const a = COIN_ENDS[how];
    if (how === 'independence' && x.kind === 'territory') return nameNewCountry(key);
    const label = how === 'independence' && x.kind === 'puppet' ? 'Let them go' : a.label;
    const blurb = how === 'independence' && x.kind === 'puppet' ? `Bring your troops home and let ${x.name} hold free elections. It parts with you on decent terms, but it is no longer yours to command.` : a.blurb;
    confirmDialog(`${label}: ${x.name}?`, `${blurb} Costs ⚡${a.capital}.`, label, how !== 'commonwealth', () => g.endOccupation(key, how));
  }));
}
/** Pick who leads the fight against an insurgency. */
function coinCommanderPicker(key) {
  const g = game;
  const mil = g.military;
  const x = g.insurgency(key);
  const prev = speed;
  setSpeed(0);
  const current = g.coinCommander(x.s);
  const m = modal(`<h2>Who leads the fight in ${esc(x.name)}?</h2>
    <p class="muted small">Leadership, defence and logistics count most. A counter-insurgency expert wears the insurgents down faster; a brutal general gets results but massacres and scandals follow; ambitious and media-loving generals send rosier reports than the truth. They keep any other command they hold. Costs ⚡${COIN_COSTS.commander}.</p>
    ${mil.generals.filter((x) => x !== current).map((gen) => `<div class="bloc pick">${generalHtml(g, gen)}${mil.commandOf(gen) ? `<div class="muted small">Also: ${esc(COMMANDS[mil.commandOf(gen)].label)}</div>` : ''}<div class="btns"><button class="primary" data-pick="${gen.id}">Put them in charge</button></div></div>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    closeModal();
    const msg = g.setCoinCommander(key, +b.dataset.pick);
    if (msg) toast(msg);
    setSpeed(prev);
    render();
  }));
}
/** A region you took becomes its own country: name it. */
function nameNewCountry(key) {
  const g = game;
  const x = g.insurgency(key);
  const prev = speed;
  setSpeed(0);
  const names = g.breakawayNames(key);
  const m = modal(`<h2>Independence for ${esc(x.name)}</h2>
    <p class="muted small">${esc(COIN_ENDS.independence.blurb)} Costs ⚡${COIN_ENDS.independence.capital}.</p>
    <div class="setting-label">What will the new country be called?</div>
    <div class="pick-list">${names.map((n, i) => `<label class="radio"><input type="radio" name="newname" value="${esc(n)}" ${i ? '' : 'checked'}/> <b>${esc(n)}</b></label>`).join('')}
      <label class="radio"><input type="radio" name="newname" value="" /> <input type="text" data-custom placeholder="Another name…" maxlength="40" /></label></div>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="primary" data-act="yes">Grant independence</button></div>`);
  const custom = m.querySelector('[data-custom]');
  custom.addEventListener('focus', () => { m.querySelector('input[name="newname"][value=""]').checked = true; });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelector('[data-act="yes"]').addEventListener('click', () => {
    const v = m.querySelector('input[name="newname"]:checked')?.value || custom.value.trim() || names[0];
    closeModal();
    const msg = g.endOccupation(key, 'independence', v.slice(0, 40));
    if (msg) toast(msg);
    setSpeed(prev);
    render();
  });
}
function abroadHtml(g) {
  const mil = g.military;
  const d = g.diplomacy;
  const ready = (b) => b.ready <= g.month;
  return `<div class="bloc"><div class="bloc-head"><b>Your bases abroad</b> <span class="muted small">${mil.abroad.length || 'none'}</span></div>
      <div class="muted small">Wars are fought at a distance: the farther the target, the less of your force arrives. A campaign is launched from home or from your best base that the host lets you use. Hosts refuse to be used against a country they are on good terms with or allied to; against one they merely don't mind, only close friends of yours (50+) agree. Client states always agree. The campaign planner shows every launch point and why. A base next to the target lets you march in without a landing from the sea.</div>
      ${mil.abroad.map((b) => `<div class="row"><span>${esc(d.nations[b.iso]?.name ?? b.iso)} <span class="muted small">${ready(b) ? '' : `· ready ${fmtMonth(dateOf(b.ready))}`}${b.paid ? ` · ${money(g.baseUpkeep())}/yr` : ''}</span></span><span><button class="secondary small-btn" data-build="leave" data-k="${b.iso}" ${g.capital >= MIL_COSTS.leaveBase ? '' : 'disabled'}>Close (⚡${MIL_COSTS.leaveBase})</button></span></div>`).join('')}
      <div class="btns"><button class="secondary" data-build="abroad" ${g.capital >= MIL_COSTS.baseAbroad ? '' : 'disabled'}>Ask a country for a base (⚡${MIL_COSTS.baseAbroad})</button></div>
      <div class="muted small">A new base takes 6 months to set up and costs about ${money(g.baseUpkeep())} a year. Hosts must be close friends (relations 50+, or 30+ for allies); a host that turns hostile will throw you out.</div></div>`;
}
/** Planner: every launch point against the target, nearest first, and which one is used. */
function launchHtml(g, iso, chosen) {
  const d = g.diplomacy;
  const opts = g.stagingOptions(iso);
  const shown = opts.slice(0, 6);
  const best = opts.find((o) => o.key === chosen.key);
  if (!shown.includes(best)) shown.push(best);
  const name = (o) => (o.outpost ? esc(o.outpost) : o.from ? `Base in ${esc(d.nations[o.from]?.name ?? o.from)}` : 'Home');
  const where = best.outpost ? esc(best.outpost) : best.from ? esc(d.nations[best.from].name) : 'home';
  return `<div class="box"><div class="box-title">🎯 Where you attack from: ${where}</div>
    <div class="launch-list">${shown.map((o) => `<div class="launch ${o === best ? 'on' : o.ok ? '' : 'off'}">
      <span>${o === best ? '★ ' : ''}${name(o)}${o.overland ? ' <span class="muted small">(next door)</span>' : ''}<br><span class="muted small">${esc(o === best ? (o.key !== 'home' ? `${o.why}. ${o.overland ? 'Troops march in overland.' : 'Best usable launch point.'}` : (opts.length > 1 ? 'No closer launch point can be used.' : 'You have no bases or land abroad.')) : o.ok ? `${o.outpost ? 'Your land · ' : ''}${o.proj < best.proj ? 'usable, but less of your force arrives' : 'usable'}` : o.why)}</span></span>
      <span class="small">${num(o.km)} km · ${Math.round(o.proj * 100)}%</span></div>`).join('')}</div>
    ${opts.length > shown.length ? `<div class="muted small">${opts.length - shown.length} farther launch points not shown.</div>` : ''}
    <div class="muted small">% = share of your force that arrives. Your own territories need no permission. Hosts won't let you attack a country they are on good terms with or allied to; against one they merely don't mind, only close friends agree.</div></div>`;
}
function abroadDialog() {
  const g = game;
  const d = g.diplomacy;
  const prev = speed;
  setSpeed(0);
  const options = Object.values(d.nations).filter((n) => !n.territory && !g.military.abroad.some((b) => b.iso === n.iso) && (n.relation >= 25 || n.puppet))
    .map((n) => ({ n, c: g.abroadCheck(n.iso) })).sort((a, b) => (b.c.ok - a.c.ok) || b.n.relation - a.n.relation);
  const m = modal(`<h2>Ask for a military base</h2>
    <p class="muted small">Pick a friendly country close to where you may need to fight. Costs ⚡${MIL_COSTS.baseAbroad}; if they agree, the base is ready in 6 months and costs about ${money(g.baseUpkeep())} a year. Their rivals will not be pleased.</p>
    <div class="choices pick-list">${options.length ? options.map(({ n, c }) => `<button class="choice" data-host="${n.iso}" ${c.ok ? '' : 'disabled'}><b>${esc(n.name)}</b><span>${relSpan(n.relation)}${c.ok ? ` · about ${Math.round(c.chance * 100)}% chance they agree${c.shared ? ' · ally' : ''}` : ` · ${esc(c.why)}`}</span></button>`).join('') : '<div class="muted">No country is friendly enough yet. Improve relations in the World tab.</div>'}</div>
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-host]').forEach((b) => b.addEventListener('click', () => { closeModal(); const msg = g.openBaseAbroad(b.dataset.host); if (msg) toast(msg); setSpeed(prev); render(); }));
}
function bindBuild(root) {
  const g = game;
  root.querySelectorAll('[data-build]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    switch (b.dataset.build) {
      case 'draft': return confirmDialog(`Change military service to: ${DRAFT[k].label.toLowerCase()}?`, `${DRAFT[k].blurb} The legislature votes on it now: about ${g.draftVoteEstimate(k)} of ${SEATS} likely in favour. Costs ⚡${MIL_COSTS.draft}.`, 'Call the vote', false, () => g.setDraft(k));
      case 'doctrine': return confirmDialog(`Adopt a ${DOCTRINES[k].label.toLowerCase()} doctrine?`, `${DOCTRINES[k].blurb} Retraining takes 18 months. Costs ⚡${MIL_COSTS.doctrine}.`, 'Start retraining', false, () => g.setDoctrine(k));
      case 'industry': return confirmDialog('Expand the arms industry?', `${g.licencePartner() ? `Built under licence from ${g.licencePartner().name}: ` : ''}costs ${money(g.industryCost() * (g.licencePartner() ? DEFENCE.industry.licenceDiscount : 1))}, paid over two years. When it's done, your equipment budget buys more and exports bring in money. Costs ⚡${MIL_COSTS.industry}.`, 'Start building', false, () => g.buildIndustry());
      case 'base': { const c = g.baseCheck(k); return confirmDialog(`Invite ${g.diplomacy.nations[k].name} to base troops here?`, `About ${Math.round(c.chance * 100)}% chance they agree. Their rivals will turn hostile, and some voters will protest. Costs ⚡${MIL_COSTS.base}.`, 'Ask them', false, () => g.inviteBase(k)); }
      case 'close': return confirmDialog(`Ask ${g.diplomacy.nations[k].name} to withdraw?`, `They will be offended. Costs ⚡${MIL_COSTS.closeBase}.`, 'Ask them to leave', true, () => g.closeBase(k));
      case 'abroad': return abroadDialog();
      case 'leave': return confirmDialog(`Close your base in ${g.diplomacy.nations[k]?.name ?? k}?`, `Your troops come home and the upkeep stops. They will be a little offended, and getting it back means asking again. Costs ⚡${MIL_COSTS.leaveBase}.`, 'Close the base', true, () => g.closeBaseAbroad(k));
      case 'reserves': { const L = DEFENCE.reserves.levels[+k]; return confirmDialog(`Reserves: ${L.label.toLowerCase()}?`, `${L.blurb}${L.cost ? ` About ${money(L.cost * g.economy.gdp)} a year.` : ''} Building up takes time. Costs ⚡${DEFENCE.reserves.capital}.`, 'Do it', false, () => g.setReserves(+k)); }
      case 'stay': { const L = DEFENCE.stayBehind.levels[+k]; return confirmDialog(`Stay-behind resistance: ${L.label.toLowerCase()}?`, `${L.blurb}${L.cost ? ` About ${money(L.cost * g.economy.gdp)} a year.` : ''} Costs ⚡${DEFENCE.stayBehind.capital}.`, 'Do it', false, () => g.setStayBehind(+k)); }
      case 'legion': return g.military.legion
        ? confirmDialog('Disband the foreign legion?', 'Its soldiers keep their citizenship. Your army shrinks over the coming months. Costs ⚡5.', 'Disband it', true, () => g.toggleLegion())
        : confirmDialog('Found a foreign legion?', `Immigrants who serve earn citizenship: up to ${num(g.legionTarget())} troops within two years. Immigrants integrate faster; nationalists will call it an army of foreigners. Costs ⚡${DEFENCE.legion.capital}.`, 'Found it', false, () => g.toggleLegion());
      case 'mission': { const n = g.diplomacy.nations[k]; const s = b.dataset.s; return confirmDialog(`Peacekeepers to ${n.name}?`, `${num(g.missionSize(s))} of your troops serve with the UN for two years. They are not available at home meanwhile. Costs ⚡${DEFENCE.peace.capital}.`, 'Send them', false, () => g.sendPeacekeepers(k, s)); }
      case 'recall': return confirmDialog('Bring the peacekeepers home early?', 'The UN and the host will be disappointed.', 'Bring them home', false, () => g.recallPeacekeepers(k));
      case 'split': return splitDialog();
      case 'buy': return armsDialog();
    }
  }));
}
function splitDialog() {
  const g = game;
  const prev = speed;
  setSpeed(0);
  const st = { personnel: Math.round(g.military.split.personnel * 100), equipment: Math.round(g.military.split.equipment * 100), training: Math.round(g.military.split.training * 100) };
  const labels = { personnel: 'People: pay and more troops', equipment: 'Equipment: more and newer kit', training: 'Training: better troops' };
  const m = modal(`<h2>Defence spending plan</h2>
    <p class="muted small">How the defence budget is split. More on people keeps more troops; more on equipment builds up kit (and reach); more on training makes every soldier and tank count for more. Costs ⚡${MIL_COSTS.split}.</p>
    ${Object.keys(st).map((k) => `<div class="bud-row"><div class="policy-head"><span>${labels[k]}</span><span class="policy-val" id="sp-${k}"></span></div><input type="range" data-sp="${k}" min="5" max="80" step="1" value="${st[k]}"></div>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="primary" data-act="yes">Adopt the plan</button></div>`);
  const refresh = () => { const t = st.personnel + st.equipment + st.training; for (const k of Object.keys(st)) $(`sp-${k}`).textContent = `${Math.round((st[k] / t) * 100)}%`; };
  m.querySelectorAll('[data-sp]').forEach((el) => el.addEventListener('input', () => { st[el.dataset.sp] = +el.value; refresh(); }));
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelector('[data-act="yes"]').addEventListener('click', () => { closeModal(); const msg = g.setSplit(st); if (msg) toast(msg); setSpeed(prev); render(); });
  refresh();
}
function armsDialog() {
  const g = game;
  const d = g.diplomacy;
  const prev = speed;
  setSpeed(0);
  const sellers = Object.keys(SELLERS).filter((iso) => d.nations[iso]).sort((a, b) => d.nations[b].relation - d.nations[a].relation);
  const m = modal(`<h2>Buy weapons abroad</h2>
    <p class="muted small">Paid up front from borrowing; delivered over months. A seller who falls out with you stops delivering. Costs ⚡${MIL_COSTS.buy}.</p>
    ${sellers.map((iso) => { const c = g.sellerCheck(iso); const n = d.nations[iso]; return `<div class="bloc pick"><div><b>${esc(n.name)}</b> <span class="muted small">quality ${(() => { const q = SELLERS[iso].quality; const n = q >= 1.25 ? 5 : q >= 1.15 ? 4 : q >= 1 ? 3 : q >= 0.9 ? 2 : 1; return '★'.repeat(n) + '☆'.repeat(5 - n); })()} · ${relSpan(n.relation)}</span></div>
      ${c.ok ? `<div class="btns">${ARMS_PACKAGES.map((p) => `<button class="secondary" data-buy="${iso}" data-p="${p.key}">${esc(p.label)}: ${money((p.pct / 100) * g.economy.gdp)}</button>`).join('')}</div>` : `<div class="muted small">${esc(c.why)}</div>`}</div>`; }).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Close</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => { closeModal(); const msg = g.buyArms(b.dataset.buy, b.dataset.p); if (msg) toast(msg); setSpeed(prev); render(); }));
}

function warResult(g, w) {
  if (w.result === 'ceasefire') return 'ceasefire';
  if (w.result === 'peace') return 'peace deal';
  return `${g.sideName(w[w.result])} won`;
}

function warHtml(g, w) {
  const you = w.playerSide;
  const goal = WAR_GOALS[w.goal];
  const mineP = you === 'defender' ? -w.progress : w.progress;
  const left = you ? mineP : w.progress;
  const pctBar = (left + 100) / 2;
  const killedHead = you
    ? `${row('Your soldiers killed', `<b>${num(w.killed[you])}</b>`)}${row('Enemy soldiers killed', num(w.killed[you === 'attacker' ? 'defender' : 'attacker']))}${row('Civilians killed', num(w.killed.civilians))}${row('Cost so far', money(w.cost, 1))}`
    : `${row(`${esc(g.sideName(w.attacker))} soldiers killed`, num(w.killed.attacker))}${row(`${esc(g.sideName(w.defender))} soldiers killed`, num(w.killed.defender))}${row('Civilians killed', num(w.killed.civilians))}${w.killed.player ? row('Your soldiers killed', num(w.killed.player)) : ''}`;
  const allies = [...w.allies.attacker, ...w.allies.defender].filter((x) => x.iso && x.iso !== 'player');
  let controls = '';
  if (you) {
    const gens = g.military.generals;
    const peace = g.peaceOptions(w);
    controls = `<div class="row"><span>Commander</span><span><select data-war-cmd="${w.id}">${!w.commander ? '<option value="">— none —</option>' : ''}${gens.map((x) => `<option value="${x.id}" ${x.id === w.commander ? 'selected' : ''}>${esc(x.name)} (A${gstat(x, 'attack')} D${gstat(x, 'defence')} L${gstat(x, 'logistics')} Ld${gstat(x, 'leadership')})</option>`).join('')}</select></span></div>
      ${you === 'attacker' ? `<div class="btns">${COMMIT_LEVELS.map((c) => `<button class="${c.key === w.commit ? 'primary' : 'secondary'}" data-war-commit="${w.id}" data-c="${c.key}" ${c.key === w.commit || g.capital < MIL_COSTS.escalate ? 'disabled' : ''} title="${esc(c.blurb)}">${esc(c.label)}</button>`).join('')}</div>` : ''}
      <div class="btns"><button class="secondary" data-war-ask="${w.id}" title="Ask friendly countries to fight on your side">🤝 Ask allies to join</button>${pushBtn(g, w)}</div>
      <div class="btns">${peace.map((o) => `<button class="secondary" data-war-peace="${w.id}" data-p="${o.id}" ${g.capital >= MIL_COSTS.peace ? '' : 'disabled'} title="${esc(o.blurb)}">${esc(o.label)} (${Math.round(o.chance * 100)}%)</button>`).join('')}</div>`;
  } else {
    controls = `<div class="btns"><button class="secondary" data-war-arms="${w.id}" data-s="defender" ${g.capital >= MIL_COSTS.arms ? '' : 'disabled'}>Arm ${esc(g.sideName(w.defender))} (⚡${MIL_COSTS.arms})</button>
      <button class="secondary" data-war-arms="${w.id}" data-s="attacker" ${g.capital >= MIL_COSTS.arms ? '' : 'disabled'}>Arm ${esc(g.sideName(w.attacker))} (⚡${MIL_COSTS.arms})</button></div>`;
  }
  return `<div class="bloc war">
    <div class="bloc-head"><b>${esc(g.warName(w))}</b> <span class="muted small">${esc(goal.label)} · ${w.started ? `since ${w.started}` : `${w.months} month${w.months === 1 ? '' : 's'}`}</span></div>
    <div class="small">${esc(g.frontText(w))}</div>
    <div class="front"><span>${you ? 'You' : esc(g.sideName(w.attacker))}</span><div class="progress two"><i style="width:${pctBar}%"></i></div><span>${you ? 'Them' : esc(g.sideName(w.defender))}</span></div>
    ${killedHead}
    ${w.started ? `<div class="muted small">Losses counted from January ${START_YEAR}.</div>` : ''}
    ${allies.length ? row('Joined the fighting', allies.map((x) => esc(g.sideName(x.iso))).join(', ')) : ''}
    ${controls}</div>`;
}

/** Widen a territory war you're winning. */
function pushBtn(g, w) {
  if (w.attacker !== 'player' || w.goal !== 'territory' || !w.region) return '';
  const c = g.pushCheck(w);
  if (!c.ok && w.progress < POP.occ.push.need) return '';
  return ` <button class="danger" data-war-push="${w.id}" ${c.ok ? '' : 'disabled'} title="${esc(c.ok ? 'Aim for more of their land. The war is popular enough at home; the legislature was not asked.' : c.why)}">➕ Push for more land${c.cost ? ` ⚡${c.cost}` : ''}</button>`;
}
function bindWars(root) {
  const g = game;
  root.querySelectorAll('[data-war-push]').forEach((b) => b.addEventListener('click', () => {
    const w = g.wars.find((x) => x.id === +b.dataset.warPush);
    const c = g.pushCheck(w);
    confirmDialog('Push for more land?', `The war is popular, so you can widen it without asking the legislature, though many legislators will resent it. Your forces will aim for a bigger slice of ${g.sideName(w.defender)}: the front moves back, they fight harder, the world is alarmed, and the people there will be harder to rule. You can still settle for your first goal later. Costs ⚡${c.cost}.`, 'Push for more', true, () => g.pushForMore(w.id));
  }));
  root.querySelectorAll('[data-war-cmd]').forEach((s) => s.addEventListener('change', () => { const msg = g.setCommander(+s.dataset.warCmd, +s.value); if (msg) toast(msg); render(); }));
  root.querySelectorAll('[data-war-commit]').forEach((b) => b.addEventListener('click', () => {
    const c = COMMIT_LEVELS.find((x) => x.key === b.dataset.c);
    confirmDialog(`${c.label} commitment?`, `${c.blurb} Costs ⚡${MIL_COSTS.escalate} political capital.`, `Set to ${c.label.toLowerCase()}`, false, () => g.setCommitment(+b.dataset.warCommit, c.key));
  }));
  root.querySelectorAll('[data-war-peace]').forEach((b) => b.addEventListener('click', () => {
    const w = g.wars.find((x) => x.id === +b.dataset.warPeace);
    const o = g.peaceOptions(w).find((x) => x.id === b.dataset.p);
    confirmDialog(o.label, `${o.blurb} Chance they accept: about ${Math.round(o.chance * 100)}%. Costs ⚡${MIL_COSTS.peace} political capital.`, 'Make the offer', o.id === 'concede', () => g.seekPeace(w.id, o.id));
  }));
  root.querySelectorAll('[data-war-ask]').forEach((b) => b.addEventListener('click', () => askAlliesDialog(+b.dataset.warAsk)));
  root.querySelectorAll('[data-war-arms]').forEach((b) => b.addEventListener('click', () => {
    const w = g.wars.find((x) => x.id === +b.dataset.warArms);
    const side = b.dataset.s;
    const foe = side === 'attacker' ? 'defender' : 'attacker';
    confirmDialog(`Send weapons to ${g.sideName(w[side])}?`, `About ${money(0.001 * g.economy.gdp, 1)} of weapons. ${g.sideName(w[side])} will be grateful; ${g.sideName(w[foe])} will not.`, 'Send weapons', false, () => g.sendArms(w.id, side));
  }));
}

function appointPicker(command) {
  const g = game;
  const mil = g.military;
  const prev = speed;
  setSpeed(0);
  const current = mil.commands[command];
  const options = mil.generals.filter((x) => x !== current);
  const m = modal(`<h2>${current ? 'Replace' : 'Appoint'}: ${esc(COMMANDS[command].label)}</h2>
    <p class="muted small">${esc(COMMANDS[command].blurb)} Costs ⚡${MIL_COSTS.appoint}. Moving a general from another command leaves that command vacant.</p>
    ${options.map((gen) => `<div class="bloc pick">${generalHtml(g, gen)}${mil.commandOf(gen) ? `<div class="muted small">Now: ${esc(COMMANDS[mil.commandOf(gen)].label)}</div>` : ''}<div class="btns"><button class="primary" data-pick="${gen.id}">Appoint</button></div></div>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    closeModal();
    const msg = g.appointGeneral(command, +b.dataset.pick);
    if (msg) toast(msg);
    setSpeed(prev);
    render();
  }));
}

/** Pick a target, war goal, commitment and commander, see the forecast, and launch. */
export function campaignPlanner(iso) {
  const g = game;
  const d = g.diplomacy;
  const mil = g.military;
  const prev = speed;
  setSpeed(0);
  const targets = Object.values(d.nations).filter((n) => !n.territory && g.canReach(n.iso)).sort((a, b) => a.name.localeCompare(b.name));
  const st = {
    iso: iso && d.nations[iso] ? iso : '',
    goal: 'punitive',
    commit: 'major',
    commander: (mil.commands.army || mil.commands.chief || mil.generals[0])?.id ?? null,
    region: { dir: null, size: 'province' }, // for territory wars: which side, how much
    coalition: [], // countries to ask to join
  };
  const draw = () => {
    const n = d.nations[st.iso];
    let plan = null;
    if (n) {
      if (!g.warGoalCheck(st.iso, st.goal).ok) {
        const firstOk = Object.keys(WAR_GOALS).find((k) => g.warGoalCheck(st.iso, k).ok);
        if (firstOk) st.goal = firstOk;
      }
      st.coalition = st.coalition.filter((x) => x !== st.iso);
      plan = g.planCampaign(st.iso, st.goal, st.commit, st.commander, st.region, st.coalition);
    }
    const cost = (WAR_GOALS[st.goal].vote ? MIL_COSTS.war : MIL_COSTS.strike) + MIL_COSTS.ask * st.coalition.length;
    const chanceCls = plan && (plan.chance >= 0.7 ? 'good' : plan.chance >= 0.4 ? 'warn' : 'bad');
    const m = modal(`<h2>Plan a campaign</h2>
      <div class="row"><span>Target</span><span><select data-pl="iso"><option value="">Choose a country…</option>${targets.map((t) => `<option value="${t.iso}" ${t.iso === st.iso ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></span></div>
      ${n ? `
        ${row('Their strength', `${n.forces.power.toFixed(0)} <span class="muted small">(yours ${mil.power(g.economy).toFixed(0)})</span>`)}
        ${row('Their troops', num(n.forces.troops))}
        ${row('Relations', relSpan(n.relation))}
        ${row('Distance', n.neighbor ? 'Neighbour' : plan.stage.key !== 'home'
          ? `${num(plan.stage.km)} km from ${plan.stage.outpost ? esc(plan.stage.outpost) : `your base in ${esc(d.nations[plan.stage.from].name)}`}${plan.stage.overland ? ' (next door)' : ''} · ${Math.round(plan.proj * 100)}% of your force arrives`
          : `${num(n.distance)} km from home · ${Math.round(plan.proj * 100)}% of your force arrives`)}
        ${!n.neighbor ? launchHtml(g, st.iso, plan.stage) : ''}
        <div class="section">War goal</div>
        ${Object.entries(WAR_GOALS).map(([k, x]) => { const c = g.warGoalCheck(st.iso, k); return `<label class="goal-opt ${c.ok ? '' : 'off'}"><input type="radio" name="goal" value="${k}" ${k === st.goal ? 'checked' : ''} ${c.ok ? '' : 'disabled'}> <b>${esc(x.label)}</b><div class="muted small">${esc(c.ok ? x.blurb : c.why)}</div></label>`; }).join('')}
        ${st.goal === 'territory' && plan.region ? territoryPicker(g, n, plan.region) : ''}
        ${coalitionPicker(g, n, st)}
        <div class="section">Commitment</div>
        <div class="btns">${COMMIT_LEVELS.map((c) => `<button class="${c.key === st.commit ? 'primary' : 'secondary'}" data-pl-commit="${c.key}" title="${esc(c.blurb)}">${esc(c.label)}</button>`).join('')}</div>
        <div class="section">Commander</div>
        <select data-pl="commander">${mil.generals.map((x) => `<option value="${x.id}" ${x.id === st.commander ? 'selected' : ''}>${esc(x.name)} (A${gstat(x, 'attack')} D${gstat(x, 'defence')} L${gstat(x, 'logistics')} Ld${gstat(x, 'leadership')}${x.traits.length ? ` · ${x.traits.map((t) => TRAITS[t].label).join(', ')}` : ''})</option>`).join('')}</select>
        <div class="section">Your generals' forecast</div>
        ${plan.ok ? `
          ${(() => { const fuzz = Math.max(0, (45 - n.intel) / 2); const c = plan.chance * 100; return fuzz > 3 ? row('Chance of success', `<b class="${chanceCls}">${Math.max(0, Math.round((c - fuzz) / 5) * 5)}–${Math.min(100, Math.round((c + fuzz) / 5) * 5)}%</b> <span class="muted small">(little intelligence)</span>`) : row('Chance of success', `<b class="${chanceCls}">${Math.round(c)}%</b>`); })()}
          ${plan.amphibious ? `<div class="box"><div class="box-title">⚓ Landing from the sea</div>
            ${row('Air superiority', `<b class="${plan.airEdge >= 0.7 ? 'good' : plan.airEdge >= 0.35 ? 'warn' : 'bad'}">${plan.airEdge >= 0.85 ? 'Total' : plan.airEdge >= 0.6 ? 'Strong' : plan.airEdge >= 0.35 ? 'Contested' : 'Weak'}</b> <span class="muted small">(${Math.round(plan.airEdge * 100)}%)</span>`)}
            <div class="muted small">You don't border them, so your troops must land on their beaches. Until a beachhead is secure the attack is much weaker and losses run high; supplying by sea also costs about 30% more. Strong air power${mil.commands.air ? '' : ' (and an air force commander)'} offsets most of it${mil.commands.navy ? '' : '; a navy commander helps too'}.</div></div>` : ''}
          ${row('Expected length', `about ${Math.max(1, Math.round(plan.months))} months`)}
          ${row('Your soldiers killed', `about ${num(plan.mine)}`)}
          ${row('Enemy soldiers killed', `about ${num(plan.theirs)}`)}
          ${row('Civilians killed', `about ${num(plan.civilians)}`)}
          ${row('Cost', `about ${money(plan.cost, 1)} a month`)}
          ${plan.allies.length ? row('Their allies who may fight', plan.allies.slice(0, 8).map((x) => `${esc(x.n.name)} (${Math.round(x.p * 100)}%)`).join(', ')) : ''}
          ${plan.vote ? row('Legislature', `needs a vote: about ${plan.votes} of ${SEATS} in favour`) : row('Legislature', 'no vote needed')}
          <div class="muted small">The world will react: expect worse relations, and sanctions for taking land or annexing.</div>` : `<div class="note bad">${esc(plan.why)}</div>`}` : ''}
      <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button>
        <button class="danger" data-act="go" ${plan?.ok && g.capital >= cost ? '' : 'disabled'}>${WAR_GOALS[st.goal].vote ? 'Ask for a war vote' : 'Order the strikes'} (⚡${cost})</button></div>`, { wide: true, keepScroll: true });
    m.querySelector('[data-pl="iso"]').addEventListener('change', (ev) => { st.iso = ev.target.value; draw(); });
    m.querySelector('[data-pl="commander"]')?.addEventListener('change', (ev) => { st.commander = +ev.target.value; draw(); });
    m.querySelectorAll('input[name="goal"]').forEach((r) => r.addEventListener('change', () => { st.goal = r.value; draw(); }));
    m.querySelectorAll('[data-pl-commit]').forEach((b) => b.addEventListener('click', () => { st.commit = b.dataset.plCommit; draw(); }));
    m.querySelectorAll('[data-coal]').forEach((b) => b.addEventListener('change', () => { const x = b.dataset.coal; st.coalition = b.checked ? [...st.coalition, x].slice(0, 6) : st.coalition.filter((y) => y !== x); draw(); }));
    m.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => { st.region = { ...st.region, dir: b.dataset.side }; draw(); }));
    m.querySelectorAll('[data-tsize]').forEach((b) => b.addEventListener('click', () => { st.region = { ...st.region, size: b.dataset.tsize }; draw(); }));
    m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
    m.querySelector('[data-act="go"]').addEventListener('click', () => {
      closeModal();
      const msg = g.declareWar({ iso: st.iso, goal: st.goal, commit: st.commit, commander: st.commander, region: st.region, coalition: st.coalition });
      if (msg && !g.prompts.length) toast(msg);
      setSpeed(prev);
      tab = 'military';
      render();
      hooks.onUpdate?.({ monthly: true });
    });
  };
  draw();
}

/** Who to ask to fight with you: each answers when the war starts. */
function coalitionPicker(g, n, st) {
  const list = g.coalitionCandidates(n.iso, st.goal, 'attacker');
  if (!list.length) return `<div class="section">Coalition</div><div class="muted small">No friendly country is willing to consider it. Warm your relations first (20+), or sign friendship treaties.</div>`;
  return `<div class="section">Coalition</div>
    <div class="muted small">Ask up to 6 countries to fight beside you (⚡${MIL_COSTS.ask} each). They answer when the war starts. Allies add their strength, and a broad coalition softens the world's reaction. Friends, treaty partners and defence allies, and countries that dislike ${esc(n.name)}, are likeliest to say yes.</div>
    <div class="coal-list">${list.map(({ n: x, p }) => `<label class="coal-opt"><input type="checkbox" data-coal="${x.iso}" ${st.coalition.includes(x.iso) ? 'checked' : ''} ${!st.coalition.includes(x.iso) && st.coalition.length >= 6 ? 'disabled' : ''}>
      <span><b>${esc(x.name)}</b> <span class="muted small">strength ${x.forces.power.toFixed(0)}${x.treaty ? ' · 🕊️ treaty' : ''}</span></span>
      <span class="${p >= 0.6 ? 'good' : p >= 0.3 ? 'warn' : 'bad'}">${Math.round(p * 100)}%</span></label>`).join('')}</div>`;
}

/** Ask allies to join a war you are already fighting. */
function askAlliesDialog(warId) {
  const g = game;
  const w = g.wars.find((x) => x.id === warId);
  if (!w?.playerSide) return;
  const prev = speed;
  setSpeed(0);
  const draw = () => {
    const foe = w.playerSide === 'attacker' ? w.defender : w.attacker;
    const list = g.coalitionCandidates(foe, w.goal, w.playerSide, w);
    const m = modal(`<h2>Ask allies to join</h2>
      <p class="muted small">The ${esc(g.warName(w))}. Each request costs ⚡${MIL_COSTS.ask}; a country that says no can be asked again after six months.${w.playerSide === 'defender' ? ' Countries are much more willing to help defend you than to join an attack.' : ''}</p>
      ${list.length ? list.map(({ n: x, p, asked }) => { const wait = asked !== undefined ? 6 - (g.month - asked) : 0; return `<div class="row"><span><b>${esc(x.name)}</b> <span class="muted small">strength ${x.forces.power.toFixed(0)}${x.treaty ? ' · 🕊️ treaty' : ''}</span></span>
        <span><span class="${p >= 0.6 ? 'good' : p >= 0.3 ? 'warn' : 'bad'}">${Math.round(p * 100)}%</span> <button class="secondary" data-ask="${x.iso}" ${wait > 0 || g.capital < MIL_COSTS.ask ? 'disabled' : ''}>${wait > 0 ? `Again in ${wait} mo` : `Ask (⚡${MIL_COSTS.ask})`}</button></span></div>`; }).join('') : '<p class="muted small">No country is willing to consider it right now.</p>'}
      <div class="modal-actions"><button class="primary" data-act="close">Done</button></div>`, { wide: true, keepScroll: true });
    m.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', () => { const msg = g.askToJoin(w.id, b.dataset.ask); if (msg) toast(msg); draw(); }));
    m.querySelector('[data-act="close"]').addEventListener('click', () => { closeModal(); setSpeed(prev); render(); });
  };
  draw();
}

/** Territory wars: pick a side of the country (a compass) and how much land to take. */
function territoryPicker(g, n, region) {
  const { sides } = g.territoryOptions(n.iso);
  const by = Object.fromEntries(sides.map((x) => [x.dir, x]));
  const cell = (dir) => {
    const x = by[dir];
    const note = x.steps === 0 ? 'nearest you' : x.steps >= 3 ? 'far side' : '';
    return `<button class="tp-side ${region.dir === dir ? 'primary' : 'secondary'}" data-side="${dir}" title="${esc(x.name)}: ${x.steps === 0 ? 'the side facing you, easiest to reach' : `${x.steps} step${x.steps > 1 ? 's' : ''} round from the side facing you: harder to reach`}">
      <b>${dir}</b><span>${esc(x.name)}</span>${note ? `<i>${note}</i>` : ''}</button>`;
  };
  const grid = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE'].map((d) => (d ? cell(d) : `<div class="tp-mid">${esc(n.name)}</div>`)).join('');
  return `<div class="section">Which territory</div>
    <div class="tp-grid">${grid}</div>
    <div class="btns">${TERRITORY_SIZES.map((x) => `<button class="${region.size === x.key ? 'primary' : 'secondary'}" data-tsize="${x.key}" title="About ${Math.round(x.f * 100)}% of the country${x.diff > 1 ? ': harder to take' : x.diff < 1 ? ': easier to take' : ''}">${esc(x.label)} <span class="muted small">~${compact(n.stats.population * x.f)} people</span></button>`).join('')}</div>
    <div class="muted small">Aim: <b>${esc(region.name)}</b>, about ${Math.round(region.f * 100)}% of ${esc(n.name)}. The side facing you is easiest; the far side and bigger regions take longer and cost more lives, but bring more people and output.</div>`;
}

/** Military section for another country's info panel. */
export function militaryInfoHtml(iso) {
  if (!game) return '';
  const g = game;
  const n = g.diplomacy.nations[iso];
  if (!n || n.territory || !n.forces) return '';
  const war = g.activeWars.find((w) => w.playerSide && (w.attacker === iso || w.defender === iso));
  const mine = g.military.power(g.economy);
  const ratio = n.forces.power / mine;
  return `<div class="section">Military</div>
    ${row('Strength', `${n.forces.power.toFixed(0)} <span class="muted small">(${ratio > 1.15 ? 'stronger than you' : ratio < 0.87 ? 'weaker than you' : 'about your level'})</span>`)}
    ${row('Troops', num(n.forces.troops))}
    ${n.forces.nuclear ? row('Nuclear weapons', 'Yes') : ''}
    ${n.puppet ? '<div class="note">Its government was installed by you.</div>' : ''}
    ${g.military.abroad.some((b) => b.iso === iso) ? `<div class="note">You have a military base here.</div>` : ''}
    ${war ? `<div class="note bad">You are at war: ${esc(g.frontText(war))}.</div>` : `<div class="btns"><button class="danger" data-mil-plan="${iso}">⚔ Plan a campaign</button>${(() => { const c = g.abroadCheck(iso); return c.ok ? `<button class="secondary" data-base-ask="${iso}">Ask for a base (⚡${MIL_COSTS.baseAbroad}, ~${Math.round(c.chance * 100)}%)</button>` : ''; })()}</div>`}`;
}
export function showMilitaryTab() { tab = 'military'; render(); }

// ---------- Chief of Staff / Chief Whip ----------
function aideStats(a) {
  return `<div class="gen-stats small"><span>Persuasion ${statBar(astat(a, 'persuasion'))}</span><span>Connections ${statBar(astat(a, 'connections'))}</span><span>Discretion ${statBar(astat(a, 'discretion'))}</span><span>Loyalty ${statBar(a.loyalty)}</span></div>
    <div>${a.traits.map((t) => `<span class="tag" title="${esc(AIDE_TRAITS[t].blurb)}">${esc(AIDE_TRAITS[t].label)}</span>`).join('')}</div>`;
}
function taskStatus(g) {
  const t = g.staff.task;
  if (!t) return '<div class="muted small">Waiting for orders.</div>';
  const extra = t.kind === 'goodwill' ? ` · ${t.until - g.month} months left` : ` · ${APPROACHES[t.approach].label.toLowerCase()}`;
  const won = t.won ? ` · ${t.won} won over so far` : '';
  return `<div class="small warn">Working: ${esc(TASKS[t.kind].label.toLowerCase())}${extra}${won}</div>`;
}
function aideHtml(g) {
  const a = g.staff.chief;
  const title = g.aideTitle;
  const orders = ['bill', 'confidence', 'goodwill'].map((k) => {
    const c = g.canOrder(k);
    if (!c.ok && (k === 'bill' || k === 'confidence') && c.why !== 'Already doing it.') return '';
    return `<button class="secondary" data-aide="${k}" ${c.ok ? '' : 'disabled'} title="${esc(c.why || '')}">${esc(TASKS[k].label)} (⚡${TASKS[k].cost})</button>`;
  }).join('');
  return `<div class="bloc aide">
    <div class="bloc-head"><b>${esc(title)}</b> <span class="muted small">Works the ${partySystem.real ? esc(partySystem.chamber) : 'legislature'} for you when you give the order.</span></div>
    ${a ? `<div><b>${esc(a.name)}</b> <span class="muted small">${esc(PARTY[a.party]?.short || '')}</span></div>${aideStats(a)}${taskStatus(g)}
      <div class="btns">${orders}</div>
      <div class="muted small">The budget can be negotiated when you send it. You can still meet legislators yourself.</div>` : `<div class="muted">Vacant.</div>`}
    <div class="btns"><button class="secondary" data-aide="replace" ${g.capital >= STAFF_COSTS.appoint ? '' : 'disabled'}>${a ? 'Replace' : 'Appoint'} (⚡${STAFF_COSTS.appoint})</button>${a ? `<button class="danger" data-aide="dismiss" ${g.capital >= STAFF_COSTS.dismiss ? '' : 'disabled'}>Dismiss (⚡${STAFF_COSTS.dismiss})</button>` : ''}</div>
  </div>`;
}
function bindAide(root) {
  const g = game;
  root.querySelectorAll('[data-aide]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.aide;
    if (k === 'replace') return aidePicker();
    if (k === 'dismiss') return confirmDialog(`Dismiss ${g.staff.chief.name}?`, `You will have no ${g.aideTitle} until you appoint one.${g.staff.chief.loyalty <= 3 ? ' They are not loyal to you, and may talk to the press.' : ''}`, 'Dismiss', true, () => g.dismissAide());
    if (k === 'goodwill') return confirmDialog(`${TASKS.goodwill.label}?`, `${g.staff.chief.name} will spend six months meeting legislators who aren't yet hostile, improving relations a little each month. Costs ⚡${TASKS.goodwill.cost}.`, 'Give the order', false, () => g.orderAide('goodwill'));
    orderDialog(k);
  }));
}
/** Choose how your aide goes about it. */
function orderDialog(kind, after) {
  const g = game;
  const a = g.staff.chief;
  const prev = speed;
  setSpeed(0);
  const risk = (ap) => { const r = g.leakChance(ap) * (kind === 'budget' ? 5 : g.aideReach() * 2); return ap === 'persuade' ? 'No risk' : `Risk of a leak: ${r < 0.1 ? 'low' : r < 0.25 ? 'medium' : 'high'}`; };
  const m = modal(`<h2>${esc(TASKS[kind].label)}</h2>
    <p class="muted small">${esc(a.name)} will ${kind === 'budget' ? 'negotiate with the legislature while it debates your budget, winning more room for your numbers' : `work on the legislators closest to your side, about ${g.aideReach()} a month, until the vote`}. Costs ⚡${TASKS[kind].cost}.</p>
    ${Object.entries(APPROACHES).map(([k, x]) => `<button class="choice" data-ap="${k}"><b>${esc(x.label)}</b><span>${esc(x.blurb)} ${esc(risk(k))}.</span></button>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`);
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); after?.(false); });
  m.querySelectorAll('[data-ap]').forEach((b) => b.addEventListener('click', () => {
    closeModal();
    const msg = g.orderAide(kind, b.dataset.ap);
    if (msg && !after) toast(msg);
    setSpeed(prev);
    after?.(true);
    render();
  }));
}
function aidePicker() {
  const g = game;
  const prev = speed;
  setSpeed(0);
  const m = modal(`<h2>${g.staff.chief ? 'Replace' : 'Appoint'} your ${esc(g.aideTitle)}</h2>
    <p class="muted small">Persuasion decides how many minds they change, connections how many legislators they reach each month, discretion whether their deals and threats stay secret. New candidates come forward each year. Costs ⚡${STAFF_COSTS.appoint}.</p>
    ${g.staff.pool.map((a) => `<div class="bloc pick"><div><b>${esc(a.name)}</b> <span class="muted small">${esc(PARTY[a.party]?.short || '')}</span></div>${aideStats(a)}<div class="btns"><button class="primary" data-pick="${a.id}">Appoint</button></div></div>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    closeModal();
    const msg = g.appointAide(+b.dataset.pick);
    if (msg) toast(msg);
    setSpeed(prev);
    render();
  }));
}

// ---------- Intelligence ----------
const netLabel = (v) => (v >= 75 ? 'Deep' : v >= 50 ? 'Strong' : v >= 25 ? 'Some' : v >= 10 ? 'Thin' : 'None');
function spyStats(s) {
  return `<div class="gen-stats small"><span>Tradecraft ${statBar(sstat(s, 'tradecraft'))}</span><span>Analysis ${statBar(sstat(s, 'analysis'))}</span><span>Discretion ${statBar(sstat(s, 'discretion'))}</span><span>Loyalty ${statBar(s.loyalty)}</span></div>
    <div>${s.traits.map((t) => `<span class="tag" title="${esc(SPY_TRAITS[t].blurb)}">${esc(SPY_TRAITS[t].label)}</span>`).join('')}</div>`;
}
function renderIntel() {
  const g = game;
  const I = g.intel;
  const e = g.economy;
  const d = g.diplomacy;
  const body = $('dash-body');
  body.dataset.tab = 'intel';
  const s = I.chief;
  const ops = g.activeOps;
  const past = I.ops.filter((o) => o.done).slice(-6).reverse();
  const nets = Object.values(d.nations).filter((n) => n.intel >= 10).sort((a, b) => b.intel - a.intel).slice(0, 10);
  body.innerHTML = `
    <div class="title">Intelligence</div>
    <div class="status">${g.busySlots} of ${g.spySlots} operation${g.spySlots === 1 ? '' : 's'} running · ${I.caught} foreign spy ring${I.caught === 1 ? '' : 's'} caught</div>
    <div class="bloc"><div class="bloc-head"><b>Spy chief</b> <span class="muted small">Tradecraft makes operations work, analysis builds networks, discretion keeps them secret.</span></div>
      ${s ? `<div><b>${esc(s.name)}</b> <span class="muted small">age ${s.age}</span></div>${spyStats(s)}` : '<div class="muted">Vacant: deputies keep things running, badly.</div>'}
      <div class="btns"><button class="secondary" data-spy="replace" ${g.capital >= SPY_COSTS.appoint ? '' : 'disabled'}>${s ? 'Replace' : 'Appoint'} (⚡${SPY_COSTS.appoint})</button>${s ? `<button class="danger" data-spy="dismiss" ${g.capital >= SPY_COSTS.dismiss ? '' : 'disabled'}>Fire (⚡${SPY_COSTS.dismiss})</button>` : ''}</div></div>
    <div class="section">The agency</div>
    ${row('Budget', `${FUNDING[I.funding].pct}% of GDP · ${money(e.agencyCost)}/yr`)}
    <div class="btns">${Object.entries(FUNDING).map(([k, f]) => `<button class="${k === I.funding ? 'primary' : 'secondary'}" data-spy="funding" data-k="${k}" ${k === I.funding || g.capital < SPY_COSTS.funding ? 'disabled' : ''} title="${f.pct}% of GDP, ${f.slots} operation${f.slots === 1 ? '' : 's'} at once">${esc(f.label)} (${f.slots})</button>`).join('')}</div>
    <div class="muted small">More money runs more operations at once (the number in brackets) and makes them, and catching foreign spies, a little more likely to work.</div>
    ${row('Focus', esc(FOCUS[I.focus].label))}
    <div class="btns">${Object.entries(FOCUS).map(([k, f]) => `<button class="${k === I.focus ? 'primary' : 'secondary'}" data-spy="focus" data-k="${k}" ${k === I.focus || g.capital < SPY_COSTS.focus ? 'disabled' : ''}>${esc(f.label)}</button>`).join('')}</div>
    <div class="muted small">Chance of catching foreign spies each month they operate: about ${Math.round(g.counterStrength() * 22)}%.</div>
    <div class="section">Operations</div>
    <div class="btns"><button class="primary" data-spy="plan" ${g.busySlots < g.spySlots ? '' : 'disabled'}>🕵️ Plan an operation</button></div>
    ${ops.length ? ops.map((o) => { const n = d.nations[o.iso]; const odds = g.opOdds(o.kind, o.iso); return `<div class="bloc"><div class="bloc-head"><b>${esc(OPS[o.kind].label)}</b> · <a class="link" data-iso="${o.iso}">${esc(n?.name ?? o.iso)}</a></div>
      <div class="progress"><i style="width:${Math.min(100, ((g.month - o.start) / Math.max(1, o.end - o.start)) * 100)}%"></i></div>
      <div class="small">${Math.max(0, o.end - g.month)} months left · success about ${Math.round(odds.chance * 100)}% · risk of exposure ${Math.round(odds.risk * 100)}% a month</div>
      <div class="btns"><button class="secondary" data-spy="abort" data-k="${o.id}">Call it off</button></div></div>`; }).join('') : '<div class="muted small">No operations running.</div>'}
    ${past.length ? `<div class="section">Recent operations</div>${past.map((o) => `<div class="small">${esc(OPS[o.kind].label)} in ${esc(d.nations[o.iso]?.name ?? o.iso)}: <span class="${o.result === 'success' ? 'good' : o.result === 'exposed' ? 'bad' : 'muted'}">${{ success: 'succeeded', failed: 'failed', exposed: 'exposed', aborted: 'called off' }[o.result]}</span></div>`).join('')}` : ''}
    ${homeIntelHtml(g)}
    <div class="section">Resistance movements</div>
    ${g.foreignOccupations().length ? resistanceHtml([...g.foreignOccupations()].sort((a, b) => (b.kind === 'yours') - (a.kind === 'yours') || (b.aid || 0) - (a.aid || 0) || b.unrest - a.unrest)) : '<div class="muted small">None. When a country seizes land, from others or from you, its people may resist. You can arm them in secret here.</div>'}
    <div class="section">Spy networks</div>
    ${nets.length ? `<table class="group-table nations"><tbody>${nets.map((n) => `<tr data-iso="${n.iso}" class="clickable"><td>${esc(n.name)}</td><td>${netLabel(n.intel)}</td><td style="width:40%"><div class="progress"><i style="width:${n.intel}%"></i></div></td></tr>`).join('')}</tbody></table>` : '<div class="muted small">None yet.</div>'}
    <div class="muted small">Networks fade slowly unless you keep building them. A strong network shows what a country is planning, makes your war forecasts more accurate, and warns you before an attack.</div>`;
  body.querySelectorAll('[data-iso]').forEach((el) => el.addEventListener('click', () => hooks.selectIso?.(el.dataset.iso)));
  bindResistance(body, render);
  bindHomeIntel(body);
  body.querySelectorAll('[data-spy]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    switch (b.dataset.spy) {
      case 'replace': return spyPicker();
      case 'dismiss': return confirmDialog(`Fire ${s.name}?`, `${s.traits.includes('hoarder') ? 'They keep files on everyone, including you. ' : ''}${s.loyalty <= 3 ? 'They are not loyal to you and may talk. ' : ''}Costs ⚡${SPY_COSTS.dismiss}.`, 'Fire them', true, () => g.dismissSpymaster());
      case 'funding': return confirmDialog(`${FUNDING[k].label} funding?`, `${FUNDING[k].pct}% of GDP (${money((e.gdp * FUNDING[k].pct) / 100)} a year), ${FUNDING[k].slots} operation${FUNDING[k].slots === 1 ? '' : 's'} at once. Costs ⚡${SPY_COSTS.funding}.`, 'Set funding', false, () => g.setFunding(k));
      case 'focus': { const msg = g.setFocus(k); if (msg) toast(msg); return render(); }
      case 'abort': { const msg = g.abortOp(+k); if (msg) toast(msg); return render(); }
      case 'plan': return opPlanner(null);
    }
  }));
}
// ---------- Spying at home ----------
const pressStance = (v) => (v <= -0.5 ? '<span class="bad">Hostile</span>' : v <= -0.15 ? '<span class="warn">Critical</span>' : v < 0.15 ? 'Even-handed' : v < 0.5 ? '<span class="good">Friendly</span>' : '<span class="good">Loyal</span>');
const dirtLabel = (v) => (v >= 60 ? '<span class="good">Serious dirt</span>' : v >= 30 ? 'Some dirt' : v > 0 ? '<span class="muted">Little dirt</span>' : '');
function homeIntelHtml(g) {
  const H = g.home;
  if (!H) return '';
  const free = ['a free press', 'a partly free press', 'a controlled press', 'state-run media'][g.pressLevel];
  const btn = (k, t, label) => { const c = g.homeCheck(k, t); const op = HOME_OPS[k]; return `<button class="${k === 'kill' ? 'danger' : 'secondary'}" data-home="${k}" data-t="${t ?? ''}" ${c.ok ? '' : `disabled title="${esc(c.why)}"`}>${op.icon} ${esc(label || op.label)} (⚡${op.cost})</button>`; };
  const running = g.homeOps;
  const secrets = H.past.filter((p) => !p.leaked && p.weight > 0.3);
  const fallen = H.rivals.filter((r) => r.status !== 'active').slice(-4).reverse();
  return `<div class="section">At home</div>
    <div class="muted small">Your agency can also turn on your own country: the press, your rivals, even your own party. These share the agency's operation slots. Anything it does can be caught while it runs, and stays a secret that can leak for years afterwards; getting caught spying on your own people costs approval, capital, legislators' trust and the press, and worse for worse deeds. With ${free}, ${g.pressLevel >= 2 ? 'stories are easier to bury' : 'journalists dig hard'}.</div>
    ${running.length ? running.map((o) => { const odds = g.homeOdds(o.kind, o.target); return `<div class="bloc"><div class="bloc-head"><b>${HOME_OPS[o.kind].icon} ${esc(HOME_OPS[o.kind].label)}</b> · ${esc(g.homeTargetName(o))}</div>
      <div class="progress"><i style="width:${Math.min(100, ((g.month - o.start) / Math.max(1, o.end - o.start)) * 100)}%"></i></div>
      <div class="small">${Math.max(0, o.end - g.month)} months left · success about ${Math.round(odds.chance * 100)}% · risk of exposure ${Math.round(odds.risk * 100)}% a month</div>
      <div class="btns"><button class="secondary" data-home-abort="${o.id}">Call it off</button></div></div>`; }).join('') : ''}
    <div class="bloc-head" style="margin-top:8px"><b>Political rivals</b></div>
    ${g.rivals.map((r) => `<div class="bloc rival">
      <div><b>${esc(r.name)}</b> <span class="muted small">${esc(g.rivalRole(r.role).label)} · ${esc(g.partyName(r.party))}</span> ${dirtLabel(r.dirt)}</div>
      <div class="row"><span class="small">Clout</span><span style="flex:1;margin-left:10px"><div class="progress"><i style="width:${r.clout}%"></i></div></span><span class="small" style="margin-left:8px">${Math.round(r.clout)}</span></div>
      <div class="muted small">${esc(g.rivalRole(r.role).blurb)}</div>
      <div class="btns">${btn('digDirt', r.id)}${btn('smear', r.id, r.dirt >= 30 ? 'Leak the dirt' : 'Plant a story')}${btn('kill', r.id)}</div></div>`).join('')}
    ${fallen.length ? `<div class="muted small">${fallen.map((r) => `${esc(r.name)} ${esc(r.fate || 'left politics')}`).join(' · ')}</div>` : ''}
    <div class="bloc-head" style="margin-top:8px"><b>The press</b> <span class="muted small">Its mood moves your approval by ${g.economy.pressMood >= 0 ? '+' : ''}${(g.economy.pressMood || 0).toFixed(1)}</span></div>
    ${H.outlets.map((o) => `<div class="bloc outlet"><div><b>${esc(o.name)}</b> <span class="muted small">${esc(o.kind)}</span> · ${pressStance(o.stance)}${g.month < o.watchedUntil ? ` · <span class="small">🎧 Phones tapped until ${esc(g.monthLabel(o.watchedUntil))}</span>` : ''}</div>
      <div class="btns">${g.month < o.watchedUntil ? '' : btn('tapPress', o.id, 'Tap their phones')}${o.leverage ? `<button class="secondary" data-lean="${o.id}" ${g.capital >= 10 ? '' : 'disabled'} title="Use what your taps found on the editor">🤫 Lean on the editor (⚡10)</button>` : ''}</div></div>`).join('')}
    ${g.month < H.forewarnedUntil ? '<div class="small good">You hear stories before they run: scandals hurt less.</div>' : ''}
    <div class="btns">${btn('puff', null)}</div>
    ${g.peoples?.undoc ? `<div class="bloc-head" style="margin-top:8px"><b>Communities and borders</b></div>
    <div class="muted small">Informants inside a community catch radicals and plots early, but if it leaks the whole community feels treated as suspects. Breaking smuggling rings cuts illegal arrivals for a while.</div>
    ${g.peoples.groups.filter((x) => x.share > 0.002 && !x.occ).sort((a, b) => b.share * b.griev - a.share * a.griev).slice(0, 4).map((x) => `<div class="row small"><span style="flex:1">${esc(x.name)} <span class="muted">grievance ${Math.round(x.griev)}${g.month < (x.watchedUntil ?? -1) ? ` · 👁️ watched until ${esc(g.monthLabel(x.watchedUntil))}` : ''}</span></span>${g.month < (x.watchedUntil ?? -1) ? '' : btn('watchGroup', x.id, 'Watch them')}</div>`).join('')}
    <div class="btns">${btn('smugglers', null)}</div>` : ''}
    ${secrets.length || H.suspicion > 10 ? `<div class="note ${secrets.some((p) => p.kind === 'kill') ? 'bad' : 'warn'}">${secrets.length ? `${secrets.length} secret${secrets.length === 1 ? '' : 's'} that could still come out${secrets.some((p) => p.kind === 'kill') ? ', including a killing' : ''}. Disloyal or file-keeping spy chiefs, a free press and fired chiefs make leaks likelier; tapping the press can warn you first.` : ''}${H.suspicion > 10 ? ` Public suspicion: ${Math.round(H.suspicion)}%.` : ''}</div>` : ''}`;
}
function bindHomeIntel(body) {
  body.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => homeOpDialog(b.dataset.home, b.dataset.t === '' ? null : +b.dataset.t)));
  body.querySelectorAll('[data-home-abort]').forEach((b) => b.addEventListener('click', () => { const msg = game.abortHomeOp(+b.dataset.homeAbort); if (msg) toast(msg); render(); }));
  body.querySelectorAll('[data-lean]').forEach((b) => b.addEventListener('click', () => { const msg = game.leanOnOutlet(+b.dataset.lean); if (msg) toast(msg); render(); }));
}
const HOME_FALLOUT = {
  tapPress: 'a spying scandal; the whole press turns on you, that outlet most of all',
  digDirt: 'a "Watergate": a big scandal, and sympathy for your target',
  smear: 'a scandal, and your target gains from being wronged',
  puff: 'an embarrassing scandal about paid-for praise',
  watchGroup: 'a scandal, and the community\'s grievance jumps',
  smugglers: 'a small scandal about the agency\'s methods',
  kill: 'the biggest scandal in your country\'s history: a crash in approval, legislators turning on you, an immediate vote of no confidence, and the free world shunning you',
};
function homeOpDialog(kind, target) {
  const g = game;
  const op = HOME_OPS[kind];
  const prev = speed;
  setSpeed(0);
  const odds = g.homeOdds(kind, target);
  const chk = g.homeCheck(kind, target);
  const r = op.target === 'rival' ? g.rivalById(target) : null;
  const name = op.target === 'rival' ? r?.name : op.target === 'outlet' ? g.home.outlets.find((x) => x.id === target)?.name : op.target === 'group' ? g.peopleGroup(target)?.name : null;
  const fake = kind === 'smear' && (r?.dirt || 0) < 30;
  const m = modal(`<h2>${op.icon} ${esc(op.label)}${name ? `: ${esc(name)}` : ''}</h2>
    <p>${esc(op.blurb)}</p>
    ${kind === 'smear' ? `<p class="small ${fake ? 'warn' : 'good'}">${fake ? 'You have no real dirt on them, so the story will be made up: weaker, and riskier.' : 'You have real dirt on them: the story will hit hard and is harder to trace back to you.'}${!fake && r.dirt >= 60 ? ' It could force them out.' : ''}</p>` : ''}
    ${r ? row('Their clout', Math.round(r.clout)) : ''}
    ${row('Chance of success', `<b>${Math.round(odds.chance * 100)}%</b>`)}
    ${row('Time', `about ${odds.months} month${odds.months === 1 ? '' : 's'}`)}
    ${row('Chance of being caught while it runs', `<span class="${odds.exposure > 0.25 ? 'bad' : odds.exposure > 0.1 ? 'warn' : ''}">${Math.round(odds.exposure * 100)}%</span>`)}
    <div class="note ${kind === 'kill' ? 'bad' : 'warn'}">If it comes out, now or years from now: ${HOME_FALLOUT[kind]}.</div>
    ${chk.ok ? '' : `<div class="note bad">${esc(chk.why)}</div>`}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="${kind === 'kill' ? 'danger' : 'primary'}" data-act="go" ${chk.ok ? '' : 'disabled'}>${kind === 'kill' ? 'Give the order' : 'Go ahead'} (⚡${op.cost})</button></div>`);
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelector('[data-act="go"]').addEventListener('click', () => { closeModal(); const msg = g.startHomeOp(kind, target); if (msg) toast(msg); setSpeed(prev); render(); });
}
function spyPicker() {
  const g = game;
  const prev = speed;
  setSpeed(0);
  const m = modal(`<h2>Choose a spy chief</h2><p class="muted small">New candidates come forward each year. Costs ⚡${SPY_COSTS.appoint}.</p>
    ${g.intel.pool.map((s) => `<div class="bloc pick"><div><b>${esc(s.name)}</b> <span class="muted small">age ${s.age}</span></div>${spyStats(s)}<div class="btns"><button class="primary" data-pick="${s.id}">Appoint</button></div></div>`).join('')}
    <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button></div>`, { wide: true });
  m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
  m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { closeModal(); const msg = g.appointSpymaster(+b.dataset.pick); if (msg) toast(msg); setSpeed(prev); render(); }));
}
/** Choose a target and an operation, see the odds, and launch it. */
export function opPlanner(iso) {
  const g = game;
  const d = g.diplomacy;
  const prev = speed;
  setSpeed(0);
  const targets = Object.values(d.nations).filter((n) => !n.territory).sort((a, b) => a.name.localeCompare(b.name));
  const st = { iso: iso && d.nations[iso] ? iso : '', kind: 'network' };
  const draw = () => {
    const n = d.nations[st.iso];
    const chk = n ? g.opCheck(st.kind, st.iso) : null;
    const odds = n ? g.opOdds(st.kind, st.iso) : null;
    const m = modal(`<h2>Plan an operation</h2>
      <div class="row"><span>Target</span><span><select data-op="iso"><option value="">Choose a country…</option>${targets.map((t) => `<option value="${t.iso}" ${t.iso === st.iso ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></span></div>
      ${n ? `
        ${row('Your spy network there', `${netLabel(n.intel)} (${Math.round(n.intel)})`)}
        ${row('Their security services', g.counterIntel(n) > 0.4 ? '<span class="bad">Formidable</span>' : g.counterIntel(n) > 0.25 ? '<span class="warn">Capable</span>' : '<span class="good">Weak</span>')}
        ${row('Relations', relSpan(n.relation))}
        <div class="section">Operation</div>
        ${Object.entries(OPS).map(([k, x]) => { const c = g.opCheck(k, st.iso); const o = g.opOdds(k, st.iso); const blocked = !c.ok && !c.why.startsWith('Not enough') && !c.why.startsWith('Your agency'); return `<label class="goal-opt ${blocked ? 'off' : ''}"><input type="radio" name="op" value="${k}" ${k === st.kind ? 'checked' : ''} ${blocked ? 'disabled' : ''}> <b>${esc(x.label)}</b> <span class="muted small">⚡${SPY_COSTS.op[k]}${blocked ? '' : ` · ${Math.round(o.chance * 100)}% success · ${Math.round(o.exposure * 100)}% exposure`}</span><div class="muted small">${esc(blocked ? c.why : x.blurb)}</div></label>`; }).join('')}
        <div class="section">Forecast</div>
        ${row('Chance of success', `<b>${Math.round(odds.chance * 100)}%</b>`)}
        ${row('Time', `about ${odds.months} months`)}
        ${row('Chance it is exposed', `<span class="${odds.exposure > 0.3 ? 'bad' : odds.exposure > 0.12 ? 'warn' : ''}">${Math.round(odds.exposure * 100)}%</span>`)}
        <div class="muted small">If exposed: ${n.name} turns hostile${['sabotage', 'election', 'rebels', 'coup'].includes(st.kind) ? ', its friends are angry, and voters at home may not like it' : ''}. Your network there is mostly lost.</div>
        ${chk.ok ? '' : `<div class="note bad">${esc(chk.why)}</div>`}` : ''}
      <div class="modal-actions"><button class="secondary" data-act="no">Cancel</button><button class="primary" data-act="go" ${chk?.ok ? '' : 'disabled'}>Start the operation</button></div>`, { wide: true, keepScroll: true });
    m.querySelector('[data-op="iso"]').addEventListener('change', (ev) => { st.iso = ev.target.value; st.kind = 'network'; draw(); });
    m.querySelectorAll('input[name="op"]').forEach((r) => r.addEventListener('change', () => { st.kind = r.value; draw(); }));
    m.querySelector('[data-act="no"]').addEventListener('click', () => { closeModal(); setSpeed(prev); });
    m.querySelector('[data-act="go"]').addEventListener('click', () => { closeModal(); const msg = g.startOp(st.kind, st.iso); if (msg) toast(msg); setSpeed(prev); tab = 'intel'; render(); });
  };
  draw();
}
/** Intelligence section in another country's info panel. */
export function intelInfoHtml(iso) {
  if (!game) return '';
  const g = game;
  const n = g.diplomacy.nations[iso];
  if (!n || n.territory) return '';
  const ops = g.activeOps.filter((o) => o.iso === iso);
  const reports = [];
  if (n.intel >= 40) {
    if (g.tension[iso] !== undefined) reports.push('Their army is preparing to attack you.');
    if (g.intel.foreign.some((f) => f.iso === iso)) reports.push('Their agents are working against you right now.');
    if (n.relation < -40 && g.tension[iso] === undefined) reports.push('Hostile, but no plans to attack.');
    if (n.unrest > 20) reports.push('Rebels are active.');
    if (!reports.length) reports.push('Nothing alarming.');
  }
  return `<div class="section">Intelligence</div>
    ${row('Spy network', `${netLabel(n.intel)} (${Math.round(n.intel)})`)}
    ${reports.length ? row('Spies report', esc(reports.join(' '))) : '<div class="muted small">Build a network to learn what they are planning.</div>'}
    ${ops.length ? `<div class="small warn">Running: ${ops.map((o) => esc(OPS[o.kind].label.toLowerCase())).join(', ')}</div>` : ''}
    <div class="btns"><button class="secondary" data-op-plan="${iso}">🕵️ Covert operation</button></div>`;
}
