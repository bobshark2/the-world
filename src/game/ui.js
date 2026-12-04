// Game interface: top bar, dashboard tabs (Country / Policy / Legislature), pop-ups.
import { Game, COSTS, DECREE_LIMIT, OUSTER_OPTIONS, MODE_OPTIONS, describeChanges } from './game.js';
import { PARTIES, PARTY, POLICIES, POLICY, TAX_KEYS, formatPolicy, clampPolicy } from './policies.js';
import { SEATS } from './legislature.js';
import { compact, money, pct, fmtDate, fmtMonth, delta, row, esc } from '../format.js';

const $ = (id) => document.getElementById(id);
const SECONDS_PER_MONTH = 2;
const SEAT_ORDER = ['workers', 'green', 'centre', 'liberty', 'national']; // left to right in the chamber

export const settings = { ouster: 'simple', mode: 'endless' };

let game = null;
let speed = 1;
let monthClock = 0;
let tab = 'country';
let draft = {}; // policy key -> proposed value
let selectedLeg = null;
let legFilter = 'all';
let legFeedback = '';
let openPrompt = null;
let hooks = {};

// ---------- Modal ----------
function modal(html, { wide = false } = {}) {
  const root = $('modal');
  root.innerHTML = `<div class="modal-card ${wide ? 'wide' : ''}">${html}</div>`;
  root.hidden = false;
  return root;
}
function closeModal() {
  $('modal').hidden = true;
  $('modal').innerHTML = '';
}

