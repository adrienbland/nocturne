import type { BudgetFlow } from "@nocturne/shared";
import { labelKey } from "./budget-import.js";
import { norm } from "./budget-money.js";

/**
 * The small categoriser: multinomial naive Bayes over the words of a label and the size of the
 * amount, learned from the operations the user has labelled. It says how sure it is; a label with
 * no word it has met before gets no answer rather than the most common category.
 */

export interface Example {
  raw: string;
  cents: number;
  categoryId: string;
}
export interface Guess {
  categoryId: string;
  confidence: number;
}

const ALPHA = 0.2;
/** Fill the category in without asking only above this. */
export const SURE = 0.9;
/** Propose it, for one click, above this. */
export const LIKELY = 0.4;
export const MIN_EXAMPLES = 10;

const words = (raw: string) => [...new Set(labelKey(raw).split(" ").filter((w) => w.length > 2))];
/** Sign and size: ×2 steps, so 4 € and 40 € differ, 41 € and 43 € don't. */
const bucket = (cents: number) => `${cents < 0 ? "-" : "+"}${Math.floor(Math.log2(Math.abs(cents) / 100 + 1))}`;

interface Class {
  docs: number;
  tokens: number;
  count: Map<string, number>;
}

export class Categoriser {
  private classes = new Map<string, Class>();
  private vocab = new Map<string, number>();
  readonly examples: number;

  constructor(examples: Example[]) {
    this.examples = examples.length;
    for (const e of examples) this.add(e);
  }
  private add(e: Example) {
    const c = this.classes.get(e.categoryId) ?? { docs: 0, tokens: 0, count: new Map<string, number>() };
    this.classes.set(e.categoryId, c);
    c.docs++;
    for (const w of [...words(e.raw), bucket(e.cents)]) {
      c.tokens++;
      c.count.set(w, (c.count.get(w) ?? 0) + 1);
      this.vocab.set(w, (this.vocab.get(w) ?? 0) + 1);
    }
  }
  get ready() {
    return this.examples >= MIN_EXAMPLES && this.classes.size >= 2;
  }
  get categories() {
    return this.classes.size;
  }

  guess(raw: string, cents: number, allowed: (categoryId: string) => boolean = () => true): Guess | null {
    if (!this.ready) return null;
    const known = words(raw).filter((w) => this.vocab.has(w));
    if (!known.length) return null;
    const scores: { id: string; log: number }[] = [];
    for (const [id, c] of this.classes) {
      if (!allowed(id)) continue;
      let log = Math.log(c.docs / this.examples);
      for (const w of [...known, bucket(cents)]) log += Math.log(((c.count.get(w) ?? 0) + ALPHA) / (c.tokens + ALPHA * this.vocab.size));
      scores.push({ id, log });
    }
    if (!scores.length) return null;
    scores.sort((a, b) => b.log - a.log);
    const top = scores[0]!;
    const posterior = 1 / scores.reduce((n, s) => n + Math.exp(s.log - top.log), 0);
    // Naive Bayes is always sure of itself: temper it by how often these words were really seen in
    // that category (once: at most 0.8; four times out of four: 0.91) and by the words it does not know.
    const c = this.classes.get(top.id)!;
    const evidence = Math.max(...known.map((w) => ((c.count.get(w) ?? 0) / this.vocab.get(w)!) * ((c.count.get(w) ?? 0) + 1) / ((c.count.get(w) ?? 0) + 1.5)));
    const coverage = 0.8 + 0.2 * (known.length / words(raw).length);
    return { categoryId: top.id, confidence: Math.round(posterior * evidence * coverage * 1000) / 1000 };
  }

  /** Five-fold check on the user's own labels: the share found again when hidden. */
  static accuracy(examples: Example[]): number | null {
    if (examples.length < 20) return null;
    // The latest thousand say enough, and are checked in no time.
    examples = examples.slice(0, 1000);
    let right = 0;
    for (let k = 0; k < 5; k++) {
      const model = new Categoriser(examples.filter((_, i) => i % 5 !== k));
      for (const [i, e] of examples.entries()) if (i % 5 === k && model.guess(e.raw, e.cents)?.categoryId === e.categoryId) right++;
    }
    return Math.round((right / examples.length) * 100) / 100;
  }
}

/** First categories, in groups. Everything can be renamed, added or removed. */
export const DEFAULT_CATEGORIES: { id: string; grp: string; name: string; kind: BudgetFlow }[] = [
  ["rent", "Logement", "Loyer"],
  ["energy", "Logement", "Électricité et eau"],
  ["home-insurance", "Logement", "Assurance habitation"],
  ["home", "Logement", "Équipement de la maison"],
  ["groceries", "Quotidien", "Courses"],
  ["restaurants", "Quotidien", "Restaurants et livraisons"],
  ["canteen", "Quotidien", "Midi au travail"],
  ["cash", "Quotidien", "Espèces"],
  ["transit", "Transports", "Train et transports"],
  ["car", "Transports", "Voiture et carburant"],
  ["phone", "Abonnements", "Téléphone et internet"],
  ["streaming", "Abonnements", "Musique et vidéo"],
  ["software", "Abonnements", "Logiciels et services"],
  ["leisure", "Loisirs", "Sorties"],
  ["games", "Loisirs", "Jeux vidéo"],
  ["sport", "Loisirs", "Sport"],
  ["travel", "Loisirs", "Voyages"],
  ["clothes", "Achats", "Vêtements"],
  ["tech", "Achats", "Informatique"],
  ["shopping", "Achats", "Autres achats"],
  ["gifts", "Achats", "Cadeaux"],
  ["health", "Santé et soin", "Santé"],
  ["care", "Santé et soin", "Coiffeur et soins"],
  ["studies", "Études", "Études"],
  ["bank-fees", "Administratif", "Frais bancaires"],
  ["taxes", "Administratif", "Impôts et démarches"],
  ["insurance", "Administratif", "Mutuelle et assurances"],
  ["salary", "Revenus", "Salaire", "income"],
  ["benefits", "Revenus", "Aides et primes", "income"],
  ["refunds", "Revenus", "Remboursements", "income"],
  ["other-income", "Revenus", "Autres revenus", "income"],
  ["saving", "Mouvements", "Épargne et virements internes", "transfer"],
].map(([id, grp, name, kind]) => ({ id: id!, grp: grp!, name: name!, kind: (kind ?? "expense") as BudgetFlow }));

