// Who lives in each country: the majority and the minorities that matter politically.
//
// Shares are rounded recent census or survey figures (% of the population). Groups:
//   n: name   s: share (%)   k: kind — 'native' (an old minority with its own homeland region),
//   'indig' (indigenous peoples), 'imm' (immigrants and their children)
//   c: culture   r: religion   d: where most live (compass side of the country, as in regions.js)
//   h: a country of their own kin, if any   st: how the state treats them in 2026
//   a: share of new arrivals who join this group (immigrant groups)   sk: share in middle or higher incomes
//   g: grievance in 2026 (0–100)   i: integration in 2026 (0–100)
// Countries not listed get a majority and an "immigrants" group sized from their wealth.
//
// Status: 'protected' | 'equal' | 'tolerated' | 'discriminated' | 'persecuted'.
// Cultures: west, slav, latin, arab, iran, turkic, sasia, easia, seasia, africa, jewish, indig.

/** Laws on integration a country starts with (People & integration policies). Others use their wealth. */
export const PEOPLE_LAWS = {
  USA: { integrationModel: 2, citizenship: 2, migrantBenefits: 1, integration: 1 },
  CAN: { integrationModel: 1, citizenship: 3, migrantBenefits: 2, integration: 2 },
  AUS: { integrationModel: 1, citizenship: 2, migrantBenefits: 2, integration: 2 },
  NZL: { integrationModel: 1, citizenship: 2, migrantBenefits: 2, integration: 2 },
  GBR: { integrationModel: 1, citizenship: 2, migrantBenefits: 1, integration: 1 },
  FRA: { integrationModel: 3, citizenship: 2, migrantBenefits: 2, integration: 1 },
  DEU: { integrationModel: 2, citizenship: 2, migrantBenefits: 3, integration: 2 },
  SWE: { integrationModel: 1, citizenship: 2, migrantBenefits: 3, integration: 2 },
  NOR: { integrationModel: 2, citizenship: 2, migrantBenefits: 3, integration: 2 },
  DNK: { integrationModel: 3, citizenship: 1, migrantBenefits: 1, integration: 2 },
  NLD: { integrationModel: 2, citizenship: 2, migrantBenefits: 2, integration: 2 },
  BEL: { integrationModel: 2, citizenship: 2, migrantBenefits: 2, integration: 1 },
  AUT: { integrationModel: 2, citizenship: 1, migrantBenefits: 2, integration: 2 },
  CHE: { integrationModel: 2, citizenship: 1, migrantBenefits: 1, integration: 1 },
  ITA: { integrationModel: 2, citizenship: 1, migrantBenefits: 1, integration: 1 },
  ESP: { integrationModel: 2, citizenship: 2, migrantBenefits: 1, integration: 1 },
  JPN: { integrationModel: 3, citizenship: 1, migrantBenefits: 1, integration: 1 },
  KOR: { integrationModel: 3, citizenship: 1, migrantBenefits: 1, integration: 1 },
  SAU: { integrationModel: 0, citizenship: 0, migrantBenefits: 0, integration: 0 },
  ARE: { integrationModel: 0, citizenship: 0, migrantBenefits: 0, integration: 0 },
  QAT: { integrationModel: 0, citizenship: 0, migrantBenefits: 0, integration: 0 },
  KWT: { integrationModel: 0, citizenship: 0, migrantBenefits: 0, integration: 0 },
  SGP: { integrationModel: 2, citizenship: 1, migrantBenefits: 0, integration: 1 },
  CHN: { integrationModel: 3, citizenship: 0, migrantBenefits: 0, integration: 0 },
  RUS: { integrationModel: 3, citizenship: 1, migrantBenefits: 0, integration: 0 },
  TUR: { integrationModel: 3, citizenship: 1, migrantBenefits: 1, integration: 0 },
  ISR: { integrationModel: 2, citizenship: 3, migrantBenefits: 2, integration: 2 },
  IND: { integrationModel: 1, citizenship: 1, migrantBenefits: 0, integration: 0 },
};

/** A country whose people largely descend from immigrants absorbs newcomers more easily. */
export const IMMIGRANT_NATIONS = ['USA', 'CAN', 'AUS', 'NZL', 'ARG', 'URY', 'BRA', 'CHL', 'ISR', 'SGP'];

