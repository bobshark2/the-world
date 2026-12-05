// The economy and the world of a dictatorship (regimes.js has each regime's starting point, econConfig.js
// REGIME.econ the tunables):
//
// - A five-year plan sets the priority: heavy industry, consumer goods, the military or farming.
// - A black market fills the gaps the plan leaves. It feeds people but costs taxes and worries hardliners.
// - Food: poor, isolated countries live close to hunger, and a bad harvest can become a famine.
// - People and officials flee abroad.
// - A patron (usually China or Russia) pays aid to keep you afloat, as long as you stay on good terms.
// - Sanctions slow growth; smuggling gets round them at a risk.
// - The bomb: tests rally the country and buy leverage abroad, which you can trade for aid at talks.
import { rand } from './rng.js';
import { REGIME } from './econConfig.js';
import { NO_ELECTIONS } from './intel.js';
import { markOther } from './timeline.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** Five-year plans. growth: yearly fraction; mood: approval points; food: food security; black: black-market pull. */
export const PLANS = {
  heavy: { label: 'Heavy industry', icon: '🏭', blurb: 'Steel, cement, power and machines. Faster growth, but empty shops: people grumble and the black market grows.', growth: 0.004, mood: -2, food: -0.03, black: 0.06, factions: { hard: 0.05, tech: 0.05, reform: -0.03 } },
  consumer: { label: 'Consumer goods', icon: '🛍️', blurb: 'Clothes, fridges and food in the shops. People are happier and the black market shrinks; hardliners call it revisionism.', growth: 0.001, mood: 2, food: 0.01, black: -0.06, factions: { reform: 0.06, tech: 0.02, hard: -0.04 } },
  military: { label: 'Military first', icon: '🎖️', blurb: 'Guns before butter. The army is loyal and ready to defend you, at the cost of growth and full stomachs.', growth: -0.002, mood: -1, food: -0.02, black: 0.03, factions: { army: 0.08, reform: -0.05, tech: -0.02 }, crush: 0.08 },
  farm: { label: 'Agriculture', icon: '🌾', blurb: 'Fertiliser, tractors and irrigation. Fewer hungry months; slower industry.', growth: 0, mood: 1, food: 0.07, black: -0.02, factions: { tech: -0.02 } },
};