/** What common French labels mean before anything was learned. Marked as guessed, like the rest. */
const HINTS: [RegExp, string, "-" | "+" | ""][] = [
  [/\b(SALAIRE|PAIE|PAYE|REMUNERATION)\b/, "salary", "+"],
  [/\b(CAF|CROUS|APL|BOURSE|PRIME D ACTIVITE|PRIME)\b/, "benefits", "+"],
  [/\b(CPAM|MUTUELLE|SECU|SECURITE SOCIALE|REMBOURSEMENT)\b/, "refunds", "+"],
  [/\b(LOYER|FONCIA|NEXITY|AGENCE IMMOBILIERE|RESIDENCE)\b/, "rent", "-"],
  [/\b(EDF|ENGIE|TOTALENERGIES|EKWATEUR|OCTOPUS ENERGY|VEOLIA|SUEZ|EAU DE)\b/, "energy", "-"],
  [/\b(CARREFOUR|AUCHAN|LECLERC|LIDL|ALDI|INTERMARCHE|MONOPRIX|FRANPRIX|CASINO|SUPER U|HYPER U|U EXPRESS|PICARD|BIOCOOP|BOULANGERIE)\b/, "groceries", "-"],
  [/\b(RESTAURANT|MCDONALD|MCDO|BURGER|KFC|UBER EATS|UBEREATS|DELIVEROO|JUST EAT|PIZZA|SUSHI|KEBAB|TACOS|BRASSERIE|CAFE|STARBUCKS)\b/, "restaurants", "-"],
  [/\b(CANTINE|CROUS|SODEXO|COMPASS|ELIOR|API RESTAURATION|SWILE|EDENRED)\b/, "canteen", "-"],
  [/\b(BISTROT|BISTRO|BAR|PUB|PIZZERIA|CREPERIE|BOULANGERIE CAFE)\b/, "restaurants", "-"],
  [/\b(RETRAIT|DAB)\b/, "cash", "-"],
  [/\b(SNCF|RATP|TCL|NAVIGO|TRAINLINE|BLABLACAR|FLIXBUS|OUIGO|UBER|BOLT|LIME)\b/, "transit", "-"],
  [/\b(TOTAL|ESSO|SHELL|STATION|PEAGE|VINCI AUTOROUTES|PARKING|INDIGO)\b/, "car", "-"],
  [/\b(FREE|ORANGE|SFR|BOUYGUES|SOSH|RED BY SFR|B AND YOU)\b/, "phone", "-"],
  [/\b(SPOTIFY|NETFLIX|DEEZER|DISNEY|PRIME VIDEO|CANAL|YOUTUBE|CRUNCHYROLL)\b/, "streaming", "-"],
  [/\b(OPENAI|ANTHROPIC|GITHUB|OVH|GOOGLE|APPLE COM|ICLOUD|MICROSOFT|ADOBE|NOTION|HETZNER)\b/, "software", "-"],
  [/\b(STEAM|STEAMGAMES|PLAYSTATION|NINTENDO|EPIC GAMES|XBOX|INSTANT GAMING)\b/, "games", "-"],
  [/\b(CINEMA|UGC|PATHE|GAUMONT|THEATRE|CONCERT|MUSEE)\b/, "leisure", "-"],
  [/\b(BASIC FIT|FITNESS|DECATHLON|SALLE DE SPORT|KEEPCOOL)\b/, "sport", "-"],
  [/\b(AIRBNB|BOOKING|HOTEL|RYANAIR|EASYJET|AIR FRANCE)\b/, "travel", "-"],
  [/\b(ZARA|H M|UNIQLO|KIABI|ZALANDO|VINTED|CELIO|JULES)\b/, "clothes", "-"],
  [/\b(LDLC|MATERIEL NET|BOULANGER|DARTY|FNAC|TOP ACHAT)\b/, "tech", "-"],
  [/\b(IKEA|LEROY MERLIN|CASTORAMA|MAISONS DU MONDE)\b/, "home", "-"],
  [/\b(AMAZON|CDISCOUNT|ALIEXPRESS|ACTION|TEMU)\b/, "shopping", "-"],
  [/\b(PHARMACIE|DOCTEUR|DR|LABORATOIRE|DENTISTE|OPTICIEN)\b/, "health", "-"],
  [/\b(COIFFEUR|COIFFURE|SEPHORA)\b/, "care", "-"],
  [/\b(COTISATION|COMMISSION|FRAIS BANCAIRES|AGIOS)\b/, "bank-fees", "-"],
  [/\b(DGFIP|IMPOT|IMPOTS|TRESOR PUBLIC|AMENDE)\b/, "taxes", "-"],
  [/\b(MAIF|MACIF|MAAF|GMF|MMA|ALAN|HARMONIE|LMDE|HEYME)\b/, "insurance", "-"],
];
export function hint(raw: string, cents: number): Guess | null {
  const s = norm(raw);
  const hit = HINTS.find(([re, , sign]) => (sign === "" || (sign === "+") === cents > 0) && re.test(s));
  return hit ? { categoryId: hit[1], confidence: 0.75 } : null;
}
