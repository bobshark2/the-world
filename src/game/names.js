// Random legislator names, drawn from a pool that fits the country's part of the world.
import { rand as rngRand } from './rng.js';

const POOLS = {
  english: {
    first: ['James', 'Mary', 'Robert', 'Patricia', 'Michael', 'Jennifer', 'David', 'Linda', 'William', 'Elizabeth', 'Thomas', 'Sarah', 'Daniel', 'Karen', 'Matthew', 'Emily', 'Andrew', 'Rachel', 'Joshua', 'Hannah', 'Grace', 'Oliver', 'Charlotte', 'Samuel'],
    last: ['Smith', 'Johnson', 'Williams', 'Brown', 'Taylor', 'Wilson', 'Davies', 'Evans', 'Thomas', 'Roberts', 'Walker', 'Wright', 'Thompson', 'White', 'Hughes', 'Edwards', 'Green', 'Hall', 'Wood', 'Harris', 'Clarke', 'Jackson', 'Turner', 'Hill'],
  },
  spanish: {
    first: ['José', 'María', 'Juan', 'Ana', 'Carlos', 'Lucía', 'Luis', 'Carmen', 'Javier', 'Isabel', 'Miguel', 'Sofía', 'Diego', 'Valentina', 'Alejandro', 'Camila', 'Fernando', 'Gabriela', 'Pablo', 'Elena', 'Andrés', 'Daniela', 'Ricardo', 'Paula'],
    last: ['García', 'Rodríguez', 'Martínez', 'López', 'González', 'Hernández', 'Pérez', 'Sánchez', 'Ramírez', 'Torres', 'Flores', 'Rivera', 'Gómez', 'Díaz', 'Morales', 'Ortiz', 'Castillo', 'Romero', 'Vargas', 'Herrera', 'Medina', 'Castro', 'Ruiz', 'Navarro'],
  },
  portuguese: {
    first: ['João', 'Maria', 'Pedro', 'Ana', 'Lucas', 'Beatriz', 'Gabriel', 'Mariana', 'Rafael', 'Juliana', 'Tiago', 'Larissa', 'Bruno', 'Fernanda', 'Diogo', 'Camila', 'André', 'Inês', 'Felipe', 'Carolina', 'Mateus', 'Letícia', 'Rodrigo', 'Rita'],
    last: ['Silva', 'Santos', 'Oliveira', 'Souza', 'Costa', 'Pereira', 'Ferreira', 'Rodrigues', 'Almeida', 'Lima', 'Carvalho', 'Gomes', 'Ribeiro', 'Martins', 'Araújo', 'Barbosa', 'Rocha', 'Teixeira', 'Moreira', 'Cardoso', 'Mendes', 'Nunes', 'Soares', 'Vieira'],
  },
  french: {
    first: ['Jean', 'Marie', 'Pierre', 'Camille', 'Louis', 'Claire', 'Nicolas', 'Julie', 'Antoine', 'Élise', 'Hugo', 'Chloé', 'Mathieu', 'Léa', 'Julien', 'Manon', 'Thomas', 'Sophie', 'Olivier', 'Amélie', 'Étienne', 'Margaux', 'Alain', 'Nathalie'],
    last: ['Martin', 'Bernard', 'Dubois', 'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel', 'Garnier', 'Rousseau', 'Fontaine', 'Mercier', 'Blanc', 'Guerin', 'Faure', 'Chevalier', 'Lambert', 'Bonnet', 'Girard', 'Morel', 'André', 'Fournier'],
  },
  germanic: {
    first: ['Lukas', 'Anna', 'Jonas', 'Lena', 'Felix', 'Hanna', 'Maximilian', 'Laura', 'Paul', 'Julia', 'Jan', 'Sophie', 'Tim', 'Lea', 'Niklas', 'Katharina', 'Stefan', 'Eva', 'Florian', 'Sanne', 'Daan', 'Femke', 'Sem', 'Anouk'],
    last: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Hoffmann', 'Schulz', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Braun', 'de Jong', 'Jansen', 'de Vries', 'Bakker', 'Visser', 'Smit', 'Huber', 'Bauer'],
  },
  nordic: {
    first: ['Erik', 'Ingrid', 'Lars', 'Astrid', 'Anders', 'Sigrid', 'Magnus', 'Freja', 'Nils', 'Karin', 'Johan', 'Maja', 'Oskar', 'Elin', 'Henrik', 'Liv', 'Mikael', 'Saga', 'Mads', 'Ida', 'Juha', 'Aino', 'Gunnar', 'Helga'],
    last: ['Andersson', 'Johansson', 'Karlsson', 'Nilsson', 'Eriksson', 'Larsen', 'Hansen', 'Jensen', 'Pedersen', 'Olsen', 'Lindqvist', 'Berg', 'Holm', 'Lund', 'Dahl', 'Virtanen', 'Korhonen', 'Nieminen', 'Sigurdsson', 'Halvorsen', 'Strand', 'Bakke', 'Sandberg', 'Nyström'],
  },
  slavic: {
    first: ['Ivan', 'Olga', 'Dmitri', 'Anna', 'Piotr', 'Katarzyna', 'Pavel', 'Natalia', 'Tomasz', 'Elena', 'Andrei', 'Irina', 'Marek', 'Svetlana', 'Nikola', 'Milena', 'Jakub', 'Tereza', 'Sergei', 'Yulia', 'Bogdan', 'Daria', 'Luka', 'Vesna'],
    last: ['Ivanov', 'Kowalski', 'Novák', 'Petrov', 'Nowak', 'Horvat', 'Kovalenko', 'Popescu', 'Smirnov', 'Wiśniewski', 'Dvořák', 'Jovanović', 'Shevchenko', 'Kuznetsov', 'Kowalczyk', 'Popov', 'Marković', 'Novotný', 'Bondarenko', 'Volkov', 'Georgiev', 'Kovač', 'Sokolov', 'Zielinski'],
  },
  greekTurkic: {
    first: ['Giorgos', 'Eleni', 'Nikos', 'Maria', 'Dimitris', 'Sofia', 'Mehmet', 'Ayşe', 'Mustafa', 'Fatma', 'Emre', 'Zeynep', 'Kostas', 'Katerina', 'Burak', 'Elif', 'Aram', 'Anahit', 'Giorgi', 'Nino', 'Arman', 'Aigerim', 'Rustam', 'Dilnoza'],
    last: ['Papadopoulos', 'Georgiou', 'Nikolaidis', 'Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Öztürk', 'Aydın', 'Petrosyan', 'Hakobyan', 'Beridze', 'Kapanadze', 'Aliyev', 'Mammadov', 'Nazarbayev', 'Karimov', 'Rakhimov', 'Tursunov', 'Dimitriou', 'Christodoulou', 'Arslan', 'Koç'],
  },
  arabic: {
    first: ['Mohammed', 'Fatima', 'Ahmed', 'Aisha', 'Ali', 'Mariam', 'Omar', 'Layla', 'Youssef', 'Noor', 'Khalid', 'Huda', 'Hassan', 'Salma', 'Ibrahim', 'Rania', 'Karim', 'Yasmin', 'Tariq', 'Amira', 'Samir', 'Leila', 'Rami', 'Dalia'],
    last: ['Al-Sayed', 'Haddad', 'Mansour', 'Khalil', 'Nasser', 'Hamdan', 'Saleh', 'Aziz', 'Farouk', 'Rahman', 'Qasim', 'Darwish', 'Haddadi', 'Benali', 'El-Amin', 'Hussein', 'Abboud', 'Ziani', 'Suleiman', 'Bakr', 'Othman', 'Jaber', 'Karam', 'Tawfiq'],
  },
  persian: {
    first: ['Ali', 'Zahra', 'Reza', 'Maryam', 'Hossein', 'Fatemeh', 'Amir', 'Sara', 'Mehdi', 'Niloufar', 'Dariush', 'Shirin', 'Kian', 'Parisa', 'Farhad', 'Leila', 'Ahmad', 'Mina', 'Wahid', 'Roya', 'Bahram', 'Laleh', 'Omid', 'Soraya'],
    last: ['Hosseini', 'Rezaei', 'Mohammadi', 'Karimi', 'Ahmadi', 'Jafari', 'Rahimi', 'Moradi', 'Sadeghi', 'Ghorbani', 'Kazemi', 'Tehrani', 'Shirazi', 'Esfahani', 'Amini', 'Navabi', 'Popal', 'Durrani', 'Safi', 'Haidari', 'Azizi', 'Rostami', 'Bahrami', 'Nazari'],
  },
  southAsian: {
    first: ['Aarav', 'Priya', 'Rahul', 'Ananya', 'Vikram', 'Sunita', 'Arjun', 'Kavya', 'Imran', 'Ayesha', 'Ravi', 'Deepa', 'Sanjay', 'Meera', 'Farhan', 'Nadia', 'Kiran', 'Lakshmi', 'Rohan', 'Pooja', 'Tenzin', 'Sita', 'Nimal', 'Chathuri'],
    last: ['Sharma', 'Patel', 'Singh', 'Kumar', 'Gupta', 'Khan', 'Reddy', 'Iyer', 'Das', 'Chowdhury', 'Rao', 'Mehta', 'Hussain', 'Ahmed', 'Nair', 'Joshi', 'Banerjee', 'Shrestha', 'Perera', 'Fernando', 'Malik', 'Qureshi', 'Bhatt', 'Thapa'],
  },
  chinese: {
    first: ['Wei', 'Fang', 'Jun', 'Li', 'Hao', 'Mei', 'Lei', 'Xiu', 'Yang', 'Lan', 'Ming', 'Jing', 'Qiang', 'Hui', 'Tao', 'Yan', 'Jian', 'Ling', 'Bo', 'Xin', 'Chen', 'Ying', 'Kai', 'Na'],
    last: ['Wang', 'Li', 'Zhang', 'Liu', 'Chen', 'Yang', 'Huang', 'Zhao', 'Wu', 'Zhou', 'Xu', 'Sun', 'Ma', 'Zhu', 'Hu', 'Guo', 'He', 'Lin', 'Gao', 'Luo', 'Zheng', 'Liang', 'Xie', 'Song'],
    familyFirst: true,
  },
  japanese: {
    first: ['Haruto', 'Yui', 'Sota', 'Aoi', 'Ren', 'Sakura', 'Takumi', 'Hina', 'Kenji', 'Yuki', 'Hiroshi', 'Akiko', 'Daichi', 'Mio', 'Kaito', 'Rin', 'Shota', 'Emi', 'Yuto', 'Nanami', 'Taro', 'Keiko', 'Riku', 'Ayumi'],
    last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato', 'Yoshida', 'Yamada', 'Sasaki', 'Yamaguchi', 'Matsumoto', 'Inoue', 'Kimura', 'Hayashi', 'Shimizu', 'Mori', 'Abe', 'Ikeda', 'Hashimoto', 'Ogawa'],
    familyFirst: true,
  },
  korean: {
    first: ['Min-jun', 'Seo-yeon', 'Ji-ho', 'Ha-eun', 'Hyun-woo', 'Ji-woo', 'Joon-ho', 'Soo-ah', 'Dong-hyun', 'Ye-jin', 'Sung-min', 'Eun-ji', 'Tae-yang', 'Min-seo', 'Jae-won', 'Yu-na', 'Kyung-soo', 'Hye-jin', 'Sang-woo', 'Da-eun', 'Young-ho', 'Mi-rae', 'Woo-jin', 'Na-rae'],
    last: ['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon', 'Jang', 'Lim', 'Han', 'Oh', 'Seo', 'Shin', 'Kwon', 'Hwang', 'Ahn', 'Song', 'Yoo', 'Hong', 'Jeon', 'Ko', 'Moon', 'Yang'],
    familyFirst: true,
  },
  southeastAsian: {
    first: ['Nguyen Van', 'Thi', 'Somchai', 'Siriporn', 'Budi', 'Siti', 'Arief', 'Dewi', 'Jose', 'Maria', 'Rizal', 'Ayu', 'Minh', 'Lan', 'Anan', 'Mali', 'Hafiz', 'Nur', 'Joko', 'Rina', 'Thant', 'Aye', 'Sopheak', 'Dara'],
    last: ['Nguyen', 'Tran', 'Le', 'Pham', 'Santoso', 'Wijaya', 'Hidayat', 'Saputra', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Chaiyaporn', 'Srisuk', 'Wongsa', 'Rahman', 'Ismail', 'Abdullah', 'Tan', 'Lim', 'Win', 'Aung', 'Sok', 'Chan'],
  },
  westAfrican: {
    first: ['Kwame', 'Ama', 'Chinedu', 'Ngozi', 'Oluwaseun', 'Folake', 'Moussa', 'Aminata', 'Kofi', 'Abena', 'Emeka', 'Chiamaka', 'Ibrahima', 'Fatou', 'Yaw', 'Adwoa', 'Tunde', 'Funmilayo', 'Mamadou', 'Awa', 'Seydou', 'Mariama', 'Kojo', 'Efua'],
    last: ['Mensah', 'Okafor', 'Adeyemi', 'Diallo', 'Traoré', 'Ouédraogo', 'Boateng', 'Nwosu', 'Balogun', 'Keita', 'Coulibaly', 'Asante', 'Owusu', 'Eze', 'Okonkwo', 'Bamba', 'Sow', 'Ndiaye', 'Camara', 'Koné', 'Agyeman', 'Adebayo', 'Obi', 'Sesay'],
  },
  eastSouthernAfrican: {
    first: ['Juma', 'Amani', 'Baraka', 'Neema', 'Thabo', 'Naledi', 'Tendai', 'Rudo', 'Abebe', 'Tigist', 'Mwangi', 'Wanjiru', 'Sipho', 'Zanele', 'Kagiso', 'Lerato', 'Tafadzwa', 'Chipo', 'Dawit', 'Hiwot', 'Okello', 'Achieng', 'Musa', 'Zawadi'],
    last: ['Mwangi', 'Otieno', 'Kamau', 'Ochieng', 'Nkosi', 'Dlamini', 'Ndlovu', 'Mokoena', 'Moyo', 'Banda', 'Phiri', 'Tesfaye', 'Bekele', 'Haile', 'Mutasa', 'Kariuki', 'Mbeki', 'Zulu', 'Mwale', 'Kiprop', 'Nyirenda', 'Chirwa', 'Okello', 'Ssemanda'],
  },
  pacific: {
    first: ['Sione', 'Mele', 'Tavita', 'Losa', 'Viliami', 'Ana', 'Ioane', 'Sela', 'Tevita', 'Salote', 'Malakai', 'Litia', 'Josaia', 'Mere', 'Peni', 'Seini', 'Kalani', 'Leilani', 'Manu', 'Talia', 'Rawiri', 'Aroha', 'Tane', 'Moana'],
    last: ['Tupou', 'Fifita', 'Taufa', 'Vaipulu', 'Faleolo', 'Leota', 'Naidu', 'Waqa', 'Tuilagi', 'Soliai', 'Ratu', 'Vunipola', 'Kealoha', 'Mahe', 'Ngata', 'Parata', 'Tamihana', 'Kapene', 'Fonoti', 'Aumua', 'Tuiasosopo', 'Matagi', 'Sapolu', 'Koroi'],
  },
};

