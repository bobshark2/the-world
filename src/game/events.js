// Random events: decisions that pop up as the years go by.
//
// Each event has a weight (how likely it is right now, often depending on the state of the country)
// and builds a prompt with choices. Choices never say what they will do; the result is told afterwards.
// A choice's `run(g)` applies its effects and returns the outcome text.
import { rand } from './rng.js';
import { PARTIES, PARTY, partyBase } from './policies.js';
import { money, fxRate } from '../format.js';
import { BLOC, the, The } from './worldData.js';
import { describeBenefits } from './diplomacy.js';
import { isOilProducer, SECTORS } from './sectors.js';
import { LABOUR, CRISIS, POP } from './econConfig.js';
const POP_R = () => POP.refugee;
import { change3 } from './commodities.js';


const pickOne = (list) => list[Math.floor(rand() * list.length)];

export const FREQUENCY = {
  calm: { label: 'Calm', blurb: 'A decision every 9 months or so.', months: 9 },
  normal: { label: 'Normal', blurb: 'A decision every 5 months or so.', months: 5 },
  chaotic: { label: 'Chaotic', blurb: 'Something happens every few months.', months: 3 },
};

// ---------- Where natural disasters strike ----------
const HAZARDS = {
  earthquake: ['JPN', 'CHL', 'PER', 'ECU', 'MEX', 'GTM', 'SLV', 'CRI', 'COL', 'IDN', 'PHL', 'TUR', 'IRN', 'NPL', 'PAK', 'AFG', 'ITA', 'GRC', 'NZL', 'CHN', 'TWN', 'USA', 'HTI', 'MMR', 'ALB', 'MAR', 'DZA', 'IND', 'PNG'],
  storm: ['USA', 'MEX', 'CUB', 'DOM', 'HTI', 'JAM', 'BHS', 'HND', 'NIC', 'BLZ', 'PRI', 'PHL', 'JPN', 'CHN', 'TWN', 'VNM', 'KOR', 'BGD', 'IND', 'MMR', 'AUS', 'MDG', 'MOZ', 'FJI', 'VUT', 'OMN', 'LKA'],
  flood: ['BGD', 'IND', 'PAK', 'CHN', 'VNM', 'THA', 'MMR', 'KHM', 'LAO', 'NGA', 'NER', 'SDN', 'SSD', 'DEU', 'GBR', 'FRA', 'ITA', 'BRA', 'IDN', 'MYS', 'PHL', 'KEN', 'SOM', 'ETH', 'COL', 'PER', 'AUS', 'ZAF', 'ROU', 'POL', 'CZE', 'AUT', 'BEL', 'NLD', 'ESP', 'LBY', 'AFG', 'NPL'],
  wildfire: ['AUS', 'USA', 'CAN', 'GRC', 'PRT', 'ESP', 'RUS', 'CHL', 'TUR', 'ITA', 'FRA', 'BRA', 'BOL', 'ARG', 'ISR', 'DZA'],
  drought: ['ETH', 'SOM', 'KEN', 'SDN', 'SSD', 'NER', 'MLI', 'TCD', 'BFA', 'MRT', 'SEN', 'NGA', 'ZAF', 'ZWE', 'ZMB', 'MWI', 'MOZ', 'MDG', 'NAM', 'BWA', 'AGO', 'MAR', 'DZA', 'TUN', 'EGY', 'SYR', 'IRQ', 'IRN', 'AFG', 'PAK', 'IND', 'AUS', 'BRA', 'MEX', 'ESP', 'USA', 'ARG', 'CHL'],
  heatwave: ['IND', 'PAK', 'ESP', 'ITA', 'GRC', 'PRT', 'FRA', 'USA', 'MEX', 'EGY', 'IRQ', 'IRN', 'SAU', 'ARE', 'KWT', 'CHN', 'JPN', 'BGD', 'TUR'],
};
const has = (type, iso3) => HAZARDS[type].includes(iso3);

function stormName(stats) {
  if (['Eastern Asia', 'South-Eastern Asia'].includes(stats.subregion)) return 'typhoon';
  if (['Southern Asia', 'Australia and New Zealand', 'Melanesia', 'Eastern Africa', 'Western Asia'].includes(stats.subregion)) return 'cyclone';
  return 'hurricane';
}

// Oil producers are countries where oil and gas rents are at least 3% of GDP (World Bank).

// ---------- Small helpers that events use ----------
export const helpers = {
  /** One-off government spending, as % of GDP (adds to the debt). */
  spend(g, pct) { g.economy.debt += (pct / 100) * g.economy.gdp; },
  /** Temporary change to yearly growth, in percentage points, for some months. */
  growth(g, pts, months) { g.economy.growthShocks.push({ size: pts / 100, monthsLeft: months }); },
  /** Temporary push to inflation, in points, for some months. */
  prices(g, pts, months) { g.economy.shocks.push({ size: pts, monthsLeft: months }); },
  /** Approval nudges for income groups (fade over a few months). */
  mood(g, by) { for (const [k, v] of Object.entries(by)) g.economy.groupBoost[k] += v; },
  /** Everyone's approval (a negative scandal is a boost). */
  scandal(g, pts) { g.economy.addScandal(pts); },
  /** Change relationships with every legislator whose party is of these types. */
  relate(g, bases, delta) {
    for (const m of g.members) if (bases.includes(partyBase(m.party))) m.relationship = Math.max(-1, Math.min(1, m.relationship + delta));
  },
  confidence(g, d) { if (g.economy.cycle.on) g.economy.cycle.x += d; },
  popularity(g, id, factor) {
    g.basePopularity[id] *= factor;
    const t = Object.values(g.basePopularity).reduce((a, v) => a + v, 0);
    for (const k in g.basePopularity) g.basePopularity[k] /= t;
  },
  /** Push one sector's growth (% a year) for some months. `real` adds to total output too. */
  sector(g, key, pts, months, real = false) { g.economy.sectors.addShock(key, pts, months, real); },
  followUp(g, id, months, data = {}) { g.eventState.followUps.push({ id, at: g.month + months, data }); },
};
const H = helpers;
const oilMove = (g) => (g.world.commodities ? change3(g.world.commodities, 'oil') : 0);
const foodMove = (g) => (g.world.commodities ? change3(g.world.commodities, 'food') : 0);

const biggestOpposition = (g) => PARTIES.filter((p) => p.id !== g.leaderParty).sort((a, b) => g.basePopularity[b.id] - g.basePopularity[a.id])[0];