export const PEOPLES = {
  // ---- The Americas ----
  USA: { m: { n: 'White Americans', c: 'west', r: 'christian' }, g: [
    { n: 'Hispanic and Latino Americans', s: 19, k: 'imm', c: 'latin', r: 'christian', d: 'SW', h: 'MEX', st: 'equal', a: 45, sk: 0.4, g: 30, i: 62 },
    { n: 'Black Americans', s: 12, k: 'native', c: 'west', r: 'christian', d: 'SE', st: 'equal', sk: 0.45, g: 38, i: 85 },
    { n: 'Asian Americans', s: 6, k: 'imm', c: 'easia', r: 'secular', d: 'W', st: 'equal', a: 30, sk: 0.75, g: 22, i: 66 },
    { n: 'Native Americans', s: 1, k: 'indig', c: 'indig', r: 'christian', d: 'W', st: 'equal', sk: 0.3, g: 48, i: 70 },
  ] },
  CAN: { m: { n: 'English Canadians', c: 'west', r: 'christian' }, g: [
    { n: 'French Canadians', s: 20, k: 'native', c: 'west', r: 'christian', d: 'E', st: 'protected', sk: 0.6, g: 25, i: 90 },
    { n: 'South Asian Canadians', s: 7, k: 'imm', c: 'sasia', r: 'sikh', d: 'S', h: 'IND', st: 'equal', a: 40, sk: 0.6, g: 18, i: 60 },
    { n: 'Chinese Canadians', s: 5, k: 'imm', c: 'easia', r: 'secular', d: 'W', h: 'CHN', st: 'equal', a: 20, sk: 0.7, g: 15, i: 62 },
    { n: 'First Nations, Métis and Inuit', s: 5, k: 'indig', c: 'indig', r: 'christian', d: 'N', st: 'protected', sk: 0.3, g: 50, i: 65 },
  ] },
  MEX: { m: { n: 'Mestizo Mexicans', c: 'latin', r: 'christian' }, g: [
    { n: 'Indigenous Mexicans', s: 15, k: 'indig', c: 'indig', r: 'christian', d: 'S', st: 'tolerated', sk: 0.15, g: 45, i: 70 },
    { n: 'Central American migrants', s: 1, k: 'imm', c: 'latin', r: 'christian', d: 'S', st: 'tolerated', a: 70, sk: 0.1, g: 40, i: 40 },
  ] },
  BRA: { m: { n: 'White Brazilians', c: 'latin', r: 'christian' }, g: [
    { n: 'Pardo Brazilians', s: 45, k: 'native', c: 'latin', r: 'christian', d: 'NE', st: 'equal', sk: 0.3, g: 30, i: 92 },
    { n: 'Black Brazilians', s: 10, k: 'native', c: 'latin', r: 'christian', d: 'E', st: 'equal', sk: 0.25, g: 40, i: 88 },
    { n: 'Indigenous peoples', s: 1, k: 'indig', c: 'indig', r: 'folk', d: 'NW', st: 'tolerated', sk: 0.1, g: 55, i: 45 },
    { n: 'Venezuelan migrants', s: 0.3, k: 'imm', c: 'latin', r: 'christian', d: 'N', h: 'VEN', st: 'equal', a: 60, sk: 0.3, g: 25, i: 45 },
  ] },
  ARG: { m: { n: 'Argentines', c: 'latin', r: 'christian' }, g: [
    { n: 'Paraguayan and Bolivian migrants', s: 3, k: 'imm', c: 'latin', r: 'christian', d: 'N', st: 'equal', a: 60, sk: 0.2, g: 25, i: 55 },
    { n: 'Indigenous peoples', s: 2, k: 'indig', c: 'indig', r: 'christian', d: 'N', st: 'equal', sk: 0.15, g: 40, i: 70 },
  ] },
  COL: { m: { n: 'Colombians', c: 'latin', r: 'christian' }, g: [
    { n: 'Afro-Colombians', s: 7, k: 'native', c: 'latin', r: 'christian', d: 'W', st: 'equal', sk: 0.2, g: 42, i: 85 },
    { n: 'Venezuelan migrants', s: 5, k: 'imm', c: 'latin', r: 'christian', d: 'E', h: 'VEN', st: 'equal', a: 80, sk: 0.25, g: 35, i: 40 },
    { n: 'Indigenous peoples', s: 4, k: 'indig', c: 'indig', r: 'christian', d: 'S', st: 'protected', sk: 0.1, g: 45, i: 60 },
  ] },
  PER: { m: { n: 'Mestizo Peruvians', c: 'latin', r: 'christian' }, g: [
    { n: 'Quechua and Aymara', s: 25, k: 'indig', c: 'indig', r: 'christian', d: 'S', st: 'tolerated', sk: 0.15, g: 48, i: 70 },
    { n: 'Venezuelan migrants', s: 4, k: 'imm', c: 'latin', r: 'christian', d: 'W', h: 'VEN', st: 'tolerated', a: 70, sk: 0.25, g: 38, i: 40 },
  ] },
  CHL: { m: { n: 'Chileans', c: 'latin', r: 'christian' }, g: [
    { n: 'Mapuche', s: 10, k: 'indig', c: 'indig', r: 'christian', d: 'S', st: 'tolerated', sk: 0.2, g: 55, i: 75 },
    { n: 'Venezuelan, Peruvian and Haitian migrants', s: 8, k: 'imm', c: 'latin', r: 'christian', d: 'N', st: 'equal', a: 80, sk: 0.25, g: 35, i: 45 },
  ] },
  VEN: { m: { n: 'Venezuelans', c: 'latin', r: 'christian' }, g: [
    { n: 'Afro-Venezuelans', s: 4, k: 'native', c: 'latin', r: 'christian', d: 'N', st: 'equal', sk: 0.15, g: 35, i: 88 },
    { n: 'Indigenous peoples', s: 3, k: 'indig', c: 'indig', r: 'folk', d: 'S', st: 'tolerated', sk: 0.1, g: 45, i: 55 },
  ] },
  BOL: { m: { n: 'Mestizo Bolivians', c: 'latin', r: 'christian' }, g: [
    { n: 'Quechua and Aymara', s: 40, k: 'indig', c: 'indig', r: 'christian', d: 'W', st: 'protected', sk: 0.2, g: 35, i: 75 },
  ] },
  CUB: { m: { n: 'Cubans', c: 'latin', r: 'secular' }, g: [
    { n: 'Afro-Cubans', s: 35, k: 'native', c: 'latin', r: 'secular', d: 'E', st: 'equal', sk: 0.2, g: 35, i: 92 },
  ] },
  // ---- Europe ----
  GBR: { m: { n: 'English', c: 'west', r: 'christian' }, g: [
    { n: 'Scots', s: 8, k: 'native', c: 'west', r: 'christian', d: 'N', st: 'protected', sk: 0.55, g: 30, i: 95 },
    { n: 'Welsh', s: 5, k: 'native', c: 'west', r: 'christian', d: 'W', st: 'protected', sk: 0.5, g: 20, i: 95 },
    { n: 'British South Asians', s: 7, k: 'imm', c: 'sasia', r: 'muslim', d: 'NW', st: 'equal', a: 35, sk: 0.45, g: 28, i: 62 },
    { n: 'Black Britons', s: 4, k: 'imm', c: 'africa', r: 'christian', d: 'SE', st: 'equal', a: 20, sk: 0.4, g: 32, i: 68 },
    { n: 'Eastern Europeans', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'E', st: 'equal', a: 15, sk: 0.4, g: 15, i: 60 },
  ] },
  IRL: { m: { n: 'Irish', c: 'west', r: 'christian' }, g: [
    { n: 'Recent immigrants', s: 12, k: 'imm', c: 'west', r: 'christian', d: 'E', st: 'equal', a: 100, sk: 0.55, g: 18, i: 55 },
    { n: 'Irish Travellers', s: 0.7, k: 'native', c: 'west', r: 'christian', d: 'W', st: 'tolerated', sk: 0.1, g: 50, i: 50 },
  ] },
  FRA: { m: { n: 'French', c: 'west', r: 'secular' }, g: [
    { n: 'North African French', s: 8, k: 'imm', c: 'arab', r: 'muslim', d: 'S', h: 'DZA', st: 'equal', a: 45, sk: 0.3, g: 42, i: 55 },
    { n: 'Sub-Saharan Africans', s: 4, k: 'imm', c: 'africa', r: 'muslim', d: 'N', st: 'equal', a: 30, sk: 0.25, g: 40, i: 48 },
    { n: 'Bretons and Corsicans', s: 5, k: 'native', c: 'west', r: 'christian', d: 'NW', st: 'equal', sk: 0.5, g: 22, i: 95 },
  ] },
  DEU: { m: { n: 'Germans', c: 'west', r: 'secular' }, g: [
    { n: 'Turkish Germans', s: 4, k: 'imm', c: 'turkic', r: 'muslim', d: 'W', h: 'TUR', st: 'equal', a: 10, sk: 0.35, g: 28, i: 60 },
    { n: 'Syrians, Afghans and Iraqis', s: 2.5, k: 'imm', c: 'arab', r: 'muslim', d: 'W', st: 'equal', a: 35, sk: 0.15, g: 35, i: 30 },
    { n: 'Poles and Romanians', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'E', st: 'equal', a: 25, sk: 0.4, g: 12, i: 62 },
    { n: 'Ukrainians and Russian Germans', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'E', st: 'equal', a: 30, sk: 0.4, g: 15, i: 55 },
  ] },
  ITA: { m: { n: 'Italians', c: 'west', r: 'christian' }, g: [
    { n: 'Romanians and Albanians', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'N', st: 'equal', a: 35, sk: 0.3, g: 20, i: 60 },
    { n: 'North and West Africans', s: 2.5, k: 'imm', c: 'africa', r: 'muslim', d: 'S', st: 'tolerated', a: 50, sk: 0.15, g: 40, i: 40 },
    { n: 'South Tyroleans', s: 0.5, k: 'native', c: 'west', r: 'christian', d: 'N', h: 'AUT', st: 'protected', sk: 0.6, g: 15, i: 92 },
  ] },
  ESP: { m: { n: 'Spaniards', c: 'west', r: 'christian' }, g: [
    { n: 'Catalans', s: 16, k: 'native', c: 'west', r: 'christian', d: 'NE', st: 'protected', sk: 0.55, g: 38, i: 90 },
    { n: 'Basques', s: 5, k: 'native', c: 'west', r: 'christian', d: 'N', st: 'protected', sk: 0.6, g: 25, i: 90 },
    { n: 'Latin Americans', s: 6, k: 'imm', c: 'latin', r: 'christian', d: 'E', st: 'equal', a: 55, sk: 0.35, g: 15, i: 72 },
    { n: 'Moroccans', s: 2, k: 'imm', c: 'arab', r: 'muslim', d: 'S', h: 'MAR', st: 'equal', a: 30, sk: 0.15, g: 35, i: 45 },
  ] },
  BEL: { m: { n: 'Flemish', c: 'west', r: 'christian' }, g: [
    { n: 'Walloons', s: 36, k: 'native', c: 'west', r: 'christian', d: 'S', st: 'protected', sk: 0.5, g: 25, i: 95 },
    { n: 'Moroccan and Turkish Belgians', s: 6, k: 'imm', c: 'arab', r: 'muslim', d: 'N', st: 'equal', a: 50, sk: 0.25, g: 40, i: 52 },
  ] },
  NLD: { m: { n: 'Dutch', c: 'west', r: 'secular' }, g: [
    { n: 'Turkish and Moroccan Dutch', s: 5, k: 'imm', c: 'arab', r: 'muslim', d: 'W', st: 'equal', a: 30, sk: 0.3, g: 35, i: 58 },
    { n: 'Surinamese and Antilleans', s: 3, k: 'imm', c: 'latin', r: 'christian', d: 'W', st: 'equal', a: 15, sk: 0.35, g: 25, i: 72 },
  ] },
  SWE: { m: { n: 'Swedes', c: 'west', r: 'secular' }, g: [
    { n: 'Middle Eastern Swedes', s: 7, k: 'imm', c: 'arab', r: 'muslim', d: 'S', st: 'equal', a: 45, sk: 0.25, g: 35, i: 45 },
    { n: 'Somalis and Eritreans', s: 1.5, k: 'imm', c: 'africa', r: 'muslim', d: 'S', st: 'equal', a: 20, sk: 0.1, g: 40, i: 35 },
    { n: 'Finns and Sámi', s: 3, k: 'native', c: 'west', r: 'secular', d: 'N', st: 'protected', sk: 0.5, g: 18, i: 92 },
  ] },
  NOR: { m: { n: 'Norwegians', c: 'west', r: 'secular' }, g: [
    { n: 'Poles and Lithuanians', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'S', st: 'equal', a: 40, sk: 0.4, g: 12, i: 58 },
    { n: 'Somalis, Syrians and Pakistanis', s: 4, k: 'imm', c: 'arab', r: 'muslim', d: 'S', st: 'equal', a: 40, sk: 0.2, g: 32, i: 45 },
    { n: 'Sámi', s: 1, k: 'indig', c: 'indig', r: 'christian', d: 'N', st: 'protected', sk: 0.45, g: 25, i: 88 },
  ] },
  DNK: { m: { n: 'Danes', c: 'west', r: 'secular' }, g: [
    { n: 'Middle Eastern Danes', s: 5, k: 'imm', c: 'arab', r: 'muslim', d: 'E', st: 'equal', a: 35, sk: 0.25, g: 35, i: 50 },
    { n: 'Eastern Europeans', s: 3, k: 'imm', c: 'slav', r: 'christian', d: 'W', st: 'equal', a: 45, sk: 0.4, g: 10, i: 60 },
  ] },
  CHE: { m: { n: 'German-speaking Swiss', c: 'west', r: 'christian' }, g: [
    { n: 'French-speaking Swiss', s: 22, k: 'native', c: 'west', r: 'christian', d: 'W', st: 'protected', sk: 0.6, g: 12, i: 97 },
    { n: 'Italian-speaking Swiss', s: 8, k: 'native', c: 'west', r: 'christian', d: 'S', st: 'protected', sk: 0.55, g: 12, i: 97 },
    { n: 'EU and Balkan immigrants', s: 18, k: 'imm', c: 'west', r: 'christian', d: 'N', st: 'equal', a: 80, sk: 0.55, g: 15, i: 65 },
  ] },
  AUT: { m: { n: 'Austrians', c: 'west', r: 'christian' }, g: [
    { n: 'Balkan and Turkish Austrians', s: 8, k: 'imm', c: 'slav', r: 'muslim', d: 'E', st: 'equal', a: 35, sk: 0.3, g: 25, i: 58 },
    { n: 'Syrians and Afghans', s: 2, k: 'imm', c: 'arab', r: 'muslim', d: 'E', st: 'equal', a: 30, sk: 0.12, g: 35, i: 30 },
  ] },
  POL: { m: { n: 'Poles', c: 'slav', r: 'christian' }, g: [
    { n: 'Ukrainians', s: 4, k: 'imm', c: 'slav', r: 'christian', d: 'E', h: 'UKR', st: 'equal', a: 80, sk: 0.35, g: 15, i: 55 },
    { n: 'Silesians', s: 1.5, k: 'native', c: 'slav', r: 'christian', d: 'SW', st: 'tolerated', sk: 0.45, g: 25, i: 92 },
  ] },
  HUN: { m: { n: 'Hungarians', c: 'west', r: 'christian' }, g: [
    { n: 'Roma', s: 7, k: 'native', c: 'sasia', r: 'christian', d: 'NE', st: 'tolerated', sk: 0.08, g: 55, i: 40 },
  ] },
  ROU: { m: { n: 'Romanians', c: 'west', r: 'christian' }, g: [
    { n: 'Hungarians', s: 6, k: 'native', c: 'west', r: 'christian', d: 'NW', h: 'HUN', st: 'protected', sk: 0.45, g: 30, i: 82 },
    { n: 'Roma', s: 3.5, k: 'native', c: 'sasia', r: 'christian', d: 'S', st: 'tolerated', sk: 0.07, g: 55, i: 40 },
  ] },
  BGR: { m: { n: 'Bulgarians', c: 'slav', r: 'christian' }, g: [
    { n: 'Turks', s: 8, k: 'native', c: 'turkic', r: 'muslim', d: 'SE', h: 'TUR', st: 'equal', sk: 0.25, g: 28, i: 75 },
    { n: 'Roma', s: 5, k: 'native', c: 'sasia', r: 'christian', d: 'NW', st: 'tolerated', sk: 0.07, g: 55, i: 40 },
  ] },
  SRB: { m: { n: 'Serbs', c: 'slav', r: 'christian' }, g: [
    { n: 'Hungarians', s: 3.5, k: 'native', c: 'west', r: 'christian', d: 'N', h: 'HUN', st: 'protected', sk: 0.4, g: 20, i: 85 },
    { n: 'Bosniaks', s: 2, k: 'native', c: 'slav', r: 'muslim', d: 'SW', st: 'equal', sk: 0.25, g: 32, i: 80 },
    { n: 'Roma', s: 2, k: 'native', c: 'sasia', r: 'christian', d: 'S', st: 'tolerated', sk: 0.07, g: 50, i: 40 },
  ] },
  GRC: { m: { n: 'Greeks', c: 'west', r: 'christian' }, g: [
    { n: 'Albanians', s: 4, k: 'imm', c: 'slav', r: 'muslim', d: 'NW', h: 'ALB', st: 'equal', a: 30, sk: 0.25, g: 20, i: 70 },
    { n: 'Asylum seekers from Syria and Afghanistan', s: 1, k: 'imm', c: 'arab', r: 'muslim', d: 'E', st: 'tolerated', a: 60, sk: 0.1, g: 45, i: 20 },
    { n: 'Muslims of Thrace', s: 1, k: 'native', c: 'turkic', r: 'muslim', d: 'NE', h: 'TUR', st: 'protected', sk: 0.2, g: 25, i: 75 },
  ] },
  UKR: { m: { n: 'Ukrainians', c: 'slav', r: 'christian' }, g: [
    { n: 'Russians', s: 15, k: 'native', c: 'slav', r: 'christian', d: 'E', h: 'RUS', st: 'equal', sk: 0.45, g: 35, i: 80 },
    { n: 'Crimean Tatars', s: 0.6, k: 'native', c: 'turkic', r: 'muslim', d: 'S', st: 'protected', sk: 0.3, g: 40, i: 70 },
    { n: 'Hungarians', s: 0.3, k: 'native', c: 'west', r: 'christian', d: 'W', h: 'HUN', st: 'tolerated', sk: 0.3, g: 40, i: 70 },
  ] },
  BLR: { m: { n: 'Belarusians', c: 'slav', r: 'christian' }, g: [
    { n: 'Russians', s: 8, k: 'native', c: 'slav', r: 'christian', d: 'E', h: 'RUS', st: 'equal', sk: 0.45, g: 10, i: 92 },
    { n: 'Poles', s: 3, k: 'native', c: 'slav', r: 'christian', d: 'W', h: 'POL', st: 'tolerated', sk: 0.3, g: 35, i: 80 },
  ] },
  EST: { m: { n: 'Estonians', c: 'west', r: 'secular' }, g: [
    { n: 'Russians', s: 22, k: 'native', c: 'slav', r: 'christian', d: 'NE', h: 'RUS', st: 'tolerated', sk: 0.35, g: 42, i: 55 },
  ] },
  LVA: { m: { n: 'Latvians', c: 'west', r: 'christian' }, g: [
    { n: 'Russians', s: 24, k: 'native', c: 'slav', r: 'christian', d: 'E', h: 'RUS', st: 'tolerated', sk: 0.35, g: 42, i: 58 },
  ] },
  LTU: { m: { n: 'Lithuanians', c: 'west', r: 'christian' }, g: [
    { n: 'Poles', s: 6, k: 'native', c: 'slav', r: 'christian', d: 'SE', h: 'POL', st: 'equal', sk: 0.35, g: 28, i: 78 },
    { n: 'Russians', s: 5, k: 'native', c: 'slav', r: 'christian', d: 'E', h: 'RUS', st: 'equal', sk: 0.4, g: 30, i: 75 },
  ] },
  MDA: { m: { n: 'Moldovans', c: 'west', r: 'christian' }, g: [
    { n: 'Russian speakers of Transnistria', s: 12, k: 'native', c: 'slav', r: 'christian', d: 'E', h: 'RUS', st: 'tolerated', sk: 0.3, g: 50, i: 60 },
    { n: 'Gagauz', s: 4, k: 'native', c: 'turkic', r: 'christian', d: 'S', st: 'protected', sk: 0.2, g: 35, i: 75 },
  ] },
  RUS: { m: { n: 'Russians', c: 'slav', r: 'christian' }, g: [
    { n: 'Tatars and Bashkirs', s: 5, k: 'native', c: 'turkic', r: 'muslim', d: 'W', st: 'equal', sk: 0.4, g: 22, i: 85 },
    { n: 'Peoples of the North Caucasus', s: 5, k: 'native', c: 'turkic', r: 'muslim', d: 'S', st: 'tolerated', sk: 0.2, g: 45, i: 60 },
    { n: 'Central Asian migrants', s: 4, k: 'imm', c: 'turkic', r: 'muslim', d: 'W', st: 'discriminated', a: 90, sk: 0.1, g: 50, i: 30 },
    { n: 'Ukrainians', s: 1.5, k: 'native', c: 'slav', r: 'christian', d: 'SW', h: 'UKR', st: 'tolerated', sk: 0.4, g: 35, i: 88 },
  ] },
  // ---- Middle East and North Africa ----
  TUR: { m: { n: 'Turks', c: 'turkic', r: 'muslim' }, g: [
    { n: 'Kurds', s: 18, k: 'native', c: 'iran', r: 'muslim', d: 'SE', st: 'tolerated', sk: 0.2, g: 55, i: 65 },
    { n: 'Syrian refugees', s: 4, k: 'imm', c: 'arab', r: 'muslim', d: 'S', h: 'SYR', st: 'tolerated', a: 70, sk: 0.1, g: 45, i: 30 },
    { n: 'Alevis', s: 10, k: 'native', c: 'turkic', r: 'muslim', d: 'E', st: 'tolerated', sk: 0.35, g: 35, i: 88 },
  ] },
  IRN: { m: { n: 'Persians', c: 'iran', r: 'muslim' }, g: [
    { n: 'Azerbaijanis', s: 16, k: 'native', c: 'turkic', r: 'muslim', d: 'NW', h: 'AZE', st: 'tolerated', sk: 0.35, g: 30, i: 85 },
    { n: 'Kurds', s: 10, k: 'native', c: 'iran', r: 'muslim', d: 'W', st: 'discriminated', sk: 0.2, g: 60, i: 65 },
    { n: 'Baloch', s: 2, k: 'native', c: 'iran', r: 'muslim', d: 'SE', st: 'discriminated', sk: 0.08, g: 65, i: 50 },
    { n: 'Arabs of Khuzestan', s: 2, k: 'native', c: 'arab', r: 'muslim', d: 'SW', st: 'discriminated', sk: 0.15, g: 55, i: 60 },
    { n: 'Afghan refugees', s: 4, k: 'imm', c: 'iran', r: 'muslim', d: 'E', h: 'AFG', st: 'discriminated', a: 90, sk: 0.05, g: 50, i: 40 },
  ] },
  IRQ: { m: { n: 'Arab Iraqis', c: 'arab', r: 'muslim' }, g: [
    { n: 'Kurds', s: 17, k: 'native', c: 'iran', r: 'muslim', d: 'N', st: 'protected', sk: 0.35, g: 40, i: 55 },
    { n: 'Turkmen', s: 3, k: 'native', c: 'turkic', r: 'muslim', d: 'N', h: 'TUR', st: 'tolerated', sk: 0.25, g: 40, i: 70 },
    { n: 'Assyrians and Yazidis', s: 1.5, k: 'native', c: 'arab', r: 'christian', d: 'NW', st: 'tolerated', sk: 0.2, g: 55, i: 60 },
  ] },
  SYR: { m: { n: 'Arab Syrians', c: 'arab', r: 'muslim' }, g: [
    { n: 'Kurds', s: 10, k: 'native', c: 'iran', r: 'muslim', d: 'NE', st: 'tolerated', sk: 0.2, g: 50, i: 55 },
    { n: 'Alawites', s: 11, k: 'native', c: 'arab', r: 'muslim', d: 'W', st: 'tolerated', sk: 0.3, g: 45, i: 85 },
    { n: 'Druze and Christians', s: 6, k: 'native', c: 'arab', r: 'christian', d: 'S', st: 'tolerated', sk: 0.35, g: 40, i: 80 },
  ] },
  ISR: { m: { n: 'Jewish Israelis', c: 'jewish', r: 'jewish' }, g: [
    { n: 'Arab citizens of Israel', s: 21, k: 'native', c: 'arab', r: 'muslim', d: 'N', st: 'tolerated', sk: 0.25, g: 48, i: 60 },
    { n: 'Haredi Jews', s: 13, k: 'native', c: 'jewish', r: 'jewish', d: 'E', st: 'protected', sk: 0.15, g: 20, i: 45 },
  ] },
  LBN: { m: { n: 'Lebanese', c: 'arab', r: 'muslim' }, g: [
    { n: 'Syrian refugees', s: 20, k: 'imm', c: 'arab', r: 'muslim', d: 'E', h: 'SYR', st: 'discriminated', a: 70, sk: 0.05, g: 55, i: 30 },
    { n: 'Palestinian refugees', s: 4, k: 'imm', c: 'arab', r: 'muslim', d: 'S', st: 'discriminated', a: 30, sk: 0.1, g: 60, i: 40 },
  ] },
  JOR: { m: { n: 'Jordanians', c: 'arab', r: 'muslim' }, g: [
    { n: 'Palestinian Jordanians', s: 30, k: 'imm', c: 'arab', r: 'muslim', d: 'W', st: 'equal', a: 30, sk: 0.4, g: 30, i: 80 },
    { n: 'Syrian refugees', s: 6, k: 'imm', c: 'arab', r: 'muslim', d: 'N', h: 'SYR', st: 'tolerated', a: 70, sk: 0.1, g: 45, i: 40 },
  ] },
  SAU: { m: { n: 'Saudi citizens', c: 'arab', r: 'muslim' }, g: [
    { n: 'South Asian workers', s: 25, k: 'imm', c: 'sasia', r: 'muslim', d: 'E', st: 'discriminated', a: 65, sk: 0.08, g: 40, i: 10 },
    { n: 'Arab and other expatriates', s: 13, k: 'imm', c: 'arab', r: 'muslim', d: 'W', st: 'tolerated', a: 35, sk: 0.5, g: 20, i: 25 },
    { n: 'Shia Saudis', s: 10, k: 'native', c: 'arab', r: 'muslim', d: 'E', st: 'discriminated', sk: 0.3, g: 50, i: 75 },
  ] },
  ARE: { m: { n: 'Emirati citizens', c: 'arab', r: 'muslim' }, g: [
    { n: 'South Asian workers', s: 60, k: 'imm', c: 'sasia', r: 'muslim', d: 'N', st: 'discriminated', a: 70, sk: 0.1, g: 35, i: 8 },
    { n: 'Western and Arab expatriates', s: 28, k: 'imm', c: 'west', r: 'christian', d: 'NE', st: 'tolerated', a: 30, sk: 0.8, g: 12, i: 20 },
  ] },
  QAT: { m: { n: 'Qatari citizens', c: 'arab', r: 'muslim' }, g: [
    { n: 'South Asian workers', s: 65, k: 'imm', c: 'sasia', r: 'muslim', d: 'E', st: 'discriminated', a: 75, sk: 0.08, g: 40, i: 5 },
    { n: 'Arab and Western expatriates', s: 23, k: 'imm', c: 'arab', r: 'muslim', d: 'E', st: 'tolerated', a: 25, sk: 0.7, g: 15, i: 20 },
  ] },
  KWT: { m: { n: 'Kuwaiti citizens', c: 'arab', r: 'muslim' }, g: [
    { n: 'Foreign workers', s: 65, k: 'imm', c: 'sasia', r: 'muslim', d: 'E', st: 'discriminated', a: 100, sk: 0.15, g: 38, i: 10 },
    { n: 'Bidoon (stateless)', s: 2, k: 'native', c: 'arab', r: 'muslim', d: 'N', st: 'discriminated', sk: 0.05, g: 65, i: 60 },
  ] },
  EGY: { m: { n: 'Egyptians', c: 'arab', r: 'muslim' }, g: [
    { n: 'Copts', s: 10, k: 'native', c: 'arab', r: 'christian', d: 'S', st: 'tolerated', sk: 0.35, g: 40, i: 85 },
    { n: 'Sudanese refugees', s: 1.5, k: 'imm', c: 'africa', r: 'muslim', d: 'S', h: 'SDN', st: 'tolerated', a: 90, sk: 0.05, g: 40, i: 35 },
  ] },
  MAR: { m: { n: 'Arab Moroccans', c: 'arab', r: 'muslim' }, g: [
    { n: 'Amazigh (Berbers)', s: 35, k: 'native', c: 'arab', r: 'muslim', d: 'S', st: 'protected', sk: 0.2, g: 30, i: 85 },
    { n: 'Sahrawis', s: 1.5, k: 'native', c: 'arab', r: 'muslim', d: 'SW', st: 'discriminated', sk: 0.15, g: 60, i: 50 },
  ] },
  DZA: { m: { n: 'Arab Algerians', c: 'arab', r: 'muslim' }, g: [
    { n: 'Kabyles and other Amazigh', s: 25, k: 'native', c: 'arab', r: 'muslim', d: 'N', st: 'tolerated', sk: 0.3, g: 45, i: 80 },
  ] },
  // ---- Asia ----
  CHN: { m: { n: 'Han Chinese', c: 'easia', r: 'secular' }, g: [
    { n: 'Uyghurs', s: 0.8, k: 'native', c: 'turkic', r: 'muslim', d: 'W', st: 'persecuted', sk: 0.15, g: 85, i: 30 },
    { n: 'Tibetans', s: 0.5, k: 'native', c: 'easia', r: 'buddhist', d: 'SW', st: 'persecuted', sk: 0.1, g: 75, i: 35 },
    { n: 'Hui', s: 0.8, k: 'native', c: 'easia', r: 'muslim', d: 'NW', st: 'discriminated', sk: 0.3, g: 40, i: 85 },
    { n: 'Zhuang and other southern peoples', s: 4, k: 'native', c: 'easia', r: 'folk', d: 'S', st: 'equal', sk: 0.25, g: 15, i: 90 },
    { n: 'Mongols', s: 0.4, k: 'native', c: 'easia', r: 'buddhist', d: 'N', h: 'MNG', st: 'discriminated', sk: 0.25, g: 45, i: 80 },
  ] },
  TWN: { m: { n: 'Taiwanese', c: 'easia', r: 'folk' }, g: [
    { n: 'Southeast Asian migrant workers', s: 3, k: 'imm', c: 'seasia', r: 'christian', d: 'W', st: 'tolerated', a: 85, sk: 0.1, g: 30, i: 30 },
    { n: 'Indigenous Taiwanese', s: 2.5, k: 'indig', c: 'indig', r: 'christian', d: 'E', st: 'protected', sk: 0.25, g: 30, i: 80 },
  ] },
  JPN: { m: { n: 'Japanese', c: 'easia', r: 'secular' }, g: [
    { n: 'Foreign residents', s: 3, k: 'imm', c: 'seasia', r: 'buddhist', d: 'E', st: 'tolerated', a: 100, sk: 0.4, g: 25, i: 35 },
    { n: 'Zainichi Koreans', s: 0.3, k: 'native', c: 'easia', r: 'secular', d: 'W', h: 'KOR', st: 'tolerated', sk: 0.45, g: 35, i: 88 },
    { n: 'Ryukyuans and Ainu', s: 1.2, k: 'indig', c: 'easia', r: 'folk', d: 'SW', st: 'equal', sk: 0.3, g: 25, i: 90 },
  ] },
  KOR: { m: { n: 'Koreans', c: 'easia', r: 'secular' }, g: [
    { n: 'Foreign residents', s: 5, k: 'imm', c: 'seasia', r: 'buddhist', d: 'W', st: 'tolerated', a: 100, sk: 0.3, g: 28, i: 35 },
  ] },
  IND: { m: { n: 'Hindu Indians', c: 'sasia', r: 'hindu' }, g: [
    { n: 'Indian Muslims', s: 14, k: 'native', c: 'sasia', r: 'muslim', d: 'N', st: 'tolerated', sk: 0.15, g: 45, i: 75 },
    { n: 'Sikhs', s: 2, k: 'native', c: 'sasia', r: 'sikh', d: 'NW', st: 'equal', sk: 0.35, g: 30, i: 88 },
    { n: 'Christians', s: 2.3, k: 'native', c: 'sasia', r: 'christian', d: 'S', st: 'equal', sk: 0.3, g: 28, i: 88 },
    { n: 'Kashmiris', s: 0.6, k: 'native', c: 'sasia', r: 'muslim', d: 'N', h: 'PAK', st: 'discriminated', sk: 0.15, g: 65, i: 50 },
    { n: 'Peoples of the North-East', s: 3.5, k: 'native', c: 'seasia', r: 'christian', d: 'NE', st: 'equal', sk: 0.2, g: 40, i: 70 },
  ] },
  PAK: { m: { n: 'Punjabis', c: 'sasia', r: 'muslim' }, g: [
    { n: 'Pashtuns', s: 18, k: 'native', c: 'iran', r: 'muslim', d: 'NW', st: 'equal', sk: 0.15, g: 40, i: 80 },
    { n: 'Sindhis', s: 14, k: 'native', c: 'sasia', r: 'muslim', d: 'S', st: 'equal', sk: 0.2, g: 35, i: 85 },
    { n: 'Baloch', s: 4, k: 'native', c: 'iran', r: 'muslim', d: 'W', st: 'discriminated', sk: 0.08, g: 65, i: 55 },
    { n: 'Afghan refugees', s: 1.5, k: 'imm', c: 'iran', r: 'muslim', d: 'NW', h: 'AFG', st: 'discriminated', a: 90, sk: 0.05, g: 55, i: 40 },
  ] },
  AFG: { m: { n: 'Pashtuns', c: 'iran', r: 'muslim' }, g: [
    { n: 'Tajiks', s: 27, k: 'native', c: 'iran', r: 'muslim', d: 'NE', h: 'TJK', st: 'tolerated', sk: 0.15, g: 45, i: 80 },
    { n: 'Hazaras', s: 10, k: 'native', c: 'iran', r: 'muslim', d: 'W', st: 'persecuted', sk: 0.1, g: 75, i: 65 },
    { n: 'Uzbeks and Turkmen', s: 10, k: 'native', c: 'turkic', r: 'muslim', d: 'N', st: 'tolerated', sk: 0.12, g: 45, i: 75 },
  ] },
  BGD: { m: { n: 'Bengalis', c: 'sasia', r: 'muslim' }, g: [
    { n: 'Hindus', s: 8, k: 'native', c: 'sasia', r: 'hindu', d: 'SW', st: 'tolerated', sk: 0.25, g: 45, i: 85 },
    { n: 'Rohingya refugees', s: 0.6, k: 'imm', c: 'seasia', r: 'muslim', d: 'SE', st: 'discriminated', a: 90, sk: 0.02, g: 60, i: 15 },
  ] },
  LKA: { m: { n: 'Sinhalese', c: 'sasia', r: 'buddhist' }, g: [
    { n: 'Tamils', s: 15, k: 'native', c: 'sasia', r: 'hindu', d: 'N', st: 'tolerated', sk: 0.25, g: 50, i: 70 },
    { n: 'Sri Lankan Moors', s: 9, k: 'native', c: 'sasia', r: 'muslim', d: 'E', st: 'tolerated', sk: 0.3, g: 40, i: 80 },
  ] },
  MMR: { m: { n: 'Bamar', c: 'seasia', r: 'buddhist' }, g: [
    { n: 'Shan', s: 9, k: 'native', c: 'seasia', r: 'buddhist', d: 'E', st: 'discriminated', sk: 0.1, g: 60, i: 60 },
    { n: 'Karen', s: 7, k: 'native', c: 'seasia', r: 'christian', d: 'SE', st: 'persecuted', sk: 0.08, g: 75, i: 50 },
    { n: 'Rohingya', s: 1, k: 'native', c: 'seasia', r: 'muslim', d: 'W', st: 'persecuted', sk: 0.02, g: 90, i: 20 },
    { n: 'Kachin and Chin', s: 3, k: 'native', c: 'seasia', r: 'christian', d: 'N', st: 'persecuted', sk: 0.08, g: 75, i: 50 },
  ] },
  THA: { m: { n: 'Thai', c: 'seasia', r: 'buddhist' }, g: [
    { n: 'Malay Muslims of the South', s: 3, k: 'native', c: 'seasia', r: 'muslim', d: 'S', h: 'MYS', st: 'tolerated', sk: 0.15, g: 55, i: 55 },
    { n: 'Myanmar migrant workers', s: 4, k: 'imm', c: 'seasia', r: 'buddhist', d: 'W', h: 'MMR', st: 'tolerated', a: 80, sk: 0.05, g: 35, i: 35 },
  ] },
  MYS: { m: { n: 'Malays', c: 'seasia', r: 'muslim' }, g: [
    { n: 'Chinese Malaysians', s: 22, k: 'native', c: 'easia', r: 'buddhist', d: 'W', st: 'tolerated', sk: 0.6, g: 38, i: 70 },
    { n: 'Indian Malaysians', s: 6, k: 'native', c: 'sasia', r: 'hindu', d: 'W', st: 'tolerated', sk: 0.3, g: 42, i: 70 },
    { n: 'Indonesian and Bangladeshi workers', s: 7, k: 'imm', c: 'seasia', r: 'muslim', d: 'E', st: 'discriminated', a: 90, sk: 0.05, g: 40, i: 25 },
  ] },
  SGP: { m: { n: 'Chinese Singaporeans', c: 'easia', r: 'buddhist' }, g: [
    { n: 'Malay Singaporeans', s: 13, k: 'native', c: 'seasia', r: 'muslim', d: 'N', st: 'protected', sk: 0.4, g: 25, i: 88 },
    { n: 'Indian Singaporeans', s: 9, k: 'native', c: 'sasia', r: 'hindu', d: 'W', st: 'protected', sk: 0.5, g: 22, i: 88 },
    { n: 'Foreign workers', s: 28, k: 'imm', c: 'sasia', r: 'hindu', d: 'W', st: 'tolerated', a: 100, sk: 0.35, g: 25, i: 25 },
  ] },
  IDN: { m: { n: 'Javanese', c: 'seasia', r: 'muslim' }, g: [
    { n: 'Sundanese', s: 15, k: 'native', c: 'seasia', r: 'muslim', d: 'W', st: 'equal', sk: 0.25, g: 12, i: 95 },
    { n: 'Chinese Indonesians', s: 1.5, k: 'native', c: 'easia', r: 'christian', d: 'W', st: 'tolerated', sk: 0.7, g: 32, i: 78 },
    { n: 'Papuans', s: 1.5, k: 'native', c: 'indig', r: 'christian', d: 'E', st: 'discriminated', sk: 0.08, g: 65, i: 40 },
  ] },
  PHL: { m: { n: 'Filipinos', c: 'seasia', r: 'christian' }, g: [
    { n: 'Moro (Muslim Filipinos)', s: 6, k: 'native', c: 'seasia', r: 'muslim', d: 'S', st: 'protected', sk: 0.1, g: 45, i: 65 },
  ] },
  VNM: { m: { n: 'Kinh Vietnamese', c: 'seasia', r: 'folk' }, g: [
    { n: 'Highland peoples', s: 14, k: 'native', c: 'seasia', r: 'folk', d: 'NW', st: 'tolerated', sk: 0.08, g: 40, i: 70 },
    { n: 'Hoa (Chinese Vietnamese)', s: 1, k: 'native', c: 'easia', r: 'buddhist', d: 'S', h: 'CHN', st: 'tolerated', sk: 0.5, g: 25, i: 85 },
  ] },
  PRK: { m: { n: 'Koreans', c: 'easia', r: 'secular' }, g: [
    { n: '"Hostile class" families', s: 25, k: 'native', c: 'easia', r: 'secular', d: 'N', st: 'persecuted', sk: 0.02, g: 70, i: 95 },
  ] },
  KAZ: { m: { n: 'Kazakhs', c: 'turkic', r: 'muslim' }, g: [
    { n: 'Russians', s: 15, k: 'native', c: 'slav', r: 'christian', d: 'N', h: 'RUS', st: 'equal', sk: 0.45, g: 28, i: 75 },
    { n: 'Uzbeks', s: 3, k: 'native', c: 'turkic', r: 'muslim', d: 'S', h: 'UZB', st: 'equal', sk: 0.2, g: 25, i: 85 },
  ] },
  GEO: { m: { n: 'Georgians', c: 'slav', r: 'christian' }, g: [
    { n: 'Azerbaijanis', s: 6, k: 'native', c: 'turkic', r: 'muslim', d: 'SE', h: 'AZE', st: 'tolerated', sk: 0.15, g: 35, i: 60 },
    { n: 'Armenians', s: 4, k: 'native', c: 'slav', r: 'christian', d: 'S', h: 'ARM', st: 'equal', sk: 0.25, g: 30, i: 70 },
    { n: 'Abkhaz and Ossetians', s: 1, k: 'native', c: 'slav', r: 'christian', d: 'NW', h: 'RUS', st: 'tolerated', sk: 0.2, g: 75, i: 25 },
  ] },
  // ---- Africa ----
  NGA: { m: { n: 'Hausa-Fulani', c: 'africa', r: 'muslim' }, g: [
    { n: 'Yoruba', s: 21, k: 'native', c: 'africa', r: 'christian', d: 'SW', st: 'equal', sk: 0.3, g: 25, i: 90 },
    { n: 'Igbo', s: 18, k: 'native', c: 'africa', r: 'christian', d: 'SE', st: 'equal', sk: 0.3, g: 45, i: 85 },
    { n: 'Peoples of the Niger Delta', s: 10, k: 'native', c: 'africa', r: 'christian', d: 'S', st: 'equal', sk: 0.15, g: 55, i: 80 },
  ] },
  ETH: { m: { n: 'Oromo', c: 'africa', r: 'muslim' }, g: [
    { n: 'Amhara', s: 27, k: 'native', c: 'africa', r: 'christian', d: 'N', st: 'equal', sk: 0.2, g: 40, i: 90 },
    { n: 'Somalis', s: 6, k: 'native', c: 'africa', r: 'muslim', d: 'E', h: 'SOM', st: 'tolerated', sk: 0.1, g: 50, i: 70 },
    { n: 'Tigrayans', s: 6, k: 'native', c: 'africa', r: 'christian', d: 'N', st: 'discriminated', sk: 0.15, g: 70, i: 70 },
  ] },
  ZAF: { m: { n: 'Black South Africans', c: 'africa', r: 'christian' }, g: [
    { n: 'White South Africans', s: 7, k: 'native', c: 'west', r: 'christian', d: 'SW', st: 'equal', sk: 0.85, g: 35, i: 80 },
    { n: 'Coloured South Africans', s: 8, k: 'native', c: 'africa', r: 'christian', d: 'W', st: 'equal', sk: 0.35, g: 40, i: 88 },
    { n: 'Zimbabwean and Mozambican migrants', s: 5, k: 'imm', c: 'africa', r: 'christian', d: 'NE', st: 'tolerated', a: 85, sk: 0.1, g: 45, i: 45 },
  ] },
  KEN: { m: { n: 'Kenyans', c: 'africa', r: 'christian' }, g: [
    { n: 'Somali Kenyans', s: 6, k: 'native', c: 'africa', r: 'muslim', d: 'NE', h: 'SOM', st: 'tolerated', sk: 0.15, g: 45, i: 65 },
    { n: 'Refugees from Somalia and South Sudan', s: 1, k: 'imm', c: 'africa', r: 'muslim', d: 'N', st: 'discriminated', a: 90, sk: 0.03, g: 50, i: 20 },
  ] },
  SDN: { m: { n: 'Sudanese Arabs', c: 'arab', r: 'muslim' }, g: [
    { n: 'Darfuri peoples', s: 15, k: 'native', c: 'africa', r: 'muslim', d: 'W', st: 'persecuted', sk: 0.05, g: 80, i: 50 },
    { n: 'Nuba and Beja', s: 8, k: 'native', c: 'africa', r: 'muslim', d: 'S', st: 'discriminated', sk: 0.05, g: 60, i: 60 },
  ] },
  COD: { m: { n: 'Congolese', c: 'africa', r: 'christian' }, g: [
    { n: 'Banyamulenge and Rwandophones', s: 2, k: 'native', c: 'africa', r: 'christian', d: 'E', h: 'RWA', st: 'discriminated', sk: 0.1, g: 65, i: 55 },
  ] },
  RWA: { m: { n: 'Rwandans', c: 'africa', r: 'christian' }, g: [] },
  ERI: { m: { n: 'Tigrinya', c: 'africa', r: 'christian' }, g: [
    { n: 'Tigre and other Muslim peoples', s: 40, k: 'native', c: 'africa', r: 'muslim', d: 'W', st: 'tolerated', sk: 0.05, g: 45, i: 80 },
  ] },
  // ---- Oceania ----
  AUS: { m: { n: 'Anglo-Australians', c: 'west', r: 'christian' }, g: [
    { n: 'Asian Australians', s: 17, k: 'imm', c: 'easia', r: 'secular', d: 'SE', st: 'equal', a: 55, sk: 0.65, g: 15, i: 65 },
    { n: 'European-origin Australians', s: 12, k: 'imm', c: 'west', r: 'christian', d: 'SE', st: 'equal', a: 15, sk: 0.55, g: 8, i: 90 },
    { n: 'Middle Eastern Australians', s: 3, k: 'imm', c: 'arab', r: 'muslim', d: 'SE', st: 'equal', a: 15, sk: 0.35, g: 28, i: 60 },
    { n: 'Aboriginal and Torres Strait Islanders', s: 4, k: 'indig', c: 'indig', r: 'christian', d: 'N', st: 'protected', sk: 0.2, g: 50, i: 65 },
  ] },
  NZL: { m: { n: 'Pākehā (European New Zealanders)', c: 'west', r: 'secular' }, g: [
    { n: 'Māori', s: 17, k: 'indig', c: 'indig', r: 'christian', d: 'N', st: 'protected', sk: 0.3, g: 38, i: 82 },
    { n: 'Asian New Zealanders', s: 15, k: 'imm', c: 'easia', r: 'secular', d: 'N', st: 'equal', a: 60, sk: 0.6, g: 15, i: 62 },
    { n: 'Pacific Islanders', s: 8, k: 'imm', c: 'seasia', r: 'christian', d: 'N', st: 'equal', a: 25, sk: 0.2, g: 30, i: 70 },
  ] },
};

