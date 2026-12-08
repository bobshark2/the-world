// Real-world blocs, trade agreements, sanctions and relationships (as of early 2026), for Realism mode.
// Simplified: a game's starting point, not a complete record.

const AFRICA = ['DZA', 'AGO', 'BEN', 'BWA', 'BFA', 'BDI', 'CPV', 'CMR', 'CAF', 'TCD', 'COM', 'COG', 'COD', 'CIV', 'DJI', 'EGY', 'GNQ', 'ERI', 'SWZ', 'ETH', 'GAB', 'GMB', 'GHA', 'GIN', 'GNB', 'KEN', 'LSO', 'LBR', 'LBY', 'MDG', 'MWI', 'MLI', 'MRT', 'MUS', 'MAR', 'MOZ', 'NAM', 'NER', 'NGA', 'RWA', 'STP', 'SEN', 'SYC', 'SLE', 'SOM', 'ZAF', 'SSD', 'SDN', 'TZA', 'TGO', 'TUN', 'UGA', 'ZMB', 'ZWE', 'ESH'];
const ASEAN = ['BRN', 'KHM', 'IDN', 'LAO', 'MYS', 'MMR', 'PHL', 'SGP', 'THA', 'VNM', 'TLS'];
export const EU = ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE'];

/**
 * kind: 'customs' (free trade inside, one shared tariff outside, deals made together),
 *       'trade' (free trade inside), 'military' (mutual defence), 'political' (cooperation).
 */