// ---------- Event definitions ----------
// weight(g) → relative chance right now (0 = can't happen). cooldown: months before it can repeat.
export const EVENTS = {
  // ----- Natural disasters, by real region -----
  disaster: {
    cooldown: 10,
    weight: (g) => Object.keys(HAZARDS).filter((t) => has(t, g.country.stats.iso3)).length * 0.22,
    make(g) {
      const iso = g.country.stats.iso3;
      const type = pickOne(Object.keys(HAZARDS).filter((t) => has(t, iso)));
      const severity = 0.3 + rand() * 1.2; // % of GDP in damage
      const storm = stormName(g.country.stats);
      const what = {
        earthquake: { icon: '🌋', title: 'Earthquake', text: 'A powerful earthquake has struck. Buildings and roads have collapsed and thousands are homeless.' },
        storm: { icon: '🌀', title: `A ${storm} makes landfall`, text: `A major ${storm} has torn through coastal areas, flooding towns and knocking out power.` },
        flood: { icon: '🌊', title: 'Severe flooding', text: 'Days of heavy rain have flooded rivers. Whole neighbourhoods are under water and farmland is ruined.' },
        wildfire: { icon: '🔥', title: 'Wildfires', text: 'Wildfires are burning out of control. Towns have been evacuated and smoke covers the region.' },
        drought: { icon: '🏜️', title: 'Drought', text: 'The rains have failed. Crops are dying, reservoirs are low and food prices are climbing.' },
        heatwave: { icon: '🌡️', title: 'Deadly heatwave', text: 'A record heatwave is straining hospitals and the power grid.' },
      }[type];
      const damage = (severity / 100) * g.economy.gdp;
      H.growth(g, -severity * 1.5, 4);
      if (type === 'drought') H.prices(g, severity, 9);
      const hit = { earthquake: 'construction', storm: 'tourism', flood: 'agriculture', wildfire: 'tourism', drought: 'agriculture', heatwave: 'agriculture' }[type];
      H.sector(g, hit, -severity * (hit === 'agriculture' ? 10 : 6), 9);
      if (type === 'earthquake' || type === 'storm' || type === 'flood') H.sector(g, 'construction', severity * 3, 18); // rebuilding
      const rich = g.gdpPerPerson > 20000;
      return {
        ...what,
        text: `${what.text} Early estimates put the damage at ${money(damage)}.`,
        choices: [
          { label: 'Launch a major rebuilding program', run: () => { H.spend(g, severity * 1.2); H.growth(g, severity * 0.4, 12); H.mood(g, { low: 4, middle: 3, upper: 2, rich: 1 }); return 'Crews are rebuilding at speed. People feel the government has their back, but the bill is large.'; } },
          { label: 'Provide targeted relief', run: () => { H.spend(g, severity * 0.5); H.mood(g, { low: 1, middle: 1, upper: 1, rich: 1 }); return 'Relief is reaching the worst-hit families. Rebuilding will take time.'; } },
          { label: 'Appeal for international aid', run: () => { H.spend(g, severity * 0.2); if (rich) { H.scandal(g, 3); return 'Aid arrives, but critics ask why a country this rich needs help from abroad.'; } H.mood(g, { low: 2, middle: 1 }); return 'Other countries send aid and rescue teams. The response is praised.'; } },
        ],
      };
    },
  },

  flu: {
    cooldown: 12,
    weight: () => 0.4,
    make(g) {
      return {
        icon: '🤧', title: 'A harsh flu season',
        text: 'This winter\'s flu is hitting harder than usual. Doctors\' offices are packed and hospital beds are filling up.',
        choices: [
          { label: 'Run a free vaccination campaign', run: () => { H.spend(g, 0.05); H.mood(g, { low: 1, middle: 1, upper: 1, rich: 0 }); return 'Clinics vaccinate millions. The season eases off.'; } },
          { label: 'Give hospitals emergency funding', run: () => { H.spend(g, 0.08); return 'Hospitals add beds and staff and get through the peak.'; } },
          { label: 'Advise people to take care', run: () => { if (rand() < 0.4) { H.followUp(g, 'hospitalsStrained', 1); return 'Officials urge hand-washing and staying home when sick.'; } return 'Officials urge hand-washing and staying home when sick. The season passes.'; } },
        ],
      };
    },
  },
  hospitalsStrained: {
    followUpOnly: true,
    make(g) {
      return {
        icon: '🏥', title: 'Hospitals overwhelmed',
        text: 'The flu has kept spreading. Emergency rooms are turning people away and the opposition says you did nothing.',
        choices: [
          { label: 'Send emergency funds now', run: () => { H.spend(g, 0.12); H.scandal(g, 1); return 'Money reaches hospitals, late but in time for the worst of it.'; } },
          { label: 'Hold steady', run: () => { H.scandal(g, 4); return 'The crisis passes, but the images of crowded corridors stick.'; } },
        ],
      };
    },
  },

  // ----- The economy -----
  // Oil moves come from world prices (commodities.js): these events are the choices a big move brings.
  // The price effects themselves already flow through the economy; fuel subsidies and renewables shield drivers.
  oilSpike: {
    cooldown: 18,
    weight: (g) => (oilMove(g) > 0.2 ? 5 : 0),
    make(g) {
      const c = g.world.commodities;
      const rise = Math.round((Math.exp(oilMove(g)) - 1) * 100);
      const fx = g.economy.commodityFx || { revenuePct: 0, oilShield: 1 };
      if (isOilProducer(g.country.stats)) {
        const w = Math.max(0.2, fx.revenuePct); // the extra royalties, % of GDP a year
        H.sector(g, 'energy', 6, 12);
        return {
          icon: '🛢️', title: 'Oil prices soar',
          text: `Oil has jumped ${rise}% in three months, to ${Math.round(c.oil)} on the index. As a producer, your country is earning far more than expected: about ${w.toFixed(1)}% of GDP a year in extra royalties while it lasts.`,
          choices: [
            { label: 'Save the windfall', run: () => { g.economy.fundRule.save = true; return 'From now on, commodity windfalls go into the national fund (you can change this in the Budget tab). It earns a return and keeps the money from overheating the economy.'; } },
            { label: 'Spend it on public services', run: () => { H.spend(g, w / 2); H.mood(g, { low: 3, middle: 3, upper: 2, rich: 1 }); return 'Schools and hospitals get a cash injection. Voters like it, while the money lasts.'; } },
            { label: 'Cut taxes for a year', run: () => { H.spend(g, w / 2); H.mood(g, { low: 1, middle: 3, upper: 3, rich: 3 }); H.confidence(g, 0.1); return 'A one-year tax cut puts money in people\'s pockets.'; } },
          ],
        };
      }
      // How much reaches the pumps depends on fuel subsidies and years of renewables.
      const sh = fx.oilShield ?? 1;
      H.mood(g, { low: -3 * sh, middle: -1.5 * sh });
      H.sector(g, 'tourism', -2 * sh, 9);
      const shielded = sh < 0.7 ? (g.policy.fuelSubsidies ?? 0) > 0 ? ' Fuel subsidies are holding pump prices down, but they cost far more now.' : ' Years of renewable power have softened the blow.' : '';
      return {
        icon: '⛽', title: 'Oil prices soar',
        text: `Oil has jumped ${rise}% in three months. Fuel and heating costs are rising and people are angry at the pump.${shielded}`,
        choices: [
          { label: 'Temporarily cut fuel taxes', run: () => { H.spend(g, 0.3); H.prices(g, -1.2 * sh, 9); return 'Fuel taxes are cut for now. Prices at the pump ease a little.'; } },
          { label: 'Give energy payments to low-income households', run: () => { H.spend(g, 0.25); H.mood(g, { low: 4 }); return 'Low-income households receive help with their bills.'; } },
          { label: 'Let prices adjust', run: () => 'You say the market will settle. Drivers grumble.' },
        ],
      };
    },
  },
  oilCrash: {
    cooldown: 18,
    weight: (g) => (oilMove(g) < -0.2 ? 5 : 0),
    make(g) {
      const fall = Math.round((1 - Math.exp(oilMove(g))) * 100);
      if (isOilProducer(g.country.stats)) {
        const lost = Math.max(0.2, -(g.economy.commodityFx?.revenuePct ?? 0));
        H.sector(g, 'energy', -6, 12);
        return {
          icon: '🛢️', title: 'Oil prices collapse',
          text: `Oil has fallen ${fall}% in three months. Royalties are down about ${lost.toFixed(1)}% of GDP a year and energy companies are cutting jobs.`,
          choices: [
            { label: 'Borrow to keep spending steady', run: () => 'Spending carries on as planned, financed by borrowing.' },
            { label: 'Cut spending to match', run: () => { H.spend(g, -lost / 2); H.mood(g, { low: -3, middle: -2 }); H.growth(g, -0.5, 12); return 'Programs are trimmed to balance the books. It hurts.'; } },
          ],
        };
      }
      H.confidence(g, 0.08);
      return {
        icon: '⛽', title: 'Oil prices tumble',
        text: `Oil has fallen ${fall}% in three months. Fuel is cheaper and businesses are relieved.`,
        choices: [
          { label: 'Let consumers enjoy the savings', run: () => { H.mood(g, { low: 1, middle: 1 }); return 'Cheaper fuel gives households some breathing room.'; } },
          { label: 'Raise fuel taxes while prices are low', run: () => { H.spend(g, -0.3); H.mood(g, { middle: -1 }); return 'Fuel taxes rise quietly. Pump prices are still lower than last year.'; } },
        ],
      };
    },
  },
  foodPrices: {
    cooldown: 18,
    // Food price jumps hurt most where food is a big share of what families spend.
    weight: (g) => (foodMove(g) > 0.15 ? (g.gdpPerPerson < 15000 ? 5 : 1.5) : 0),
    make(g) {
      const rise = Math.round((Math.exp(foodMove(g)) - 1) * 100);
      const poor = g.gdpPerPerson < 15000;
      H.mood(g, { low: poor ? -4 : -1.5, middle: poor ? -2 : -0.5 });
      return {
        icon: '🌾', title: poor ? 'Bread protests' : 'Food prices jump',
        text: `World food prices are up ${rise}% in three months after poor harvests abroad.${poor ? ' Crowds are protesting the price of bread and cooking oil.' : ' Shoppers are noticing.'}`,
        choices: [
          { label: 'Subsidise staple foods', run: () => { H.spend(g, poor ? 0.5 : 0.15); H.prices(g, -0.8, 9); H.mood(g, { low: 3 }); return 'Bread and rice prices are held down, at a cost to the budget.'; } },
          { label: 'Ban food exports', run: () => { H.prices(g, -0.5, 6); H.sector(g, 'agriculture', -4, 12); H.relate(g, ['liberty'], -0.08); return 'More food stays at home. Farmers lose their best customers, and trade partners are annoyed.'; } },
          { label: 'Let prices adjust', run: () => { H.mood(g, { low: -2 }); return 'Prices stay high. Families cut back.'; } },
        ],
      };
    },
  },
  globalSlowdown: {
    cooldown: 36,
    weight: () => 0.3,
    make(g) {
      H.confidence(g, -0.4);
      H.growth(g, -0.8, 12);
      g.world.slowdown = 1; // central banks abroad cut rates
      g.world.cycleShock = (g.world.cycleShock || 0) - 0.02; // and other economies really do slow (worldEcon.js)
      H.sector(g, 'manufacturing', -3, 12);
      H.sector(g, 'tourism', -3, 12);
      return {
        icon: '🌍', title: 'Global slowdown',
        text: 'The world economy is slowing. Exports are falling and businesses are putting investment on hold.',
        choices: [
          { label: 'Announce a stimulus package', run: () => { H.spend(g, 1); H.growth(g, 0.8, 12); H.confidence(g, 0.15); return 'A stimulus package funds projects and tax rebates.'; } },
          { label: 'Reassure markets in a speech', run: () => { H.confidence(g, 0.05); return 'You tell the country the fundamentals are strong.'; } },
          { label: 'Hold steady', run: () => 'You decide to ride it out.' },
        ],
      };
    },
  },
  techBoom: {
    cooldown: 48,
    weight: (g) => (g.gdpPerPerson > 15000 ? 0.25 : 0.08),
    make(g) {
      H.confidence(g, 0.25);
      g.economy.stockShock *= 1.15;
      H.sector(g, 'tech', 6, 18);
      return {
        icon: '🚀', title: 'Tech boom',
        text: 'Your tech sector is booming. Start-ups are raising record sums and share prices are soaring.',
        choices: [
          { label: 'Let it run', run: () => { g.economy.cycle.credit += 0.2; return 'Money keeps pouring in.'; } },
          { label: 'Warn about speculation', run: () => { H.confidence(g, -0.05); return 'You warn that prices can fall as well as rise.'; } },
          { label: 'Tax the windfall gains', run: () => { H.spend(g, -0.2); H.mood(g, { rich: -4, upper: -1, low: 1 }); return 'A one-off tax on soaring tech profits brings in money.'; } },
        ],
      };
    },
  },
  companyThreat: {
    cooldown: 18,
    weight: (g) => 0.15 + (g.policy.corporate > g.start.corporate + 1 ? 0.6 : 0),
    make(g) {
      const name = pickOne(['a major carmaker', 'one of the largest banks', 'a big pharmaceutical company', 'a leading tech company', 'a global retailer', 'a major steelmaker']);
      return {
        icon: '🏢', title: 'A big company threatens to leave',
        text: `The head of ${name} says taxes here are too high and threatens to move thousands of jobs abroad.`,
        choices: [
          { label: 'Offer them a tax deal', run: () => { H.spend(g, 0.1); H.relate(g, ['workers', 'green'], -0.05); return 'A deal is struck. The jobs stay; critics call it a giveaway.'; } },
          { label: 'Call their bluff', run: () => { if (rand() < 0.5) { H.growth(g, -0.5, 12); H.mood(g, { middle: -2, low: -1 }); return 'They were serious: the company is moving jobs abroad.'; } return 'They back down. The jobs stay.'; } },
          { label: 'Criticize them publicly', run: () => { H.mood(g, { low: 2, rich: -3 }); if (rand() < 0.6) { H.growth(g, -0.5, 12); return 'Your attack plays well with some voters, but the company leaves anyway.'; } return 'Your attack plays well with some voters, and the company quietly stays.'; } },
        ],
      };
    },
  },
  discovery: {
    cooldown: 120,
    weight: () => 0.06,
    make(g) {
      const what = pickOne(['a large natural gas field', 'rich deposits of lithium', 'a major copper deposit', 'rare earth minerals']);
      return {
        icon: '⛏️', title: 'A major discovery',
        text: `Geologists have found ${what}. Companies are already asking for licences.`,
        choices: [
          { label: 'Create a national wealth fund', run: () => { H.sector(g, 'energy', 6, 60, true); H.mood(g, { low: 1, middle: 1 }); return 'Development begins slowly, with profits going into a national fund.'; } },
          { label: 'Let private companies develop it fast', run: () => { H.sector(g, 'energy', 15, 36, true); H.mood(g, { rich: 3, upper: 1 }); H.relate(g, ['green'], -0.2); return 'Mining companies move in quickly.'; } },
          { label: 'Protect the land and leave it', run: () => { H.relate(g, ['green'], 0.25); H.mood(g, { rich: -2 }); return 'The area is protected. Environmental groups cheer.'; } },
        ],
      };
    },
  },

  // ----- Industries -----
  farmProtest: {
    cooldown: 18,
    weight: (g) => {
      const sec = g.economy.sectors;
      if (sec.share.agriculture < 1.5) return 0;
      return (sec.mood.agriculture < -0.2 ? 0.6 : 0) + (g.policy.farmSubsidy < g.start.farmSubsidy ? 0.5 : 0) + 0.04;
    },
    make(g) {
      const cut = g.policy.farmSubsidy < g.start.farmSubsidy;
      return {
        icon: '🚜', title: 'Farmers protest',
        text: `Farmers have driven their tractors into the capital and are blocking main roads. ${cut ? 'They are furious about cuts to farm subsidies.' : 'They say they can no longer make a living.'}`,
        choices: [
          ...(cut ? [{ label: 'Restore the farm subsidies', run: () => { g.setLaw('farmSubsidy', g.start.farmSubsidy); g.capital = Math.max(0, g.capital - 5); return 'Farm subsidies are back. The tractors go home.'; } }] : []),
          { label: 'Offer a one-off aid package', run: () => { H.spend(g, 0.08); H.sector(g, 'agriculture', 3, 12, true); g.economy.sectors.mood.agriculture += 0.3; return 'Emergency aid goes to struggling farms. The blockades lift.'; } },
          { label: 'Wait them out', run: () => { H.growth(g, -0.4, 1); g.economy.sectors.mood.agriculture -= 0.2; H.relate(g, ['national'], -0.1); if (rand() < 0.5) { H.scandal(g, 2); return 'The blockades drag on for weeks. Supermarket shelves run thin.'; } return 'After a few days, the farmers go home, still angry.'; } },
        ],
      };
    },
  },
  factoryClosure: {
    cooldown: 18,
    weight: (g) => {
      const sec = g.economy.sectors;
      return sec.share.manufacturing < 4 ? 0 : 0.08 + (sec.mood.manufacturing < -0.2 ? 0.5 : 0) + (g.economy.cycle.x < -0.4 ? 0.3 : 0);
    },
    make(g) {
      const what = pickOne(['a big carmaker', 'a steelmaker', 'a chemicals company', 'an appliance maker', 'a textile company']);
      const jobs = Math.round(g.economy.employed * g.economy.sectors.jobs.manufacturing / 100 * 0.01 / 1000) * 1000;
      return {
        icon: '🏭', title: 'Factories closing',
        text: `${what[0].toUpperCase()}${what.slice(1)} is closing several factories, putting about ${jobs.toLocaleString('en-US')} jobs at risk. The towns around them depend on the work.`,
        choices: [
          { label: 'Offer a rescue package', run: () => { H.spend(g, 0.15); if (rand() < 0.6) { g.economy.sectors.mood.manufacturing += 0.2; H.mood(g, { low: 2, middle: 1 }); H.relate(g, ['workers', 'national'], 0.05); return 'The money keeps the factories open, for now.'; } g.economy.sectors.displaced += 0.1; return 'The company takes the money, and closes two of the factories anyway.'; } },
          { label: 'Fund retraining for the workers', run: () => { H.spend(g, 0.05); g.economy.sectors.displaced += 0.05; return 'The factories close, but workers get help training for new jobs.'; } },
          { label: 'Let the market decide', run: () => { g.economy.sectors.displaced += 0.15; H.mood(g, { low: -3, middle: -1 }); H.relate(g, ['workers'], -0.1); return 'The factories close. The towns around them are hit hard.'; } },
        ],
      };
    },
  },
  newPlant: {
    cooldown: 24,
    weight: (g) => 0.1 + 0.12 * (g.policy.industrialPolicy ?? 0) + (g.economy.cycle.x > 0.3 ? 0.1 : 0),
    make(g) {
      const kind = pickOne([
        { who: 'A foreign carmaker', what: 'a large car factory', key: 'manufacturing' },
        { who: 'A chipmaker', what: 'a microchip plant', key: 'manufacturing' },
        { who: 'A battery company', what: 'a battery factory', key: 'manufacturing' },
        { who: 'A global tech company', what: 'its regional headquarters and a data centre', key: 'tech' },
      ]);
      return {
        icon: '🏗️', title: 'A company wants to invest',
        text: `${kind.who} is choosing where to build ${kind.what}. Your country is on the shortlist, but they are asking what you can offer.`,
        choices: [
          { label: 'Offer generous incentives', run: () => { H.spend(g, 0.15); H.sector(g, kind.key, 4, 24, true); H.mood(g, { middle: 2, low: 1 }); return `They chose your country. Construction of ${kind.what} begins.`; } },
          { label: 'Offer a modest package', run: () => { if (rand() < 0.5) { H.spend(g, 0.05); H.sector(g, kind.key, 3, 24, true); return 'They chose your country, at a bargain price.'; } return 'They went with a country that offered more.'; } },
          { label: 'Offer nothing special', run: () => { if (rand() < 0.2) { H.sector(g, kind.key, 3, 24, true); return 'They came anyway: they liked the workers and the location.'; } return 'They built it somewhere else.'; } },
        ],
      };
    },
  },
  bankLobby: {
    cooldown: 24,
    weight: (g) => (g.policy.bankRules > g.start.bankRules ? 0.6 : 0),
    make(g) {
      return {
        icon: '🏦', title: 'Banks push back',
        text: 'The biggest banks say your stricter rules are choking lending, and warn they may move staff abroad.',
        choices: [
          { label: 'Stand firm', run: () => { g.economy.sectors.mood.finance -= 0.2; H.relate(g, ['workers', 'green'], 0.05); if (rand() < 0.4) { H.sector(g, 'finance', -3, 12, true); return 'Some banks follow through and move jobs abroad.'; } return 'The banks grumble but stay.'; } },
          { label: 'Go back to standard rules', run: () => { g.setLaw('bankRules', 1); H.relate(g, ['workers', 'green'], -0.1); return 'Bank rules are relaxed. The banks are pleased.'; } },
          { label: 'Meet with the bank chiefs', run: () => { g.capital = Math.max(0, g.capital - 8); g.economy.sectors.mood.finance += 0.2; return 'Long meetings smooth things over, for now.'; } },
        ],
      };
    },
  },
  bankFailure: {
    cooldown: 36,
    weight: (g) => (g.economy.mp.bankRules <= 0 && g.economy.cycle.credit > 0.2 ? 0.4 : g.economy.cycle.credit > 0.5 ? 0.1 : 0),
    make(g) {
      return {
        icon: '🏦', title: 'A bank collapses',
        text: 'A mid-sized bank has collapsed after risky loans went bad. Its customers are worried about their savings, and people are asking if other banks are safe.',
        choices: [
          { label: 'Guarantee all deposits', run: () => { H.spend(g, 0.3); return 'Savers are protected. Calm returns.'; } },
          { label: 'Arrange a takeover by a bigger bank', run: () => { g.capital = Math.max(0, g.capital - 8); if (rand() < 0.7) return 'A bigger bank takes it over. Savers are safe.'; H.sector(g, 'finance', -4, 9, true); H.confidence(g, -0.15); return 'No buyer can be found in time. Panic spreads to other banks.'; } },
          { label: 'Let it fail', run: () => { H.sector(g, 'finance', -5, 9, true); H.confidence(g, -0.2); H.mood(g, { middle: -3, upper: -3 }); return 'The bank fails and savers lose money. Other banks pull back on lending.'; } },
        ],
      };
    },
  },
  energyProtest: {
    cooldown: 24,
    weight: (g) => {
      const sec = g.economy.sectors;
      if (sec.share.energy < 4) return 0;
      return (g.policy.drilling < g.start.drilling ? 0.6 : 0) + (g.policy.carbonTax > g.start.carbonTax ? 0.3 : 0);
    },
    make(g) {
      const banned = g.policy.drilling < g.start.drilling;
      return {
        icon: '⛏️', title: 'Energy workers protest',
        text: `Oil, gas and mine workers are marching against ${banned ? 'the ban on new projects' : 'the higher carbon tax'}. They say their jobs and towns are being sacrificed.`,
        choices: [
          { label: 'Fund new jobs in their regions', run: () => { H.spend(g, 0.2); g.economy.sectors.displaced *= 0.8; H.relate(g, ['green', 'workers'], 0.05); return 'A fund for new industries in energy regions is announced.'; } },
          ...(banned ? [{ label: 'Allow new projects again', run: () => { g.setLaw('drilling', g.start.drilling); H.relate(g, ['green'], -0.25); return 'New projects can go ahead. Environmental groups are outraged.'; } }] : []),
          { label: 'Hold firm', run: () => { H.relate(g, ['national', 'liberty'], -0.05); H.relate(g, ['green'], 0.05); g.economy.sectors.mood.energy -= 0.2; return 'You say the change is needed for the future.'; } },
        ],
      };
    },
  },

  // ----- Society -----
  strike: {
    cooldown: 18,
    weight: (g) => {
      const e = g.economy;
      const real = e.society.takeHome('low', e) / e.society.takeHome0.low;
      const unions = 1 + 0.3 * ((g.policy.unionRights ?? 2) - (g.start.unionRights ?? 2)); // stronger unions strike more
      return Math.max(0.05, (0.15 + (real < 1 ? 0.8 : 0) + (e.inflation > e.start.inflation + 2 ? 0.4 : 0)) * unions);
    },
    make(g) { return strikeEvent(g, false); },
  },
  strike2: { followUpOnly: true, make(g) { return strikeEvent(g, true); } },
  // Workers in one struggling, gloomy industry walk out. Stronger unions make it likelier.
  sectorStrike: {
    cooldown: 15,
    weight: (g) => {
      const s = unhappySector(g);
      if (!s) return 0;
      const unions = 1 + 0.35 * ((g.policy.unionRights ?? 2) - (g.start.unionRights ?? 2));
      return Math.max(0, (0.3 + 1.2 * (LABOUR.strikeMood - g.economy.sectors.mood[s.key])) * unions);
    },
    make(g) {
      const s = unhappySector(g);
      const name = s.label.toLowerCase();
      return {
        icon: '✊', title: `${s.label} workers strike`,
        text: `With ${name} struggling, its workers walk out, demanding pay that keeps up with prices and promises about jobs.`,
        choices: [
          { label: 'Fund a pay deal', run: () => { H.spend(g, 0.06); H.prices(g, 0.3, 12); g.economy.sectors.mood[s.key] += 0.25; H.mood(g, { low: 2, middle: 1 }); H.relate(g, ['workers'], 0.08); return `Public money tops up pay in ${name}. The strike ends.`; } },
          { label: 'Send in mediators', run: () => { g.capital = Math.max(0, g.capital - 8); if (rand() < 0.6) { g.economy.sectors.mood[s.key] += 0.1; return 'Mediators broker a modest deal.'; } H.sector(g, s.key, -3, 4); return 'Talks stall, and the strike drags on for weeks.'; } },
          { label: 'Refuse to intervene', run: () => { H.sector(g, s.key, -5, 6); g.economy.sectors.mood[s.key] -= 0.1; H.mood(g, { low: -2 }); H.relate(g, ['liberty'], 0.05); H.relate(g, ['workers'], -0.1); return `The walkout costs ${name} weeks of output before it fizzles out.`; } },
        ],
      };
    },
  },

  lawProtest: {
    cooldown: 8,
    weight: (g) => (g.recentLaw && g.month - g.recentLaw.month <= 3 ? 0.9 : 0),
    make(g) {
      const law = g.recentLaw;
      g.recentLaw = null;
      return {
        icon: '📣', title: 'Protests over a new law',
        text: `Thousands have marched against the change to ${law.label.toLowerCase()} (${law.fromText} → ${law.toText}).`,
        choices: [
          { label: 'Stand firm', run: () => { H.scandal(g, 1); return 'You defend the change. The marches fade after a few weekends.'; } },
          { label: 'Promise to review the law', run: () => { H.scandal(g, -1); g.capital = Math.max(0, g.capital - 5); return 'You promise a review. Protesters go home; supporters of the law are uneasy.'; } },
          { label: 'Reverse the change', run: () => { g.revertLaw(law); g.capital = Math.max(0, g.capital - 10); H.scandal(g, 1); return `You reversed the change to ${law.label.toLowerCase()}. Critics call it a U-turn.`; } },
        ],
      };
    },
  },
  housingProtest: {
    cooldown: 18,
    weight: (g) => {
      const s = g.economy.society;
      return (s.rent > s.rent0 * 1.15 ? 0.6 : 0) + (s.priceToIncome > s.priceToIncome0 * 1.15 ? 0.6 : 0);
    },
    make(g) {
      return {
        icon: '🏠', title: 'Housing protests',
        text: 'Young people and renters are marching over the cost of housing. "We can\'t afford to live here," the banners say.',
        choices: [
          { label: 'Announce a public housing program', run: () => { H.spend(g, 0.4); g.economy.society.homes *= 1.005; H.mood(g, { low: 3, middle: 2 }); return 'A big public housing program is announced.'; } },
          { label: 'Promise to act on rents', run: () => { H.mood(g, { low: 2 }); H.followUp(g, 'housingPromise', 12, { rentControl: g.policy.rentControl, zoning: g.policy.zoning }); return 'You promise action on rents within a year.'; } },
          { label: 'Blame local councils', run: () => { if (rand() < 0.5) return 'The protesters turn their anger on local councils.'; H.scandal(g, 3); return 'Nobody believes it\'s someone else\'s fault.'; } },
        ],
      };
    },
  },
  housingPromise: {
    followUpOnly: true,
    make(g, data) {
      const kept = g.policy.rentControl > data.rentControl || g.policy.zoning > data.zoning;
      if (kept) { H.mood(g, { low: 2, middle: 1 }); return null; }
      return {
        icon: '🏠', title: 'A broken housing promise',
        text: 'A year ago you promised action on rents. Nothing has changed, and renters\' groups say you lied.',
        choices: [
          { label: 'Apologize', run: () => { H.scandal(g, 2); return 'You admit you haven\'t delivered yet.'; } },
          { label: 'Insist progress is being made', run: () => { H.scandal(g, 3); H.mood(g, { low: -2 }); return 'Renters are not convinced.'; } },
        ],
      };
    },
  },
  crime: {
    cooldown: 18,
    weight: (g) => 0.15 + (g.economy.unemployment > g.economy.start.unemployment + 1.5 ? 0.5 : 0) + Math.max(0, (g.economy.crime - 100) / 40),
    make(g) {
      return {
        icon: '🚨', title: 'Crime wave',
        text: 'A string of violent robberies has dominated the news. People say they no longer feel safe.',
        choices: [
          { label: 'Fund more police', run: () => { H.spend(g, 0.1); H.relate(g, ['national', 'liberty'], 0.1); H.mood(g, { upper: 2, rich: 2, middle: 1 }); return 'More officers are hired and put on the streets.'; } },
          { label: 'Fund youth and job programs', run: () => { H.spend(g, 0.1); H.relate(g, ['workers', 'green'], 0.1); H.mood(g, { low: 2 }); return 'New programs aim at the causes of crime.'; } },
          { label: 'Promise to get tough', run: () => { H.mood(g, { upper: 1, rich: 1, low: -1 }); return 'You promise tougher sentences. Not everyone is reassured.'; } },
        ],
      };
    },
  },

  policeScandal: {
    cooldown: 24,
    // Heavily armed police and profiling make a shooting or an abuse scandal likelier.
    weight: (g) => 0.03 + 0.06 * Math.max(0, (g.policy.policeArms ?? 2) - 1) + 0.07 * Math.max(0, (g.policy.profiling ?? 1) - 1),
    make(g) {
      const shooting = (g.policy.policeArms ?? 2) >= (g.policy.profiling ?? 1) + 1 || rand() < 0.5;
      return {
        icon: '🚔', title: shooting ? 'Police shooting' : 'Profiling scandal',
        text: shooting
          ? 'Police shot dead an unarmed man during a routine stop. Video of it is everywhere and protests are spreading.'
          : 'Leaked records show police stopping and searching people from one community at many times the rate of everyone else.',
        choices: [
          { label: 'Back the police', run: () => { H.relate(g, ['national'], 0.1); H.relate(g, ['workers', 'green'], -0.1); H.mood(g, { low: -3, rich: 1 }); return 'You stand by the officers. Protests grow angrier.'; } },
          { label: 'Order an independent inquiry', run: () => { H.spend(g, 0.01); H.relate(g, ['workers', 'green', 'centre'], 0.05); H.relate(g, ['national'], -0.05); return 'An inquiry will report within a year. Tempers cool a little.'; } },
          { label: 'Promise sweeping police reform', run: () => { H.relate(g, ['workers', 'green'], 0.12); H.relate(g, ['national', 'liberty'], -0.1); H.mood(g, { low: 2, upper: -1 }); return 'Reformers cheer; police unions are furious.'; } },
        ],
      };
    },
  },
  imfOffer: {
    cooldown: 60,
    // Runaway prices or junk credit (outside the euro): the IMF offers a programme before markets panic.
    weight: (g) => {
      const e = g.economy, c = CRISIS.imf;
      // Not in default: then it's too late for a programme.
      if (e.currency.regime === 'union' || e.defaulted || (g.imfUntil >= 0 && g.month < g.imfUntil + 24) || g.regime?.imf === false) return 0;
      if (e.inflation < c.offerInflation && e.rating < c.offerRating) return 0;
      return Math.min(3, 1 + 0.03 * Math.max(0, e.inflation - c.offerInflation));
    },
    make(g) {
      const e = g.economy, c = CRISIS.imf;
      return {
        icon: '🏦', title: 'The IMF offers a programme',
        text: `With inflation at ${Math.round(e.inflation)}% and your debt rated ${g.rating}, the IMF offers a loan and its public backing: lenders and savers would trust your bank and currency more. In return it wants spending cut by ${Math.round(c.earlyCut * 100)}% and inspectors in the finance ministry for three years.`,
        choices: [
          { label: 'Accept the programme', run: () => { const pct = g.imfProgramme('early'); return `You sign. Budgets are cut by ${pct}%; expectations of inflation fall and lenders ease off. Nationalists call it a surrender.`; } },
          { label: 'Turn it down', run: () => { H.relate(g, ['national'], 0.05); return 'You go it alone. Nationalists cheer; lenders and savers are not reassured.'; } },
        ],
      };
    },
  },
  libertyProtests: {
    cooldown: 30,
    // A crackdown (arms, cameras, profiling, mandatory sentences well above 2026) brings people onto the streets.
    weight: (g) => {
      const p = g.policy, st = g.economy.start.policy;
      const x = ['policeArms', 'surveillance', 'profiling', 'mandatoryMinimums'].reduce((a, k) => a + Math.max(0, (p[k] ?? 0) - (st[k] ?? 0)), 0);
      return x >= 3 ? 0.06 * (x - 2) : 0;
    },
    make(g) {
      const e = g.economy;
      return {
        icon: '✊', title: 'Civil liberties protests',
        text: 'Tens of thousands march against stop-and-search, cameras on every corner and life sentences for minor crimes. Students and minority communities lead the marches, and foreign papers run pictures of riot police.',
        choices: [
          { label: 'Ban the marches', run: () => { H.scandal(g, 3); H.mood(g, { low: -4, middle: -2 }); H.relate(g, ['workers', 'green', 'centre'], -0.1); H.relate(g, ['national'], 0.05); H.sector(g, 'tourism', -3, 6); return 'Riot police clear the squares. The marches stop; the anger does not, and tourists stay away.'; } },
          { label: 'Meet the organisers', run: () => { g.capital = Math.max(0, g.capital - 10); H.mood(g, { low: 2 }); H.relate(g, ['national'], -0.05); return 'You listen, and promise nothing. The marches shrink.'; } },
          { label: 'Ease the crackdown', run: () => {
            const ch = {};
            for (const k of ['profiling', 'policeArms']) if ((g.policy[k] ?? 0) > (e.start.policy[k] ?? 0)) ch[k] = g.policy[k] - 1;
            if (Object.keys(ch).length) { e.setPolicy(ch); if (g.lawSnapshot) Object.assign(g.lawSnapshot, ch); }
            H.mood(g, { low: 4, middle: 2 }); H.relate(g, ['workers', 'green'], 0.08); H.relate(g, ['national'], -0.1);
            return 'You scale back profiling and police weapons a step. Protesters claim victory; police unions are furious.';
          } },
        ],
      };
    },
  },
  nuclearIncident: {
    cooldown: 120,
    weight: (g) => [0, 0.01, 0.025][g.policy.nuclear ?? 1] ?? 0,
    make(g) {
      return {
        icon: '☢️', title: 'Nuclear plant incident',
        text: 'A cooling failure at a nuclear power station released a small amount of radiation. Nobody was hurt, but people nearby are frightened.',
        choices: [
          { label: 'Shut the plant for checks', run: () => { H.sector(g, 'energy', -6, 12, true); H.prices(g, 0.3, 6); H.relate(g, ['green'], 0.1); return 'The plant goes offline. Power bills rise for a while.'; } },
          { label: 'Reassure the public', run: () => { H.scandal(g, 2); H.relate(g, ['green'], -0.15); return 'Experts back you, but many people do not believe it.'; } },
        ],
      };
    },
  },

  // ----- Politics -----
  ministerScandal: {
    cooldown: 12,
    weight: (g) => 0.3 + (g.month - (g.lastBribe ?? -99) < 12 ? 0.4 : 0),
    make(g) {
      const name = g.nameGen();
      const what = pickOne(['used government cars for family holidays', 'handed contracts to a friend\'s company', 'lied about their expenses', 'was caught on tape mocking voters']);
      return {
        icon: '📰', title: 'A minister in trouble',
        text: `Your minister ${name} ${what}. The opposition wants them gone.`,
        choices: [
          { label: 'Sack the minister', run: () => { H.scandal(g, 1); g.capital = Math.max(0, g.capital - 5); return `${name} is out. The story dies down.`; } },
          { label: 'Stand by them', run: () => { if (rand() < 0.5) return 'You defend them, and the story fades.'; H.followUp(g, 'scandalWorse', 2, { name }); return 'You defend them.'; } },
          { label: 'Order an independent inquiry', run: () => { H.scandal(g, 2); return 'An inquiry will report next year. The story drags on, but you look careful.'; } },
        ],
      };
    },
  },
  scandalWorse: {
    followUpOnly: true,
    make(g, data) {
      H.scandal(g, 5);
      return {
        icon: '📰', title: 'More revelations',
        text: `New documents show ${data.name} did far worse. You defended them, and now it's your judgement in question.`,
        choices: [
          { label: 'Sack them now', run: () => { H.scandal(g, -1); return `${data.name} is gone, but the damage is done.`; } },
          { label: 'Keep defending them', run: () => { H.scandal(g, 4); return 'The story keeps running.'; } },
        ],
      };
    },
  },
  defection: {
    cooldown: 12,
    weight: (g) => (g.approval < 45 ? 0.5 : 0.05),
    make(g) {
      const target = biggestOpposition(g);
      const movers = g.members.filter((m) => m.party === g.leaderParty).sort((a, b) => a.relationship - b.relationship).slice(0, 2 + Math.floor(rand() * 2));
      if (!movers.length || !target) return null;
      const names = movers.map((m) => m.name).join(', ');
      const leave = () => { for (const m of movers) { m.party = target.id; m.relationship = -0.3; } };
      return {
        icon: '🚪', title: 'Defections',
        text: `${movers.length} members of your party (${names}) are threatening to cross the floor to ${the(target, 'name')}.`,
        choices: [
          { label: 'Let them go', run: () => { leave(); return `${names} joined ${the(target, 'name')}.`; } },
          { label: 'Try to win them back', run: () => { g.capital = Math.max(0, g.capital - 15); if (rand() < 0.6) { for (const m of movers) m.relationship = 0.2; return 'After long meetings, they agree to stay.'; } leave(); return `They left anyway, for ${the(target, 'name')}.`; } },
        ],
      };
    },
  },
  newLeader: {
    cooldown: 24,
    weight: () => 0.25,
    make(g) {
      const party = pickOne(PARTIES.filter((p) => p.id !== g.leaderParty));
      const leader = g.nameGen();
      H.popularity(g, party.id, 1.15);
      return {
        icon: '🎙️', title: 'A rival party has a new leader',
        text: `${The(party, 'name')} has chosen ${leader} as its new leader, and their poll numbers are up.`,
        choices: [
          { label: 'Welcome the new leader', run: () => { for (const m of g.members) if (m.party === party.id) m.relationship = Math.min(1, m.relationship + 0.15); return `You congratulate ${leader}. Their members appreciate it.`; } },
          { label: 'Go on the attack', run: () => { if (rand() < 0.5) { H.popularity(g, party.id, 0.93); return `Your attacks land: ${leader}'s honeymoon is short.`; } H.scandal(g, 2); return 'The attacks look petty and backfire.'; } },
        ],
      };
    },
  },
  media: {
    cooldown: 4,
    weight: (g) => 0.5 + (g.approval < 45 ? 0.5 : 0) + (mediaTopics(g).some((t) => t.true) ? 0.4 : 0),
    make(g) {
      const topics = mediaTopics(g);
      const real = topics.filter((t) => t.true);
      const t = real.length && rand() < 0.8 ? pickOne(real) : pickOne(topics);
      const outlet = pickOne(['A leading newspaper', 'The biggest TV network', 'A popular news website', 'A well-known investigative program', 'A major radio station']);
      return {
        icon: '🗞️', title: 'Critical media report',
        text: `${outlet} ran a report accusing your government of ${t.claim}.`,
        choices: [
          { label: 'Issue a statement responding to it', run: () => {
            if (t.true) { if (rand() < 0.55) { H.scandal(g, 3); return 'Journalists pick your statement apart. The story gets bigger.'; } H.scandal(g, 0.5); return 'Your statement takes some of the heat out of the story.'; }
            if (rand() < 0.75) { H.scandal(g, -2); return 'Your statement sets the record straight, and the report looks one-sided.'; }
            return 'Your statement gets little attention.';
          } },
          { label: 'Ignore it', run: () => { H.scandal(g, t.true ? 1.5 : 0.5); return 'You say nothing. The story runs its course.'; } },
          { label: 'Attack the outlet as biased', run: () => { if (rand() < 0.5) { g.capital = Math.min(100, g.capital + 5); H.scandal(g, 1); return 'Your supporters rally behind you.'; } H.scandal(g, 4); return 'The attack becomes the story, and it doesn\'t help you.'; } },
          { label: 'Admit the problem and promise action', run: () => { g.capital = Math.max(0, g.capital - 8); if (t.true) { H.scandal(g, -1); return 'Voters appreciate the honesty.'; } H.scandal(g, 1); return 'Admitting to a problem that wasn\'t really there makes you look weak.'; } },
        ],
      };
    },
  },

  // ----- Dictatorships (regime.js) -----
  samizdat: {
    regimeOnly: true, cooldown: 14,
    weight: (g) => 0.15 + 0.1 * (3 - (g.ctrl?.censor ?? 3)) + (g.approval < 40 ? 0.15 : 0),
    make(g) {
      return {
        icon: '💾', title: 'Smuggled news',
        text: 'USB sticks loaded with foreign films, news and pop songs are passing from hand to hand. Some carry articles about you that your people were never meant to read.',
        choices: [
          { label: 'Hunt down the smugglers', run: () => { g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.05); g.ctrl.prisoners += 200; g.unrest = Math.max(0, g.unrest - 5); H.mood(g, { low: -1, middle: -1 }); return 'Raids, arrests and public warnings. The sticks get harder to find, for now.'; } },
          { label: 'Jam broadcasts and tighten the border', run: () => { g.capital = Math.max(0, g.capital - 5); H.spend(g, 0.02); g.unrest = Math.max(0, g.unrest - 3); return 'New jamming stations and border patrols. The trade goes further underground.'; } },
          { label: 'Look the other way', run: () => { g.unrest = Math.min(99, g.unrest + 8); g.nudgeFactions({ reform: 0.05, hard: -0.04 }); H.mood(g, { middle: 1 }); return 'Young people watch foreign shows in secret and start asking questions.'; } },
        ],
      };
    },
  },
  openLetter: {
    regimeOnly: true, cooldown: 24,
    weight: (g) => 0.12 + ((g.ctrl?.police ?? 3) < 2 ? 0.15 : 0),
    make(g) {
      const name = g.nameGen();
      return {
        icon: '✍️', title: 'An open letter',
        text: `Writer ${name} and about 200 scientists, lawyers and artists have signed a letter asking for free speech and an end to arbitrary arrests. Foreign radio is reading it out every hour.`,
        choices: [
          { label: 'Arrest the signatories', run: () => { g.ctrl.prisoners += 200; g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.05); g.nudgeFree(-3); g.nudgeFactions({ reform: -0.08, security: 0.04 }); g.unrest = Math.max(0, g.unrest - 5); return `${name} and the others are in prison. Free countries protest; at home, people learn to keep quiet.`; } },
          { label: 'Meet a delegation', run: () => { g.capital = Math.max(0, g.capital - 10); g.nudgeFactions({ reform: 0.08, hard: -0.05 }); g.unrest = Math.max(0, g.unrest - 8); g.nudgeFree(2); return 'You listen and promise to study their ideas. Reformers take heart; hardliners call it weakness.'; } },
          { label: 'Ignore it', run: () => { g.unrest = Math.min(99, g.unrest + 6); return 'The state press says nothing. The letter keeps circulating.'; } },
        ],
      };
    },
  },
  provincialRiot: {
    regimeOnly: true, cooldown: 12,
    weight: (g) => (g.approval < 40 ? 0.3 + (40 - g.approval) * 0.02 : 0.03),
    make(g) {
      const what = pickOne(['ration cuts', 'unpaid wages at the steel works', 'a land seizure for a new factory', 'the price of rice']);
      return {
        icon: '🔥', title: 'Riot in a provincial town',
        text: `Thousands rioted over ${what} and burned the local party office. Local police have fled.`,
        choices: [
          { label: 'Send in the troops', run: () => { g.unrest = Math.max(0, g.unrest - 10); g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.05); H.scandal(g, 3); H.mood(g, { low: -2 }); return 'Soldiers restore order. Dozens are dead and hundreds arrested.'; } },
          { label: 'Send grain and money', run: () => { H.spend(g, 0.1); g.unrest = Math.max(0, g.unrest - 12); H.mood(g, { low: 2 }); return 'Trucks of grain and back pay arrive. The town calms down.'; } },
          { label: 'Arrest the local party chief', run: () => { g.unrest = Math.max(0, g.unrest - 6); g.nudgeFactions({ hard: -0.03 }); g.ctrl.cult = Math.min(100, g.ctrl.cult + 2); return 'You blame the local boss, who is led away in handcuffs on television. The leader is wise; it was the officials who failed.'; } },
        ],
      };
    },
  },
  corruptBoss: {
    regimeOnly: true, cooldown: 18,
    weight: () => 0.2,
    make(g) {
      const name = g.nameGen();
      const f = pickOne(PARTIES.filter((p) => p.id !== g.leaderParty)) || PARTIES[0];
      return {
        icon: '💰', title: 'A party boss caught stealing',
        text: `${name}, a provincial party secretary close to ${f.name.toLowerCase()}, has been caught with millions in a foreign bank. Everybody knows; nobody says so out loud.`,
        choices: [
          { label: 'A public trial', run: () => { g.ctrl.cult = Math.min(100, g.ctrl.cult + 3); g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.04); g.nudgeFactions({ [f.id]: -0.06 }); H.mood(g, { low: 1, middle: 1 }); return `${name} is sentenced to death, commuted to life. People cheer; ${f.name.toLowerCase()} is shaken.`; } },
          { label: 'Move them quietly to another post', run: () => { g.nudgeFactions({ [f.id]: 0.04 }); H.scandal(g, 1); return `${name} is moved to a ministry in the capital. ${f.name} is grateful.`; } },
          { label: 'Take a share and say nothing', run: () => { g.capital = Math.min(100, g.capital + 8); H.scandal(g, 2); g.nudgeFactions({ [f.id]: 0.06 }); return 'A villa by the sea appears in a cousin\u2019s name. The system takes care of its own.'; } },
        ],
      };
    },
  },

  defector: {
    regimeOnly: true, cooldown: 18,
    weight: (g) => (g.ctrl ? Math.max(0, 0.08 + (g.approval < 40 ? 0.12 : 0) + (g.ctrl.food < 0.4 ? 0.1 : 0) - 0.02 * g.ctrl.police) : 0),
    make(g) {
      const free = Object.values(g.diplomacy.nations).filter((n) => !n.territory && g.isFree(n.iso) && n.relation < 30).sort((a, b) => b.gdp - a.gdp).slice(0, 5);
      const n = pickOne(free.length ? free : Object.values(g.diplomacy.nations));
      const name = g.nameGen();
      const who = pickOne([
        { role: 'your ambassador in a European capital', what: 'the names of your agents abroad' },
        { role: 'a senior general', what: 'army secrets' },
        { role: g.ctrl.nuke ? 'a nuclear scientist' : 'a weapons engineer', what: 'weapons secrets' },
        { role: 'the deputy head of the state bank', what: 'where the leadership hides its money' },
        { role: 'a famous footballer on tour', what: 'stories of daily life' },
      ]);
      return {
        icon: '🏃', title: 'A defector',
        text: `${name}, ${who.role}, has fled to ${n.name} with ${who.what}. Foreign TV is interviewing them. Your people are not supposed to know.`,
        choices: [
          { label: 'Call it a kidnapping and demand them back', run: () => { g.diplomacy.nudge(n.iso, -10); g.ctrl.cult = Math.min(100, g.ctrl.cult + 1); return `${n.name} refuses. State TV says ${name} was abducted by foreign agents.`; } },
          { label: 'Punish their family', run: () => { g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.08); g.ctrl.prisoners += 12; g.nudgeFree(-3); g.nudgeFactions({ security: 0.03 }); return 'Their parents, brothers and sisters are sent to a camp. Every official thinking of fleeing knows it now.'; } },
          { label: 'Say nothing', run: () => { g.ctrl.cult = Math.max(0, g.ctrl.cult - 3); H.scandal(g, 1); return 'Silence. But whispers spread: if even they ran, things must be bad.'; } },
        ],
      };
    },
  },
  patronDemand: {
    regimeOnly: true, cooldown: 30,
    weight: (g) => (g.patronNation && g.ctrl.aid > 0 ? 0.12 : 0),
    make(g) {
      const n = g.patronNation;
      const ask = pickOne([
        { what: 'a 99-year lease on your best port for its navy', yes: { hard: -0.08, army: -0.04 }, label: 'Grant the lease' },
        { what: 'to stop testing weapons near its border', yes: { army: -0.06 }, label: 'Agree', skip: !g.ctrl.nuke },
        { what: 'the rights to your rare-earth and copper mines', yes: { hard: -0.06, tech: 0.03 }, label: 'Sign the mining deal', growth: 0.003 },
        { what: 'you to hand over dissidents who fled to it, and to arrest its own', yes: { reform: -0.05, security: 0.03 }, label: 'Agree' },
      ].filter((x) => !x.skip));
      return {
        icon: '🤝', title: `${n.name} wants something`,
        text: `${n.name}, your patron, wants ${ask.what}. Its aid (about ${g.ctrl.aid}% of your GDP a year) keeps your economy afloat.`,
        choices: [
          { label: ask.label, run: () => { g.diplomacy.nudge(n.iso, 12); g.nudgeFactions(ask.yes); if (ask.growth) g.economy.growthShocks.push({ size: ask.growth, monthsLeft: 60 }); return `${n.name} is pleased, and the aid keeps flowing. Some in the Committee call it selling the country.`; } },
          { label: 'Refuse', run: () => { g.diplomacy.nudge(n.iso, -20); g.nudgeFactions({ hard: 0.04 }); return `${n.name} is displeased. Its aid may not be so generous.`; } },
        ],
      };
    },
  },

  studentProtest: {
    regimeOnly: true, cooldown: 36,
    weight: (g) => (g.ctrl ? 0.04 + (g.transition ? 0.25 : 0) + (g.ctrl.censor <= 1 ? 0.1 : 0) + (g.approval < 40 ? 0.08 : 0) : 0),
    make(g) {
      return {
        icon: '🎓', title: 'Students occupy the main square',
        text: 'Tens of thousands of students have occupied the capital\u2019s main square, demanding free speech and an end to corruption. Some are on hunger strike. Workers are starting to join them, and foreign cameras are filming everything.',
        choices: [
          { label: 'Declare martial law and clear the square', run: () => {
            g.unrest = Math.max(0, g.unrest - 20);
            g.ctrl.terror = Math.min(1, g.ctrl.terror + 0.2);
            g.ctrl.cult = Math.max(0, g.ctrl.cult - 5);
            g.nudgeFree(-15);
            for (const n of Object.values(g.diplomacy.nations).filter((x) => !x.territory && g.isFree(x.iso) && !x.sanctionsUs).sort((a, b) => b.gdp - a.gdp).slice(0, 3)) n.sanctionsUs = true;
            g.nudgeFactions({ reform: -0.2, hard: 0.08, army: 0.03 });
            if (g.transition) { g.transition = null; g.ctrl.censor = Math.max(g.ctrl.censor, 2); g.applyControl(); }
            return 'The army clears the square at night. Nobody knows how many died. The world imposes sanctions; at home, nobody speaks of it again.';
          } },
          { label: 'Meet the student leaders on television', run: () => {
            g.unrest = Math.max(0, g.unrest - 5);
            g.nudgeFactions({ reform: 0.12, hard: -0.12, security: -0.05 });
            g.nudgeFree(4);
            return 'A televised meeting: students lecture the leadership live. The country is electrified; hardliners are horrified.';
          } },
          { label: 'Wait for them to tire', run: () => { g.unrest = Math.min(99, g.unrest + 15); return 'The occupation grows, and spreads to other cities.'; } },
        ],
      };
    },
  },
  revolutionDay: {
    regimeOnly: true, cooldown: 30,
    weight: (g) => (g.ctrl ? 0.12 : 0),
    make(g) {
      return {
        icon: '🎆', title: 'Anniversary of the revolution',
        text: 'A big anniversary of the revolution is coming. The organisers want to know how grand to make it.',
        choices: [
          { label: 'A giant military parade', run: () => { H.spend(g, 0.08); g.ctrl.cult = Math.min(100, g.ctrl.cult + 6); g.nudgeFactions({ army: 0.05 }); return 'Missiles roll past the reviewing stand while a hundred thousand perform in perfect unison.'; } },
          { label: 'A modest celebration', run: () => { g.ctrl.cult = Math.min(100, g.ctrl.cult + 1); g.nudgeFactions({ tech: 0.02 }); return 'Speeches, flags and fireworks, at a sensible cost.'; } },
          { label: 'Celebrate with an amnesty', run: () => { const n = Math.round(g.ctrl.prisoners * 0.1); g.ctrl.prisoners -= n; g.ctrl.cult = Math.min(100, g.ctrl.cult + 2); g.nudgeFree(2); g.nudgeFactions({ reform: 0.04, security: -0.03 }); g.applyControl(); return `In a show of mercy, ${n.toLocaleString('en')} prisoners are freed for the anniversary.`; } },
        ],
      };
    },
  },

  // ----- Good news -----
  tourism: {
    cooldown: 36,
    weight: (g) => 0.05 + 0.015 * g.economy.sectors.share.tourism,
    make(g) {
      H.spend(g, -0.05);
      return {
        icon: '🏖️', title: 'Record tourist season',
        text: 'Visitors have arrived in record numbers this year. Hotels and restaurants are full.',
        choices: [
          { label: 'Take credit for it', run: () => { if (rand() < 0.6) { H.scandal(g, -2); return 'Voters give you some of the credit.'; } H.scandal(g, 1); return 'Taking credit for the weather goes down badly.'; } },
          { label: 'Invest in promoting tourism', run: () => { H.spend(g, 0.03); H.sector(g, 'tourism', 3, 12, true); return 'A promotion campaign aims to keep visitors coming.'; } },
        ],
      };
    },
  },
  sports: {
    cooldown: 120,
    weight: (g) => (g.gdpPerPerson > 8000 ? 0.08 : 0.02),
    make(g) {
      return {
        icon: '🏟️', title: 'A chance to host a major tournament',
        text: 'The world\'s sporting bodies are choosing a host for a major international tournament, and your country could bid.',
        choices: [
          { label: 'Bid to host', run: () => { H.spend(g, 0.1); if (rand() < 0.5) { H.followUp(g, 'tournament', 24); H.mood(g, { low: 2, middle: 2, upper: 2, rich: 2 }); return 'You won the bid! The country celebrates. Building begins.'; } H.scandal(g, 1); return 'The bid failed. Critics call it a waste of money.'; } },
          { label: 'Don\'t bid', run: () => 'You decide the money is better spent elsewhere.' },
        ],
      };
    },
  },
  tournament: {
    followUpOnly: true,
    make(g) {
      H.spend(g, 0.3);
      return {
        icon: '🏆', title: 'The tournament begins',
        text: 'The tournament you won the right to host is under way. The world is watching.',
        choices: [
          { label: 'Celebrate with the fans', run: () => { H.mood(g, { low: 3, middle: 3, upper: 3, rich: 2 }); return 'A month of national celebration.'; } },
          { label: 'Keep a low profile', run: () => { H.mood(g, { low: 1, middle: 1, upper: 1, rich: 1 }); return 'The games go smoothly.'; } },
        ],
      };
    },
  },
  breakthrough: {
    cooldown: 60,
    weight: (g) => (g.gdpPerPerson > 15000 ? 0.12 : 0.04),
    make(g) {
      return {
        icon: '🔬', title: 'Scientific breakthrough',
        text: 'Researchers at one of your universities have made a breakthrough that could lead to a new treatment for a common disease.',
        choices: [
          { label: 'Fund more research', run: () => { H.spend(g, 0.05); H.growth(g, 0.1, 24); return 'New research funding is announced.'; } },
          { label: 'Celebrate the scientists', run: () => { H.mood(g, { middle: 1, upper: 1 }); return 'You invite the team to meet you. A nice photo opportunity.'; } },
        ],
      };
    },
  },
};

