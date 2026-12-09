// The world of January 1990: blocs, relationships, sanctions, regimes, leaders, parties, armed forces,
// currencies and peoples. Each table here replaces (in place, see era.js) the 2026 one it names while a 1990
// game is being played. Countries are listed under the code they play as: the Soviet Union is RUS,
// Yugoslavia SRB, Czechoslovakia CZE, West Germany DEU, North Yemen YEM (see world1990.js).
// Simplified: a game's starting point, not a complete record.
import { swapArray, swapEntries, onEra } from './era.js';
import { BLOCS, BLOC, DEALS, SANCTIONS, TIES, EXCLUSIVE, TITLES } from './worldData.js';
import { REGIMES } from './regimes.js';
import { NO_ELECTIONS } from './intel.js';
import { PARODY_LEADERS } from './leaders.js';
import { REAL_SYSTEMS } from './realParties.js';
import { NUCLEAR, REAL_BASES, CONSCRIPTION } from './military.js';
import { EURO_AREA, ADOPTED, PEGS, EXTRA, ANCHORS } from './currency.js';
import { PEOPLES } from './peoplesData.js';
import { PRISON_RATE, JUSTICE_LAWS } from './justice.js';
import { TFR, FAMILY_LAWS } from './births.js';
import { TREND } from './worldEcon.js';
import MILITARY from '../data/military.json' with { type: 'json' };
import CURRENCY_DATA from '../data/currency.json' with { type: 'json' };
import SECTOR_DATA from '../data/sectors.json' with { type: 'json' };

