// Names for a new country carved out of an old one: "Western Cuba", or a real name for that part of it.

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const ADJ = { N: 'Northern', NE: 'North-Eastern', E: 'Eastern', SE: 'South-Eastern', S: 'Southern', SW: 'South-Western', W: 'Western', NW: 'North-Western' };
const SHORT = { N: 'North', NE: 'North-East', E: 'East', SE: 'South-East', S: 'South', SW: 'South-West', W: 'West', NW: 'North-West' };

/** Real regional names, by the side of the country they lie on. */
const REGION_NAMES = {
  CUB: { W: 'Pinar del Río', E: 'Oriente', N: 'Havana', S: 'Camagüey' },
  UKR: { E: 'Donbas', S: 'Tavria', W: 'Galicia', N: 'Polesia', NE: 'Sloboda', SW: 'Bessarabia' },
  MEX: { N: 'Sonora', NE: 'Tamaulipas', NW: 'Baja California', S: 'Chiapas', SE: 'Yucatán', E: 'Veracruz', W: 'Jalisco' },
  CAN: { E: 'Acadia', W: 'Cascadia', N: 'Nunavut', S: 'Ontario', NE: 'Labrador', NW: 'Yukon', SE: 'the Maritimes' },
  USA: { NW: 'Cascadia', W: 'California', SW: 'Aztlán', S: 'Dixie', SE: 'Florida', E: 'New England', NE: 'New England', N: 'the Great Lakes' },
  RUS: { W: 'Muscovy', SW: 'Kuban', S: 'the Caucasus', E: 'the Far East', NE: 'Chukotka', N: 'Pomorye', SE: 'Primorye', NW: 'Karelia' },
  CHN: { W: 'East Turkestan', SW: 'Tibet', N: 'Inner Mongolia', NE: 'Manchuria', E: 'Shandong', SE: 'Guangdong', S: 'Yunnan', NW: 'Dzungaria' },
  IND: { N: 'Kashmir', NW: 'Punjab', W: 'Gujarat', S: 'Dravida', SE: 'Tamilakam', E: 'Bengal', NE: 'Assam', SW: 'Kerala' },
  PAK: { W: 'Balochistan', NW: 'Pashtunistan', N: 'Gilgit', E: 'Punjab', S: 'Sindh' },
  AFG: { N: 'Turkestan', S: 'Kandahar', W: 'Herat', E: 'Nangarhar', NE: 'Badakhshan' },
  IRN: { NW: 'Azerbaijan', W: 'Kurdistan', SW: 'Khuzestan', SE: 'Baluchestan', E: 'Khorasan', N: 'Mazandaran', S: 'Fars' },
  IRQ: { N: 'Kurdistan', S: 'Basra', W: 'Anbar', E: 'Diyala', NW: 'Nineveh' },
  SYR: { NE: 'Rojava', E: 'Jazira', W: 'Latakia', S: 'Hauran', N: 'Aleppo', SW: 'Golan' },
  TUR: { E: 'Kurdistan', SE: 'Kurdistan', W: 'Thrace', NW: 'Thrace', N: 'Pontus', S: 'Cilicia', SW: 'Ionia', NE: 'Lazistan' },
  ESP: { NE: 'Catalonia', N: 'the Basque Country', NW: 'Galicia', S: 'Andalusia', E: 'Valencia', W: 'Extremadura' },
  FRA: { NW: 'Brittany', N: 'Picardy', NE: 'Alsace', E: 'Savoy', SE: 'Provence', S: 'Occitania', SW: 'Gascony', W: 'Aquitaine' },
  GBR: { N: 'Scotland', NW: 'Scotland', W: 'Wales', SW: 'Cornwall', E: 'East Anglia', NE: 'Northumbria', S: 'Wessex' },
  DEU: { S: 'Bavaria', SW: 'Swabia', N: 'Holstein', NE: 'Pomerania', E: 'Saxony', W: 'the Rhineland', NW: 'Frisia' },
  ITA: { N: 'Padania', NW: 'Piedmont', NE: 'Venetia', S: 'the Two Sicilies', SE: 'Apulia', W: 'Sardinia', E: 'the Marche' },
  POL: { N: 'Pomerania', S: 'Galicia', E: 'Podlachia', W: 'Silesia', SW: 'Silesia', NE: 'Masuria' },
  KOR: { S: 'Gyeongsang', SW: 'Jeolla', N: 'Gyeonggi', E: 'Gangwon' },
  PRK: { N: 'Hamgyong', NE: 'Hamgyong', S: 'Hwanghae', W: 'Pyongan', E: 'Kangwon' },
  TWN: { N: 'Taipei', S: 'Kaohsiung', E: 'Hualien', W: 'Taichung' },
  JPN: { N: 'Ezo', NE: 'Tohoku', S: 'Kyushu', SW: 'Kyushu', W: 'Chugoku', E: 'Kanto' },
  VEN: { W: 'Zulia', E: 'Guayana', SE: 'Guayana', S: 'Amazonas', N: 'Caracas' },
  COL: { N: 'the Caribbean Coast', W: 'the Pacific Coast', S: 'Amazonia', E: 'the Llanos' },
  ARG: { S: 'Patagonia', N: 'the Chaco', NE: 'Mesopotamia', W: 'Cuyo', E: 'the Pampas' },
  BRA: { N: 'Amazonia', NE: 'the Sertão', S: 'the Pampas', SE: 'São Paulo', W: 'Mato Grosso', E: 'Bahia' },
  NGA: { N: 'Arewa', SE: 'Biafra', E: 'Biafra', SW: 'Oduduwa', W: 'Oduduwa', S: 'the Delta' },
  ETH: { N: 'Tigray', S: 'Oromia', E: 'Ogaden', SE: 'Ogaden', W: 'Benishangul' },
  SDN: { W: 'Darfur', S: 'Kordofan', E: 'Kassala', N: 'Nubia' },
  LBY: { E: 'Cyrenaica', W: 'Tripolitania', S: 'Fezzan', SW: 'Fezzan' },
  EGY: { S: 'Nubia', E: 'Sinai', NE: 'Sinai', W: 'the Western Desert', N: 'the Delta' },
  MAR: { S: 'the Sahara', SW: 'the Sahara', N: 'the Rif', E: 'the Oriental' },
  SAU: { E: 'al-Hasa', W: 'the Hejaz', SW: 'Asir', N: 'Jawf', S: 'Najran' },
  YEM: { S: 'Aden', SE: 'Hadramaut', E: 'Hadramaut', N: 'Saada', W: 'Tihama' },
  ISR: { S: 'the Negev', N: 'Galilee' },
  GEO: { NW: 'Abkhazia', N: 'Ossetia', W: 'Mingrelia', SW: 'Adjara', E: 'Kakheti' },
  AZE: { W: 'Karabakh', SW: 'Nakhchivan', N: 'Shirvan', S: 'Talysh' },
  MDA: { E: 'Transnistria', S: 'Gagauzia', N: 'Bessarabia' },
  SRB: { S: 'Kosovo', N: 'Vojvodina', W: 'Šumadija' },
  BIH: { N: 'Krajina', E: 'Srpska', SW: 'Herzegovina' },
  MMR: { N: 'Kachin', E: 'Shan', W: 'Arakan', SE: 'Karen', S: 'Tanintharyi' },
  THA: { NE: 'Isan', N: 'Lanna', S: 'Patani' },
  PHL: { S: 'Mindanao', SW: 'Bangsamoro', N: 'Luzon', E: 'the Visayas' },
  IDN: { W: 'Aceh', NW: 'Aceh', E: 'Papua', SE: 'Timor', N: 'Borneo', S: 'Java' },
  MYS: { E: 'Sabah', W: 'Malaya' },
  KAZ: { N: 'South Siberia', W: 'the Caspian', S: 'Zhetysu', E: 'Altai' },
  VNM: { N: 'Tonkin', S: 'Cochinchina', E: 'Annam' },
  SOM: { N: 'Somaliland', NE: 'Puntland', S: 'Jubaland', SW: 'Jubaland' },
  COD: { SE: 'Katanga', S: 'Katanga', E: 'Kivu', W: 'Kongo', N: 'Équateur' },
  AGO: { N: 'Cabinda', S: 'Cunene', E: 'Lunda' },
  CMR: { W: 'Ambazonia', SW: 'Ambazonia', N: 'the Sahel' },
  MLI: { N: 'Azawad', NE: 'Azawad', S: 'Mandé' },
  DZA: { S: 'the Sahara', N: 'Kabylia', NE: 'Kabylia' },
  ZAF: { W: 'the Cape', SW: 'the Cape', E: 'Natal', N: 'Transvaal', NE: 'Transvaal' },
  GUY: { W: 'Essequibo' },
  CHL: { N: 'Atacama', S: 'Patagonia', SE: 'Patagonia' },
  PER: { S: 'Tawantinsuyu', N: 'Piura', E: 'Amazonia' },
  BOL: { E: 'the Media Luna', SE: 'Santa Cruz', W: 'the Altiplano' },
  SWE: { N: 'Lapland', S: 'Scania' },
  NOR: { N: 'Finnmark', S: 'Sørlandet' },
  FIN: { N: 'Lapland', E: 'Karelia', SW: 'Åland' },
  BEL: { N: 'Flanders', S: 'Wallonia' },
  ROU: { NW: 'Transylvania', W: 'Banat', NE: 'Moldavia', SE: 'Dobruja', S: 'Wallachia' },
  HUN: { E: 'Partium', W: 'Transdanubia' },
  BLR: { W: 'Polesia', E: 'Vitebsk', S: 'Polesia' },
  GRC: { N: 'Macedonia', NE: 'Thrace', S: 'the Peloponnese', W: 'Epirus' },
};

