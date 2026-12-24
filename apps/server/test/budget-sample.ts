import { addDays, addMonth, dayOf, monthOf } from "../src/services/budget-money.js";

/**
 * An invented person and an invented year and a half, written the way a French bank writes its files. For
 * the tests, and to look at the pages with something in them. Nobody's account.
 */
export interface SampleRow {
  date: string;
  cents: number;
  raw: string;
}
/** The same figures every time. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fr = (date: string) => date.split("-").reverse().join("/");
const euro = (cents: number) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;

export function sampleRows(today: string, months = 18): SampleRow[] {
  const next = random(7);
  const out: SampleRow[] = [];
  const add = (date: string, cents: number, raw: string) => void (date <= today && out.push({ date, cents, raw }));
  const card = (date: string, cents: number, shop: string) => add(date, -cents, `PAIEMENT PAR CARTE X4821 ${shop} ${date.slice(8)}/${date.slice(5, 7)}`);
  const debit = (date: string, cents: number, who: string) => add(date, -cents, `PRELEVEMENT ${who}`);
  const between = (a: number, b: number) => Math.round(a + next() * (b - a));
  const shops: [shop: string, low: number, high: number, perMonth: number][] = [
    ["CARREFOUR MARKET NANTES", 1800, 5200, 3],
    ["LIDL 2214 REZE", 1200, 3900, 2.5],
    ["BOULANGERIE DU PONT", 180, 640, 6],
    ["MC DONALDS 1187", 750, 1450, 1.6],
    ["UBER EATS HELP.UBER.COM", 1400, 2600, 1.4],
    ["SNCF VOYAGEURS", 1500, 6400, 0.8],
    ["TOTALENERGIES RELAIS", 2500, 4800, 0.7],
    ["FNAC NANTES", 1200, 5900, 0.4],
    ["DECATHLON 0412", 900, 4900, 0.4],
    ["PHARMACIE DES HALLES", 380, 1900, 0.6],
    ["CINEMA GAUMONT", 890, 1390, 0.7],
    ["ACTION 5120", 450, 1800, 0.7],
    ["LE PETIT ZINC", 1100, 2400, 1.1],
    ["SARL KOBALT 44", 1500, 3200, 0.4],
    ["STEAMGAMES.COM 4259522", 499, 2999, 0.3],
  ];
  const first = addMonth(monthOf(today), 1 - months);
  for (let i = 0; i < months; i++) {
    const m = addMonth(first, i);
    const left = months - 1 - i;
    add(dayOf(m, 28), 128_450 + (left < 9 ? 6200 : 0), "VIREMENT EN VOTRE FAVEUR ATELIERS DUMONT SALAIRE");
    add(dayOf(m, 5), 17_300, "VIREMENT EN VOTRE FAVEUR CAF DE LOIRE ATLANTIQUE");
    add(dayOf(m, 3), -46_000, "VIREMENT EMIS WEB AGENCE DU PARC LOYER");
    debit(dayOf(m, 12), left < 5 ? 1299 : 999, "FREE MOBILE SEPA FMPMT-0001");
    debit(dayOf(m, 9), between(3900, 5200), "EDF CLIENTS PARTICULIERS");
    debit(dayOf(m, 15), 2999, "FREE TELECOM FREE HAUTDEBIT");
    card(dayOf(m, 17), left < 3 ? 1499 : 1349, "NETFLIX.COM");
    card(dayOf(m, 21), 607, "SPOTIFY P1A2B3");
    if (left < 4) card(dayOf(m, 8), 1199, "DEEZER PARIS");
    debit(dayOf(m, 6), 2299, "BASIC FIT FRANCE");
    if (left < 2) card(dayOf(m, 24), 2300, "OPENAI CHATGPT SUBSCR");
    if (m.endsWith("-01")) card(dayOf(m, 19), 6990, "AMAZON PRIME FR");
    if (m.endsWith("-09")) debit(dayOf(m, 22), 14_860, "MAIF COTISATION HABITATION");
    add(dayOf(m, 29), -(left % 4 === 1 ? 20_000 : 12_000), "VIREMENT EMIS WEB VERS LIVRET A");
    if (left % 5 === 2) add(dayOf(m, 14), 6000, "VIREMENT EN VOTRE FAVEUR DEPUIS LIVRET A");
    if (left % 6 === 3) add(dayOf(m, 20), -5000, "VIREMENT EMIS WEB EPARGNE");
    if (next() < 0.5) add(dayOf(m, between(2, 26)), -between(2, 6) * 1000, "RETRAIT AU DISTRIBUTEUR NANTES CENTRE");
    if (m.endsWith("-12")) for (const [d, shop, c] of [[6, "FNAC NANTES", 7990], [11, "SEPHORA", 4650], [18, "CULTURA", 5230], [19, "MICROMANIA", 5999]] as const) card(dayOf(m, d), c, shop);
    if (m.endsWith("-07")) for (const [d, shop, c] of [[12, "SNCF VOYAGEURS", 9400], [14, "AIRBNB", 21_600], [16, "CAMPING DES PINS", 8800]] as const) card(dayOf(m, d), c, shop);
    for (const [shop, low, high, per] of shops)
      for (let k = Math.floor(per + next()); k > 0; k--) {
        // Weekends weigh more, as they do.
        let d = dayOf(m, between(1, 28));
        if (next() < 0.4) while (![0, 6].includes(new Date(`${d}T12:00:00`).getDay())) d = addDays(d, 1);
        if (monthOf(d) === m) card(d, between(low, high), shop);
      }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The rows as a file with a preamble, labels on several lines, debit and credit apart. */
export function sampleCsv(rows: SampleRow[], today: string, balance: number, extra = ""): Buffer {
  const line = (r: SampleRow) => {
    const cut = r.raw.indexOf(" ", 12);
    return `${fr(r.date)};"${r.raw.slice(0, cut)}${" ".repeat(8)}\n${r.raw.slice(cut + 1)}  \n\n";${r.cents < 0 ? euro(-r.cents) : ""};${r.cents > 0 ? euro(r.cents) : ""};`;
  };
  const spaced = euro(balance).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return Buffer.from(
    `Téléchargement du ${fr(today)};\n\nM. EXEMPLE\nCompte de dépôt carte n° 00012345678;\nSolde au ${fr(today)} ${spaced} €\n\nListe des opérations du compte entre le ${fr(rows[0]!.date)} et le ${fr(today)};\n\nDate;Libellé;Débit euros;Crédit euros;\n${[...rows].reverse().map(line).join("\n")}\n\n${extra}`.replace(/€/g, "\u00a4"),
    "latin1",
  );
}