/** Culture and religion of a country's majority when the table has no entry for it. */
export function defaultMajority(stats) {
  const sr = stats.subregion || '';
  const iso = stats.iso3;
  if (iso === 'ISR') return { c: 'jewish', r: 'jewish' };
  if (iso === 'TUR' || sr === 'Central Asia' || iso === 'AZE') return { c: 'turkic', r: 'muslim' };
  if (['IRN', 'AFG', 'TJK'].includes(iso)) return { c: 'iran', r: 'muslim' };
  if (['PAK', 'BGD', 'MDV'].includes(iso)) return { c: 'sasia', r: 'muslim' };
  if (sr === 'Southern Asia') return { c: 'sasia', r: iso === 'LKA' || iso === 'BTN' ? 'buddhist' : 'hindu' };
  if (sr === 'Eastern Asia') return { c: 'easia', r: 'secular' };
  if (sr === 'South-eastern Asia' || sr === 'South-Eastern Asia') return { c: 'seasia', r: ['IDN', 'MYS', 'BRN'].includes(iso) ? 'muslim' : ['PHL', 'TLS'].includes(iso) ? 'christian' : 'buddhist' };
  if (sr === 'Northern Africa' || sr === 'Western Asia') return { c: 'arab', r: ['ARM', 'GEO', 'CYP'].includes(iso) ? 'christian' : 'muslim' };
  if (sr === 'Latin America and the Caribbean' || sr === 'South America' || sr === 'Central America' || sr === 'Caribbean') return { c: 'latin', r: 'christian' };
  if (sr === 'Eastern Europe') return { c: 'slav', r: 'christian' };
  if (sr === 'Sub-Saharan Africa') return { c: 'africa', r: ['SEN', 'MLI', 'NER', 'GIN', 'SOM', 'MRT', 'GMB', 'TCD', 'DJI', 'COM', 'BFA'].includes(iso) ? 'muslim' : 'christian' };
  if (['Melanesia', 'Micronesia', 'Polynesia'].includes(sr)) return { c: 'seasia', r: 'christian' };
  return { c: 'west', r: 'christian' };
}