export const BLOCS = [
  { id: 'EU', name: 'European Union', short: 'EU', kind: 'customs', members: EU, blurb: 'A single market with a shared tariff, trade deals made together, and free movement.' },
  { id: 'NATO', name: 'North Atlantic Treaty Organization', short: 'NATO', kind: 'military', members: ['ALB', 'BEL', 'BGR', 'CAN', 'HRV', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'ISL', 'ITA', 'LVA', 'LTU', 'LUX', 'MNE', 'NLD', 'MKD', 'NOR', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE', 'TUR', 'GBR', 'USA'], blurb: 'Mutual defence: an attack on one is an attack on all.' },
  { id: 'USMCA', name: 'US–Mexico–Canada Agreement', short: 'USMCA', kind: 'trade', members: ['USA', 'MEX', 'CAN'], blurb: 'Free trade across North America.' },
  { id: 'ASEAN', name: 'Association of Southeast Asian Nations', short: 'ASEAN', kind: 'trade', members: ASEAN, blurb: 'Free trade and cooperation in Southeast Asia.' },
  { id: 'MERCOSUR', name: 'Mercosur', short: 'Mercosur', kind: 'customs', members: ['ARG', 'BRA', 'PRY', 'URY', 'BOL'], blurb: 'A South American customs union.' },
  { id: 'GCC', name: 'Gulf Cooperation Council', short: 'GCC', kind: 'customs', members: ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN'], blurb: 'A customs union of the Gulf monarchies.' },
  { id: 'EAEU', name: 'Eurasian Economic Union', short: 'EAEU', kind: 'customs', members: ['RUS', 'BLR', 'KAZ', 'KGZ', 'ARM'], blurb: 'A customs union of former Soviet states.' },
  { id: 'CSTO', name: 'Collective Security Treaty Organization', short: 'CSTO', kind: 'military', members: ['RUS', 'BLR', 'KAZ', 'KGZ', 'TJK'], blurb: 'A Russian-led defence alliance.' },
  { id: 'CPTPP', name: 'Comprehensive and Progressive Trans-Pacific Partnership', short: 'CPTPP', kind: 'trade', members: ['AUS', 'BRN', 'CAN', 'CHL', 'JPN', 'MYS', 'MEX', 'NZL', 'PER', 'SGP', 'VNM', 'GBR'], blurb: 'Free trade around the Pacific.' },
  { id: 'RCEP', name: 'Regional Comprehensive Economic Partnership', short: 'RCEP', kind: 'trade', members: [...ASEAN.filter((x) => x !== 'TLS'), 'CHN', 'JPN', 'KOR', 'AUS', 'NZL'], blurb: "The world's largest free trade area, across East Asia." },
  { id: 'AFCFTA', name: 'African Continental Free Trade Area', short: 'AfCFTA', kind: 'trade', members: AFRICA.filter((x) => !['ERI', 'ESH'].includes(x)), blurb: 'Free trade across Africa (still being phased in).', weak: true },
  { id: 'AU', name: 'African Union', short: 'AU', kind: 'political', members: AFRICA, blurb: 'Cooperation across Africa.' },
  { id: 'BRICS', name: 'BRICS', short: 'BRICS', kind: 'political', members: ['BRA', 'RUS', 'IND', 'CHN', 'ZAF', 'EGY', 'ETH', 'IRN', 'ARE', 'IDN'], blurb: 'A club of large emerging economies.' },
];

/**
 * What membership gives. trade: 'customs' | 'free' | null; dues: % of GDP paid into a shared budget,
 * which goes mostly to poorer members.
 */
const BENEFITS = {
  EU: { trade: 'customs', movement: true, dues: 1 },
  NATO: { defence: true },
  USMCA: { trade: 'free' },
  ASEAN: { trade: 'free' },
  MERCOSUR: { trade: 'customs' },
  GCC: { trade: 'customs', movement: true },
  EAEU: { trade: 'customs', movement: true },
  CSTO: { defence: true },
  CPTPP: { trade: 'free' },
  RCEP: { trade: 'free' },
  AFCFTA: { trade: 'free' },
  AU: {},
  BRICS: {},
};
const FORMER_USSR = ['RUS', 'BLR', 'UKR', 'MDA', 'GEO', 'ARM', 'AZE', 'KAZ', 'KGZ', 'TJK', 'TKM', 'UZB'];
const ARABIA = ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN', 'YEM', 'JOR', 'IRQ'];
const NORTH_AMERICA_PLUS = ['USA', 'CAN', 'MEX'];
/**
 * Who may apply (by stats), how many months talks take, and whether every member must agree.
 * `objects`: a member objects if its relations with you are below this.
 */
const JOINING = {
  EU: { who: (s) => s.region === 'Europe', why: 'Only European countries can join.', months: 48, unanimous: true, objects: 5 },
  NATO: { who: (s) => s.region === 'Europe' || s.subregion === 'Northern America', why: 'Only countries in Europe and North America can join.', months: 18, unanimous: true, objects: 0 },
  USMCA: { who: (s) => NORTH_AMERICA_PLUS.includes(s.iso3), why: 'Only for the US, Mexico and Canada.', months: 12, unanimous: true, objects: 0 },
  ASEAN: { who: (s) => s.subregion === 'South-eastern Asia', why: 'Only Southeast Asian countries can join.', months: 24, unanimous: true, objects: 0 },
  MERCOSUR: { who: (s) => s.region === 'Americas' && s.subregion !== 'Northern America', why: 'Only Latin American countries can join.', months: 24, unanimous: true, objects: 0 },
  GCC: { who: (s) => ARABIA.includes(s.iso3), why: 'Only Arabian Peninsula countries can join.', months: 24, unanimous: true, objects: 10 },
  EAEU: { who: (s) => FORMER_USSR.includes(s.iso3), why: 'Only former Soviet states can join.', months: 18, unanimous: true, objects: 0 },
  CSTO: { who: (s) => FORMER_USSR.includes(s.iso3), why: 'Only former Soviet states can join.', months: 12, unanimous: true, objects: 10 },
  CPTPP: { who: () => true, why: '', months: 24, unanimous: true, objects: 0 },
  RCEP: { who: (s) => ['Asia', 'Oceania'].includes(s.region) && s.subregion !== 'Western Asia', why: 'Only Asian and Pacific countries can join.', months: 24, unanimous: true, objects: -10 },
  AFCFTA: { who: (s) => s.region === 'Africa', why: 'Only African countries can join.', months: 6, unanimous: false, objects: -20 },
  AU: { who: (s) => s.region === 'Africa', why: 'Only African countries can join.', months: 6, unanimous: false, objects: -20 },
  BRICS: { who: () => true, why: '', months: 12, unanimous: true, objects: 10 },
};
/** Blocs you can't be in at the same time. */
export const EXCLUSIVE = [['NATO', 'CSTO']];
for (const b of BLOCS) Object.assign(b, { benefits: BENEFITS[b.id] || {}, joining: JOINING[b.id] });

/** "the EU", "NATO", "the European Union", "Mercosur"... (key: 'short' or 'name'). */
const NO_THE = { short: ['NATO', 'ASEAN', 'Mercosur', 'BRICS', 'AfCFTA'], name: ['Mercosur', 'BRICS'] };
export function the(b, key = 'short') {
  const v = b[key];
  return b.custom || !NO_THE[key].includes(v) ? `the ${v}` : v;
}
export const The = (b, key = 'short') => { const v = the(b, key); return v[0].toUpperCase() + v.slice(1); };

/** Kinds a bloc counts as, from its benefits. */
export function blocKinds(b) {
  const k = b.benefits || {};
  const out = [];
  if (k.trade === 'customs') out.push('customs');
  else if (k.trade === 'free') out.push('trade');
  if (k.defence) out.push('military');
  if (k.movement) out.push('movement');
  if (k.currency) out.push('currency');
  out.push('political');
  return out;
}
/** How much sharing a bloc warms relations. */
export function blocBonus(b) {
  const k = b.benefits || {};
  let v = k.trade === 'customs' ? 30 : k.trade === 'free' ? (b.weak ? 5 : 12) : 0;
  if (k.defence) v += 25;
  if (!v) v = 8;
  if (k.movement) v += 4;
  if (k.currency) v += 6;
  return v;
}
export const BLOC = Object.fromEntries(BLOCS.map((b) => [b.id, b]));

/** Trade agreements outside blocs. 'EU' stands for every EU member. */
export const DEALS = [
  ...['CHE', 'NOR', 'ISL', 'GBR', 'JPN', 'KOR', 'CAN', 'MEX', 'CHL', 'TUR', 'VNM', 'SGP', 'NZL', 'ISR', 'MAR', 'TUN', 'EGY', 'ZAF', 'UKR', 'GEO', 'MDA', 'SRB', 'ALB', 'MKD', 'MNE', 'BIH', 'COL', 'PER', 'ECU'].map((x) => ['EU', x]),
  ...['KOR', 'AUS', 'ISR', 'CHL', 'PER', 'COL', 'SGP', 'JOR', 'MAR', 'BHR', 'OMN', 'PAN', 'GTM', 'HND', 'SLV', 'NIC', 'CRI', 'DOM'].map((x) => ['USA', x]),
  ...['AUS', 'NZL', 'KOR', 'CHL', 'PAK', 'PER', 'CRI', 'CHE', 'ISL', 'GEO', 'MDV', 'MUS', 'SRB', 'NIC', 'ECU'].map((x) => ['CHN', x]),
  ...['ARE', 'AUS', 'JPN', 'KOR', 'LKA', 'NPL', 'BTN', 'MUS', 'GBR'].map((x) => ['IND', x]),
  ...['AUS', 'NZL', 'JPN', 'KOR', 'CHE', 'NOR', 'ISL', 'ISR', 'TUR', 'MEX', 'CHL', 'SGP', 'VNM', 'CAN', 'UKR', 'MAR', 'EGY'].map((x) => ['GBR', x]),
  ['JPN', 'AUS'], ['JPN', 'CHE'], ['KOR', 'AUS'], ['KOR', 'CAN'], ['AUS', 'NZL'], ['CHE', 'JPN'], ['TUR', 'GBR'], ['ISR', 'ARE'], ['MEX', 'JPN'],
];

/** Sanctions in force: [sanctioning, target]. 'WEST' = EU members plus these allies. */
const WEST = [...EU, 'USA', 'GBR', 'CAN', 'JPN', 'AUS', 'NZL', 'KOR', 'CHE', 'NOR', 'ISL'];
export const SANCTIONS = [
  ...WEST.flatMap((w) => ['RUS', 'BLR', 'IRN', 'PRK'].map((t) => [w, t])),
  ['USA', 'CUB'], ['USA', 'VEN'], ['USA', 'SYR'], ['USA', 'MMR'], ['GBR', 'MMR'],
];

/** Notable relationships beyond blocs: [a, b, points]. Negative = rivals. */
export const TIES = [
  // Rivalries and conflicts
  ['RUS', 'UKR', -95], ['ISR', 'IRN', -95], ['KOR', 'PRK', -80], ['USA', 'PRK', -85], ['JPN', 'PRK', -75], ['USA', 'IRN', -80],
  ['IND', 'PAK', -70], ['ARM', 'AZE', -55], ['CHN', 'TWN', -65], ['SRB', 'XKX', -60], ['MAR', 'DZA', -50], ['SAU', 'IRN', -30],
  ['USA', 'CUB', -50], ['USA', 'VEN', -60], ['USA', 'RUS', -55], ['USA', 'CHN', -35], ['IND', 'CHN', -30], ['JPN', 'CHN', -25],
  ['CHN', 'PHL', -30], ['VNM', 'CHN', -15], ['GRC', 'TUR', -15], ['HUN', 'UKR', -25], ['CYP', 'TUR', -45], ['ETH', 'ERI', -35], ['EGY', 'ETH', -30],
  ['SDN', 'SSD', -25], ['COD', 'RWA', -50], ['AFG', 'PAK', -40], ['ISR', 'SYR', -60], ['ISR', 'LBN', -60], ['ISR', 'TUR', -45],
  ['ISR', 'DZA', -60], ['ISR', 'IRQ', -60], ['ISR', 'YEM', -80], ['ISR', 'LBY', -50], ['ISR', 'SAU', -15], ['ISR', 'QAT', -30],
  ['ISR', 'KWT', -40], ['ISR', 'TUN', -50], ['ISR', 'PAK', -50], ['ISR', 'MYS', -50], ['ISR', 'IDN', -40], ['IRN', 'ARE', -15],
  ['GBR', 'RUS', -50], ['UKR', 'BLR', -60], ['POL', 'BLR', -40], ['LTU', 'BLR', -50], ['LTU', 'CHN', -20], ['AUS', 'CHN', -10],
  ['VEN', 'GUY', -50], ['CHL', 'BOL', -10], ['COL', 'VEN', -15], ['KOR', 'JPN', -5], ['RUS', 'GEO', -50], ['RUS', 'MDA', -30],
  ['IRN', 'AZE', -25], ['TUR', 'ARM', -40], ['TUR', 'SYR', -20], ['QAT', 'BHR', -10], ['DZA', 'MLI', -25], ['NIC', 'USA', -40],
  // Close friendships
  ['USA', 'ISR', 45], ['USA', 'GBR', 30], ['USA', 'JPN', 30], ['USA', 'KOR', 30], ['USA', 'AUS', 35], ['USA', 'CAN', 15],
  ['USA', 'TWN', 35], ['USA', 'PHL', 25], ['USA', 'SAU', 20], ['USA', 'ARE', 20], ['USA', 'POL', 20], ['USA', 'UKR', 25],
  ['GBR', 'AUS', 30], ['GBR', 'CAN', 30], ['GBR', 'NZL', 30], ['AUS', 'NZL', 40], ['CAN', 'AUS', 20], ['GBR', 'UKR', 35],
  ['FRA', 'DEU', 20], ['DEU', 'POL', 5], ['UKR', 'POL', 25], ['UKR', 'LTU', 30], ['FIN', 'SWE', 25], ['NOR', 'SWE', 25],
  ['CHN', 'PAK', 45], ['CHN', 'RUS', 35], ['RUS', 'BLR', 55], ['RUS', 'PRK', 35], ['RUS', 'IRN', 30], ['CHN', 'PRK', 25],
  ['RUS', 'IND', 20], ['RUS', 'SRB', 25], ['RUS', 'VEN', 25], ['RUS', 'CUB', 25], ['CHN', 'IRN', 20], ['CHN', 'KHM', 35],
  ['CHN', 'LAO', 30], ['CHN', 'MMR', 20], ['TUR', 'AZE', 50], ['TUR', 'PAK', 30], ['TUR', 'QAT', 30], ['PAK', 'SAU', 35],
  ['SAU', 'ARE', 25], ['SAU', 'EGY', 25], ['ARE', 'EGY', 25], ['IND', 'JPN', 20], ['IND', 'USA', 15], ['IND', 'ARE', 20],
  ['IND', 'FRA', 20], ['IND', 'BTN', 40], ['IND', 'NPL', 15], ['JPN', 'AUS', 25], ['JPN', 'PHL', 20], ['KOR', 'AUS', 10],
  ['BRA', 'ARG', 15], ['MEX', 'USA', 0], ['ARG', 'USA', 15], ['IRN', 'SYR', 10], ['IRN', 'IRQ', 20], ['IRN', 'YEM', 20],
  ['DZA', 'RUS', 20], ['EGY', 'JOR', 20], ['ISR', 'EGY', 5], ['ISR', 'JOR', 5], ['ISR', 'ARE', 15], ['ISR', 'BHR', 10],
  ['ISR', 'MAR', 5], ['SRB', 'CHN', 20], ['HUN', 'RUS', 15], ['HUN', 'CHN', 15], ['KAZ', 'RUS', 25], ['NIC', 'RUS', 25],
];

/** What leaders are called (most others: President). */
const PRIME_MINISTER = ['GBR', 'CAN', 'AUS', 'NZL', 'IND', 'JPN', 'ITA', 'ESP', 'NLD', 'BEL', 'SWE', 'NOR', 'DNK', 'FIN', 'IRL', 'GRC', 'PRT', 'CZE', 'SVK', 'HUN', 'POL', 'ISR', 'PAK', 'BGD', 'THA', 'MYS', 'SGP', 'NPL', 'LKA', 'BTN', 'LUX', 'MLT', 'EST', 'LVA', 'LTU', 'HRV', 'SVN', 'BGR', 'ROU', 'ALB', 'MKD', 'MNE', 'SRB', 'GEO', 'ARM', 'ISL', 'JAM', 'TTO', 'BHS', 'BRB', 'FJI', 'PNG', 'ETH', 'IRQ', 'LBN', 'CAM', 'KHM', 'MUS', 'LSO', 'SLB', 'VUT', 'TON', 'WSM', 'BLZ', 'GRD', 'LCA', 'VCT', 'ATG', 'KNA', 'DMA', 'TUV', 'AND', 'CYM'];
export const TITLES = {
  DEU: 'Chancellor', AUT: 'Chancellor', SAU: 'King', MAR: 'King', JOR: 'King', ESW: 'King', SWZ: 'King',
  QAT: 'Emir', KWT: 'Emir', OMN: 'Sultan', BRN: 'Sultan', ARE: 'President', BHR: 'King',
  IRN: 'Supreme Leader', PRK: 'Supreme Leader', CHN: 'President', VNM: 'General Secretary', LAO: 'President', CUB: 'President',
  AFG: 'Supreme Leader', VAT: 'Pope', MCO: 'Prince', LIE: 'Prince',
};
export function leaderTitle(iso) {
  if (TITLES[iso]) return TITLES[iso];
  return PRIME_MINISTER.includes(iso) ? 'Prime Minister' : 'President';
}