// ---------- Setup: pick a party and settings ----------
export function showSetup(country, onStart) {
  let party = null;
  const render = () => {
    const root = modal(`
      <h2>Lead ${esc(country.name)}</h2>
      <p class="muted">Choose the party you lead. You'll start as the largest party, but without a majority.</p>
      <div class="party-cards">
        ${PARTIES.map((p) => `
          <button class="party-card ${party === p.id ? 'active' : ''}" data-party="${p.id}" style="--party:${p.color}">
            <span class="party-name"><i class="dot" style="background:${p.color}"></i>${p.name}</span>
            <span class="party-blurb">${p.blurb}</span>
          </button>`).join('')}
      </div>
      ${modeSetting(true)}
      ${ousterSetting()}
      <div class="modal-actions">
        <button class="secondary" data-act="cancel">Back</button>
        <button class="primary" data-act="start" ${party ? '' : 'disabled'}>Take office</button>
      </div>`, { wide: true });
    root.querySelectorAll('[data-party]').forEach((b) => b.addEventListener('click', () => { party = b.dataset.party; render(); }));
    bindOusterSetting(root);
    root.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', () => { settings.mode = r.value; render(); }));
    root.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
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

function showSettings() {
  const prev = speed;
  setSpeed(0);
  const root = modal(`
    <h2>Settings</h2>
    ${modeSetting(false)}
    ${ousterSetting()}
    <div class="modal-actions"><button class="primary" data-act="close">Done</button></div>`);
  bindOusterSetting(root);
  root.querySelector('[data-act="close"]').addEventListener('click', () => { closeModal(); setSpeed(prev || 1); });
}

// ---------- Start ----------
export function startGame(country, party, h) {
  hooks = h;
  game = new Game(country, party, settings);
  draft = {};
  selectedLeg = null;
  tab = 'country';
  $('hud').hidden = false;
  $('dashboard').hidden = false;
  buildTabs();
  setSpeed(1);
  render();
  return game;
}

export function getGame() { return game; }

// ---------- Clock ----------
export function tick(dt) {
  if (!game) return;
  if (game.prompts.length) {
    if (!openPrompt) showPrompt(game.prompts[0]);
    return;
  }
  if (speed === 0 || game.over || !$('modal').hidden) return;
  monthClock += (dt * speed) / SECONDS_PER_MONTH;
  if (monthClock >= 1) {
    monthClock = 0;
    game.step();
    render({ monthly: true });
  }
}

function setSpeed(s) {
  speed = s;
  for (const b of document.querySelectorAll('#hud [data-speed]')) b.classList.toggle('active', +b.dataset.speed === s);
}

export function bindHud() {
  for (const b of document.querySelectorAll('#hud [data-speed]')) b.addEventListener('click', () => setSpeed(+b.dataset.speed));
  $('hud-settings').addEventListener('click', showSettings);
  window.addEventListener('keydown', (e) => {
    if (!game || ['INPUT', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
  });
}

// ---------- Rendering ----------
function buildTabs() {
  for (const b of document.querySelectorAll('#dash-tabs [data-tab]')) {
    b.onclick = () => { tab = b.dataset.tab; render(); $('dash-body').scrollTop = 0; };
  }
}

function render({ monthly = false } = {}) {
  if (!game) return;
  renderHud();
  for (const b of document.querySelectorAll('#dash-tabs [data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
  const legTab = document.querySelector('#dash-tabs [data-tab="legislature"]');
  legTab.classList.toggle('alert', !!game.noConfidence);
  if (tab === 'country') renderCountry();
  if (tab === 'policy') renderPolicy(monthly);
  if (tab === 'legislature') renderLegislature();
  hooks.onUpdate?.();
}

function renderHud() {
  const g = game;
  $('hud-date').textContent = fmtDate(g.date);
  const nc = g.noConfidence ? `<span class="chip bad">⚠ No-confidence vote ${fmtMonth(new Date(Date.UTC(2026, g.noConfidence.voteAt, 1)))}</span>` : '';
  $('hud-stats').innerHTML = `
    <span class="chip" title="Political capital: spend it on meetings, promises, executive orders and campaigning">⚡ ${Math.floor(g.capital)}</span>
    <span class="chip ${g.approval < 30 ? 'bad' : g.approval >= 55 ? 'good' : ''}" title="Public approval">👍 ${pct(g.approval, 0)}</span>
    <span class="chip" title="Next legislative election">🗳 ${fmtMonth(new Date(Date.UTC(2026, g.nextElection, 1)))}</span>
    ${g.nextLeaderElection !== null ? `<span class="chip ${g.monthsToLeaderElection <= 6 ? 'bad' : ''}" title="Leader election: lose it and the game is over">🏛 You face voters ${fmtMonth(new Date(Date.UTC(2026, g.nextLeaderElection, 1)))}</span>` : ''}
    ${nc}`;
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
    ${row('Approval', pct(e.approval, 0), delta(e.approval, 55, { unit: 'pp' }))}
    <div class="section">Budget</div>
    ${TAX_KEYS.map((k) => row(`${POLICY[k].label} (${pct(e.policy[k])})`, `${money(inc.byTax[k])}/yr`)).join('')}
    ${inc.byTax.carbonTax ? row('Carbon tax', `${money(inc.byTax.carbonTax)}/yr`) : ''}
    ${row('<b>Tax income</b>', `<b>${money(inc.total, 2)}/yr</b>`, delta(inc.total, st.income.total))}
    ${row('Government spending', `${money(e.spending, 2)}/yr`)}
    ${row('Budget balance', `<span class="${balance >= 0 ? 'good' : 'bad'}">${money(balance, 2)}/yr</span>`)}
    ${row('Treasury', `<span class="${e.treasury >= 0 ? 'good' : 'bad'}">${money(e.treasury, 2)}</span>`)}
    <div class="section">News</div>
    <div class="news">${game.news.slice(0, 12).map((n) => `<div class="news-item ${n.tone}"><span>${fmtMonth(new Date(Date.UTC(2026, n.month, 1)))}</span> ${esc(n.text)}</div>`).join('')}</div>`;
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
    </div>`;
}

function renderPolicy(monthly) {
  const body = $('dash-body');
  // Don't rebuild sliders under the user's mouse on a monthly tick; only refresh the summary.
  if (monthly && body.dataset.tab === 'policy') { renderPolicySummary(); return; }
  body.dataset.tab = 'policy';
  const groups = [...new Set(POLICIES.map((p) => p.group))];
  body.innerHTML = `
    <div class="title">Policy</div>
    <div class="muted small">Draft changes below, then put them to the legislature as a bill, or use an executive order for a small tax change.</div>
    <div id="bill-box"></div>
    ${groups.map((g) => `<div class="section">${g}</div>${POLICIES.filter((p) => p.group === g).map(policyControl).join('')}`).join('')}
    <div id="draft-box" class="sticky-box"></div>`;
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
  el.querySelector('.policy-val').innerHTML = changed
    ? `<s>${formatPolicy(key, cur)}</s> → <b>${formatPolicy(key, val)}</b> <button class="link" data-reset="${key}" title="Reset">↺</button>`
    : formatPolicy(key, cur);
  bindResets(el);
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
        <div class="box-title">Your bill is being debated · vote in ${months} month${months === 1 ? '' : 's'}</div>
        <ul>${describeChanges(bill.changes, g.policy).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        ${whipBar(w)}
        <div class="muted small">Lobby legislators in the Legislature tab to win votes.</div>
        <div class="btns"><button class="primary" data-act="vote">Call the vote now</button><button class="secondary" data-act="withdraw">Withdraw</button></div>
      </div>`;
    billBox.querySelector('[data-act="vote"]').onclick = () => { g.callVote(); render(); };
    billBox.querySelector('[data-act="withdraw"]').onclick = () => { g.withdrawBill(); render(); };
  } else {
    billBox.innerHTML = '';
  }

  const changes = draftChanges();
  const n = Object.keys(changes).length;
  const box = $('draft-box');
  if (!n) {
    box.innerHTML = `<div class="muted small">No changes drafted.</div>`;
    return;
  }
  const w = g.whip(changes);
  const canDecree = g.canDecree(changes);
  const decreeable = n === 1 && TAX_KEYS.includes(Object.keys(changes)[0]);
  box.innerHTML = `
    <div class="box-title">Draft bill: ${n} change${n === 1 ? '' : 's'}</div>
    ${whipBar(w)}
    <div class="btns">
      <button class="primary" data-act="introduce" ${bill ? 'disabled title="A bill is already being debated"' : ''}>Introduce bill</button>
      ${decreeable ? `<button class="secondary" data-act="decree" ${canDecree ? '' : 'disabled'} title="Change one tax by up to ${DECREE_LIMIT} points without a vote. Annoys legislators.">Executive order (${COSTS.decree}⚡)</button>` : ''}
      <button class="link" data-act="clear">Clear</button>
    </div>
    ${decreeable && !canDecree ? `<div class="muted small">Executive orders can change one tax by at most ${DECREE_LIMIT} points and cost ${COSTS.decree}⚡.</div>` : ''}`;
  box.querySelector('[data-act="introduce"]').onclick = () => { if (g.introduceBill(changes)) { draft = {}; render(); } };
  box.querySelector('[data-act="decree"]')?.addEventListener('click', () => { if (g.decree(changes)) { draft = {}; render(); } });
  box.querySelector('[data-act="clear"]').onclick = () => { draft = {}; renderPolicy(); };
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
  const sorted = [...members].sort((m1, m2) => SEAT_ORDER.indexOf(m1.party) - SEAT_ORDER.indexOf(m2.party) || m2.relationship - m1.relationship);
  return `<svg viewBox="0 0 320 175" class="hemicycle">${sorted.map((m, i) => `
    <circle cx="${seats[i].x.toFixed(1)}" cy="${seats[i].y.toFixed(1)}" r="6.5" fill="${PARTY[m.party].color}"
      class="${m.id === selectedLeg ? 'sel' : ''}" data-leg="${m.id}"><title>${esc(m.name)} (${PARTY[m.party].short})</title></circle>`).join('')}
    <text x="160" y="160" text-anchor="middle" class="hemi-label">${SEATS} seats</text></svg>`;
}

const relLabel = (r) => (r > 0.6 ? 'Ally' : r > 0.25 ? 'Friendly' : r > -0.25 ? 'Neutral' : r > -0.6 ? 'Cool' : 'Hostile');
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
    m.promise ? `🤝 Promised: ${m.promise.dir > 0 ? 'raise' : 'lower'} ${POLICY[m.promise.key].label.toLowerCase()} by ${fmtMonth(new Date(Date.UTC(2026, m.promise.deadline, 1)))}` : '',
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
    nc = `<div class="box alert-box"><div class="box-title">⚠ No-confidence vote ${fmtMonth(new Date(Date.UTC(2026, g.noConfidence.voteAt, 1)))}</div>
      <div>Likely to vote you out: <b class="${w.remove >= w.needed ? 'bad' : 'good'}">${w.remove}</b> (needs ${w.needed})</div>
      <div class="muted small">Win legislators over before the vote.</div></div>`;
  }

  body.innerHTML = `
    <div class="title">Legislature</div>
    <div class="muted small">Bills need 51 votes. Removing you needs ${g.ousterVotes}. Next election ${fmtMonth(new Date(Date.UTC(2026, g.nextElection, 1)))} (${g.monthsToElection} months).</div>
    ${nc}
    ${hemicycle(g.members)}
    <div class="parties">
      ${SEAT_ORDER.map((pid) => `
        <div class="party-row ${pid === g.leaderParty ? 'mine' : ''}">
          <span><i class="dot" style="background:${PARTY[pid].color}"></i>${PARTY[pid].name}${pid === g.leaderParty ? ' (yours)' : ''}</span>
          <span>${seats[pid]} seats · <span class="${relClass(relAvg(pid))}">${relLabel(relAvg(pid))}</span></span>
        </div>`).join('')}
    </div>
    ${g.campaignOpen ? `<div class="btns"><button class="primary" data-act="campaign" ${g.capital >= COSTS.campaign && g.campaign < 0.06 ? '' : 'disabled'}>Campaign for your party (${COSTS.campaign}⚡)</button></div>` : ''}
    <div id="leg-card">${sel ? legislatorCard(sel) : '<div class="muted small card-hint">Click a seat or a name to meet a legislator.</div>'}</div>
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
          <span class="leg-icons">${m.bribedUntil >= g.month ? '💰' : ''}${m.promise ? '🤝' : ''}${m.betrayed ? '💔' : ''}${m.known ? '' : '<span class="muted" title="Not met yet">?</span>'}</span>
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
  return `<div class="breakdown">${SEAT_ORDER.filter((pid) => result.byParty[pid]).map((pid) => {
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
      <ul>${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <div class="big-vote"><span class="good">${p.result.yes} yes</span> – <span class="bad">${p.result.no} no</span> <span class="muted">(${p.needed} needed${p.override ? ' to override' : ''})</span></div>
      ${partyBreakdown(p.result)}
      <div class="modal-actions"><button class="primary" data-act="ok">OK</button></div>`;
  } else if (p.type === 'desk') {
    const sp = PARTY[p.sponsor];
    html = `<h2>A bill is on your desk</h2>
      <p>The legislature passed a bill from the <b style="color:${sp.color}">${sp.name}</b>, ${p.result.yes}–${p.result.no}:</p>
      <ul><li>${esc(p.line)}</li></ul>
      ${partyBreakdown(p.result)}
      <p class="muted small">Sign it into law, or veto it. A veto can be overridden with 67 votes, and the ${sp.short} won't like it.</p>
      <div class="modal-actions"><button class="danger" data-act="veto">Veto</button><button class="primary" data-act="sign">Sign into law</button></div>`;
    wire = (root) => {
      root.querySelector('[data-act="sign"]').addEventListener('click', () => { game.sign(p); done(); });
      root.querySelector('[data-act="veto"]').addEventListener('click', () => { game.veto(p); done(); });
    };
  } else if (p.type === 'election') {
    html = `<h2>Election results</h2>
      <div class="breakdown">${SEAT_ORDER.map((pid) => {
        const diff = p.seats[pid] - p.before[pid];
        return `<div class="row ${pid === game.leaderParty ? 'mine' : ''}"><span><i class="dot" style="background:${PARTY[pid].color}"></i>${PARTY[pid].name}${pid === game.leaderParty ? ' (yours)' : ''}</span>
          <span>${pct(p.shares[pid] * 100)} · <b>${p.seats[pid]} seats</b> <span class="${diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted'}">(${diff >= 0 ? '+' : ''}${diff})</span></span></div>`;
      }).join('')}</div>
      ${hemicycle(game.members)}
      <p class="muted small">${p.seats[game.leaderParty] > 50 ? 'Your party has a majority!' : 'No majority for your party: you\'ll need allies.'} Next election in 2 years.</p>
      <div class="modal-actions"><button class="primary" data-act="ok">Continue</button></div>`;
  } else if (p.type === 'leaderElection') {
    const opp = PARTY[p.opponent.party];
    html = `<h2 class="${p.won ? 'good' : 'bad'}">${p.won ? 'You were re-elected!' : 'You lost the election'}</h2>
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