/** Border laws in 2026 that differ from the usual (normal borders, spot checks in rich countries, deporting criminals). */
const BORDER_LAWS = {
  USA: { borderEnforcement: 2, workplaceChecks: 1, deportations: 2 },
  GBR: { workplaceChecks: 2, deportations: 2 }, DEU: { workplaceChecks: 2 }, NLD: { workplaceChecks: 2 }, DNK: { deportations: 2, borderEnforcement: 2 },
  HUN: { borderEnforcement: 2, deportations: 2 }, POL: { borderEnforcement: 2 }, GRC: { borderEnforcement: 2 }, AUS: { borderEnforcement: 2, workplaceChecks: 2 },
  ISR: { borderEnforcement: 3, deportations: 2 }, KOR: { borderEnforcement: 3 }, IND: { borderEnforcement: 2 }, TUR: { borderEnforcement: 2 },
  SGP: { workplaceChecks: 2, deportations: 2 }, ARE: { workplaceChecks: 2, deportations: 2 }, SAU: { workplaceChecks: 2, deportations: 2 }, KWT: { workplaceChecks: 2, deportations: 2 }, QAT: { workplaceChecks: 2, deportations: 2 },
  JPN: { workplaceChecks: 2, deportations: 2 }, MYS: { deportations: 2 }, THA: { deportations: 2 }, ZAF: { deportations: 2 }, MEX: { borderEnforcement: 2, deportations: 2 },
  RUS: { borderEnforcement: 2 }, CHN: { borderEnforcement: 2, deportations: 2 }, PRK: { borderEnforcement: 3, deportations: 3 }, IRN: { borderEnforcement: 2, deportations: 2 },
};