const BY_SUBREGION = {
  'Northern America': 'english',
  'Australia and New Zealand': 'english',
  'Latin America and the Caribbean': 'spanish',
  'Western Europe': 'germanic',
  'Northern Europe': 'english',
  'Southern Europe': 'spanish',
  'Eastern Europe': 'slavic',
  'Northern Africa': 'arabic',
  'Western Asia': 'arabic',
  'Central Asia': 'greekTurkic',
  'Southern Asia': 'southAsian',
  'Eastern Asia': 'chinese',
  'South-eastern Asia': 'southeastAsian',
  'Sub-Saharan Africa': 'eastSouthernAfrican',
  'Melanesia': 'pacific',
  'Micronesia': 'pacific',
  'Polynesia': 'pacific',
};

const BY_ISO3 = {
  BRA: 'portuguese', PRT: 'portuguese', AGO: 'portuguese', MOZ: 'portuguese', CPV: 'portuguese', GNB: 'portuguese', STP: 'portuguese', TLS: 'portuguese',
  FRA: 'french', BEL: 'french', LUX: 'french', MCO: 'french', HTI: 'french', MDG: 'french', COM: 'french',
  DEU: 'germanic', AUT: 'germanic', CHE: 'germanic', NLD: 'germanic', LIE: 'germanic',
  SWE: 'nordic', NOR: 'nordic', DNK: 'nordic', FIN: 'nordic', ISL: 'nordic', GRL: 'nordic', FRO: 'nordic', ALA: 'nordic',
  ITA: 'spanish', ESP: 'spanish', MLT: 'english', GRC: 'greekTurkic', CYP: 'greekTurkic', TUR: 'greekTurkic',
  ARM: 'greekTurkic', GEO: 'greekTurkic', AZE: 'greekTurkic', ROU: 'slavic', MDA: 'slavic', HUN: 'slavic', ALB: 'slavic',
  SRB: 'slavic', HRV: 'slavic', BIH: 'slavic', MNE: 'slavic', MKD: 'slavic', SVN: 'slavic', XKX: 'slavic', BGR: 'slavic',
  EST: 'nordic', LVA: 'slavic', LTU: 'slavic',
  IRN: 'persian', AFG: 'persian', TJK: 'persian', PAK: 'southAsian',
  JPN: 'japanese', KOR: 'korean', PRK: 'korean', MNG: 'greekTurkic', TWN: 'chinese', HKG: 'chinese', MAC: 'chinese',
  USA: 'english', CAN: 'english', JAM: 'english', TTO: 'english', BHS: 'english', BRB: 'english', GUY: 'english', BLZ: 'english',
  SDN: 'arabic', MRT: 'arabic', SOM: 'arabic', DJI: 'arabic', ISR: 'arabic',
  NGA: 'westAfrican', GHA: 'westAfrican', SEN: 'westAfrican', MLI: 'westAfrican', BFA: 'westAfrican', NER: 'westAfrican',
  CIV: 'westAfrican', GIN: 'westAfrican', SLE: 'westAfrican', LBR: 'westAfrican', TGO: 'westAfrican', BEN: 'westAfrican',
  GMB: 'westAfrican', CMR: 'westAfrican', TCD: 'westAfrican', CAF: 'french', COG: 'french', COD: 'french', GAB: 'french',
  PHL: 'southeastAsian', AUS: 'english', NZL: 'english', PNG: 'pacific', FJI: 'pacific',
};

export function namePool(stats) {
  const key = (stats.iso3 && BY_ISO3[stats.iso3]) || BY_SUBREGION[stats.subregion] || 'english';
  return POOLS[key];
}

/** `used` (names already given) can be kept by the caller, so a loaded game draws the same names. */
export function makeNameGenerator(stats, used = new Set(), rand = rngRand) {
  const pool = namePool(stats);
  return () => {
    for (let tries = 0; tries < 200; tries++) {
      const f = pool.first[Math.floor(rand() * pool.first.length)];
      const l = pool.last[Math.floor(rand() * pool.last.length)];
      const name = pool.familyFirst ? `${l} ${f}` : `${f} ${l}`;
      if (!used.has(name)) { used.add(name); return name; }
    }
    // Pool nearly used up: add a middle initial.
    for (let tries = 0; tries < 500; tries++) {
      const f = pool.first[Math.floor(rand() * pool.first.length)];
      const l = pool.last[Math.floor(rand() * pool.last.length)];
      const name = `${f} ${'ABCDEFGHJKLMNPRSTW'[Math.floor(rand() * 18)]}. ${l}`;
      if (!used.has(name)) { used.add(name); return name; }
    }
    return `${pool.first[0]} ${pool.last[0]} ${used.size}`;
  };
}
