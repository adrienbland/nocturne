import { norm } from "./budget-money.js";

/**
 * Some French banks are a federation of regional ones, each with its own entry in the list of banks: one
 * must pick one's own. This says which departments each one covers, to bring the likely one up. Only a
 * help: borders move, two may share a department, and searching by name always finds them all.
 */
const REGIONS: { group: string; starts: RegExp; banks: [words: string, departments: string][] }[] = [
  {
    group: "Crédit Agricole",
    starts: /^(CREDIT AGRICOLE|CA) /,
    banks: [
      ["ALPES PROVENCE", "05 13 84"],
      ["ALSACE VOSGES", "67 68 88"],
      ["ANJOU MAINE", "49 53 72"],
      ["AQUITAINE", "33 40 47"],
      ["ATLANTIQUE VENDEE", "44 85"],
      ["BRIE PICARDIE", "60 77 80"],
      ["CENTRE EST", "01 69 71"],
      ["CENTRE FRANCE", "03 15 19 23 63"],
      ["CENTRE LOIRE", "18 45 58"],
      ["CENTRE OUEST", "36 87"],
      ["CHAMPAGNE BOURGOGNE", "10 21 52 89"],
      ["CHARENTE MARITIME DEUX SEVRES", "17 79"],
      ["CHARENTE PERIGORD", "16 24"],
      ["CORSE", "2A 2B"],
      ["COTES ARMOR", "22"],
      ["SAVOIE", "73 74"],
      ["FINISTERE", "29"],
      ["FRANCHE COMTE", "25 39 70 90"],
      ["GUADELOUPE", "971"],
      ["ILLE VILAINE", "35"],
      ["LANGUEDOC", "11 30 34 48"],
      ["LOIRE HAUTE LOIRE", "42 43"],
      ["LORRAINE", "54 55 57"],
      ["MARTINIQUE", "972 973"],
      ["MORBIHAN", "56"],
      ["NORD FRANCE", "59 62"],
      ["NORD EST", "02 08 51"],
      ["NORD MIDI PYRENEES", "12 46 81 82"],
      ["NORMANDIE SEINE", "27 76"],
      ["NORMANDIE", "14 50 61"],
      ["PARIS", "75 78 91 92 93 94 95"],
      ["ILE FRANCE", "75 78 91 92 93 94 95"],
      ["PROVENCE COTE AZUR", "04 06 83"],
      ["PYRENEES GASCOGNE", "32 64 65"],
      ["REUNION", "974 976"],
      ["SUD RHONE ALPES", "07 26 38 69"],
      ["SUD MEDITERRANEE", "09 66"],
      ["TOULOUSE", "31"],
      ["TOURAINE POITOU", "37 86"],
      ["VAL FRANCE", "28 41"],
    ],
  },
  { group: "Banque Populaire", starts: /^(BANQUE POPULAIRE|BP|(?=BRED\b)) ?/, banks: [
      ["ALSACE LORRAINE CHAMPAGNE", "08 10 51 52 54 55 57 67 68 88"],
      ["AQUITAINE CENTRE ATLANTIQUE", "16 17 19 23 24 33 40 64 79 86 87"],
      ["AUVERGNE RHONE ALPES", "01 03 05 07 15 26 38 42 43 63 69 73 74"],
      ["BOURGOGNE FRANCHE COMTE", "21 25 39 58 70 71 89 90"],
      ["GRAND OUEST", "22 29 35 44 49 50 53 56 61 72 85"],
      ["MEDITERRANEE", "04 06 13 2A 2B 83 84"],
      ["NORD", "02 08 59 62"],
      ["OCCITANE", "12 31 32 46 47 65 81 82"],
      ["RIVES PARIS", "60 75 77 91 93 94 95"],
      ["SUD", "09 11 30 34 48 66"],
      ["VAL FRANCE", "18 28 36 37 41 45 78 91 92"],
      ["BRED", "02 14 27 75 76 77 78 92 93 94 95 971 972 973 974"],
    ] },
  { group: "Caisse d'Épargne", starts: /^(CAISSE D EPARGNE|CAISSE EPARGNE) /, banks: [
      ["AQUITAINE POITOU CHARENTES", "16 17 24 33 40 47 64 79 86"],
      ["AUVERGNE LIMOUSIN", "03 15 19 23 43 63 87"],
      ["BOURGOGNE FRANCHE COMTE", "21 25 39 58 70 71 89 90"],
      ["BRETAGNE PAYS LOIRE", "22 29 35 44 49 53 56 72 85"],
      ["COTE AZUR", "06 83"],
      ["GRAND EST", "08 10 51 52 54 55 57 67 68 88"],
      ["HAUTS FRANCE", "02 59 60 62 80"],
      ["ILE FRANCE", "75 77 78 91 92 93 94 95"],
      ["LANGUEDOC ROUSSILLON", "11 30 34 48 66"],
      ["LOIRE CENTRE", "18 28 36 37 41 45"],
      ["LOIRE DROME ARDECHE", "07 26 42"],
      ["MIDI PYRENEES", "09 12 31 32 46 65 81 82"],
      ["NORMANDIE", "14 27 50 61 76"],
      ["CEPAC", "04 05 13 2A 2B 84 971 972 973 974"],
      ["PROVENCE ALPES CORSE", "04 05 13 2A 2B 84 971 972 973 974"],
      ["RHONE ALPES", "01 38 69 73 74"],
    ] },
];
const LITTLE = /\b(DE|DU|DES|LA|LE|LES|D|L|ET|EN)\b/g;
/** "Crédit Agricole de la Touraine et du Poitou" → the group, and 37 and 86. */
export function regionOf(bank: string): { group: string | null; departments: string[] } {
  const name = norm(bank);
  const g = REGIONS.find((r) => r.starts.test(name));
  if (!g) return { group: null, departments: [] };
  const words = ` ${name.replace(g.starts, "").replace(LITTLE, " ").replace(/\s+/g, " ").replace("COTES AZUR", "COTE AZUR").trim()} `;
  // The longest name first: "Normandie-Seine" is not "Normandie".
  const hit = [...g.banks].sort((a, b) => b[0].length - a[0].length).find(([w]) => words.includes(` ${w} `) || words.includes(` ${w}`));
  return { group: g.group, departments: hit ? hit[1].split(" ") : [] };
}