/** Integration laws a country starts with (added to its other laws). */
export function peopleLaws(iso3, gdpPerPerson) {
  const rich = gdpPerPerson > 30000;
  const mid = gdpPerPerson > 8000;
  const base = { integrationModel: 2, citizenship: rich ? 2 : 1, migrantBenefits: rich ? 2 : mid ? 1 : 0, integration: rich ? 1 : 0,
    borderEnforcement: 1, workplaceChecks: rich ? 1 : 0, deportations: 1 };
  return { ...base, ...(BORDER_LAWS[iso3] || {}), ...(PEOPLE_LAWS[iso3] || {}) };
}


/**
 * Minorities listed above with a 'native' region who are spread through the country or have no land
 * of their own to break away: they never demand a vote on independence (occupation.js).
 */
export const NO_HOMELAND = new Set([
  'Black Americans', 'Pardo Brazilians', 'Black Brazilians', 'Afro-Colombians', 'Afro-Venezuelans', 'Afro-Cubans',
  'Irish Travellers', 'Roma', 'Haredi Jews', 'Bidoon (stateless)', 'Copts', 'Zainichi Koreans', 'Hui', 'Indian Muslims',
  'Christians', 'Hindus', 'Alevis', 'Sri Lankan Moors', 'Chinese Malaysians', 'Indian Malaysians', 'Malay Singaporeans',
  'Indian Singaporeans', 'Chinese Indonesians', 'Hoa (Chinese Vietnamese)', '"Hostile class" families',
  'White South Africans', 'Coloured South Africans',
]);

