// Real political parties for some major countries.
//
// Seats are each country's lower house as it stood in January 2026 (when the game starts), scaled to
// 100 seats; small parties and independents are left out. Polls are rough national voting intentions from
// late 2025. Every party is built on one of the five generic types (`base`), with its own positions on top.
// `lr` places it from left (0) to right (10) in the chamber. The game simplifies all of this: every country
// elects its legislature by proportional representation, for example.

export const REAL_SYSTEMS = {
  USA: {
    chamber: 'House of Representatives',
    electionEvery: 24,
    firstElection: 10, // November 2026
    parties: [
      {
        id: 'dem', name: 'Democratic Party', short: 'D', color: '#3b7be0', base: 'workers', lr: 3.5, seats: 213, poll: 47,
        blurb: 'Centre-left: expand healthcare, raise the minimum wage, tax the wealthy, act on climate.',
        wants: { income: 1.15, corporate: 1.35, minimumWage: 2.5, retirementAge: 67, immigration: 2.5, carbonTax: 1.5, healthcare: 2, topTax: 10, rentControl: 1, zoning: 1.3 },
        budget: { health: 1.2, education: 1.15, welfare: 1.25, infrastructure: 1.2, defence: 0.9, admin: 1.0 },
      },
      {
        id: 'rep', name: 'Republican Party', short: 'R', color: '#e0362c', base: 'national', lr: 7, seats: 220, poll: 44, governing: true,
        blurb: 'Conservative: cut taxes and regulation, secure the border, more for defence, less for welfare.',
        wants: { income: 0.75, corporate: 0.6, payroll: 0.85, minimumWage: 0.5, retirementAge: 67, immigration: 0.5, carbonTax: 0, healthcare: 0.5, topTax: 0, propertyTax: 0.5, zoning: 1.5, buyerSubsidy: 1, rentControl: 0 },
        budget: { health: 0.85, education: 0.85, welfare: 0.75, infrastructure: 1.0, defence: 1.35, admin: 0.7 },
      },
    ],
  },
  CAN: {
    chamber: 'House of Commons',
    electionEvery: 48,
    firstElection: 45, // October 2029
    parties: [
      {
        id: 'lib', name: 'Liberal Party', short: 'LPC', color: '#d71920', base: 'centre', lr: 4.5, seats: 171, poll: 40, governing: true,
        blurb: 'Centrist: public healthcare, trade and investment, steady immigration, more for defence.',
        wants: { income: 1.05, minimumWage: 2, carbonTax: 1, healthcare: 2, immigration: 2.5, zoning: 1.6, buyerSubsidy: 1 },
        budget: { health: 1.1, defence: 1.2 },
      },
      {
        id: 'con', name: 'Conservative Party', short: 'CPC', color: '#2c5fb0', base: 'liberty', lr: 7, seats: 143, poll: 38,
        blurb: 'Lower taxes, no carbon tax, build more homes, less spending, tougher on crime.',
        wants: { income: 0.8, corporate: 0.8, carbonTax: 0, immigration: 1.5, zoning: 2, healthcare: 1.5, propertyTax: 0.4 },
        budget: { welfare: 0.85, defence: 1.3, admin: 0.75 },
      },
      {
        id: 'bq', name: 'Bloc Québécois', short: 'BQ', color: '#33b2cc', base: 'workers', lr: 4, seats: 22, poll: 7,
        blurb: "Defends Quebec's interests: strong social programs and climate action, lower immigration targets.",
        wants: { income: 1.15, minimumWage: 2, carbonTax: 2, healthcare: 2, immigration: 1.5, rentControl: 1 },
      },
      {
        id: 'ndp', name: 'New Democratic Party', short: 'NDP', color: '#f58220', base: 'workers', lr: 2.5, seats: 7, poll: 9,
        blurb: "Social democrats: pharmacare and dental care, workers' rights, tax the rich.",
        wants: { immigration: 2.5, healthcare: 2, topTax: 15 },
      },
      {
        id: 'gpc', name: 'Green Party', short: 'GPC', color: '#3d9b35', base: 'green', lr: 3, seats: 1, poll: 3,
        blurb: 'Climate action first, public services, a guaranteed basic income.',
      },
    ],
  },
  GBR: {
    chamber: 'House of Commons',
    electionEvery: 60,
    firstElection: 42, // by mid-2029
    parties: [
      {
        id: 'lab', name: 'Labour Party', short: 'Lab', color: '#e4003b', base: 'workers', lr: 4, seats: 400, poll: 19, governing: true,
        blurb: "Centre-left: fix the NHS and public services, workers' rights, build homes, careful with money.",
        wants: { income: 1.1, corporate: 1.1, minimumWage: 2.5, healthcare: 2, zoning: 1.8, immigration: 1.5, topTax: 5, rentControl: 0.5 },
      },
      {
        id: 'con', name: 'Conservative Party', short: 'Con', color: '#0087dc', base: 'liberty', lr: 7, seats: 119, poll: 17,
        blurb: 'Lower taxes, a smaller state, cut immigration, strong defence.',
        wants: { immigration: 1, healthcare: 1.5, carbonTax: 0.5 },
        budget: { defence: 1.3 },
      },
      {
        id: 'ld', name: 'Liberal Democrats', short: 'LD', color: '#faa61a', base: 'centre', lr: 4.5, seats: 72, poll: 13,
        blurb: 'Liberal centrists: care and the NHS, closer ties to Europe, the environment, civil liberties.',
        wants: { carbonTax: 2, healthcare: 2, immigration: 2.5, topTax: 5 },
        budget: { health: 1.2 },
      },
      {
        id: 'reform', name: 'Reform UK', short: 'Ref', color: '#12b6cf', base: 'national', lr: 8.5, seats: 5, poll: 28,
        blurb: 'Right-wing populists: sharply cut immigration, cut taxes, scrap net-zero rules.',
        wants: { immigration: 0, carbonTax: 0, income: 0.7, corporate: 0.8, healthcare: 1.5, minimumWage: 1.5 },
        budget: { admin: 0.65 },
      },
      {
        id: 'green', name: 'Green Party', short: 'Grn', color: '#02a95b', base: 'green', lr: 2, seats: 4, poll: 14,
        blurb: 'Climate action, wealth taxes, public ownership, rent controls.',
        wants: { topTax: 20, rentControl: 2, immigration: 3 },
      },
      {
        id: 'snp', name: 'Scottish National Party', short: 'SNP', color: '#fdf38e', base: 'workers', lr: 3.5, seats: 9, poll: 3,
        blurb: 'Scottish independence; centre-left on public services and welfare.',
        wants: { immigration: 3, carbonTax: 2 },
      },
    ],
  },
  FRA: {
    chamber: 'National Assembly',
    electionEvery: 60,
    firstElection: 17, // June 2027, after the presidential election
    parties: [
      {
        id: 'rn', name: 'Rassemblement National', short: 'RN', color: '#3a5fc8', base: 'national', lr: 8.5, seats: 139, poll: 33,
        blurb: 'Nationalist right (with its allies): sharply cut immigration, lower energy taxes, earlier retirement, protect industry.',
        wants: { minimumWage: 2, retirementAge: 62, healthcare: 2, immigration: 0, carbonTax: 0, sales: 0.85 },
        budget: { welfare: 1.0, defence: 1.3 },
      },
      {
        id: 'ens', name: 'Ensemble (Renaissance, MoDem, Horizons)', short: 'ENS', color: '#ffb400', base: 'centre', lr: 5.5, seats: 161, poll: 15, governing: true,
        blurb: "The president's centrist camp: pro-business, pension reform, Europe.",
        wants: { corporate: 0.85, retirementAge: 64, carbonTax: 1.5, immigration: 1.8 },
      },
      {
        id: 'lfi', name: 'La France Insoumise', short: 'LFI', color: '#cc2443', base: 'workers', lr: 1, seats: 71, poll: 11,
        blurb: 'Radical left: retirement at 60, higher wages, tax the rich, ecological planning.',
        wants: { retirementAge: 60, minimumWage: 3, topTax: 25, corporate: 1.7, carbonTax: 2, rentControl: 2, immigration: 3 },
      },
      {
        id: 'ps', name: 'Parti Socialiste', short: 'PS', color: '#ff8080', base: 'workers', lr: 3, seats: 66, poll: 11,
        blurb: 'Social democrats: public services, purchasing power, a tax on the very rich.',
        wants: { topTax: 15, retirementAge: 62, immigration: 2 },
      },
      {
        id: 'lr', name: 'Les Républicains', short: 'LR', color: '#0066cc', base: 'liberty', lr: 7, seats: 49, poll: 12,
        blurb: 'Traditional right: lower taxes and spending, law and order, less immigration.',
        wants: { immigration: 1, retirementAge: 65, healthcare: 2 },
        budget: { defence: 1.3 },
      },
      {
        id: 'eco', name: 'Les Écologistes', short: 'ÉCO', color: '#00c000', base: 'green', lr: 2.5, seats: 38, poll: 6,
        blurb: 'Greens: climate first, public transport, a fairer tax system.',
      },
    ],
  },
  DEU: {
    chamber: 'Bundestag',
    electionEvery: 48,
    firstElection: 37, // early 2029
    threshold: 5, // parties need 5% of the vote to win seats
    parties: [
      {
        id: 'union', name: 'CDU/CSU', short: 'Union', color: '#9a9a9a', base: 'centre', lr: 6.5, seats: 208, poll: 26, governing: true,
        blurb: 'Christian democrats: lower taxes, tighter migration rules, stronger defence, fiscal discipline.',
        wants: { income: 0.9, corporate: 0.85, immigration: 1, carbonTax: 1, retirementAge: 67 },
        budget: { defence: 1.4, welfare: 0.9 },
      },
      {
        id: 'afd', name: 'AfD', short: 'AfD', color: '#009ee0', base: 'national', lr: 9, seats: 152, poll: 26,
        blurb: 'Far right: stop immigration, drop climate policy, lower taxes, skeptical of the EU.',
        wants: { immigration: 0, carbonTax: 0, income: 0.8 },
      },
      {
        id: 'spd', name: 'SPD', short: 'SPD', color: '#e3000f', base: 'workers', lr: 3.5, seats: 120, poll: 14,
        blurb: 'Social democrats: higher minimum wage, stable pensions, public investment.',
        wants: { minimumWage: 3, retirementAge: 66, immigration: 2, topTax: 8 },
      },
      {
        id: 'gruene', name: 'Bündnis 90/Die Grünen', short: 'Grüne', color: '#1aa037', base: 'green', lr: 3, seats: 85, poll: 11,
        blurb: 'Greens: climate protection, Europe, a modern, open society.',
      },
      {
        id: 'linke', name: 'Die Linke', short: 'Linke', color: '#be3075', base: 'workers', lr: 1.5, seats: 64, poll: 10,
        blurb: 'Democratic socialists: rent caps, tax the rich, higher wages and pensions.',
        wants: { rentControl: 2, topTax: 20, minimumWage: 3, immigration: 3 },
      },
      {
        id: 'bsw', name: 'BSW', short: 'BSW', color: '#a3447a', base: 'workers', lr: 5, seats: 0, poll: 4,
        blurb: 'Left-conservative: left on the economy, strict on immigration, cheap energy.',
        wants: { immigration: 0.5, carbonTax: 0 },
        budget: { defence: 0.6 },
      },
      {
        id: 'fdp', name: 'FDP', short: 'FDP', color: '#ffed00', base: 'liberty', lr: 6, seats: 0, poll: 3.5,
        blurb: 'Free-market liberals: lower taxes, less regulation, balanced budgets.',
        wants: { immigration: 2 },
      },
    ],
  },
  JPN: {
    chamber: 'House of Representatives',
    electionEvery: 48,
    firstElection: 33, // October 2028
    parties: [
      {
        id: 'ldp', name: 'Liberal Democratic Party', short: 'LDP', color: '#3ca324', base: 'centre', lr: 6.5, seats: 196, poll: 32, governing: true,
        blurb: 'Conservative party of government: growth and stimulus, stronger defence, cautious on immigration.',
        wants: { immigration: 1, retirementAge: 65, buyerSubsidy: 1, income: 0.95 },
        budget: { defence: 1.5, infrastructure: 1.2 },
      },
      {
        id: 'cdp', name: 'Constitutional Democratic Party', short: 'CDP', color: '#4a7fd4', base: 'workers', lr: 3.5, seats: 148, poll: 8,
        blurb: 'Centre-left: social security, gender equality, a lower consumption tax on food.',
        wants: { sales: 0.85, immigration: 1.5, carbonTax: 1.5 },
      },
      {
        id: 'ishin', name: 'Japan Innovation Party', short: 'Ishin', color: '#b8ce2f', base: 'liberty', lr: 6.5, seats: 35, poll: 5,
        blurb: 'Reformist right: smaller government, decentralization, deregulation.',
        wants: { immigration: 1.5 },
      },
      {
        id: 'dpfp', name: 'Democratic Party for the People', short: 'DPFP', color: '#f8bc00', base: 'centre', lr: 5, seats: 27, poll: 7,
        blurb: 'Centrist: raise take-home pay with income tax cuts, energy security.',
        wants: { income: 0.75, carbonTax: 0.5, immigration: 1.5 },
      },
      {
        id: 'komeito', name: 'Komeito', short: 'Komeito', color: '#f55881', base: 'centre', lr: 5, seats: 24, poll: 4,
        blurb: 'Buddhist-backed centrists: welfare, education, peace.',
        wants: { immigration: 1.5 },
        budget: { welfare: 1.2, education: 1.2, defence: 0.9 },
      },
      {
        id: 'reiwa', name: 'Reiwa Shinsengumi', short: 'Reiwa', color: '#b0329c', base: 'workers', lr: 2, seats: 9, poll: 3,
        blurb: 'Left populists: abolish the consumption tax, big public spending.',
        wants: { sales: 0 },
      },
      {
        id: 'jcp', name: 'Japanese Communist Party', short: 'JCP', color: '#db001c', base: 'workers', lr: 1, seats: 8, poll: 3,
        blurb: 'Communists: tax the rich and corporations, higher wages, pacifism.',
        wants: { topTax: 20, corporate: 1.8 },
        budget: { defence: 0.5 },
      },
      {
        id: 'sanseito', name: 'Sanseito', short: 'Sanseito', color: '#ff7f00', base: 'national', lr: 9, seats: 3, poll: 7,
        blurb: 'Nationalist right: "Japanese first", restrict immigration, cut taxes.',
        wants: { immigration: 0, income: 0.8, sales: 0.7 },
      },
    ],
  },
};