/** Compass point from one place to another (lon, lat). */
export function compassFrom([lon1, lat1], [lon2, lat2]) {
  const dx = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const dy = lat2 - lat1;
  const a = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360; // 0 = north
  return DIRS[Math.round(a / 45) % 8];
}

/** Name choices for a new country made of the `dir` side of `parentName`. The first is the default. */
export function breakawayNames(parentIso, parentName, dir) {
  const plain = parentName.replace(/^the /i, '');
  const out = [`${ADJ[dir]} ${plain}`, `${SHORT[dir]} ${plain}`, `Republic of ${ADJ[dir]} ${plain}`];
  const table = REGION_NAMES[parentIso];
  if (table) {
    // This side, or the nearest side that has a name.
    const i = DIRS.indexOf(dir);
    const near = [0, 1, -1, 2, -2].map((k) => DIRS[(i + k + 8) % 8]).find((d) => table[d]);
    if (near) {
      const r = table[near];
      const bare = r.replace(/^the /, '');
      out.splice(1, 0, /^the /.test(r) ? `Free State of ${bare}` : bare, `Republic of ${bare}`);
    }
  }
  return [...new Set(out)];
}

/** The 8 sides of a country, clockwise from north. */
export const SIDES = DIRS;
/** What to call one side of a country: a real regional name if there is one for that side, else "Northern Egypt". */
export function sideName(iso, countryName, dir) {
  const r = REGION_NAMES[iso]?.[dir];
  return r ? r.replace(/^the /, 'the ') : `${ADJ[dir]} ${countryName.replace(/^the /i, '')}`;
}
/** Steps (0..4) between two compass points. */
export function sideSteps(a, b) {
  const d = Math.abs(DIRS.indexOf(a) - DIRS.indexOf(b));
  return Math.min(d, 8 - d);
}