/**
 * Pacification (occupation.js): how fiercely a people has resisted occupiers in living memory, 0–1.
 * By country (its majority), for peoples with a long record of armed resistance; others default to
 * POP.occ.prof.resist0. GROUP_RESISTANCE overrides it for named minorities.
 */
export const RESISTANCE = {
  AFG: 1, YEM: 0.9, SOM: 0.9, VNM: 0.9, ERI: 0.9, DZA: 0.8, IRQ: 0.8, ETH: 0.75, POL: 0.75, UKR: 0.8, SRB: 0.7,
  IRL: 0.7, FIN: 0.7, CHE: 0.65, LBN: 0.7, SYR: 0.7, PSE: 0.85, GEO: 0.6, CHN: 0.6, KOR: 0.6, PRK: 0.8, CUB: 0.6,
  IRN: 0.65, RUS: 0.65, TUR: 0.6, MMR: 0.6, PHL: 0.6, IDN: 0.6, KEN: 0.55, COL: 0.6, SDN: 0.6, LBY: 0.6, MLI: 0.6,
  NLD: 0.3, DNK: 0.3, BEL: 0.3, LUX: 0.2, SGP: 0.2, QAT: 0.2, ARE: 0.2, KWT: 0.3, BHR: 0.3, JPN: 0.35,
};
export const GROUP_RESISTANCE = {
  Kurds: 0.9, Pashtuns: 0.95, Baloch: 0.85, Tamils: 0.8, Tigrayans: 0.85, Karen: 0.8, 'Kachin and Chin': 0.8, Shan: 0.75,
  'Peoples of the North Caucasus': 0.9, Uyghurs: 0.6, Tibetans: 0.6, Basques: 0.6, 'Kabyles and other Amazigh': 0.7,
  Sahrawis: 0.75, 'Moro (Muslim Filipinos)': 0.8, Papuans: 0.7, Kashmiris: 0.75, 'Peoples of the North-East': 0.7,
  'Peoples of the Niger Delta': 0.7, 'Darfuri peoples': 0.75, 'Malay Muslims of the South': 0.7, 'Highland peoples': 0.6,
  'Abkhaz and Ossetians': 0.7, 'Crimean Tatars': 0.6, Hazaras: 0.6, 'Arab citizens of Israel': 0.5, Igbo: 0.6,
};