// ---------- The world ----------
const D = (g) => g.diplomacy;
/** Independent countries only (territories have no foreign policy of their own). */
const states = (g) => Object.values(g.diplomacy.nations).filter((n) => !n.territory);
/** A trading partner you don't have free trade with (bigger shares more likely). */
function pickPartner(g, test = () => true, k = 25) {
  const d = D(g);
  const list = d.partners(g.economy.policy, k).filter((n) => !n.territory && !d.freeTrade(n) && !n.sanctioned && !n.sanctionsUs && test(n));
  if (!list.length) return null;
  let r = rand() * list.reduce((a, n) => a + n.share, 0);
  for (const n of list) if ((r -= n.share) < 0) return n;
  return list[0];
}
const who = (g, iso) => { const u = D(g).unionOf(iso); return u ? `${the(u, 'name')}` : D(g).nations[iso].name; };
const Who = (g, iso) => { const s = who(g, iso); return s[0].toUpperCase() + s.slice(1); };
function setTheirTariff(g, iso, level) { for (const x of D(g).group(iso)) D(g).nations[x].theirTariff = level; }
function nudgeGroup(g, iso, by) { for (const x of D(g).group(iso)) D(g).nudge(x, by); }
/** Real blocs that would like you to join. */
function inviters(g) {
  const d = D(g);
  return Object.values(BLOC).filter((b) => !b.benefits.defence && d.canApply(b.id, g.country.stats).ok
    && !d.blocked(b.id) && b.members.reduce((a, m) => a + (d.nations[m]?.relation ?? 0), 0) / b.members.length > 30);
}
const poorer = (g, n, f = 0.6) => n.stats.gdp / Math.max(1, n.stats.population) < f * g.economy.gdp / Math.max(1, g.country.stats.population);
/** Poorer countries close enough to send refugees, with no crisis going on there. */
const crisisSources = (g) => (g.peoples?.routes || []).filter((r) => r.kind !== 'sea' || rand() < 0.5).map((r) => g.diplomacy.nations[r.iso])
  .filter((n) => n && !n.territory && poorer(g, n, 0.35) && !g.peoples.crises.some((c) => c.iso === n.iso && !c.over));