// ---------- Blocs ----------
const EC = ['BEL', 'DNK', 'FRA', 'DEU', 'GRC', 'IRL', 'ITA', 'LUX', 'NLD', 'PRT', 'ESP', 'GBR'];
const NATO = ['BEL', 'CAN', 'DNK', 'FRA', 'DEU', 'GRC', 'ISL', 'ITA', 'LUX', 'NLD', 'NOR', 'PRT', 'ESP', 'TUR', 'GBR', 'USA'];
const WARSAW = ['RUS', 'POL', 'CZE', 'HUN', 'ROU', 'BGR', 'DDR'];
const COMECON = [...WARSAW, 'MNG', 'CUB', 'VNM'];
const EFTA = ['AUT', 'FIN', 'ISL', 'LIE', 'NOR', 'SWE', 'CHE'];
const OAU = ['DZA', 'AGO', 'BEN', 'BWA', 'BFA', 'BDI', 'CPV', 'CMR', 'CAF', 'TCD', 'COM', 'COG', 'COD', 'CIV', 'DJI', 'EGY', 'GNQ', 'SWZ', 'ETH', 'GAB', 'GMB', 'GHA', 'GIN', 'GNB', 'KEN', 'LSO', 'LBR', 'LBY', 'MDG', 'MWI', 'MLI', 'MRT', 'MUS', 'MOZ', 'NAM', 'NER', 'NGA', 'RWA', 'STP', 'SEN', 'SYC', 'SLE', 'SOM', 'SDN', 'TZA', 'TGO', 'TUN', 'UGA', 'ZMB', 'ZWE', 'ESH'];
const ARAB = ['DZA', 'BHR', 'COM', 'DJI', 'EGY', 'IRQ', 'JOR', 'KWT', 'LBN', 'LBY', 'MRT', 'MAR', 'OMN', 'PSE', 'QAT', 'SAU', 'SOM', 'SDN', 'SYR', 'TUN', 'ARE', 'YEM', 'YMD'];
const EUROPE = (s) => s.region === 'Europe';
const bloc = (b, benefits, joining) => ({ ...b, benefits, joining });
export const BLOCS_1990 = [
  bloc({ id: 'EU', name: 'European Community', short: 'EC', kind: 'customs', members: EC, blurb: 'A common market with a shared tariff and trade deals made together. Its members are building a single market.' },
    { trade: 'customs', movement: true, dues: 1 }, { who: EUROPE, why: 'Only European countries can join.', months: 48, unanimous: true, objects: 5 }),
  bloc({ id: 'NATO', name: 'North Atlantic Treaty Organization', short: 'NATO', kind: 'military', members: NATO, blurb: 'The Western alliance: an attack on one is an attack on all.' },
    { defence: true }, { who: (s) => s.region === 'Europe' || s.subregion === 'Northern America', why: 'Only countries in Europe and North America can join.', months: 18, unanimous: true, objects: 0 }),
  bloc({ id: 'WARSAW', name: 'Warsaw Pact', short: 'Warsaw Pact', kind: 'military', members: WARSAW, blurb: 'The Soviet-led alliance of Eastern Europe. Its members are slipping away from Moscow.' },
    { defence: true }, { who: (s) => s.subregion === 'Eastern Europe', why: 'Only Eastern European countries can join.', months: 12, unanimous: true, objects: 10 }),
  bloc({ id: 'COMECON', name: 'Council for Mutual Economic Assistance', short: 'Comecon', kind: 'trade', members: COMECON, blurb: 'The planned economies trading with each other, mostly Soviet oil for Eastern European goods.' },
    { trade: 'free' }, { who: () => true, why: '', months: 12, unanimous: true, objects: 10 }),
  bloc({ id: 'EFTA', name: 'European Free Trade Association', short: 'EFTA', kind: 'trade', members: EFTA, blurb: 'Free trade among the European countries outside the Community.' },
    { trade: 'free' }, { who: EUROPE, why: 'Only European countries can join.', months: 18, unanimous: true, objects: 0 }),
  bloc({ id: 'ASEAN', name: 'Association of Southeast Asian Nations', short: 'ASEAN', kind: 'political', members: ['BRN', 'IDN', 'MYS', 'PHL', 'SGP', 'THA'], blurb: 'Cooperation in Southeast Asia, against communism next door.' },
    {}, { who: (s) => s.subregion === 'South-eastern Asia', why: 'Only Southeast Asian countries can join.', months: 24, unanimous: true, objects: 0 }),
  bloc({ id: 'GCC', name: 'Gulf Cooperation Council', short: 'GCC', kind: 'trade', members: ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN'], blurb: 'The Gulf monarchies, trading freely and standing together.' },
    { trade: 'free', movement: true }, { who: (s) => ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN', 'YEM', 'JOR', 'IRQ'].includes(s.iso3), why: 'Only Arabian Peninsula countries can join.', months: 24, unanimous: true, objects: 10 }),
  bloc({ id: 'AU', name: 'Organisation of African Unity', short: 'OAU', kind: 'political', members: OAU, blurb: 'Cooperation across Africa, and the fight against apartheid.' },
    {}, { who: (s) => s.region === 'Africa', why: 'Only African countries can join.', months: 6, unanimous: false, objects: -20 }),
  bloc({ id: 'ARAB', name: 'Arab League', short: 'Arab League', kind: 'political', members: ARAB, blurb: 'The Arab states, with a boycott of Israel.' },
    {}, { who: (s) => ARAB.includes(s.iso3), why: 'Only Arab countries can join.', months: 6, unanimous: false, objects: -10 }),
];
for (const b of BLOCS_1990) b.era = '1990';
swapArray(BLOCS, BLOCS_1990);
swapArray(EXCLUSIVE, [['NATO', 'WARSAW']]);
// BLOC (by id) follows whichever list is in force.
onEra(() => { for (const k of Object.keys(BLOC)) delete BLOC[k]; for (const b of BLOCS) BLOC[b.id] = b; });

// ---------- Trade deals, sanctions, relationships ----------
swapArray(DEALS, [
  ['USA', 'CAN'], ['USA', 'ISR'], ['AUS', 'NZL'], ['EU', 'ISR'],
  ...EFTA.map((x) => ['EU', x]), // industrial free trade with the Community since the 1970s
]);
const WEST = [...EC, 'USA', 'CAN', 'JPN', 'AUS', 'NZL', 'NOR', 'SWE', 'FIN', 'DNK', 'ISL'];
export const SANCTIONS_1990 = [
  ['USA', 'CUB'], ['USA', 'PRK'], ['USA', 'VNM'], ['USA', 'KHM'], ['USA', 'LBY'], ['USA', 'IRN'], ['USA', 'SYR'],
  ...WEST.map((w) => [w, 'ZAF']), // apartheid
  ...ARAB.filter((x) => x !== 'EGY').map((a) => [a, 'ISR']), // the Arab boycott (Egypt made peace in 1979)
  ['KOR', 'PRK'], ['JPN', 'PRK'],
];
swapArray(SANCTIONS, SANCTIONS_1990);
swapArray(TIES, [
  // Rivalries and conflicts
  ['USA', 'RUS', -20], ['USA', 'CUB', -70], ['USA', 'PRK', -85], ['USA', 'IRN', -70], ['USA', 'LBY', -70], ['USA', 'VNM', -50],
  ['USA', 'IRQ', -10], ['USA', 'CHN', -10], ['USA', 'SYR', -40], ['USA', 'NIC', -20], ['USA', 'PAN', 20],
  ['CHN', 'TWN', -60], ['CHN', 'VNM', -40], ['KOR', 'PRK', -80], ['JPN', 'PRK', -60], ['IND', 'PAK', -70], ['IND', 'CHN', -30],
  ['IRN', 'IRQ', -80], ['IRQ', 'KWT', -40], ['IRQ', 'SYR', -50], ['IRQ', 'SAU', -15], ['ISR', 'SYR', -80], ['ISR', 'IRQ', -70],
  ['ISR', 'LBY', -70], ['ISR', 'IRN', -60], ['ISR', 'JOR', -40], ['ISR', 'LBN', -60], ['ISR', 'SAU', -50], ['ISR', 'EGY', 0],
  ['GRC', 'TUR', -30], ['CYP', 'TUR', -50], ['GBR', 'ARG', -40], ['ETH', 'SOM', -40], ['MAR', 'DZA', -40], ['LBY', 'TCD', -50],
  ['ZAF', 'AGO', -50], ['ZAF', 'MOZ', -40], ['ZAF', 'ZWE', -40], ['ZAF', 'ZMB', -40], ['THA', 'VNM', -20], ['PAK', 'AFG', -50],
  ['SEN', 'MRT', -40], ['PER', 'ECU', -30], ['GTM', 'BLZ', -30], ['RUS', 'JPN', -20], ['RUS', 'CHN', 10], ['RUS', 'ALB', -20],
  ['IND', 'NPL', -20], ['IND', 'LKA', -10], ['VEN', 'COL', -10], ['CHL', 'BOL', -20], ['SYR', 'JOR', -10], ['EGY', 'LBY', -20],
  ['YEM', 'YMD', 10], ['SAU', 'YMD', -20], ['KOR', 'JPN', 0],
  // Friendships
  ['USA', 'GBR', 40], ['USA', 'ISR', 45], ['USA', 'DEU', 35], ['USA', 'JPN', 30], ['USA', 'KOR', 35], ['USA', 'TWN', 30],
  ['USA', 'SAU', 30], ['USA', 'EGY', 25], ['USA', 'PAK', 15], ['USA', 'CAN', 25], ['USA', 'AUS', 35], ['USA', 'PHL', 25],
  ['USA', 'MEX', 5], ['USA', 'KWT', 15], ['FRA', 'DEU', 30], ['GBR', 'AUS', 30], ['GBR', 'CAN', 30], ['GBR', 'NZL', 30],
  ['AUS', 'NZL', 40], ['RUS', 'CUB', 40], ['RUS', 'VNM', 40], ['RUS', 'IND', 40], ['RUS', 'SYR', 30], ['RUS', 'PRK', 25],
  ['RUS', 'AFG', 40], ['RUS', 'MNG', 50], ['RUS', 'ETH', 20], ['RUS', 'AGO', 30], ['RUS', 'LAO', 30], ['RUS', 'YMD', 30],
  ['RUS', 'IRQ', 20], ['RUS', 'LBY', 15], ['RUS', 'DDR', 20], ['RUS', 'FIN', 15], ['CUB', 'AGO', 40], ['CHN', 'PAK', 45],
  ['CHN', 'PRK', 35], ['SAU', 'KWT', 40], ['SAU', 'PAK', 30], ['IRQ', 'JOR', 30], ['SYR', 'IRN', 30], ['IND', 'BTN', 40],
  ['ISR', 'ZAF', 20], ['DEU', 'AUT', 25], ['VNM', 'LAO', 40], ['VNM', 'KHM', 30], ['EGY', 'SAU', 20], ['FRA', 'CIV', 25],
  ['FRA', 'SEN', 25], ['BRA', 'ARG', 10], ['TUR', 'USA', 25], ['DEU', 'DDR', 25],
]);
swapEntries(TITLES, {
  RUS: 'General Secretary', DDR: 'Chairman', SRB: 'Prime Minister', DEU: 'Chancellor', YMD: 'General Secretary', YEM: 'President',
  CHN: 'General Secretary', ALB: 'First Secretary', MNG: 'General Secretary', IRQ: 'President', SYR: 'President', LBY: 'Brotherly Leader',
  AFG: 'President', ETH: 'President', CZE: 'President', POL: 'President', HUN: 'Prime Minister', BGR: 'President', ROU: 'President',
});

// ---------- Regimes ----------
const RED = { borderEnforcement: 3, deportations: 2, pressFreedom: 3, surveillance: 3, stateOwnership: 4, capitalControls: 4, immigration: 0, foreignInvestment: 3, unionRights: 1, competition: 0, healthcare: 3, tuition: 3, policeSize: 3, drugPolicy: 0, refugees: 0, skilledVisas: 0, foreignBuyers: 2, tariffs: 20 };
const OPENING = { ...RED, pressFreedom: 2, surveillance: 2, foreignInvestment: 2, capitalControls: 3 };
const STRONGMAN = { borderEnforcement: 2, deportations: 2, pressFreedom: 3, surveillance: 3, stateOwnership: 3, capitalControls: 3, immigration: 0, foreignInvestment: 2, unionRights: 0, competition: 1, policeSize: 4, policeArms: 4, profiling: 3, mandatoryMinimums: 3, drugPolicy: 0, refugees: 0 };
const regime = (type, ruling, title, lead, age, seats, control, econ, laws, extra = {}) => ({ type, ruling, title, lead, age, seats, control, econ, laws, ...extra });
export const REGIMES_1990 = {
  RUS: regime('oneParty', 'Communist Party of the Soviet Union', 'General Secretary', 'reform', 58,
    { reform: 34, hard: 26, army: 16, security: 14, tech: 10 }, { police: 2, censor: 1, cult: 10, prisoners: 1000 },
    { plan: 'heavy', black: 0.15, markets: false, nuke: 3 }, OPENING),
  CHN: regime('oneParty', 'Chinese Communist Party', 'General Secretary', 'hard', 63,
    { hard: 34, tech: 22, army: 18, security: 16, reform: 10 }, { police: 3, censor: 3, cult: 30, prisoners: 50000 },
    { plan: 'heavy', black: 0.08, markets: true, nuke: 3 }, { ...RED, stateOwnership: 3, foreignInvestment: 2 }),
  PRK: regime('totalitarian', "Workers' Party of Korea", 'Great Leader', 'hard', 77,
    { hard: 36, army: 28, security: 24, tech: 8, reform: 4 }, { police: 3, censor: 3, cult: 98, prisoners: 150000 },
    { plan: 'military', black: 0.1, patron: 'RUS', aid: 5 }, { ...RED, policeArms: 4, profiling: 3, mandatoryMinimums: 3 }, { imf: false }),
  CUB: regime('oneParty', 'Communist Party of Cuba', 'First Secretary', 'hard', 63,
    { hard: 38, army: 26, security: 16, reform: 12, tech: 8 }, { police: 2, censor: 3, cult: 60, prisoners: 3000 },
    { plan: 'farm', black: 0.15, patron: 'RUS', aid: 15 }, { ...RED, healthcare: 4 }, { imf: false }),
  VNM: regime('oneParty', 'Communist Party of Vietnam', 'General Secretary', 'reform', 74,
    { reform: 30, hard: 26, army: 20, security: 14, tech: 10 }, { police: 2, censor: 3, cult: 30, prisoners: 5000 },
    { plan: 'farm', black: 0.2, markets: true, patron: 'RUS', aid: 5 }, OPENING),
  LAO: regime('oneParty', 'Lao People’s Revolutionary Party', 'General Secretary', 'hard', 69,
    { hard: 34, army: 26, reform: 20, security: 12, tech: 8 }, { police: 2, censor: 3, cult: 20, prisoners: 1000 },
    { plan: 'farm', black: 0.2, markets: true, patron: 'RUS', aid: 8 }, OPENING),
  DDR: regime('oneParty', 'Socialist Unity Party (SED-PDS)', 'Chairman', 'reform', 62,
    { reform: 44, tech: 18, hard: 16, security: 12, army: 10 }, { police: 1, censor: 1, cult: 0, prisoners: 0 },
    { plan: 'consumer', black: 0.1, markets: false, patron: 'RUS', aid: 1 }, { ...OPENING, pressFreedom: 1, surveillance: 2, borderEnforcement: 1 }),
  SRB: regime('oneParty', 'League of Communists of Yugoslavia', 'Prime Minister', 'reform', 65,
    { reform: 36, hard: 22, army: 22, security: 10, tech: 10 }, { police: 2, censor: 1, cult: 5, prisoners: 500 },
    { plan: 'consumer', black: 0.15, markets: true }, { ...OPENING, borderEnforcement: 1, foreignInvestment: 1, stateOwnership: 3 }),
  BGR: regime('oneParty', 'Bulgarian Communist Party', 'President', 'reform', 53,
    { reform: 40, hard: 22, security: 16, army: 12, tech: 10 }, { police: 2, censor: 1, cult: 0, prisoners: 200 },
    { plan: 'heavy', black: 0.15, patron: 'RUS', aid: 2 }, OPENING),
  ALB: regime('totalitarian', 'Party of Labour of Albania', 'First Secretary', 'hard', 64,
    { hard: 40, security: 26, army: 22, reform: 8, tech: 4 }, { police: 3, censor: 3, cult: 70, prisoners: 30000 },
    { plan: 'farm', black: 0.1 }, { ...RED, policeArms: 4 }, { imf: false }),
  MNG: regime('oneParty', 'Mongolian People’s Revolutionary Party', 'General Secretary', 'reform', 61,
    { reform: 38, hard: 26, army: 14, security: 12, tech: 10 }, { police: 2, censor: 2, cult: 5, prisoners: 200 },
    { plan: 'farm', black: 0.1, patron: 'RUS', aid: 25 }, OPENING),
  AFG: regime('oneParty', "People's Democratic Party of Afghanistan", 'President', 'army', 43,
    { army: 34, security: 30, hard: 20, reform: 10, tech: 6 }, { police: 3, censor: 3, cult: 20, prisoners: 15000 },
    { plan: 'military', black: 0.4, patron: 'RUS', aid: 30 }, STRONGMAN),
  ETH: regime('totalitarian', "Workers' Party of Ethiopia", 'President', 'army', 52,
    { army: 40, hard: 28, security: 20, tech: 8, reform: 4 }, { police: 3, censor: 3, cult: 50, prisoners: 20000 },
    { plan: 'military', black: 0.3, patron: 'RUS', aid: 8 }, { ...RED, policeArms: 4 }),
  YMD: regime('oneParty', 'Yemeni Socialist Party', 'General Secretary', 'reform', 52,
    { reform: 32, hard: 28, army: 20, security: 12, tech: 8 }, { police: 2, censor: 3, cult: 10, prisoners: 1000 },
    { plan: 'consumer', black: 0.2, patron: 'RUS', aid: 10 }, OPENING),
  IRQ: regime('totalitarian', 'Arab Socialist Baʿath Party', 'President', 'security', 52,
    { security: 38, army: 30, hard: 20, tech: 8, reform: 4 }, { police: 3, censor: 3, cult: 95, prisoners: 50000 },
    { plan: 'military', black: 0.1 }, STRONGMAN),
  SYR: regime('totalitarian', 'Arab Socialist Baʿath Party', 'President', 'security', 59,
    { security: 36, army: 32, hard: 18, tech: 8, reform: 6 }, { police: 3, censor: 3, cult: 85, prisoners: 17000 },
    { plan: 'military', black: 0.2, patron: 'RUS', aid: 3 }, STRONGMAN),
  LBY: regime('totalitarian', 'Revolutionary Committees', 'Brotherly Leader', 'security', 47,
    { security: 38, army: 30, hard: 22, tech: 6, reform: 4 }, { police: 3, censor: 3, cult: 90, prisoners: 3000 },
    { plan: 'consumer', black: 0.1 }, { ...STRONGMAN, fuelSubsidies: 3 }),
  AGO: regime('oneParty', 'MPLA – Party of Labour', 'President', 'army', 47,
    { army: 34, hard: 26, security: 18, reform: 12, tech: 10 }, { police: 2, censor: 3, cult: 20, prisoners: 2000 },
    { plan: 'military', black: 0.3, patron: 'RUS', aid: 5 }, RED),
  MOZ: regime('oneParty', 'FRELIMO', 'President', 'reform', 56,
    { reform: 30, army: 28, hard: 20, security: 12, tech: 10 }, { police: 2, censor: 2, cult: 10, prisoners: 1000 },
    { plan: 'farm', black: 0.3, patron: 'RUS', aid: 10 }, OPENING),
  KHM: regime('oneParty', "Kampuchean People's Revolutionary Party", 'Prime Minister', 'army', 38,
    { army: 32, security: 24, hard: 22, reform: 14, tech: 8 }, { police: 2, censor: 3, cult: 10, prisoners: 3000 },
    { plan: 'farm', black: 0.3, patron: 'VNM', aid: 10 }, RED),
  MMR: regime('totalitarian', 'State Law and Order Restoration Council', 'Chairman', 'army', 57,
    { army: 48, security: 24, hard: 18, tech: 6, reform: 4 }, { police: 3, censor: 3, cult: 20, prisoners: 2000 },
    { plan: 'military', black: 0.35 }, STRONGMAN),
  COD: regime('totalitarian', 'Popular Movement of the Revolution', 'President', 'security', 59,
    { security: 34, army: 32, hard: 20, tech: 8, reform: 6 }, { police: 3, censor: 3, cult: 85, prisoners: 5000 },
    { plan: 'consumer', black: 0.5 }, STRONGMAN),
};
swapEntries(REGIMES, { ...Object.fromEntries(Object.keys(REGIMES).map((k) => [k, undefined])), ...REGIMES_1990 });
swapArray(NO_ELECTIONS, [
  ...Object.keys(REGIMES_1990), 'IRN', 'SAU', 'ARE', 'QAT', 'KWT', 'OMN', 'BHR', 'BRN', 'YEM', 'EGY', 'SOM', 'SDN', 'KEN', 'TZA',
  'ZMB', 'MWI', 'MLI', 'NER', 'TCD', 'CAF', 'GAB', 'COG', 'TGO', 'BEN', 'BFA', 'GIN', 'GNQ', 'CIV', 'MRT', 'DZA', 'TUN', 'MAR',
  'JOR', 'IDN', 'HTI', 'SWZ', 'ESW', 'VAT', 'MCO', 'LIE', 'RWA', 'BDI', 'UGA', 'SLE', 'LBR', 'GHA', 'NGA', 'FJI', 'BGD', 'ZAF',
  'CMR', 'SUR', 'GNB', 'DJI', 'SYC',
]);

// ---------- Leaders (parodies of January 1990's) ----------
swapEntries(PARODY_LEADERS, {
  ...Object.fromEntries(Object.keys(PARODY_LEADERS).map((k) => [k, undefined])),
  USA: ['George Bushel'], CAN: ['Brian Mulrooney', 'Prime Minister'], MEX: ['Carlos Salinas de Gotcha'], BRA: ['José Sarnot'],
  ARG: ['Carlos Menemium'], CHL: ['Augusto Pinochip'], CUB: ['Fidel Castrolo'], NIC: ['Daniel Ortegular'], PAN: ['Guillermo Endarable'],
  COL: ['Virgilio Barcode'], VEN: ['Carlos Andrés Perez-ident'], PER: ['Alan Garciao'],
  GBR: ['Margaret Snatcher', 'Prime Minister'], FRA: ['François Mitterbland'], DEU: ['Helmut Coal', 'Chancellor'], ITA: ['Giulio Andreottimist', 'Prime Minister'],
  ESP: ['Felipe González-Pleasant', 'Prime Minister'], PRT: ['Aníbal Cavaco Silver', 'Prime Minister'], NLD: ['Ruud Lubbers-Rubbers', 'Prime Minister'],
  BEL: ['Wilfried Martini', 'Prime Minister'], SWE: ['Ingvar Carlsonic', 'Prime Minister'], IRL: ['Charles Haughtey', 'Taoiseach'],
  GRC: ['Xenophon Zolotax', 'Prime Minister'], AUT: ['Franz Vranitzkyish', 'Chancellor'], CHE: ['Arnold Koller-Collar'],
  POL: ['Wojciech Jaruzelsky'], CZE: ['Václav Havelock'], HUN: ['Miklós Némethless', 'Prime Minister'], ROU: ['Ion Iliescape'],
  BGR: ['Petar Mladenough'], DDR: ['Hans Modrowsy', 'Chairman'], SRB: ['Ante Markovictory', 'Prime Minister'], ALB: ['Ramiz Alialias'],
  RUS: ['Mikhail Gorbachop', 'General Secretary'], CHN: ['Jiang Zemang', 'General Secretary'], JPN: ['Toshiki Kaifoo', 'Prime Minister'],
  KOR: ['Roh Tae-woe'], PRK: ['Kim Il-sun', 'Great Leader'], TWN: ['Lee Teng-hue'], VNM: ['Nguyen Van Linger', 'General Secretary'],
  MNG: ['Jambyn Batmönkhey', 'General Secretary'], IND: ['V. P. Singalong', 'Prime Minister'], PAK: ['Benazir Bhuttontop', 'Prime Minister'],
  AFG: ['Mohammad Najibullahbye'], ISR: ['Yitzhak Shamirror', 'Prime Minister'], EGY: ['Hosni Mubarrack'], SAU: ['Fahd bin Abdulaway', 'King'],
  IRQ: ['Saddam Hussane'], IRN: ['Ali Khamenope', 'Supreme Leader'], SYR: ['Hafez al-Asset'], LBY: ['Muammar Gaddafty', 'Brotherly Leader'],
  JOR: ['King Husseinsible', 'King'], KWT: ['Jaber al-Sabahbah', 'Emir'], TUR: ['Turgut Özalright'], ZAF: ['F. W. de Clerk'],
  NGA: ['Ibrahim Babangidle', 'General'], ETH: ['Mengistu Haile Marigold'], KEN: ['Daniel arap Moinot'], COD: ['Mobutu Sese Seekout'],
  ZWE: ['Robert Mugabbe', 'Prime Minister'], AUS: ['Bob Hawkward', 'Prime Minister'], NZL: ['Geoffrey Palmolive', 'Prime Minister'],
  PHL: ['Corazon Aquinot'], IDN: ['Suhartless'], THA: ['Chatichai Choonhavanilla', 'Prime Minister'], SGP: ['Lee Kuan Yewnique', 'Prime Minister'],
  MYS: ['Mahathir Mohamadder', 'Prime Minister'], YMD: ['Ali Salem al-Beidough', 'General Secretary'], YEM: ['Ali Abdullah Salehman'],
});

// ---------- Real parties (January 1990) ----------
const P = (id, name, short, color, base, lr, seats, poll, blurb, extra = {}) => ({ id, name, short, color, base, lr, seats, poll, blurb, ...extra });
swapEntries(REAL_SYSTEMS, {
  ...Object.fromEntries(Object.keys(REAL_SYSTEMS).map((k) => [k, undefined])),
  USA: { chamber: 'House of Representatives', electionEvery: 24, firstElection: 10, parties: [
    P('dem', 'Democratic Party', 'D', '#3b7be0', 'workers', 3.5, 260, 49, 'Centre-left: protect Social Security, more for schools and the poor, a smaller defence budget now the Cold War is ending.'),
    P('rep', 'Republican Party', 'R', '#e0362c', 'liberty', 7, 175, 46, 'Conservative: no new taxes, a strong defence, less regulation, free trade.', { governing: true }),
  ] },
  CAN: { chamber: 'House of Commons', electionEvery: 48, firstElection: 45, parties: [
    P('con', 'Progressive Conservative Party', 'PC', '#2c5fb0', 'liberty', 6.5, 169, 30, 'Free trade with the US, a new sales tax (the GST), and a deal to bring Quebec into the constitution.', { governing: true }),
    P('lib', 'Liberal Party', 'LPC', '#d71920', 'centre', 4.5, 83, 42, 'Centrist: against the GST, for public healthcare and a strong federal government.'),
    P('ndp', 'New Democratic Party', 'NDP', '#f58220', 'workers', 2.5, 43, 22, "Social democrats: workers' rights, public services, against free trade."),
  ] },
  GBR: { chamber: 'House of Commons', electionEvery: 60, firstElection: 27, parties: [
    P('con', 'Conservative Party', 'Con', '#0087dc', 'liberty', 7.5, 376, 35, 'Privatisation, low taxes, curbs on the unions, the poll tax, wary of a federal Europe.', { governing: true }),
    P('lab', 'Labour Party', 'Lab', '#e4003b', 'workers', 3.5, 229, 48, 'Scrap the poll tax, invest in the health service, a minimum wage, closer to Europe.'),
    P('ld', 'Liberal Democrats', 'LD', '#faa61a', 'centre', 4.5, 22, 9, 'Electoral reform, a federal Britain in a federal Europe, a penny on income tax for schools.'),
    P('snp', 'Scottish National Party', 'SNP', '#fdf38e', 'workers', 3.5, 3, 3, 'Independence for Scotland in Europe.'),
    P('green', 'Green Party', 'Grn', '#02a95b', 'green', 2, 0, 5, 'The environment first: after its surge at the 1989 European election, it wants seats at home.'),
  ] },
  FRA: { chamber: 'National Assembly', electionEvery: 60, firstElection: 38, parties: [
    P('ps', 'Parti Socialiste', 'PS', '#ff8080', 'workers', 3, 275, 36, 'Mitterrand’s party: the welfare state, a minimum income, Europe, and a mixed economy.', { governing: true }),
    P('rpr', 'Rassemblement pour la République', 'RPR', '#0066cc', 'liberty', 7, 130, 22, 'The Gaullists: privatisation, lower taxes, order and a strong France.'),
    P('udf', 'Union pour la Démocratie Française', 'UDF', '#00a1e0', 'centre', 6, 130, 18, 'Liberal and Christian-democratic centre-right: pro-Europe and pro-market.'),
    P('pcf', 'Parti Communiste Français', 'PCF', '#cc2443', 'workers', 1, 25, 9, 'Communists: nationalise, raise wages, leave NATO.'),
    P('fn', 'Front National', 'FN', '#3a5fc8', 'national', 9, 1, 12, 'Far right: stop immigration, law and order, France first.'),
  ] },
  DEU: { chamber: 'Bundestag', electionEvery: 48, firstElection: 11, parties: [
    P('union', 'CDU/CSU', 'Union', '#9a9a9a', 'centre', 6.5, 223, 40, 'Kohl’s Christian Democrats: the social market economy, NATO, Europe, and German unity.', { governing: true }),
    P('spd', 'SPD', 'SPD', '#e3000f', 'workers', 3.5, 186, 38, 'Social democrats: workers’ rights and the welfare state; cautious about the cost of unity.'),
    P('fdp', 'FDP', 'FDP', '#ffed00', 'liberty', 6, 46, 9, 'Liberals: free markets, civil liberties, and Genscher’s foreign policy.', { governing: true }),
    P('gruene', 'Die Grünen', 'Grüne', '#1aa037', 'green', 2.5, 42, 8, 'Greens: close the nuclear plants, protect nature, disarm.'),
  ] },
  JPN: { chamber: 'House of Representatives', electionEvery: 48, firstElection: 1, parties: [
    P('ldp', 'Liberal Democratic Party', 'LDP', '#3ca324', 'centre', 6.5, 300, 46, 'In power since 1955: growth, close ties with the US, and the bureaucracy in charge. Hurt by the Recruit scandal.', { governing: true }),
    P('jsp', 'Japan Socialist Party', 'JSP', '#e0457b', 'workers', 3, 85, 24, 'Socialists: scrap the new consumption tax, pacifism, defend the constitution.'),
    P('komeito', 'Komeito', 'Komeito', '#f55881', 'centre', 5, 56, 8, 'Buddhist-backed centrists: welfare and clean politics.'),
    P('jcp', 'Japanese Communist Party', 'JCP', '#db001c', 'workers', 1, 26, 8, 'Communists: against the security treaty with the US and big business.'),
    P('dsp', 'Democratic Socialist Party', 'DSP', '#2f6fbf', 'centre', 5.5, 26, 5, 'Moderate social democrats backed by private-sector unions.'),
  ] },
});

// ---------- Armed forces ----------
swapArray(NUCLEAR, ['USA', 'RUS', 'CHN', 'GBR', 'FRA', 'ISR', 'ZAF']);
swapEntries(REAL_BASES, {
  ...Object.fromEntries(Object.keys(REAL_BASES).map((k) => [k, undefined])),
  USA: ['DEU', 'JPN', 'KOR', 'GBR', 'ITA', 'ESP', 'TUR', 'GRC', 'PHL', 'ISL', 'PAN', 'BHR', 'PRT', 'NLD', 'BEL'],
  GBR: ['DEU', 'CYP', 'BLZ', 'BRN', 'HKG'],
  FRA: ['DEU', 'DJI', 'SEN', 'CIV', 'GAB', 'TCD', 'CAF'],
  RUS: ['DDR', 'POL', 'CZE', 'HUN', 'MNG', 'VNM', 'CUB'],
});
// [defence spending % of GDP, troops]
const MIL_1990 = {
  USA: [5.2, 2100000], RUS: [12, 3400000], DEU: [2.8, 470000], DDR: [6, 170000], GBR: [4.0, 306000], FRA: [3.5, 550000],
  ITA: [2.1, 390000], ESP: [1.8, 260000], CHN: [2.5, 3000000], IND: [3.0, 1260000], PAK: [6.5, 550000], JPN: [1.0, 250000],
  KOR: [4.0, 750000], PRK: [20, 1100000], VNM: [8, 1050000], IRQ: [20, 1000000], IRN: [3, 500000], ISR: [12, 141000],
  EGY: [4.5, 450000], SYR: [15, 400000], SAU: [13, 70000], TUR: [3.5, 650000], GRC: [5.5, 200000], POL: [3, 300000],
  CZE: [4, 200000], HUN: [2.5, 95000], ROU: [4, 170000], BGR: [5, 130000], SRB: [4.5, 180000], CAN: [2.0, 87000],
  AUS: [2.3, 70000], BRA: [1.5, 300000], ARG: [2, 95000], CUB: [5, 180000], TWN: [5, 370000], ETH: [10, 400000],
  AGO: [18, 100000], ZAF: [4, 75000], LBY: [10, 85000], AFG: [10, 100000], YMD: [10, 27000], YEM: [6, 37000], KWT: [5, 20000],
  NGA: [1, 94000], NLD: [2.7, 100000], BEL: [2.4, 90000], SWE: [2.5, 64000], CHE: [1.8, 20000], FIN: [1.6, 31000],
  NOR: [3.0, 34000], DNK: [2.0, 30000], PRT: [2.7, 60000], AUT: [1.0, 45000], ALB: [5, 48000], MNG: [10, 25000],
  JOR: [12, 85000], LBN: [5, 20000], MAR: [4, 190000], DZA: [2, 125000], IDN: [1.5, 280000], THA: [2.6, 280000],
  MYS: [3, 130000], PHL: [2, 110000], SGP: [5, 55000], MMR: [4, 230000], KHM: [6, 110000], LAO: [7, 55000],
};
const militaryOver = {};
for (const [iso, [spend, troops]] of Object.entries(MIL_1990)) militaryOver[iso] = { ...(MILITARY[iso] || {}), spend, troops };
swapEntries(MILITARY, militaryOver);
const UNIVERSAL_1990 = ['FRA', 'DEU', 'DDR', 'ITA', 'ESP', 'GRC', 'PRT', 'BEL', 'NLD', 'NOR', 'SWE', 'FIN', 'AUT', 'CHE', 'TUR', 'POL',
  'CZE', 'HUN', 'ROU', 'BGR', 'SRB', 'RUS', 'ALB', 'PRK', 'KOR', 'ISR', 'TWN', 'SGP', 'IRN', 'IRQ', 'SYR', 'EGY', 'CUB', 'VNM', 'MNG',
  'ARG', 'CHL', 'ZAF', 'CYP', 'LAO', 'KHM', 'AFG', 'ETH', 'YMD', 'LBY', 'DZA', 'MAR', 'JOR'];
const SELECTIVE_1990 = ['DNK', 'CHN', 'BRA', 'MEX', 'THA', 'IDN', 'TUN', 'AGO', 'MOZ', 'SDN', 'PRY', 'ECU', 'PER', 'GTM', 'COL', 'VEN', 'BOL'];
swapArray(CONSCRIPTION.universal, UNIVERSAL_1990);
swapArray(CONSCRIPTION.selective, SELECTIVE_1990);

// ---------- Currencies ----------
// No euro yet: the European Monetary System's members kept their rates close to the Deutsche Mark,
// which stands in for the "EUR" anchor in a 1990 game.
swapArray(EURO_AREA, []);
swapEntries(ADOPTED, { MNE: undefined, XKX: undefined, TLS: undefined, ECU: undefined, SLV: undefined, ZWE: undefined, AND: 'EUR', MCO: 'EUR', SMR: 'EUR', VAT: 'EUR' });
swapEntries(PEGS, {
  FRA: 'EUR', ITA: 'EUR', BEL: 'EUR', NLD: 'EUR', LUX: 'EUR', DNK: 'EUR', IRL: 'EUR', ESP: 'EUR', AUT: 'EUR', HKG: 'USD',
  BIH: undefined, TKM: undefined, ERI: undefined, CUW: undefined,
});
swapEntries(ANCHORS, { EUR: 'Deutsche Mark' });
const CUR = (code, name, perUsd) => ({ code, name, perUsd });
const CUR_1990 = {
  DEU: CUR('DEM', 'Deutsche Mark', 1.62), FRA: CUR('FRF', 'French Franc', 5.45), ITA: CUR('ITL', 'Italian Lira', 1198),
  ESP: CUR('ESP', 'Spanish Peseta', 102), NLD: CUR('NLG', 'Dutch Guilder', 1.82), BEL: CUR('BEF', 'Belgian Franc', 33.4),
  AUT: CUR('ATS', 'Austrian Schilling', 11.4), IRL: CUR('IEP', 'Irish Pound', 0.6), PRT: CUR('PTE', 'Portuguese Escudo', 142),
  GRC: CUR('GRD', 'Greek Drachma', 158), FIN: CUR('FIM', 'Finnish Markka', 3.82), LUX: CUR('LUF', 'Luxembourg Franc', 33.4),
  MLT: CUR('MTL', 'Maltese Lira', 0.32), CYP: CUR('CYP', 'Cyprus Pound', 0.46), RUS: CUR('SUR', 'Soviet Rouble', 0.6),
  SRB: CUR('YUN', 'Yugoslav Dinar', 11.3), CZE: CUR('CSK', 'Czechoslovak Koruna', 17.9), DDR: CUR('DDM', 'Mark of the GDR', 4.4),
  YMD: CUR('YDD', 'South Yemeni Dinar', 0.46), YEM: CUR('YER', 'Yemeni Rial', 9.76), POL: CUR('PLZ', 'Polish Złoty', 9500),
  BGR: CUR('BGL', 'Bulgarian Lev', 0.8), ROU: CUR('ROL', 'Romanian Leu', 22), HUN: CUR('HUF', 'Hungarian Forint', 63),
  JPN: CUR('JPY', 'Japanese Yen', 145), GBR: CUR('GBP', 'Pound Sterling', 0.56), CHN: CUR('CNY', 'Renminbi', 4.78),
  ZAF: CUR('ZAR', 'South African Rand', 2.59), BRA: CUR('BRN', 'Cruzado Novo', 70), ARG: CUR('ARA', 'Austral', 4800),
};
const curOver = {};
for (const [iso, c] of Object.entries(CUR_1990)) curOver[iso] = { ...(CURRENCY_DATA[iso] || {}), ...c };
swapEntries(CURRENCY_DATA, curOver);
swapEntries(EXTRA, { BGR: undefined, VEN: { code: 'VEB', name: 'Bolívar', perUsd: 46, reserves: 1.2e10, imports: 20, exports: 30 } });

// ---------- Economies of the new countries ----------
const heavier = (s) => ({ ...s, industry: s.industry * 1.3, manuf: s.manuf * 1.4, services: s.services * 0.75, ict: 0 });
swapEntries(SECTOR_DATA, {
  DDR: heavier(SECTOR_DATA.CZE || SECTOR_DATA.DEU),
  YMD: { ...(SECTOR_DATA.YEM || {}), oil: 2 },
  RUS: heavier(SECTOR_DATA.RUS),
});

// ---------- Peoples ----------
const nat = (n, s, c, r, d, part, g, extra = {}) => ({ n, s, k: 'native', c, r, d, h: part, part, st: 'equal', sk: 0.3, g, i: 80, ...extra });
swapEntries(PEOPLES, {
  // Soviet census of 1989. `part`: the republic a nation would leave with.
  RUS: { m: { n: 'Russians', c: 'slav', r: 'christian' }, g: [
    nat('Ukrainians', 15.5, 'slav', 'christian', 'W', 'UKR', 40, { sk: 0.4, i: 85 }),
    nat('Uzbeks', 5.8, 'turkic', 'muslim', 'S', 'UZB', 30, { sk: 0.15 }),
    nat('Belarusians', 3.5, 'slav', 'christian', 'W', 'BLR', 20, { sk: 0.35, i: 90 }),
    nat('Kazakhs', 2.5, 'turkic', 'muslim', 'S', 'KAZ', 30, { sk: 0.2 }),
    nat('Azerbaijanis', 2.4, 'turkic', 'muslim', 'SW', 'AZE', 60, { sk: 0.2 }),
    { n: 'Tatars and Bashkirs', s: 3, k: 'native', c: 'turkic', r: 'muslim', d: 'W', st: 'equal', sk: 0.35, g: 30, i: 85 },
    nat('Armenians', 1.6, 'west', 'christian', 'SW', 'ARM', 65, { sk: 0.4 }),
    nat('Tajiks', 1.5, 'iran', 'muslim', 'S', 'TJK', 30, { sk: 0.1 }),
    nat('Georgians', 1.4, 'west', 'christian', 'SW', 'GEO', 70, { sk: 0.4 }),
    nat('Moldovans', 1.2, 'latin', 'christian', 'W', 'MDA', 55, { sk: 0.25 }),
    nat('Lithuanians', 1.1, 'west', 'christian', 'W', 'LTU', 85, { sk: 0.45, i: 70 }),
    nat('Turkmens', 1.0, 'turkic', 'muslim', 'S', 'TKM', 25, { sk: 0.1 }),
    nat('Kyrgyz', 0.9, 'turkic', 'muslim', 'S', 'KGZ', 30, { sk: 0.1 }),
    nat('Latvians', 0.5, 'west', 'christian', 'W', 'LVA', 80, { sk: 0.45, i: 70 }),
    nat('Estonians', 0.4, 'west', 'christian', 'W', 'EST', 85, { sk: 0.5, i: 70 }),
    { n: 'Peoples of the North Caucasus', s: 1.5, k: 'native', c: 'turkic', r: 'muslim', d: 'SW', st: 'tolerated', sk: 0.15, g: 50, i: 60 },
  ] },
  // Yugoslav census of 1991.
  SRB: { m: { n: 'Serbs', c: 'slav', r: 'christian' }, g: [
    nat('Croats', 19.7, 'slav', 'christian', 'NW', 'HRV', 70, { sk: 0.4 }),
    nat('Bosniaks', 10, 'slav', 'muslim', 'W', 'BIH', 40, { sk: 0.3 }),
    nat('Albanians', 9.3, 'west', 'muslim', 'S', 'XKX', 85, { st: 'discriminated', sk: 0.1, i: 45 }),
    nat('Slovenes', 7.5, 'slav', 'christian', 'NW', 'SVN', 65, { sk: 0.55 }),
    nat('Macedonians', 5.8, 'slav', 'christian', 'S', 'MKD', 40, { sk: 0.25 }),
    nat('Montenegrins', 2.3, 'slav', 'christian', 'SW', 'MNE', 15, { sk: 0.3, i: 90 }),
    { n: 'Hungarians', s: 1.9, k: 'native', c: 'west', r: 'christian', d: 'N', h: 'HUN', st: 'equal', sk: 0.4, g: 30, i: 80 },
  ] },
  CZE: { m: { n: 'Czechs', c: 'slav', r: 'secular' }, g: [
    nat('Slovaks', 31, 'slav', 'christian', 'E', 'SVK', 45, { sk: 0.35, i: 90 }),
    { n: 'Hungarians', s: 3.8, k: 'native', c: 'west', r: 'christian', d: 'E', h: 'HUN', st: 'equal', sk: 0.3, g: 30, i: 80 },
    { n: 'Roma', s: 1, k: 'native', c: 'sasia', r: 'christian', d: 'E', st: 'discriminated', sk: 0.05, g: 55, i: 35 },
  ] },
  DEU: { m: { n: 'Germans', c: 'west', r: 'christian' }, g: [
    { n: 'Turkish Germans', s: 2.7, k: 'imm', c: 'turkic', r: 'muslim', d: 'W', h: 'TUR', st: 'tolerated', a: 30, sk: 0.2, g: 35, i: 45 },
    { n: 'Yugoslavs', s: 1, k: 'imm', c: 'slav', r: 'christian', d: 'S', st: 'tolerated', a: 20, sk: 0.25, g: 25, i: 55 },
    { n: 'Italians and Greeks', s: 1.4, k: 'imm', c: 'latin', r: 'christian', d: 'W', st: 'equal', a: 20, sk: 0.3, g: 15, i: 70 },
    { n: 'Ethnic German returnees', s: 1.5, k: 'imm', c: 'west', r: 'christian', d: 'W', st: 'equal', a: 30, sk: 0.3, g: 15, i: 60 },
  ] },
  DDR: { m: { n: 'Germans', c: 'west', r: 'secular' }, g: [
    { n: 'Sorbs', s: 0.4, k: 'native', c: 'slav', r: 'christian', d: 'E', st: 'protected', sk: 0.3, g: 15, i: 90 },
    { n: 'Vietnamese contract workers', s: 0.4, k: 'imm', c: 'seasia', r: 'secular', d: 'E', st: 'tolerated', a: 60, sk: 0.1, g: 40, i: 25 },
  ] },
  ETH: { m: { n: 'Oromo', c: 'africa', r: 'muslim' }, g: [
    { n: 'Amhara', s: 28, k: 'native', c: 'africa', r: 'christian', d: 'N', st: 'equal', sk: 0.25, g: 25, i: 90 },
    nat('Eritreans', 6.5, 'africa', 'christian', 'N', 'ERI', 85, { st: 'persecuted', sk: 0.15, i: 50 }),
    { n: 'Tigrayans', s: 6, k: 'native', c: 'africa', r: 'christian', d: 'N', st: 'persecuted', sk: 0.15, g: 80, i: 65 },
    { n: 'Somalis', s: 6, k: 'native', c: 'africa', r: 'muslim', d: 'E', h: 'SOM', st: 'discriminated', sk: 0.1, g: 60, i: 60 },
  ] },
  SDN: { m: { n: 'Sudanese Arabs', c: 'arab', r: 'muslim' }, g: [
    nat('South Sudanese', 18, 'africa', 'christian', 'S', 'SSD', 85, { st: 'persecuted', sk: 0.05, i: 40 }),
    { n: 'Darfuri peoples', s: 12, k: 'native', c: 'africa', r: 'muslim', d: 'W', st: 'discriminated', sk: 0.05, g: 55, i: 60 },
    { n: 'Nuba and Beja', s: 7, k: 'native', c: 'africa', r: 'muslim', d: 'E', st: 'discriminated', sk: 0.05, g: 55, i: 60 },
  ] },
  IDN: { m: { n: 'Javanese', c: 'seasia', r: 'muslim' }, g: [
    { n: 'Sundanese', s: 15, k: 'native', c: 'seasia', r: 'muslim', d: 'W', st: 'equal', sk: 0.25, g: 12, i: 95 },
    { n: 'Chinese Indonesians', s: 2, k: 'native', c: 'easia', r: 'christian', d: 'W', st: 'discriminated', sk: 0.7, g: 45, i: 65 },
    nat('East Timorese', 0.4, 'seasia', 'christian', 'E', 'TLS', 90, { st: 'persecuted', sk: 0.05, i: 25 }),
    { n: 'Papuans', s: 1, k: 'native', c: 'indig', r: 'christian', d: 'E', st: 'discriminated', sk: 0.05, g: 65, i: 35 },
  ] },
  YMD: { m: { n: 'South Yemenis', c: 'arab', r: 'muslim' }, g: [] },
});

// Prisons and births in 1990: no state of exception in El Salvador (its civil war ended in 1992), Soviet camps
// still full, and many more babies almost everywhere. Family laws: Korea and Singapore were still trying to
// have fewer children; Hungary, Russia and Poland had not yet started paying for more.
swapEntries(PRISON_RATE, { SLV: 120, USA: 460, RUS: 600, CHN: 110, BRA: 100, TUR: 80, PHL: 40, ZAF: 300, KAZ: 600, BLR: 400, UKR: 400, GBR: 90, MEX: 100, COL: 90, ECU: 80, HND: 120 });
swapEntries(JUSTICE_LAWS, { SLV: { dueProcess: 1 }, HND: undefined, ECU: undefined, PHL: undefined, RUS: { dueProcess: 2 }, TUR: { dueProcess: 2 }, ZAF: { dueProcess: 2 } });
swapEntries(TFR, {
  KOR: 1.6, TWN: 1.8, HKG: 1.27, SGP: 1.83, CHN: 2.3, JPN: 1.54, ITA: 1.33, ESP: 1.36, POL: 2.0, UKR: 1.85,
  FIN: 1.78, CAN: 1.83, GRC: 1.4, DEU: 1.45, GBR: 1.83, FRA: 1.78, USA: 2.08, RUS: 1.9, THA: 2.1, CHL: 2.6,
  BRA: 2.8, MEX: 3.4, TUR: 3.0, ISR: 2.8, IND: 4.0, PAK: 6.0, NGA: 6.4, NER: 7.7, COD: 6.7, ETH: 7.2, EGY: 4.4,
  SLV: 4.0, ARG: 3.0, COL: 3.1, PER: 3.8, IRN: 4.8, SAU: 5.9, VNM: 3.6, IDN: 3.1, PHL: 4.3, BGD: 4.5, SWE: 2.13,
  NOR: 1.93, KAZ: 2.7, UZB: 4.1, MYS: 3.5, DZA: 4.7, MAR: 4.0, IRQ: 5.9, AFG: 7.5, ZAF: 3.7, KEN: 6.0, CUB: 1.8,
});
swapEntries(FAMILY_LAWS, { KOR: { childcare: 1 }, SGP: { familyHousing: 1 }, HUN: { familyTax: 1 }, RUS: undefined, POL: undefined, CHN: undefined, JPN: undefined });

// Trend growth in 1990: Japan before its lost decades, China and the tigers racing, the Soviet bloc collapsing.
swapEntries(TREND, { CHN: 0.095, JPN: 0.03, KOR: 0.075, IND: 0.055, DEU: 0.025, ITA: 0.018, FRA: 0.02, GBR: 0.022, USA: 0.03, RUS: -0.04, UKR: -0.06, POL: 0.02, VNM: 0.07, IDN: 0.065, THA: 0.07, MYS: 0.08, TUR: 0.04, BRA: 0.02, ARG: 0.035, IRN: 0.03, ETH: 0.03, NGA: 0.03, VEN: 0.02, SAU: 0.03, ARE: 0.05 });