export const RegimeEconMethods = {
  initRegimeEcon() {
    const c = this.ctrl;
    const x = this.regime?.econ;
    if (!c || !x) return;
    Object.assign(c, {
      plan: x.plan, planSince: this.month, black: x.black, markets: !!x.markets,
      food: this.foodTarget(), harvest: 0, foodAid: 0, foodAidUntil: -1, famine: false, famineDeaths: 0, hungerWarned: false,
      fled: 0, patron: x.patron || null, aid: x.aid || 0, askedAt: -99, aidCut: false,
      smuggle: false, nuke: x.nuke || 0, nukeSince: this.month - 60, leverage: 0, freezeUntil: -1, tests: 0,
    });
  },

  // ---------- What the world does to you ----------

  /** Share of the world's economy that sanctions you (0..1). */
  get sanctionShare() {
    const ns = Object.values(this.diplomacy.nations).filter((n) => !n.territory);
    const all = ns.reduce((a, n) => a + (n.gdp || 0), 0) || 1;
    return ns.filter((n) => n.sanctionsUs).reduce((a, n) => a + (n.gdp || 0), 0) / all;
  },
  get patronNation() { return this.ctrl?.patron ? this.diplomacy.nations[this.ctrl.patron] || null : null; },
  /** The aid your patron actually pays (% of GDP a year): less when relations sour. */
  get aidFlow() {
    const c = this.ctrl;
    const n = this.patronNation;
    if (!c || !n || !c.aid) return 0;
    const K = REGIME.econ.patron;
    return n.relation >= K.full ? c.aid : n.relation >= K.cut ? c.aid * 0.5 : 0;
  },

  // ---------- Food ----------

  /** Where food security is heading (0 = famine, 1 = plenty). */
  foodTarget() {
    const c = this.ctrl;
    const K = REGIME.econ.food;
    const gpp = this.economy.gdp / Math.max(1, this.economy.population);
    let f = clamp(K.base + K.wealth * Math.log10(Math.max(100, gpp) / 100), K.min, K.max);
    if (!c?.plan) return f;
    f += PLANS[c.plan].food + (c.markets ? K.markets : 0) + K.black * c.black + K.aid * this.aidFlow
      - K.sanctions * this.sanctionShare + c.harvest + (this.month < c.foodAidUntil ? c.foodAid : 0);
    return clamp(f, 0.05, 1);
  },

  /** Monthly, after stepControl. */
  stepRegimeEcon() {
    const c = this.ctrl;
    if (!c || c.food === undefined) return;
    const K = REGIME.econ;
    const e = this.economy;
    const m = this.month;
    // The harvest: set each autumn. A bad one can tip a poor country into famine.
    if (m % 12 === 8) {
      const r = rand();
      c.harvest = r < K.food.badChance ? -K.food.bad : r > 1 - K.food.goodChance ? K.food.good : 0;
      if (c.harvest < 0) this.log('A poor harvest: drought and floods have hit the crops.', 'bad');
    }
    c.food += (this.foodTarget() - c.food) * K.food.speed;
    // The black market: grows where the plan leaves shops empty and people hungry.
    const p = this.policy;
    const blackTarget = clamp(K.black.base + K.black.state * Math.max(0, (p.stateOwnership ?? 2) - 2) + PLANS[c.plan].black
      + K.black.hunger * Math.max(0, 0.5 - c.food) - K.black.police * c.police - (c.markets ? K.black.markets : 0), 0, K.black.max);
    c.black += (blackTarget - c.black) * K.black.speed;
    if (c.black > 0.2) this.nudgeFactions({ hard: -K.black.irritate * c.black });

    // Hunger and famine.
    const F = K.famine;
    if (!c.famine && c.food < F.at) this.startFamine();
    else if (c.famine && c.food > F.end) {
      c.famine = false;
      markOther(this, { kind: 'event', icon: '🌾', title: 'The famine is over', imp: 3, good: true });
      this.log(`The famine is over. About ${fmt(c.famineDeaths)} people died.`, '');
    }
    if (!c.famine && c.food < F.warn && !c.hungerWarned) { c.hungerWarned = true; this.log('Food is running short: rations have been cut again.', 'bad'); }
    if (c.food > F.warn + 0.05) c.hungerWarned = false;
    if (c.famine) {
      const share = F.deaths * (F.at + 0.05 - c.food);
      const dead = e.population * share;
      c.famineDeaths += dead;
      e.cede(share);
      this.unrest = Math.min(99, this.unrest + F.unrest);
      c.cult = Math.max(0, c.cult - F.cult);
    }

    // People flee: more when life is hard and the secret police is weak.
    const misery = Math.max(0, 40 - this.approval) / 40 + Math.max(0, 0.45 - c.food) * 2;
    const fled = e.population * K.flee.rate * misery * (1 - 0.2 * c.police);
    if (fled > 0) { c.fled += fled; e.cede(fled / e.population); }

    // Your patron: aid keeps flowing while you stay friends.
    const flow = this.aidFlow;
    const n = this.patronNation;
    if (n && c.aid && flow < c.aid && !c.aidCut) {
      c.aidCut = true;
      this.log(`${n.name} has ${flow ? 'cut its aid in half' : 'stopped its aid'}: relations have soured.`, 'bad');
      this.prompts.push({ type: 'info', title: `${n.name} cuts its aid`, text: `Relations with ${n.name}, your patron, have soured, and it has ${flow ? 'halved' : 'stopped'} its aid. Win it back with gestures of friendship, or find a new patron.` });
    }
    if (flow >= c.aid) c.aidCut = false;

    // Smuggling round sanctions: money in, and a risk of being caught.
    if (c.smuggle && rand() < K.smuggle.risk) this.smugglingExposed();
    // Leverage from weapons tests fades.
    c.leverage = Math.max(0, c.leverage - K.nuke.leverageDecay);
    // A nuclear programme: the scientists report when a device is ready to test.
    if (c.nuke === 1 && m - c.nukeSince === K.nuke.build) {
      this.prompts.push({ type: 'info', title: 'A device is ready', text: 'Your scientists report that a nuclear device is ready to test. A test would make you a nuclear power, and the world will react.' });
    }
  },

  /** Read by applyControl: costs and income (% of GDP), mood and growth drag from the regime's economy. */
  regimeEconFx() {
    const c = this.ctrl;
    const K = REGIME.econ;
    if (!c || c.food === undefined) return { cost: 0, mood: 0, drag: 0 };
    const plan = PLANS[c.plan];
    const so = this.policy.stateOwnership ?? 2;
    const mood = plan.mood + K.black.mood * c.black - K.food.hunger * Math.max(0, K.famine.warn - c.food) - (c.famine ? K.famine.mood : 0);
    const drag = K.planDrag * Math.max(0, so - 2) + K.sanctionDrag * this.sanctionShare * (c.smuggle ? 0.5 : 1) - plan.growth - (c.markets ? K.marketsGrowth : 0);
    const cost = K.black.taxes * c.black - this.aidFlow - (c.smuggle ? K.smuggle.income : 0) + (c.nuke === 1 ? K.nuke.programCost : 0);
    return { cost, mood, drag };
  },

  startFamine() {
    const c = this.ctrl;
    const F = REGIME.econ.famine;
    c.famine = true;
    markOther(this, { kind: 'event', icon: '💀', title: 'Famine', imp: 3 });
    this.log('Famine: people are starving in the countryside.', 'bad');
    this.prompts.push({
      type: 'event', id: 'famine', tone: 'bad', icon: '💀', title: 'Famine',
      text: 'The harvest has failed and the state granaries are empty. In the countryside people are eating grass and tree bark, and the old and the young are dying. Your officials ask what to do.',
      choices: [
        { label: 'Appeal for foreign food aid', run: () => {
          c.foodAid = F.aidFood; c.foodAidUntil = this.month + 12;
          c.cult = Math.max(0, c.cult - F.aidCult);
          this.nudgeFree(4);
          if (this.patronNation) this.diplomacy.nudge(this.patronNation.iso, 5);
          this.nudgeFactions({ hard: -0.06, security: -0.05, reform: 0.05 });
          return 'Ships of grain arrive with foreign monitors. People live; the leader who promised plenty has had to beg.';
        } },
        { label: 'Import grain on credit', run: () => {
          this.economy.debt += this.economy.gdp * F.importCost;
          c.foodAid = F.importFood; c.foodAidUntil = this.month + 12;
          return 'Grain is bought abroad at a heavy price. It will take months to reach the villages.';
        } },
        { label: 'Seize grain from the farms to feed the cities, and hide it', run: () => {
          c.food = Math.max(0.05, c.food - 0.03);
          c.terror = Math.min(1, c.terror + 0.1);
          this.unrest = Math.max(0, this.unrest - 10);
          if (rand() < 0.4) { this.nudgeFree(-5); this.economy.addScandal(4); return 'Soldiers take the seed grain. The cities are calm, the villages are dying, and smuggled photographs reach the foreign press.'; }
          return 'Soldiers take the seed grain. The cities are calm; the villages are dying, and the world does not know.';
        } },
      ],
    });
  },

  // ---------- Actions ----------

  /** Start a new five-year plan. */
  setPlan(key) {
    const c = this.ctrl;
    const K = REGIME.econ;
    const plan = PLANS[key];
    if (!c || !plan || key === c.plan || this.capital < K.planCapital) return null;
    this.capital -= K.planCapital;
    // Ripping up a plan early wastes half-built factories.
    const early = this.month - c.planSince < 60;
    if (early) this.economy.growthShocks.push({ size: K.planSwitch, monthsLeft: 12 });
    c.plan = key; c.planSince = this.month;
    this.nudgeFactions(plan.factions);
    this.applyControl();
    markOther(this, { kind: 'bill', icon: plan.icon, title: `New five-year plan: ${plan.label.toLowerCase()}`, imp: 2 });
    const msg = `A new five-year plan: ${plan.label.toLowerCase()}.${early ? ' Ripping up the old plan early wastes half-built projects.' : ''}`;
    this.log(msg, '');
    return msg;
  },

  /** Raid the markets, or let them trade in the open. */
  marketAction(kind) {
    const c = this.ctrl;
    const K = REGIME.econ.markets;
    if (!c) return null;
    const e = this.economy;
    if (kind === 'crackdown') {
      if (this.capital < K.crackCapital) return null;
      this.capital -= K.crackCapital;
      c.black = Math.max(0, c.black - K.crackCut);
      c.terror = Math.min(1, c.terror + 0.05);
      e.groupBoost.low -= 3; e.groupBoost.middle -= 2;
      this.unrest = Math.min(99, this.unrest + 5);
      this.nudgeFactions({ hard: 0.06, security: 0.03, reform: -0.05 });
      this.applyControl();
      return 'Police raid the markets, seize the goods and arrest the traders. Hardliners cheer; people go hungrier.';
    }
    if (kind === 'legalise' && !c.markets) {
      if (this.capital < K.legalCapital) return null;
      this.capital -= K.legalCapital;
      c.markets = true;
      e.growthShocks.push({ size: K.legalGrowth * (1 + c.black * 2), monthsLeft: 36 });
      this.nudgeFactions({ reform: 0.1, tech: 0.05, hard: -0.1 });
      this.applyControl();
      markOther(this, { kind: 'bill', icon: '🛒', title: 'Markets made legal', imp: 2, good: true });
      return 'Private markets and small businesses are legal now. Traders come out of the shadows and pay taxes; hardliners say it is the road to capitalism.';
    }
    if (kind === 'close' && c.markets) {
      if (this.capital < K.crackCapital) return null;
      this.capital -= K.crackCapital;
      c.markets = false;
      this.nudgeFactions({ hard: 0.08, reform: -0.1 });
      this.applyControl();
      return 'Private trade is banned again. Shops empty and the trade goes back underground.';
    }
    return null;
  },

  /** Ask your patron for more aid (once a year). */
  askPatron() {
    const c = this.ctrl;
    const K = REGIME.econ.patron;
    const n = this.patronNation;
    if (!c || !n || this.capital < K.askCapital || this.month - c.askedAt < 12) return null;
    this.capital -= K.askCapital;
    c.askedAt = this.month;
    const chance = clamp(0.35 + n.relation / 150 - c.aid * 0.06, 0.05, 0.9);
    if (rand() < chance) {
      c.aid = Math.min(K.maxAid, c.aid + 1);
      this.diplomacy.nudge(n.iso, -4);
      this.nudgeFactions({ hard: -0.03 });
      this.economy.growthShocks.push({ size: 0.002, monthsLeft: 36 });
      this.applyControl();
      return `${n.name} agrees to more aid (now ${c.aid}% of GDP a year), in return for mining rights and a port lease. Hardliners mutter about sovereignty.`;
    }
    this.diplomacy.nudge(n.iso, -5);
    return `${n.name} says no, and is annoyed to be asked.`;
  },
  /** Big powers that might sponsor you instead. */
  patronCandidates() {
    const K = REGIME.econ.patron;
    return K.candidates.map((iso) => this.diplomacy.nations[iso]).filter((n) => n && n.iso !== this.ctrl?.patron && n.relation >= K.switchRelation);
  },
  switchPatron(iso) {
    const c = this.ctrl;
    const K = REGIME.econ.patron;
    const n = this.patronCandidates().find((x) => x.iso === iso);
    if (!c || !n || this.capital < K.switchCapital) return null;
    this.capital -= K.switchCapital;
    const old = this.patronNation;
    if (old) this.diplomacy.nudge(old.iso, -25);
    c.patron = iso; c.aid = K.newAid; c.aidCut = false;
    this.diplomacy.nudge(iso, 10);
    this.applyControl();
    markOther(this, { kind: 'diplo', icon: '🤝', title: `${n.name} is your new patron`, imp: 2, iso });
    return `${n.name} will back you now, starting with aid of ${K.newAid}% of GDP a year.${old ? ` ${old.name} is furious.` : ''}`;
  },

  /** Smuggle round sanctions: ship-to-ship transfers, front companies and crypto theft. */
  setSmuggling(on) {
    const c = this.ctrl;
    if (!c || c.smuggle === on || (on && this.capital < REGIME.econ.smuggle.capital)) return null;
    if (on) this.capital -= REGIME.econ.smuggle.capital;
    c.smuggle = on;
    this.applyControl();
    return on ? 'Front companies, ship-to-ship transfers at sea and hackers stealing cryptocurrency: money gets round the sanctions.' : 'The smuggling networks are wound down.';
  },
  smugglingExposed() {
    const free = Object.values(this.diplomacy.nations).filter((n) => !n.territory && !NO_ELECTIONS.includes(n.iso) && !n.sanctionsUs && n.relation < 20).sort((a, b) => b.gdp - a.gdp);
    const hit = free.slice(0, 2);
    for (const n of hit) { n.sanctionsUs = true; this.diplomacy.nudge(n.iso, -10); }
    this.nudgeFree(-2);
    const msg = `A UN panel exposed your smuggling networks.${hit.length ? ` ${hit.map((n) => n.name).join(' and ')} now sanction you too.` : ''}`;
    this.log(msg, 'bad');
    this.prompts.push({ type: 'info', title: 'Smuggling exposed', text: msg });
  },

  // ---------- The bomb ----------

  /** Start a secret nuclear programme. */
  startNukes() {
    const c = this.ctrl;
    const K = REGIME.econ.nuke;
    if (!c || c.nuke || this.capital < K.startCapital) return null;
    this.capital -= K.startCapital;
    c.nuke = 1; c.nukeSince = this.month;
    this.nudgeFactions({ army: 0.05, hard: 0.03, tech: -0.02 });
    this.applyControl();
    return `A secret nuclear programme begins in tunnels under the mountains. Your scientists think a device could be ready in about ${Math.round(K.build / 12)} years.`;
  },
  get canTest() { const c = this.ctrl; return !!c && (c.nuke >= 2 || (c.nuke === 1 && this.month - c.nukeSince >= REGIME.econ.nuke.build)); },
  /** A nuclear or missile test: a rally at home, leverage abroad, fury from the world. */
  weaponsTest() {
    const c = this.ctrl;
    const K = REGIME.econ.nuke;
    if (!c || !this.canTest || this.capital < K.testCapital) return null;
    this.capital -= K.testCapital;
    const first = c.nuke === 1;
    c.tests++;
    if (c.nuke < 3) c.nuke = first ? 2 : c.tests >= 3 ? 3 : 2;
    this.military.nuclear = true;
    c.cult = Math.min(100, c.cult + K.cult);
    this.unrest = Math.max(0, this.unrest - K.rally);
    c.leverage = Math.min(100, c.leverage + K.leverage);
    this.nudgeFactions({ army: 0.05, hard: 0.05, reform: -0.03 });
    this.nudgeFree(-K.outrage);
    if (this.patronNation) this.diplomacy.nudge(this.patronNation.iso, -K.patronAnger);
    const broke = this.month < c.freezeUntil;
    if (broke) { this.nudgeFree(-K.outrage); c.freezeUntil = -1; }
    // The closest neighbours and the biggest free economies add sanctions.
    const add = Object.values(this.diplomacy.nations).filter((n) => !n.territory && !NO_ELECTIONS.includes(n.iso) && !n.sanctionsUs).sort((a, b) => b.gdp - a.gdp).slice(0, first ? 4 : 2);
    for (const n of add) n.sanctionsUs = true;
    this.applyControl();
    markOther(this, { kind: 'event', icon: '☢️', title: first ? 'First nuclear test' : 'Nuclear and missile tests', imp: 3 });
    this.fx.push({ type: 'pulse', iso: this.country.stats.iso3, color: '#ffb703' });
    const msg = `${first ? 'Your first nuclear test shook the mountains. You are a nuclear power: nobody will invade you lightly now.' : 'A nuclear test and a missile launch over the sea.'} State TV shows crowds cheering; the world condemns you${add.length ? `, and ${add.map((n) => n.name).join(', ')} add sanctions` : ''}.${broke ? ' You broke your promise to freeze testing, and nobody will trust you again soon.' : ''}`;
    this.log(msg, '');
    return msg;
  },
  /** Trade a freeze in testing for aid and some sanctions relief. Needs leverage. */
  nuclearTalks() {
    const c = this.ctrl;
    const K = REGIME.econ.nuke;
    if (!c || c.nuke < 1 || c.leverage < K.talkLeverage || this.capital < K.talkCapital) return null;
    this.capital -= K.talkCapital;
    const e = this.economy;
    const gift = (c.leverage / 100) * K.aidPerLeverage;
    e.debt = Math.max(0, e.debt - e.gdp * gift);
    c.foodAid = 0.08; c.foodAidUntil = this.month + 12;
    const lifted = Object.values(this.diplomacy.nations).filter((n) => n.sanctionsUs && !n.territory).sort((a, b) => a.relation - b.relation).slice(-K.lift);
    for (const n of lifted) { n.sanctionsUs = false; this.diplomacy.nudge(n.iso, 5); }
    this.nudgeFree(5);
    this.nudgeFactions({ army: -0.05, hard: -0.04, reform: 0.05 });
    c.leverage = 0; c.freezeUntil = this.month + 24;
    this.applyControl();
    markOther(this, { kind: 'diplo', icon: '🕊️', title: 'Nuclear deal: a freeze for aid', imp: 3, good: true });
    const msg = `At the summit you agree to freeze tests for two years. In return: fuel and food worth ${(gift * 100).toFixed(1)}% of GDP${lifted.length ? `, and ${lifted.map((n) => n.name).join(', ')} lift their sanctions` : ''}. The generals are unhappy.`;
    this.log(msg, 'good');
    return msg;
  },
  /** Give up the bomb for good: sanctions end and the world warms, but the generals and hardliners may not forgive you. */
  disarm() {
    const c = this.ctrl;
    const K = REGIME.econ.nuke;
    if (!c || c.nuke < 1 || this.capital < K.disarmCapital) return null;
    this.capital -= K.disarmCapital;
    c.nuke = 0; c.leverage = 0;
    this.military.nuclear = false;
    for (const n of Object.values(this.diplomacy.nations)) if (n.sanctionsUs) { n.sanctionsUs = false; this.diplomacy.nudge(n.iso, 10); }
    this.nudgeFree(15);
    this.economy.growthShocks.push({ size: 0.01, monthsLeft: 36 });
    this.nudgeFactions({ army: -0.25, hard: -0.2, security: -0.05, reform: 0.15, tech: 0.08 });
    this.applyControl();
    markOther(this, { kind: 'diplo', icon: '🕊️', title: 'Gave up nuclear weapons', imp: 3, good: true });
    const msg = 'Inspectors dismantle the warheads and the test site. Sanctions are lifted, money and trade flow in. The generals feel betrayed, and remember what happened to others who gave up their weapons.';
    this.log(msg, 'good');
    return msg;
  },
};