/** The choice a refugee crisis puts to you. */
function crisisPrompt(g, c) {
  const d = g.diplomacy;
  const n = d.nations[c.iso];
  const third = g.thirdCountry(c);
  const people = Math.round((c.size * g.economy.population) / 12 / 100) * 100;
  const why = { war: `War in ${c.name}`, collapse: `The collapse of ${c.name}'s government`, famine: `Famine in ${c.name}`, crackdown: `A brutal crackdown in ${c.name}`, disaster: `A disaster in ${c.name}` }[c.why];
  const free = (pts) => { for (const x of Object.values(d.nations)) if (!x.autocracy && !x.territory) d.nudge(x.iso, pts); };
  const choices = [
    { label: 'Take them in', run: () => { g.setCrisisChoice(c.id, 'accept'); if (n) d.nudge(c.iso, 8); free(2); H.relate(g, ['green', 'workers', 'liberty'], 0.08); H.relate(g, ['national'], -0.2); H.mood(g, { low: -1 }); return 'Reception centres open and volunteers meet the buses. Your standing abroad rises; some at home are uneasy.'; } },
    { label: 'Set a quota', run: () => { g.setCrisisChoice(c.id, 'quota'); if (n) d.nudge(c.iso, 2); H.relate(g, ['national'], -0.04); H.relate(g, ['green'], -0.03); return 'You will take some of them, by application. Most will have to go elsewhere, and some will try to come anyway.'; } },
    { label: 'Close the border', run: () => { g.setCrisisChoice(c.id, 'close'); if (n) d.nudge(c.iso, -8); free(-2); H.relate(g, ['national'], 0.15); H.relate(g, ['green', 'liberty'], -0.12); return 'The border is closed. Rights groups condemn you, and smugglers raise their prices.'; } },
  ];
  if (third) {
    const yearly = (c.size * 100 * (1 - POP_R().take.pay) * POP_R().pay).toFixed(2);
    choices.push({ label: `Pay ${third.name} to keep them (about ${yearly}% of GDP a year)`, run: () => { g.setCrisisChoice(c.id, 'pay'); d.nudge(third.iso, 12); H.relate(g, ['green'], -0.05); H.relate(g, ['national'], 0.05); return `${third.name} will shelter them in camps, paid for by you. Out of sight; not everyone is comfortable with that.`; } });
  }
  return {
    origin: c.iso, icon: '🧳', title: `Refugees from ${c.name}`,
    text: `${why} has driven people from their homes. About ${people.toLocaleString('en-US')} a month are reaching your border${c.why === 'war' ? ', and more will come as long as the fighting lasts' : ''}. Until you decide, your refugee law applies.`,
    choices,
  };
}

const WORLD_EVENTS = {
  tradeWar: {
    cooldown: 36,
    weight: (g) => (pickPartner(g, (n) => n.gdp > 0.15 * g.economy.gdp && n.theirTariff === 0) ? 0.18 : 0),
    make(g) {
      const n = pickPartner(g, (x) => x.gdp > 0.15 * g.economy.gdp && x.theirTariff === 0);
      if (!n) return null;
      const d = D(g);
      setTheirTariff(g, n.iso, 2);
      nudgeGroup(g, n.iso, -8);
      const share = d.shareOf(n.iso, g.economy.policy);
      H.growth(g, -Math.min(1.5, 10 * share * (g.economy.currency?.exports ?? 0.3)), 12);
      H.sector(g, 'manufacturing', -3, 12);
      const locked = !!d.tradeLocked;
      return {
        origin: n.iso, icon: '📦', title: `${Who(g, n.iso)} slaps tariffs on your goods`,
        text: `${Who(g, n.iso)} has put 25% tariffs on imports from your country, saying your trade is unfair. About ${Math.round(share * 100)}% of your trade is with them. Exporters are alarmed.`,
        choices: [
          locked
            ? { label: `Ask ${the(d.tradeLocked)} to hit back`, run: () => { if (rand() < 0.6) { for (const x of d.group(n.iso)) { d.nations[x].tariff = Math.max(d.nations[x].tariff, 2); d.nations[x].pending = { kind: 'untariff', at: g.month + 12 }; } H.relate(g, ['national'], 0.1); return `${The(d.tradeLocked)} answers with tariffs of its own.`; } return `${The(d.tradeLocked)} decides not to escalate.`; } }
            : { label: 'Retaliate with 25% tariffs', run: () => { for (const x of d.group(n.iso)) { d.nations[x].tariff = Math.max(d.nations[x].tariff, 2); d.nations[x].pending = { kind: 'untariff', at: g.month + 12 }; } nudgeGroup(g, n.iso, -6); H.prices(g, 0.4, 12); H.relate(g, ['national', 'workers'], 0.1); H.scandal(g, -1); return 'You hit back. Voters like the show of strength; importers do not.'; } },
          { label: 'Negotiate', run: () => { for (const x of d.group(n.iso)) d.nations[x].pending = { kind: 'untariff', at: g.month + 3 }; nudgeGroup(g, n.iso, 4); H.relate(g, ['national'], -0.1); return 'Talks begin. They may lift the tariffs in a few months.'; } },
          { label: 'Take the hit', run: () => { H.relate(g, ['national'], -0.15); return 'You do nothing for now. Exporters look for other markets.'; } },
        ],
      };
    },
  },
  embargo: {
    cooldown: 48,
    weight: (g) => (pickPartner(g, (n) => n.relation < -35 && n.gdp > 0.1 * g.economy.gdp) ? 0.12 : 0),
    make(g) {
      const n = pickPartner(g, (x) => x.relation < -35 && x.gdp > 0.1 * g.economy.gdp);
      if (!n) return null;
      const d = D(g);
      setTheirTariff(g, n.iso, 3);
      const good = pickOne(['farm goods', 'seafood', 'wine and spirits', 'steel', 'electronics']);
      H.growth(g, -0.4, 12);
      H.sector(g, /farm|seafood|wine/.test(good) ? 'agriculture' : 'manufacturing', -5, 12);
      const friends = Object.values(d.nations).filter((x) => x.relation > 40 && x.gdp > 0.2 * g.economy.gdp).length;
      return {
        origin: n.iso, icon: '🚫', title: `${n.name} bans your ${good}`,
        text: `Relations with ${n.name} are poor, and it has blocked imports of your ${good}, putting 50% tariffs on almost everything else. It says it is about "safety standards".`,
        choices: [
          { label: 'Rally your allies', run: () => { if (rand() < 0.25 + 0.05 * friends) { d.nations[n.iso].pending = { kind: 'untariff', at: g.month + 2 }; d.nudge(n.iso, 10); return `Your allies lean on ${n.name}. It signals it may back down.`; } return 'Your allies offer sympathy but little else.'; } },
          { label: 'Make a goodwill gesture', run: () => { d.nudge(n.iso, 15); d.nations[n.iso].pending = { kind: 'untariff', at: g.month + 4 }; H.relate(g, ['national'], -0.15); H.scandal(g, 1); return 'You reach out. Critics at home call it weak.'; } },
          { label: 'Compensate your exporters', run: () => { H.spend(g, 0.1); H.mood(g, { low: 1, middle: 1 }); return 'Affected businesses get help while they find new buyers.'; } },
        ],
      };
    },
  },
  // ---------- Peoples: when integration fails (or works) ----------
  suburbRiots: {
    cooldown: 18,
    weight: (g) => {
      const p = g.peoples;
      if (!p || !g.newsGroup()) return 0;
      return Math.max(0, 0.005 + 0.05 * Math.max(0, p.unint - p.unint0) + 0.01 * Math.max(0, p.tension - p.tension0));
    },
    make(g) {
      const x = g.newsGroup();
      if (!x) return null;
      const where = x.kind === 'imm' ? 'the poor outer districts where many newcomers live' : `neighbourhoods where many ${x.name} live`;
      return {
        icon: '🔥', title: 'Riots in the outer districts',
        text: `Three nights of riots have shaken ${where}. Cars and a school were burned after a young man died in a police chase. Residents complain of no jobs and no future; others want order restored.`,
        choices: [
          { label: 'Riot police and a curfew', run: () => { H.relate(g, ['national'], 0.08); H.relate(g, ['green', 'workers'], -0.05); H.mood(g, { upper: 2, rich: 1, middle: 1 }); x.griev = Math.min(100, x.griev + 8); g.peoples.tension += 3; return 'The streets are cleared within days. Anger in the districts runs deep.'; } },
          { label: 'Jobs and youth programs for the districts', run: () => { H.spend(g, 0.12); H.relate(g, ['workers', 'green'], 0.08); H.relate(g, ['national'], -0.05); x.griev = Math.max(0, x.griev - 6); x.integ = Math.min(99, x.integ + 2); return 'Money flows into the districts. Critics say you rewarded rioters.'; } },
          { label: 'Call for calm', run: () => { g.peoples.tension += 2; return 'The riots burn out on their own. Nothing much changes.'; } },
        ],
      };
    },
  },
  shockingCrime: {
    cooldown: 24,
    weight: (g) => {
      const p = g.peoples;
      if (!p) return 0;
      return Math.max(0, 0.004 + 0.04 * Math.max(0, p.unint - p.unint0) + Math.max(0, (g.economy.crime - 105) / 300));
    },
    make(g) {
      const x = g.newsGroup();
      if (!x || x.kind !== 'imm') return null;
      return {
        icon: '📰', title: 'A crime that shocked the country',
        text: `A man who arrived two years ago has been charged with a killing that dominates the news. He had been refused work papers and was living rough. Nationalists say the borders are out of control; ${x.name} fear a backlash.`,
        choices: [
          { label: 'Promise to get tough on immigration', run: () => { H.relate(g, ['national'], 0.1); H.relate(g, ['liberty', 'green'], -0.06); H.mood(g, { low: 2, middle: 1 }); g.addBacklash(6); g.peoples.tension += 3; return 'Your words lead every bulletin. Immigrant families keep their children home.'; } },
          { label: 'Warn against blaming a whole community', run: () => { H.relate(g, ['green', 'liberty'], 0.06); H.relate(g, ['national'], -0.08); H.mood(g, { low: -2 }); x.griev = Math.max(0, x.griev - 3); return 'Some praise your restraint. Many think you are out of touch.'; } },
          { label: 'Fund faster work permits and integration', run: () => { H.spend(g, 0.05); H.relate(g, ['centre'], 0.05); x.integ = Math.min(99, x.integ + 1.5); return 'A quieter answer: fewer newcomers left idle and on the streets.'; } },
        ],
      };
    },
  },
  backlash: {
    cooldown: 24,
    weight: (g) => {
      const p = g.peoples;
      if (!p || !g.newsGroup('griev')) return 0;
      return Math.max(0, 0.004 * Math.max(0, p.tension - 25) + 0.008 * Math.max(0, p.tension - p.tension0));
    },
    make(g) {
      const x = g.newsGroup('unint') || g.newsGroup('griev');
      if (!x) return null;
      return {
        icon: '🕯️', title: `Attacks on ${x.name}`,
        text: `A place of worship used by ${x.name} has been set on fire, the latest in a run of attacks. Community leaders say they no longer feel safe.`,
        choices: [
          { label: 'Condemn it and protect them', run: () => { H.spend(g, 0.02); H.relate(g, ['green', 'liberty', 'centre'], 0.05); H.relate(g, ['national'], -0.06); g.peoples.backlash = Math.max(0, g.peoples.backlash - 5); x.griev = Math.max(0, x.griev - 4); return 'Police guard mosques, temples and community centres. The attackers are hunted down.'; } },
          { label: 'Say nothing', run: () => { g.addBacklash(8); return 'Your silence is noticed, by the attackers too.'; } },
          { label: 'Say people are angry about immigration', run: () => { g.addBacklash(14); H.relate(g, ['national'], 0.08); H.relate(g, ['green', 'liberty', 'workers'], -0.08); g.peoples.tension += 4; return 'Nationalists nod along. Minorities hear a green light.'; } },
        ],
      };
    },
  },
  parallelSociety: {
    cooldown: 36,
    weight: (g) => {
      const x = (g.peoples?.groups || []).find((y) => y.kind === 'imm' && y.share > 0.02 && y.integ < 40);
      return x ? 0.02 + ((g.policy.integrationModel ?? 2) <= 1 ? 0.02 : 0) : 0;
    },
    make(g) {
      const x = (g.peoples?.groups || []).filter((y) => y.kind === 'imm' && y.share > 0.02 && y.integ < 40).sort((a, b) => b.share - a.share)[0];
      if (!x) return null;
      return {
        icon: '🏘️', title: 'A country apart',
        text: `A report finds whole districts where ${x.name} live apart: their own schools, their own courts settling disputes, few who speak the national language, and few jobs outside. Some call it a parallel society.`,
        choices: [
          { label: 'Language and job drive in those districts', run: () => { H.spend(g, 0.08); H.relate(g, ['centre', 'workers'], 0.05); x.integ = Math.min(99, x.integ + 3); return 'Teachers and job advisers move in. It will take years.'; } },
          { label: 'Ban the informal courts and enforce the law', run: () => { H.relate(g, ['national', 'liberty'], 0.05); x.integ = Math.min(99, x.integ + 2); x.griev = Math.min(100, x.griev + 8); return 'The law is enforced. The community feels singled out.'; } },
          { label: 'Leave them to their own ways', run: () => { H.relate(g, ['national'], -0.05); g.peoples.tension += 2; return 'Nothing changes. Critics say you are looking away.'; } },
        ],
      };
    },
  },
  minorityMarch: {
    cooldown: 30,
    weight: (g) => ((g.peoples?.groups || []).some((y) => y.share > 0.005 && y.griev >= 55 && ['tolerated', 'discriminated'].includes(y.status)) ? 0.04 : 0),
    make(g) {
      const x = (g.peoples?.groups || []).filter((y) => y.share > 0.005 && y.griev >= 55 && ['tolerated', 'discriminated'].includes(y.status)).sort((a, b) => b.griev - a.griev)[0];
      if (!x) return null;
      const better = x.status === 'discriminated' ? 'tolerated' : 'equal';
      return {
        icon: '✊', title: `${x.name} march for their rights`,
        text: `Huge crowds of ${x.name} are marching in the capital, demanding ${x.status === 'discriminated' ? 'an end to the laws against them' : 'equal treatment'}${x.kind === 'native' ? ' and a say over their own region' : ''}.`,
        choices: [
          { label: g.regime ? 'Disperse them' : 'Let the police clear the streets', run: () => { x.griev = Math.min(100, x.griev + 10); H.relate(g, ['national'], 0.06); if (g.regime) g.unrest = Math.max(0, (g.unrest || 0) - 3); return 'The march is broken up. Its leaders vow to return.'; } },
          { label: 'Promise talks', run: () => { x.griev = Math.max(0, x.griev - 4); return 'Talks are promised. The marchers go home, for now.'; } },
          { label: `Make them ${STATUS_WORD[better]}`, run: () => { x.status = better; x.griev = Math.max(0, x.griev - 8); H.relate(g, ['national'], -0.08); H.relate(g, ['green', 'liberty', 'workers'], 0.06); if (x.home && g.diplomacy.nations[x.home]) g.diplomacy.nudge(x.home, 8); g.applyPeopleFx(); return `${x.name} are now ${STATUS_WORD[better]}. Nationalists are furious.`; } },
        ],
      };
    },
  },
  integrationSuccess: {
    cooldown: 36,
    weight: (g) => ((g.peoples?.groups || []).some((y) => y.kind === 'imm' && y.share > 0.01 && y.integ >= y.integ0 + 8) ? 0.05 : 0),
    make(g) {
      const x = (g.peoples?.groups || []).filter((y) => y.kind === 'imm' && y.share > 0.01 && y.integ >= y.integ0 + 8).sort((a, b) => (b.integ - b.integ0) - (a.integ - a.integ0))[0];
      if (!x) return null;
      return {
        icon: '🎓', title: 'A new generation',
        text: `A study finds the children of ${x.name} now finish school, find jobs and start businesses almost as often as everyone else. Their footballers, doctors and entrepreneurs are household names.`,
        choices: [
          { label: 'Celebrate it', run: () => { H.mood(g, { middle: 1, low: 1 }); H.relate(g, ['green', 'liberty', 'centre'], 0.04); g.peoples.tension = Math.max(0, g.peoples.tension - 3); return 'A good news story, for once.'; } },
        ],
      };
    },
  },

  // A real flow of people from a real place (migration.js): you decide how many you take.
  refugees: {
    cooldown: 60,
    weight: (g) => (g.peoples?.crises && crisisSources(g).length ? 0.12 : 0),
    make(g) {
      const list = crisisSources(g);
      if (!list.length) return null;
      const n = pickOne(list);
      const c = g.startCrisis(n.iso, rand() < 0.5 ? 'famine' : rand() < 0.5 ? 'disaster' : 'collapse', { quiet: true });
      return c ? crisisPrompt(g, c) : null;
    },
  },
  // Your people abroad are treated worse (kin.js).
  kinMistreated: {
    followUpOnly: true,
    make(g, { i }) {
      const a = g.kinAbroad(i);
      const n = a && g.diplomacy.nations[a.iso];
      if (!n) return null;
      const harsh = a.status === 'persecuted';
      return {
        icon: '📢', title: `${n.name} turns on the ${a.name}`,
        text: `${n.name} has ${harsh ? 'begun arresting community leaders and closing the schools of' : 'passed laws against the language and jobs of'} the ${a.name}, your people living there. Your nationalists demand that you act; ${n.name} says it is an internal matter.`,
        choices: [
          { label: 'Protest loudly', run: () => { a.lastAct = g.month; g.diplomacy.nudge(n.iso, -8); H.relate(g, ['national'], 0.04); const k = ['protected', 'equal', 'tolerated', 'discriminated', 'persecuted'].indexOf(a.status); if (rand() < (n.autocracy ? 0.15 : 0.35) && k > 0) { a.status = ['protected', 'equal', 'tolerated', 'discriminated', 'persecuted'][k - 1]; return `Under the pressure, ${n.name} backed down part of the way.`; } return `${n.name} recalled its ambassador for consultations. Nothing changed for the ${a.name}.`; } },
          { label: 'Quietly fund their community', run: () => { a.lastAct = g.month; a.fundedUntil = g.month + 24; H.spend(g, 0.02); a.griev = Math.max(0, a.griev - 8); g.diplomacy.nudge(n.iso, -2); return `Money for lawyers, schools and newspapers flows to the ${a.name}. They know who is helping.`; } },
          { label: 'Stay out of it', run: () => { H.relate(g, ['national'], -0.06); g.diplomacy.nudge(n.iso, 3); return `You kept out of ${n.name}'s affairs. Nationalists call you a coward; ${n.name} is grateful.`; } },
        ],
      };
    },
  },
  // A neighbour claims the land where its kin live in your country (kin.js).
  kinClaim: {
    followUpOnly: true,
    make(g, { iso }) {
      const c = g.claimBy(iso);
      const n = g.diplomacy.nations[iso];
      const x = c && g.peopleGroup(c.group);
      if (!c || !n || !x) return null;
      const where = g.claimRegion(iso).name;
      return {
        icon: '📜', title: `${n.name} claims ${where}`,
        text: `${n.name}'s government says ${where}, where the ${x.name} live, is rightfully part of ${n.name}. It is handing out passports to them and its state TV talks of "protecting our people". Your generals note that ${n.name}'s army has been growing.`,
        choices: [
          { label: 'Reject it firmly', run: () => { c.rejected = g.month; g.diplomacy.nudge(iso, -5); H.relate(g, ['national'], 0.04); return `You said the border is not up for discussion. ${n.name} says it can wait.`; } },
          { label: `Give the ${x.name} more rights`, run: () => { g.capital = Math.max(0, g.capital - 8); if (x.status !== 'protected') x.status = 'protected'; x.griev = Math.max(0, x.griev - 12); c.heat = Math.max(0, c.heat - 15); H.relate(g, ['national'], -0.04); return `The ${x.name} get protected language rights and more say over their region. ${n.name}'s case is weaker, and its claim may fade.`; } },
          { label: 'Say nothing', run: () => 'You let it pass. The claim stands.' },
        ],
      };
    },
  },
  // One of your own minorities with a homeland, aggrieved for a long time, wants a vote (occupation.js).
  independenceDemand: {
    followUpOnly: true,
    make(g, { id }) {
      const x = g.peopleGroup(id);
      if (!x || x.share < 0.005) return null;
      const where = x.dir ? ` in the ${{ N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' }[x.dir]}` : '';
      return {
        icon: '🗳', title: `${x.name} demand a vote on independence`,
        text: `Years of grievance have turned into a movement. The leaders of ${x.name}${where} demand a referendum on independence, and hundreds of thousands march for it. Only you can allow the vote; polls suggest it could be close.`,
        choices: [
          { label: 'Allow the referendum', run: () => {
            const yes = g.homelandVote(x);
            if (yes > 0.5) { const n = g.secede(x); return `${Math.round(yes * 100)}% voted to leave. ${n.name} is a new country, and parts with you on decent terms for respecting the result.`; }
            x.griev = Math.max(0, x.griev - 15); x.angry = 0; x.lastDemand = g.month + 84; // settled for a decade
            return `${Math.round((1 - yes) * 100)}% of the region voted to stay. The question is settled for a generation, and the mood calms.`;
          } },
          { label: 'Refuse', run: () => {
            x.griev = Math.min(100, x.griev + 8); x.refusals = (x.refusals || 0) + 1;
            g.peoples.tension = Math.min(100, g.peoples.tension + 4);
            if (x.home && g.diplomacy.nations[x.home]) g.diplomacy.nudge(x.home, -8);
            H.relate(g, ['national'], 0.05); H.relate(g, ['green', 'liberty'], -0.04);
            if (x.refusals >= 3) { x.refusals = 0; x.griev = Math.min(100, x.griev + 10); g.peoples.tension = Math.min(100, g.peoples.tension + 10); g.addBacklash(6); return 'You refused again. Their parliament has declared independence on its own; nobody recognises it, the police are clearing its offices, and the country is split down the middle.'; }
            return 'You refused. Mass protests, and they will ask again.';
          } },
          { label: 'Offer more self-rule and money instead', run: () => {
            g.capital = Math.max(0, g.capital - 10); H.spend(g, 0.1);
            x.status = 'protected'; x.griev = Math.max(0, x.griev - 12); x.angry = 0;
            H.relate(g, ['national'], -0.05);
            return `${x.name}'s region gets its own parliament, more of its taxes and protected language rights. The movement splits: some take the deal, some call it a bribe.`;
          } },
        ],
      };
    },
  },
  refugeeCrisis: {
    followUpOnly: true,
    make(g, { id }) {
      const c = g.crisis(id);
      return c && !c.over && !c.choice ? crisisPrompt(g, c) : null;
    },
  },
  refugeeSpies: {
    cooldown: 36,
    weight: (g) => (g.peoples?.crises?.some((c) => !c.over && !c.vetted && ['accept', 'quota'].includes(c.choice || c.fallback) && g.month - c.start >= 2 && c.taken > 0.0003) ? 0.5 : 0),
    make(g) {
      const c = g.peoples.crises.find((x) => !x.over && !x.vetted && ['accept', 'quota'].includes(x.choice || x.fallback) && x.taken > 0.0003);
      if (!c) return null;
      const d = D(g);
      const n = d.nations[c.iso];
      const hostile = Object.values(d.nations).filter((x) => !x.territory && x.relation < -30 && g.counterIntel(x) > 0.2).sort((a, b) => a.relation - b.relation)[0];
      const who = hostile && rand() < 0.6 ? hostile : null;
      const grp = g.peopleGroup(c.group);
      return {
        icon: '🕵️', title: 'Agents among the refugees?',
        text: `Your security services warn that ${who ? `${who.name}'s intelligence service` : 'armed groups'} may be slipping agents in among the refugees from ${n?.name ?? c.name}. Checking everyone properly would slow arrivals to a crawl.`,
        choices: [
          { label: 'Vet everyone, however long it takes', run: () => { c.vetted = true; H.spend(g, 0.02); if (grp) grp.griev = Math.min(100, grp.griev + 6); H.relate(g, ['national'], 0.05); return 'Interviews, fingerprints and background checks. Arrivals slow to half, camps fill up, and the refugees feel treated as suspects.'; } },
          { label: 'Keep admitting them quickly', run: () => { if (rand() < (who ? 0.45 : 0.3)) H.followUp(g, 'refugeeAttack', 4 + Math.floor(rand() * 8), { iso: who?.iso ?? null, group: c.group }); H.relate(g, ['green', 'workers'], 0.03); return 'Families keep arriving. Most are exactly who they say they are.'; } },
          ...(g.intel?.chief ? [{ label: 'Let the agency run it quietly', run: () => { g.capital = Math.max(0, g.capital - 8); if (rand() < g.counterStrength() + 0.2) { if (who) { who.intel = who.intel ?? 0; D(g).nudge(who.iso, -5); } return `Your agency picked out ${who ? `${who.name}'s` : 'the'} agents without slowing anyone else down.`; } H.followUp(g, 'refugeeAttack', 5 + Math.floor(rand() * 8), { iso: who?.iso ?? null, group: c.group }); return 'Your agency says it has things in hand.'; } }] : []),
        ],
      };
    },
  },
  refugeeAttack: {
    followUpOnly: true,
    make(g, { iso, group }) {
      const n = iso ? D(g).nations[iso] : null;
      const grp = g.peopleGroup(group);
      return {
        icon: '💥', title: 'An attack',
        text: `A bomb at a busy station has killed several people. The attacker came in with the refugees${grp ? ` from ${grp.home ? D(g).nations[grp.home]?.name ?? 'abroad' : 'abroad'}` : ''}${n ? `, and investigators suspect ${n.name}'s intelligence service was behind it` : ''}. Nationalists blame the government.`,
        choices: [
          { label: 'Stop taking refugees for now', run: () => { for (const c of g.peoples.crises) if (!c.over) c.choice = 'close'; g.peoples.tension = Math.min(100, g.peoples.tension + 5); g.addBacklash(8); H.relate(g, ['national'], 0.1); H.relate(g, ['green', 'liberty'], -0.08); return 'The border closes to refugees. Many of those already here are afraid to leave home.'; } },
          { label: 'Grieve together, and warn against hatred', run: () => { g.peoples.tension = Math.min(100, g.peoples.tension + 8); g.addBacklash(5); H.scandal(g, 2); H.relate(g, ['green', 'workers'], 0.05); return 'Vigils across the country. Not everyone is listening.'; } },
          ...(n ? [{ label: `Blame ${n.name} and expel its diplomats`, run: () => { D(g).nudge(n.iso, -20); n.expelledUntil = g.month + 6; g.peoples.tension = Math.min(100, g.peoples.tension + 6); g.addBacklash(4); H.scandal(g, -1); return `${n.name} denies everything. Anger at home turns partly outward.`; } }] : []),
        ],
      };
    },
  },
  foreignCampaign: {
    followUpOnly: true,
    make(g, { iso, after }) {
      const n = D(g).nations[iso];
      if (!n) return null;
      const grp = g.newsGroup('griev');
      return {
        icon: '📡', title: `${n.name} fanned the riots`,
        text: `${after ? 'After weeks of tension and street clashes, investigators' : 'Your counter-intelligence officers'} have traced thousands of fake accounts, paid agitators and doctored videos to ${n.name}'s intelligence service. They stirred up hatred${grp ? ` between ${grp.name} and their neighbours` : ' between communities'}.`,
        choices: [
          { label: 'Go public, with the evidence', run: () => { D(g).nudge(iso, -15); g.peoples.tension = Math.max(0, g.peoples.tension - 6); g.peoples.backlash *= 0.5; H.scandal(g, -2); return `The country is shocked. Many who joined the protests feel used, and anger turns towards ${n.name}.`; } },
          { label: 'Shut the network down quietly', run: () => { g.peoples.tension = Math.max(0, g.peoples.tension - 2); if (g.intel) n.intel = Math.min(100, (n.intel || 0) + 5); return 'Accounts vanish and agitators are quietly deported. Few people ever hear why.'; } },
          { label: 'Expel diplomats and sanction their media', run: () => { D(g).nudge(iso, -25); n.expelledUntil = g.month + 9; g.peoples.tension = Math.max(0, g.peoples.tension - 4); g.capital = Math.max(0, g.capital - 5); return `${n.name}'s state channels are banned and its diplomats sent home. It retaliates in kind.`; } },
        ],
      };
    },
  },
  migrantsPushed: {
    followUpOnly: true,
    make(g, { iso }) {
      const n = D(g).nations[iso];
      if (!n) return null;
      return {
        icon: '🚧', title: `Migrants pushed at the border`,
        text: `Thousands of migrants, many flown in from far away, are being bused to your border by ${n.name}'s security forces and waved through. It looks like a deliberate attempt to destabilise you.`,
        choices: [
          { label: 'Seal the border with troops', run: () => { g.peoples.surges = g.peoples.surges.filter((s) => s.iso !== iso); H.spend(g, 0.03); D(g).nudge(iso, -10); H.relate(g, ['national'], 0.08); H.relate(g, ['green'], -0.06); for (const x of Object.values(D(g).nations)) if (!x.autocracy && !x.territory && rand() < 0.2) D(g).nudge(x.iso, -1); return 'Soldiers, razor wire and floodlights. Families are stuck in the cold between the two borders, and the pictures go round the world.'; } },
          { label: 'Let them in and process their claims', run: () => { for (const s of g.peoples.surges) if (s.iso === iso) s.size *= 0.5; g.peoples.tension = Math.min(100, g.peoples.tension + 3); H.relate(g, ['green', 'workers'], 0.05); H.relate(g, ['national'], -0.08); return 'Reception centres fill up. Nationalists say you have fallen for the trick.'; } },
          { label: `Rally allies to sanction ${n.name}`, run: () => { g.capital = Math.max(0, g.capital - 8); D(g).nudge(iso, -15); for (const s of g.peoples.surges) if (s.iso === iso) s.until = Math.min(s.until, g.month + 2); return `Under pressure from your allies, ${n.name} quietly stops the buses.`; } },
        ],
      };
    },
  },
  aidRequest: {
    cooldown: 30,
    weight: () => 0.12,
    make(g) {
      const d = D(g);
      const list = states(g).filter((n) => poorer(g, n) && !n.sanctioned && n.relation > -40 && n.gdp < g.economy.gdp);
      if (!list.length) return null;
      const n = list.sort((a, b) => b.relation - a.relation + 30 * (rand() - 0.5))[0];
      const what = pickOne(['floods', 'a drought', 'a cyclone', 'a cholera outbreak', 'a failed harvest']);
      const amount = Math.min(0.0003 * g.economy.gdp, 0.02 * n.gdp);
      const leader = d.leader(n.iso);
      return {
        icon: '🤝', title: `${n.name} asks for help`,
        text: `${leader.title} ${leader.name} of ${n.name} has asked for emergency aid after ${what}.`,
        choices: [
          { label: `Send ${money(amount)}`, run: () => { g.economy.debt += amount; d.nudge(n.iso, Math.min(20, 6 + (300 * amount) / n.gdp)); H.relate(g, ['green', 'workers'], 0.05); return 'The aid arrives. They are grateful.'; } },
          { label: 'Send supplies and doctors', run: () => { g.economy.debt += amount / 4; d.nudge(n.iso, 5); return 'A smaller package of supplies is on its way.'; } },
          { label: 'Decline', run: () => { d.nudge(n.iso, -5); return 'You say you cannot help this time.'; } },
        ],
      };
    },
  },
  sanctionsRequest: {
    cooldown: 48,
    weight: (g) => (g.diplomacy.mode === 'realism' ? 0.08 : 0.04),
    make(g) {
      const d = D(g);
      const allies = states(g).filter((n) => n.relation > 40 && n.gdp > 0.3 * g.economy.gdp);
      if (!allies.length) return null;
      const ally = pickOne(allies);
      const targets = states(g).filter((n) => !n.sanctioned && n.iso !== ally.iso && d.between(ally.iso, n.iso) <= -25 && !d.sharesBloc(n.iso, ['customs']));
      const t = targets.length ? pickOne(targets) : null;
      if (!t) return null;
      const share = d.shareOf(t.iso, g.economy.policy);
      return {
        icon: '🧾', title: `${ally.name} wants sanctions on ${t.name}`,
        text: `${ally.name} is building a coalition to sanction ${t.name} and wants you to join. ${t.name} accounts for ${(share * 100).toFixed(1)}% of your trade.`,
        choices: [
          { label: 'Join the sanctions', run: () => { t.sanctioned = true; t.deal = false; d.nudge(t.iso, -40); t.pending = { kind: 'sanction', at: g.month + 1 }; d.nudge(ally.iso, 10); for (const f of d.friendsOf(ally.iso, 40)) d.nudge(f.iso, 2); return `You join ${ally.name} in sanctioning ${t.name}.`; } },
          { label: 'Issue a statement of support only', run: () => { d.nudge(ally.iso, 2); d.nudge(t.iso, -5); return 'You voice concern but stop short of sanctions.'; } },
          { label: 'Refuse', run: () => { d.nudge(ally.iso, -10); d.nudge(t.iso, 5); return `${ally.name} is disappointed.`; } },
        ],
      };
    },
  },
  summitInvite: {
    cooldown: 24,
    weight: () => 0.1,
    make(g) {
      const d = D(g);
      const hosts = states(g).filter((n) => n.relation > 10 && n.gdp > 0.2 * g.economy.gdp);
      if (!hosts.length) return null;
      const host = pickOne(hosts);
      const topic = pickOne(['climate change', 'global trade', 'pandemic preparedness', 'regional security', 'debt relief for poorer countries']);
      return {
        icon: '🏛️', title: `Summit in ${host.name}`,
        text: `${host.name} is hosting world leaders for a summit on ${topic}, and you are invited.`,
        choices: [
          { label: 'Attend and push your agenda', run: () => { d.nudge(host.iso, 5); for (const n of Object.values(d.nations)) if (n.relation > 0 && rand() < 0.3) d.nudge(n.iso, 2); H.scandal(g, -0.5); return 'You make an impression on the world stage.'; } },
          { label: 'Send your foreign minister', run: () => { d.nudge(host.iso, 1); return 'Your foreign minister attends in your place.'; } },
          { label: 'Skip it', run: () => { d.nudge(host.iso, -4); return 'Your absence is noticed.'; } },
        ],
      };
    },
  },
  foreignVisit: {
    cooldown: 24,
    weight: () => 0.08,
    make(g) {
      const d = D(g);
      const list = d.partners(g.economy.policy, 30).filter((n) => !n.territory && n.relation > -30 && !n.sanctioned);
      if (!list.length) return null;
      const n = d.nations[pickOne(list).iso];
      const leader = d.leader(n.iso);
      const controversial = n.relation < 0 || n.base < 0;
      return {
        icon: '✈️', title: `${n.name}'s ${leader.title.toLowerCase()} wants to visit`,
        text: `The ${leader.title.toLowerCase()} of ${n.name} has asked to make an official visit.${controversial ? ' Some at home object to the visit.' : ''}`,
        choices: [
          { label: 'Roll out the red carpet', run: () => { d.nudge(n.iso, 10); if (controversial) { H.scandal(g, 1); H.relate(g, ['liberty', 'green'], -0.05); } return controversial ? 'The visit goes well, but protesters line the streets.' : 'A warm visit. Business deals are signed.'; } },
          { label: 'Hold a low-key meeting', run: () => { d.nudge(n.iso, 4); return 'A short, polite meeting.'; } },
          { label: 'Turn the visit down', run: () => { d.nudge(n.iso, -8); if (controversial) H.relate(g, ['national'], 0.05); return 'The visit is off.'; } },
        ],
      };
    },
  },
  foreignElection: {
    cooldown: 12,
    weight: () => 0.12,
    make(g) {
      const d = D(g);
      const n = d.nations[pickOne(d.partners(g.economy.policy, 20).filter((x) => !x.territory)).iso];
      const old = d.leader(n.iso);
      const leader = d.newLeader(n.iso);
      const shift = Math.round((rand() - 0.5) * 30);
      n.base = Math.max(-100, Math.min(100, n.base + shift / 2));
      d.nudge(n.iso, shift);
      const mood = shift > 5 ? 'is said to want closer ties with your country' : shift < -5 ? 'has been critical of your country' : 'is not expected to change much';
      return {
        icon: '🗳️', title: `New leader in ${n.name}`,
        text: `${old.title} ${old.name} of ${n.name} is out. ${leader.name}, the new ${leader.title.toLowerCase()}, ${mood}.`,
        choices: [
          { label: 'Call to congratulate', run: () => { d.nudge(n.iso, 5); return `You call ${leader.name} to offer your congratulations.`; } },
          { label: 'Say nothing', run: () => 'You let the moment pass.' },
        ],
      };
    },
  },
  // ----- Blocs and alliances -----
  blocInvite: {
    cooldown: 60,
    weight: (g) => (inviters(g).length ? 0.06 : 0),
    make(g) {
      const list = inviters(g);
      if (!list.length) return null;
      const b = pickOne(list);
      const d = D(g);
      return {
        icon: '🤝', title: `${The(b)} invites you to join`,
        text: `Members of ${the(b, 'name')} have suggested your country should join them. (${describeBenefits(b.benefits).join(', ')}.) Talks would go faster than usual.`,
        choices: [
          { label: 'Start talks', run: () => { d.apply(b.id, g.month); const a = d.applications.find((x) => x.id === b.id); a.end = g.month + Math.ceil(b.joining.months / 2); return `Talks to join ${the(b, 'name')} begin. See the World tab.`; } },
          { label: 'Thank them, but decline', run: () => { for (const m of b.members) d.nudge(m, -2); return 'You politely decline.'; } },
        ],
      };
    },
  },
  joinRequest: {
    cooldown: 24,
    weight: (g) => (D(g).blocs.some((b) => b.custom) ? 0.12 : 0),
    make(g) {
      const d = D(g);
      const mine = d.blocs.filter((b) => b.custom);
      const b = pickOne(mine);
      const keen = states(g).filter((n) => !b.members.includes(n.iso) && !n.invite && n.relation > 20 && !d.joinChance(b, n.iso).why && d.joinChance(b, n.iso).chance > 0.5);
      if (!keen.length) return null;
      const n = keen.sort((x, y) => y.gdp - x.gdp + (rand() - 0.5) * x.gdp)[0];
      return {
        icon: '📨', title: `${n.name} wants to join ${the(b)}`,
        text: `${n.name} has asked to join ${the(b, 'name')}.`,
        choices: [
          { label: 'Welcome them', run: () => { b.members.push(n.iso); d.refreshBases(); d.nudge(n.iso, 5); return `${n.name} joins ${the(b, 'name')}.`; } },
          { label: 'Turn them down', run: () => { d.nudge(n.iso, -10); return `You say no. ${n.name} is offended.`; } },
        ],
      };
    },
  },
  defenceDemand: {
    cooldown: 36,
    weight: (g) => (D(g).blocs.some((b) => b.benefits?.defence && b.members.length > 2) && g.economy.budget.defence < 2 ? 0.25 : 0),
    make(g) {
      const d = D(g);
      const b = d.blocs.find((x) => x.benefits?.defence && x.members.length > 2);
      const now = g.economy.budget.defence;
      return {
        icon: '🛡️', title: `${b.short} allies want you to spend more on defence`,
        text: `You spend ${now.toFixed(1)}% of GDP on defence. Your ${b.short} allies say everyone must spend at least 2%, and are losing patience.`,
        choices: [
          { label: 'Promise to reach 2% within two years', run: () => { for (const m of b.members) d.nudge(m, 4); H.followUp(g, 'defenceCheck', 24, { id: b.id }); return 'Your allies are pleased, for now. Raise defence spending in the next budgets.'; } },
          { label: 'Say your spending is your business', run: () => { for (const m of b.members) d.nudge(m, -8); H.relate(g, ['green', 'workers'], 0.05); return 'Your allies are angry.'; } },
        ],
      };
    },
  },
  defenceCheck: {
    followUpOnly: true,
    make(g, data) {
      const d = D(g);
      const b = d.member(data.id);
      if (!b) return null;
      const ok = g.economy.budget.defence >= 2;
      for (const m of b.members) d.nudge(m, ok ? 6 : -12);
      return {
        icon: '🛡️', title: ok ? 'Allies welcome your defence spending' : 'A broken promise',
        text: ok ? `You kept your promise to your ${b.short} allies.` : `Two years ago you promised your ${b.short} allies to spend 2% of GDP on defence. You haven't, and they are furious.`,
        choices: [{ label: 'OK', run: () => (ok ? 'Relations improve.' : 'Relations suffer.') }],
      };
    },
  },
  memberBailout: {
    cooldown: 36,
    weight: (g) => (D(g).blocs.some((b) => b.custom && b.members.length > 1) ? 0.06 : 0),
    make(g) {
      const d = D(g);
      const b = pickOne(d.blocs.filter((x) => x.custom && x.members.length > 1));
      const others = b.members.filter((m) => m !== d.iso && d.nations[m]).map((m) => d.nations[m]);
      const n = pickOne(others);
      const cost = Math.min(0.002 * g.economy.gdp, 0.05 * n.gdp);
      return {
        origin: n.iso, icon: '🆘', title: `${n.name} asks ${the(b)} for help`,
        text: `${n.name} is in a financial crisis and asks its partners in ${the(b, 'name')} for an emergency loan. You are expected to put up most of it: ${money(cost)}.`,
        choices: [
          { label: 'Lend the money', run: () => { g.economy.debt += cost * 0.5; d.nudge(n.iso, 15); for (const o of others) d.nudge(o.iso, 3); return `${n.name} is grateful. Some of the money may never come back.`; } },
          { label: 'Lend half, with strict conditions', run: () => { g.economy.debt += cost * 0.2; d.nudge(n.iso, -3); return 'The loan comes with spending cuts. Their government resents it.'; } },
          { label: 'Refuse', run: () => { d.nudge(n.iso, -20); for (const o of others) d.nudge(o.iso, -4); return `${n.name} feels abandoned and talks of leaving ${the(b)}.`; } },
        ],
      };
    },
  },
  // ----- War -----
  troopsMassing: {
    followUpOnly: true,
    make(g, { iso }) {
      const d = D(g);
      const n = d.nations[iso];
      if (!n || g.tension[iso] === undefined) return null;
      const friends = d.blocs.filter((b) => b.benefits?.defence).flatMap((b) => b.members).filter((m) => d.nations[m] && m !== iso);
      return {
        origin: n.iso, icon: '🪖', title: `${n.name} is massing troops`,
        text: `Satellite images show ${n.name} moving tanks, artillery and tens of thousands of soldiers toward your country. Its leaders accuse your government of threatening them. Your generals warn that an attack could come within months.`,
        choices: [
          { label: 'Mobilise the reserves', run: () => { g.military.troops *= 1.15; g.economy.debt += 0.002 * g.economy.gdp; H.growth(g, -0.5, 3); d.nudge(iso, -5); if (rand() < 0.35) { delete g.tension[iso]; return `Seeing your forces ready, ${n.name} pulls its troops back.`; } return 'Reservists report for duty. The standoff continues.'; } },
          { label: 'Seek talks', run: () => { g.capital = Math.max(0, g.capital - 10); d.nudge(iso, 20); if (rand() < 0.45) { delete g.tension[iso]; return `Talks lower the temperature. ${n.name} stands its troops down.`; } return `${n.name} talks, but keeps its troops on the border.`; } },
          ...(friends.length ? [{ label: 'Ask your allies to deploy troops', run: () => { if (rand() < 0.55) { delete g.tension[iso]; g.military.troops *= 1.05; return 'Allied troops arrive. The threat recedes.'; } return 'Your allies send words of support, but few soldiers.'; } }] : []),
          { label: 'Do nothing and avoid provoking them', run: () => { if (rand() < 0.15) { delete g.tension[iso]; return 'The troops leave as quietly as they came.'; } return 'You wait and watch.'; } },
        ],
      };
    },
  },
  foreignWar: {
    followUpOnly: true,
    make(g, { war }) {
      const d = D(g);
      const w = g.wars.find((x) => x.id === war);
      if (!w || w.over) return null;
      const a = d.nations[w.attacker];
      const b = d.nations[w.defender];
      if (!a || !b) return null;
      const pact = d.blocs.find((x) => x.benefits?.defence && x.members.includes(b.iso));
      const arms = { label: `Send weapons to ${b.name}`, run: () => { g.sendArmsFree(w, 'defender'); return `Your weapons help ${b.name} defend itself. ${a.name} is furious.`; } };
      const sanction = { label: `Condemn ${a.name} and impose sanctions`, run: () => { a.sanctioned = true; a.deal = false; a.pending = { kind: 'sanction', at: g.month + 1 }; d.nudge(a.iso, -40); d.nudge(b.iso, 10); return `You sanction ${a.name}.`; } };
      if (pact) {
        return {
          origin: b.iso, icon: '⚔️', title: `${a.name} attacked your ally`,
          text: `${a.name} has invaded ${b.name}, your partner in ${the(pact, 'name')}. ${b.name} invokes the alliance and asks for help.`,
          choices: [
            { label: 'Honour the alliance: send forces', run: () => { w.allies.defender.push({ iso: 'player', power: g.military.power(g.economy) * 0.4 }); w.allyPlayer = true; g.economy.debt += 0.003 * g.economy.gdp; d.nudge(a.iso, -50); d.nudge(b.iso, 25); for (const m of pact.members) d.nudge(m, 5); return `Your forces join the defence of ${b.name}.`; } },
            { ...arms, label: `Send weapons, but no troops` },
            { label: 'Stay out of it', run: () => { d.nudge(b.iso, -35); for (const m of pact.members) d.nudge(m, -10); H.scandal(g, 2); return `${b.name} and your allies feel betrayed.`; } },
          ],
        };
      }
      return {
        icon: '⚔️', title: `War: ${a.name} attacked ${b.name}`,
        text: `${a.name} has launched ${w.goal === 'punitive' ? 'strikes on' : 'an invasion of'} ${b.name}. The world is watching how you respond.`,
        choices: [
          sanction,
          arms,
          { label: 'Call for a ceasefire and stay neutral', run: () => { d.nudge(b.iso, -3); return 'You call for peace and take no side.'; } },
          ...(d.between(a.iso, d.iso) > 20 || a.relation > 30 ? [{ label: `Back ${a.name}`, run: () => { d.nudge(a.iso, 15); d.nudge(b.iso, -40); for (const f of d.friendsOf(b.iso, 40)) d.nudge(f.iso, -6); return `${a.name} welcomes your support. Much of the world does not.`; } }] : []),
        ],
      };
    },
  },
  coupPlot: {
    cooldown: 60,
    // In a dictatorship the generals don't wait for the polls: a disgruntled military faction is enough.
    weight: (g) => (g.military && (g.approval < 35 || (g.regime && g.factionLoyalty('army') < -0.2)) && Object.values(g.military.commands).some((x) => x && x.loyalty <= 3 && x.popularity >= 45) ? 0.5 * (1 - 0.15 * (g.ctrl?.police ?? 0)) : 0), // the secret police watches the generals
    make(g) {
      const plotter = Object.values(g.military.commands).filter((x) => x && x.loyalty <= 3 && x.popularity >= 45).sort((x, y) => y.popularity - x.popularity)[0];
      if (!plotter) return null;
      return {
        icon: '🎖️', title: 'Rumours of a coup',
        text: `Intelligence officers report that ${plotter.rank} ${plotter.name}, a popular commander with little love for you, has been meeting other officers in secret. Some say they are planning to take power.`,
        choices: [
          { label: `Dismiss ${plotter.name} at once`, run: () => { const c = g.military.commandOf(plotter); if (c) g.military.commands[c] = null; for (const w of g.wars) if (w.commander === plotter.id) w.commander = null; H.scandal(g, plotter.popularity / 20); return `${plotter.name} is out. Their supporters cry foul, and the command is now vacant.`; } },
          { label: 'Win them over with promotions and money', run: () => { g.capital = Math.max(0, g.capital - 15); plotter.loyalty = Math.min(10, plotter.loyalty + 4); g.economy.debt += 0.0005 * g.economy.gdp; return `${plotter.name} seems satisfied, for now.`; } },
          { label: 'Ignore the rumours', run: () => { H.followUp(g, 'coupAttempt', 2 + Math.floor(rand() * 4), { id: plotter.id }); return 'You dismiss the rumours as gossip.'; } },
        ],
      };
    },
  },
  coupAttempt: {
    followUpOnly: true,
    make(g, { id }) {
      const plotter = g.military.general(id);
      if (!plotter || !g.military.commandOf(plotter)) return null;
      const chance = Math.min(0.75, Math.max(0.1, 0.25 + (plotter.popularity - 50) / 100 - g.approval / 150 - (plotter.loyalty - 3) * 0.05));
      return {
        icon: '🚨', title: 'Coup attempt!',
        text: `Troops loyal to ${plotter.name} have surrounded government buildings and seized the state broadcaster. ${plotter.name} demands your resignation.`,
        choices: [
          { label: 'Call on loyal units and the people to resist', run: () => {
            if (rand() < chance) { g.over = true; g.prompts.push({ type: 'gameover', reason: `${plotter.rank} ${plotter.name} seized power in a military coup.` }); return 'The coup succeeds.'; }
            const c = g.military.commandOf(plotter); if (c) g.military.commands[c] = null;
            H.scandal(g, -6); H.growth(g, -1, 2); g.log(`The coup failed. ${plotter.name} has been arrested.`, 'good');
            return `Loyal units hold. The coup collapses, ${plotter.name} is arrested and crowds rally behind you.`;
          } },
          { label: 'Negotiate a power-sharing deal', run: () => { const c = g.military.commandOf(plotter); plotter.loyalty = 6; g.capital = 0; H.scandal(g, 10); return `${plotter.name} stands down in return for wide powers over the armed forces. You look weak.`; } },
        ],
      };
    },
  },
  warHero: {
    cooldown: 36,
    weight: (g) => (g.military && g.activeWars.some((w) => w.playerSide && (g.military.general(w.commander)?.popularity ?? 0) > 65) ? 0.4 : 0),
    make(g) {
      const w = g.activeWars.find((x) => x.playerSide && (g.military.general(x.commander)?.popularity ?? 0) > 65);
      const gen = w && g.military.general(w.commander);
      if (!gen) return null;
      return {
        icon: '🏅', title: `${gen.name} is a national hero`,
        text: `${gen.rank} ${gen.name}, leading the ${g.warName(w)}, has become hugely popular. Crowds cheer them and newspapers print their photo every day.`,
        choices: [
          { label: 'Award them the nation\'s highest medal', run: () => { H.scandal(g, -2); gen.popularity = Math.min(100, gen.popularity + 10); if (gen.traits.includes('ambitious')) gen.loyalty = Math.max(1, gen.loyalty - 1); else gen.loyalty = Math.min(10, gen.loyalty + 1); return 'The ceremony is a triumph, and some of the glory rubs off on you.'; } },
          { label: 'Share the stage with them', run: () => { H.scandal(g, -1); return 'You appear together at a rally.'; } },
          { label: 'Keep them out of the spotlight', run: () => { gen.popularity = Math.max(0, gen.popularity - 10); gen.loyalty = Math.max(1, gen.loyalty - 2); return `${gen.name} resents being sidelined.`; } },
        ],
      };
    },
  },
  // ----- Intelligence -----
  spyCaught: {
    followUpOnly: true,
    make(g, { iso, kind }) {
      const d = D(g);
      const n = d.nations[iso];
      if (!n) return null;
      const what = { spying: 'stealing military secrets', sabotage: 'planning to sabotage power stations and pipelines', unrest: 'running a network of fake news accounts to stir up protests', meddle: 'trying to meddle in your elections' }[kind];
      return {
        icon: '🕵️', title: `Spies from ${n.name} caught`,
        text: `Your counter-intelligence officers have arrested agents working for ${n.name}. They were ${what}.`,
        choices: [
          { label: 'Go public and expel their diplomats', run: () => { d.nudge(iso, -20); n.expelledUntil = g.month + 6; H.scandal(g, -2); return `The story dominates the news. Voters rally behind you; ${n.name} expels your diplomats in return.`; } },
          { label: 'Swap them quietly for prisoners they hold', run: () => { d.nudge(iso, -3); g.capital = Math.min(100, g.capital + 5); return 'A quiet exchange on a bridge at dawn. Nobody needs to know.'; } },
          { label: 'Turn them into double agents', run: () => { if (rand() < 0.5 + (g.intel.chief ? (g.intel.chief.tradecraft - 5) * 0.06 : -0.2)) { n.intel = Math.min(100, n.intel + 25); return `It worked: they now feed you ${n.name}'s secrets.`; } d.nudge(iso, -10); return 'They played along, then vanished. It was worth a try.'; } },
        ],
      };
    },
  },
  surveillance: {
    cooldown: 72,
    weight: (g) => (g.intel?.chief && g.approval < 45 && g.monthsToElection <= 12 && g.monthsToElection > 1 ? 0.25 : 0),
    make(g) {
      const s = g.intel.chief;
      return {
        icon: '📼', title: 'An offer from your spy chief',
        text: `${s.name} comes to you privately. The agency could watch opposition leaders: their calls, their messages, their donors. "Nobody would ever know," they say.`,
        choices: [
          { label: 'Do it', run: () => {
            for (const m of g.members) if (m.party !== g.leaderParty && rand() < 0.4) { m.known = true; m.relationship = Math.min(1, m.relationship + 0.1); }
            g.campaign = Math.min(0.08, g.campaign + 0.02);
            const leak = 0.25 + (12 - (s.discretion + (s.traits.includes('ghost') ? 3 : 0) - (s.traits.includes('cowboy') ? 3 : 0))) * 0.03;
            if (rand() < leak) H.followUp(g, 'surveillanceLeak', 3 + Math.floor(rand() * 10));
            return 'The files start arriving. You know what your rivals will do before they do it.';
          } },
          { label: 'Refuse, and remind them of the law', run: () => { s.loyalty = Math.max(1, s.loyalty - 1); return 'They nod, and never mention it again.'; } },
          { label: `Refuse and fire ${s.name}`, run: () => { g.intel.chief = null; g.spymasterLeaves(s); return `${s.name} is gone. Appoint a new spy chief in the Intel tab.`; } },
        ],
      };
    },
  },
  homeExposed: {
    followUpOnly: true,
    make(g, data) {
      const { kind, target, leaked, ago, by } = data;
      const s = g.intel.chief;
      const what = {
        tapPress: 'tapped the phones of journalists',
        digDirt: `spied on ${target}: their calls, their money, their friends`,
        smear: `planted a damaging story about ${target}`,
        puff: 'paid for fake "independent" praise of you in the media',
        kill: `arranged the death of ${target}`,
        blackmail: `blackmailed the editor of ${target} into going easy on you`,
        watchGroup: `planted informants among ${target}, treating a whole community as suspects`,
        smugglers: 'bribed smugglers, tapped lawyers and let informants run boats of people in its war on smuggling rings',
      }[kind] ?? 'spied on its own people';
      const source = by ? `${by}, your former spy chief, has gone to the press` : leaked ? `A whistleblower in your intelligence agency has given journalists documents${ago ? ` from ${ago >= 12 ? `${Math.round(ago / 12)} year${ago >= 24 ? 's' : ''}` : `${ago} month${ago === 1 ? '' : 's'}`} ago` : ''}` : 'Your agents were caught in the act';
      const heavy = kind === 'kill';
      const blow = (mult, extra = '') => { const { fallout } = g.homeBlowback(kind, target, mult, data); return extra + fallout; };
      const choices = [
        { label: 'Deny everything', run: () => (rand() < (heavy ? 0.2 : 0.4) ? blow(0.6, 'Your denial holds, barely. Many people believe the story anyway.') : blow(1.4, 'More documents come out. Your denial makes it far worse.')) },
      ];
      if (s) {
        choices.push({ label: `Blame ${s.name} and fire them`, run: () => {
          g.intel.chief = null;
          if (s.loyalty <= 3 || s.traits.includes('hoarder')) return blow(1.3, `${s.name} won't take the fall quietly: they say you gave the orders, and have the paperwork.`);
          return blow(0.75, `${s.name} takes the blame. Few believe you didn't know.`);
        } });
      }
      choices.push({ label: 'Admit it and apologise', run: () => { g.capital = Math.max(0, g.capital - 15); return blow(heavy ? 1.1 : 0.8, heavy ? 'You admit it. It is hard to see how you survive this.' : 'Your honesty is noted, but the damage is done.'); } });
      if (g.pressLevel >= 2) choices.push({ label: 'Have the press bury it', run: () => { for (const n of Object.values(g.diplomacy.nations)) if (!n.territory && n.relation > -50 && rand() < 0.3) g.diplomacy.nudge(n.iso, -3); return blow(0.5, 'Your tame press barely mentions it, but foreign media and the internet do.'); } });
      return {
        icon: heavy ? '⚖️' : '🕵️',
        title: heavy ? 'Murder scandal' : 'Domestic spying scandal',
        text: `${source}: your government ${what}. ${heavy ? 'It is the biggest scandal in the country\'s history. Calls for your arrest fill the streets.' : 'Outrage is everywhere, and the opposition smells blood.'}`,
        choices,
      };
    },
  },
  leakTipoff: {
    followUpOnly: true,
    make(g, data) {
      const { kind, target } = data;
      const what = { tapPress: 'your taps on the press', digDirt: `your spying on ${target}`, smear: `the planted story about ${target}`, puff: 'the paid-for coverage', kill: `the death of ${target}`, blackmail: `your hold over ${target}`, watchGroup: `your informants among ${target}`, smugglers: 'how your agency broke the smuggling rings' }[kind] ?? 'your agency\'s work at home';
      return {
        icon: '🎧', title: 'A story is coming',
        text: `Your taps on the press picked it up first: reporters have a source inside your agency and are close to proving ${what}. It runs within weeks unless you act.`,
        choices: [
          { label: 'Lean on the editors to kill it (⚡20)', run: () => {
            g.capital = Math.max(0, g.capital - 20);
            if (rand() < (kind === 'kill' ? 0.45 : 0.65)) { g.home.past.push({ kind: 'blackmail', target: 'a newsroom', month: g.month, weight: 2, leaked: false }); return 'The editors back off. The story dies, for now; you have made new enemies who know a lot.'; }
            const { fallout } = g.homeBlowback(kind, target, 1.5, data);
            return `The editors refuse and run it anyway, with your threats on page one.${fallout}`;
          } },
          { label: 'Get ahead of it: release a limited admission', run: () => { const { fallout } = g.homeBlowback(kind, target, 0.6, data); return `You admit to part of it before they publish. It still hurts, but less.${fallout}`; } },
          { label: 'Let it run and deny it', run: () => (rand() < 0.35 ? g.homeBlowback(kind, target, 0.7, data).fallout || 'The story runs, but your denial muddies it.' : `The story runs and your denial collapses.${g.homeBlowback(kind, target, 1.3, data).fallout}`) },
        ],
      };
    },
  },
  surveillanceLeak: {
    followUpOnly: true,
    make(g) {
      return {
        icon: '📰', title: 'Spying scandal',
        text: 'A whistleblower has given journalists proof that your intelligence agency spied on opposition leaders on your orders. Outrage is everywhere.',
        choices: [
          { label: 'Deny everything', run: () => { if (rand() < 0.4) { H.scandal(g, 6); return 'The denial holds, barely.'; } H.scandal(g, 16); for (const m of g.members) if (m.party !== g.leaderParty) m.relationship = Math.max(-1, m.relationship - 0.25); return 'More documents come out. Your denial makes it worse.'; } },
          { label: 'Blame the spy chief and fire them', run: () => { const s = g.intel.chief; g.intel.chief = null; H.scandal(g, 9); for (const m of g.members) if (m.party !== g.leaderParty) m.relationship = Math.max(-1, m.relationship - 0.12); return s ? `${s.name} takes the fall. Few believe you didn't know.` : 'Few believe you didn\'t know.'; } },
          { label: 'Admit it and apologise', run: () => { H.scandal(g, 11); for (const m of g.members) if (m.party !== g.leaderParty) m.relationship = Math.max(-1, m.relationship - 0.08); g.capital = Math.max(0, g.capital - 20); return 'Your honesty is noted, but the damage is done.'; } },
        ],
      };
    },
  },
};
for (const [id, ev] of Object.entries(WORLD_EVENTS)) EVENTS[id] = ev;

/** The gloomiest industry with enough workers to matter, if any is unhappy enough to strike. */
function unhappySector(g) {
  const sec = g.economy.sectors;
  let worst = null;
  for (const s of SECTORS) {
    if (s.key === 'finance' || s.key === 'tech' || sec.share[s.key] < 3) continue;
    if (sec.mood[s.key] < LABOUR.strikeMood && (!worst || sec.mood[s.key] < sec.mood[worst.key])) worst = s;
  }
  return worst;
}

function strikeEvent(g, second) {
  return {
    icon: '✊', title: second ? 'The strike spreads' : 'General strike',
    text: second
      ? 'The unions have widened the strike. Transport has stopped and factories are idle.'
      : 'Unions have called a general strike, demanding wages that keep up with the cost of living.',
    choices: [
      { label: 'Agree to their demands', run: () => { H.prices(g, 0.8, 12); H.mood(g, { low: 5, middle: 2, upper: -2, rich: -3 }); H.relate(g, ['workers'], 0.15); H.relate(g, ['liberty'], -0.1); return 'Wages will rise. Workers are back on the job.'; } },
      { label: 'Negotiate a compromise', run: () => { g.capital = Math.max(0, g.capital - 10); if (rand() < 0.65) { H.mood(g, { low: 2 }); return 'After long talks, a deal is reached.'; } H.growth(g, -1, 2); if (!second) H.followUp(g, 'strike2', 1); return 'Talks break down.'; } },
      { label: 'Hold firm', run: () => { H.growth(g, -1.5, 2); H.mood(g, { low: -4, rich: 1 }); H.relate(g, ['liberty'], 0.1); H.relate(g, ['workers'], -0.15); if (!second && rand() < 0.4) H.followUp(g, 'strike2', 2); return 'You refuse to give in.'; } },
    ],
  };
}

function mediaTopics(g) {
  const e = g.economy;
  const s = e.society;
  return [
    { claim: 'losing control of the cost of living', true: e.inflation > Math.max(4, e.start.inflation + 2) },
    { claim: 'presiding over rising unemployment', true: e.unemployment > e.start.unemployment + 1 },
    { claim: 'corruption and buying votes', true: g.month - (g.lastBribe ?? -99) < 12 },
    { claim: 'failing renters and first-time buyers', true: s.rent > s.rent0 * 1.12 || s.priceToIncome > s.priceToIncome0 * 1.12 },
    { claim: 'reckless borrowing', true: e.debtPct > e.start.debtPct + 10 },
    { claim: 'chaos over the budget', true: !!g.shutdown },
    { claim: `letting ${the(e.currency, 'name')} collapse`, true: e.currency.fall12 > 0.12 },
    { claim: 'incompetence', true: g.approval < 35 },
    { claim: 'favouring the rich', true: e.groupApproval.low < e.groupApproval.rich - 15 },
  ];
}

// ---------- Business-cycle events (started by the game, not drawn at random) ----------
export const CRASHES = {
  stockCrash(g) {
    return {
      icon: '📉', title: 'Stock market crash',
      text: 'Share prices have plunged. Fortunes have been wiped out overnight and businesses are cancelling investment.',
      choices: [
        { label: 'Reassure the public', run: () => { H.confidence(g, 0.05); return 'You tell the country the economy is strong.'; } },
        { label: 'Announce a stimulus package', run: () => { H.spend(g, 1); H.confidence(g, 0.2); H.growth(g, 0.6, 12); return 'A stimulus package aims to keep the economy moving.'; } },
        { label: 'Let the markets sort it out', run: () => 'You decide not to intervene.' },
      ],
    };
  },
  housingBust(g) {
    return {
      icon: '🏚️', title: 'The housing market crashes',
      text: 'Home prices are falling fast. Buyers have vanished, builders are laying off workers and many owners now owe more than their homes are worth.',
      choices: [
        { label: 'Help struggling homeowners', run: () => { H.spend(g, 0.5); H.mood(g, { middle: 3, upper: 2 }); H.confidence(g, 0.1); return 'A program helps owners avoid losing their homes.'; } },
        { label: 'Announce a stimulus package', run: () => { H.spend(g, 1); H.confidence(g, 0.2); H.growth(g, 0.6, 12); return 'A stimulus package aims to keep the economy moving.'; } },
        { label: 'Let the market adjust', run: () => { H.mood(g, { middle: -2, upper: -2 }); return 'You say prices had to come down.'; } },
      ],
    };
  },
  bankingCrisis(g) {
    return {
      icon: '🏦', title: 'Banking crisis',
      text: 'Several big banks are on the brink of collapse after the housing crash. Savers are queuing to withdraw their money.',
      choices: [
        { label: 'Bail out the banks', run: () => { H.spend(g, 4); H.growth(g, -1.5, 12); H.confidence(g, 0.3); H.mood(g, { low: -4, middle: -3, rich: 2 }); return 'The government rescues the banks. The panic ends, but voters are furious that bankers were saved.'; } },
        { label: 'Let them fail', run: () => { H.growth(g, -4, 18); H.confidence(g, -0.3); H.scandal(g, 2); return 'The failing banks collapse. A deep recession follows.'; } },
        { label: 'Nationalize the troubled banks', run: () => { H.spend(g, 3); H.growth(g, -2, 12); H.relate(g, ['liberty', 'national'], -0.25); H.relate(g, ['workers'], 0.15); H.followUp(g, 'banksSold', 36); return 'The state takes over the failing banks. Markets calm down; the right is outraged.'; } },
      ],
    };
  },
};

// ---------- Currency troubles (started by the game) ----------
export const CURRENCY_EVENTS = {
  attack(g) {
    const cur = g.economy.currency;
    const e = g.economy;
    const months = cur.reserveMonths(e);
    return {
      icon: '💱', title: 'Run on the currency',
      text: `Investors are betting ${the(cur, 'name')} can't stay fixed to the ${cur.anchor === 'EUR' ? 'euro' : 'US dollar'}. The national bank is burning through its reserves: only about ${months.toFixed(1)} months of imports are left.`,
      choices: [
        { label: 'Devalue the currency', run: () => { cur.devalue(0.2); H.scandal(g, 3); return `${The(cur, 'name')} is devalued by 20%. The pressure eases, but imports get dearer overnight.`; } },
        { label: 'Raise interest rates sharply to defend it', run: () => { cur.defense = 6; cur.defenseUntil = g.month + 6; cur.sentiment += 0.05; return 'Interest rates jump. The flight of money slows, but borrowers are hurting.'; } },
        { label: 'Impose capital controls', run: () => { g.setLaw('capitalControls', 2); cur.sentiment += 0.03; H.mood(g, { rich: -4, upper: -2 }); return 'Limits on moving money abroad are in place. The bleeding slows; investors are furious.'; } },
        { label: 'Ask the IMF for a loan', run: () => { cur.reserves += 0.04 * e.gdp; e.debt += 0.04 * e.gdp; const cut = {}; for (const k of Object.keys(e.budget)) cut[k] = Math.round(e.budget[k] * 0.93 * 100) / 100; e.setBudget(cut); H.scandal(g, 5); g.capital = Math.max(0, g.capital - 10); return 'The IMF lends enough to refill the reserves, on condition that spending is cut by 7%.'; } },
        { label: 'Let it float', run: () => { cur.float(e, g.world, g.currencyCtx); H.scandal(g, 2); return `${The(cur, 'name')} now floats. It drops sharply at first.`; } },
      ],
    };
  },
  plunge(g) {
    const cur = g.economy.currency;
    const fall = (1 - Math.exp(-cur.fall12)) * 100;
    return {
      icon: '💱', title: `${The(cur, 'name')} is plunging`,
      text: `${The(cur, 'name')} has lost about ${fall.toFixed(0)}% of its value in a year (now ${fxRate(cur.perUsd)} per US dollar). Imported goods are getting expensive and people are worried about their savings.`,
      choices: [
        { label: 'Use reserves to prop it up', run: () => { const spent = cur.reserves * 0.2; cur.reserves -= spent; cur.sentiment += Math.min(0.1, (spent / g.economy.gdp) * 4); return `The bank spends ${money(spent)} of its reserves. The fall slows.`; } },
        { label: 'Urge the bank to raise rates', run: () => { if (g.bankMode === 'government') { g.bank.setRate(g.bank.rate + 2); return 'You raise interest rates by 2 points.'; } g.bank.lean(1); g.bank.lean(1); return 'You publicly urge the national bank to raise rates.'; } },
        { label: 'Blame foreign speculators', run: () => { if (rand() < 0.5) { H.scandal(g, -1); return 'The message lands with voters at home.'; } cur.sentiment -= 0.03; H.scandal(g, 1); return 'Markets take it as a sign of panic, and the currency drops further.'; } },
        { label: 'Say a cheaper currency helps exporters', run: () => { H.mood(g, { low: -1, middle: -1 }); return 'Exporters agree. Shoppers less so.'; } },
      ],
    };
  },
};

EVENTS.banksSold = {
  followUpOnly: true,
  make(g) {
    return {
      icon: '🏦', title: 'Selling the rescued banks',
      text: 'The banks the state took over are healthy again. Investors want to buy them.',
      choices: [
        { label: 'Sell them', run: () => { H.spend(g, -2.5); H.relate(g, ['liberty'], 0.1); return 'The banks are sold back to private owners, repaying most of the cost.'; } },
        { label: 'Keep them public', run: () => { H.spend(g, -0.5); H.relate(g, ['workers'], 0.1); return 'The banks stay in public hands and start paying the state a dividend.'; } },
      ],
    };
  },
};

const STATUS_WORD = { equal: 'equal citizens', tolerated: 'tolerated' };

/** Events that only make sense with a free press, real opposition parties and elections. */
const DEMOCRACY_ONLY = new Set(['lawProtest', 'housingProtest', 'policeScandal', 'libertyProtests', 'ministerScandal', 'defection', 'newLeader', 'media', 'surveillanceLeak']);

/** Pick a random event, weighted by how likely each is right now. */
export function drawEvent(g) {
  const options = [];
  const regime = !!g.regime;
  for (const [id, ev] of Object.entries(EVENTS)) {
    if (ev.followUpOnly) continue;
    if (regime ? DEMOCRACY_ONLY.has(id) : ev.regimeOnly) continue;
    if (g.month < (g.eventState.cooldown[id] ?? 0)) continue;
    const w = ev.weight(g);
    if (w > 0) options.push([id, w]);
  }
  let r = rand() * options.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of options) if ((r -= w) < 0) return id;
  return null;
}

export function buildEvent(g, id, data) {
  const ev = EVENTS[id];
  const made = ev.make(g, data);
  if (!made) return null;
  if (ev.cooldown) g.eventState.cooldown[id] = g.month + ev.cooldown;
  return { type: 'event', id, ...made };
}

export { PARTY };
