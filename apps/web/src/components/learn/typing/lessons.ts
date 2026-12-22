import { canType } from "./keyboard";
import { FR_WORDS } from "./words";

/** The course: a few keys at a time, the text made only of keys already learnt. */

export interface Lesson {
  id: string;
  /** The characters it brings. */
  keys: string;
  /** What the text is made of once the keys are known. */
  kind: "keys" | "words" | "capitals" | "numbers" | "sentences" | "symbols";
  part: "home" | "top" | "bottom" | "accents" | "capitals" | "numbers" | "code";
}

export const LESSONS: Lesson[] = [
  { id: "fj", keys: "fj", kind: "keys", part: "home" },
  { id: "dk", keys: "dk", kind: "keys", part: "home" },
  { id: "sl", keys: "sl", kind: "keys", part: "home" },
  { id: "qm", keys: "qm", kind: "keys", part: "home" },
  { id: "gh", keys: "gh", kind: "keys", part: "home" },
  { id: "ei", keys: "ei", kind: "words", part: "top" },
  { id: "ru", keys: "ru", kind: "words", part: "top" },
  { id: "ty", keys: "ty", kind: "words", part: "top" },
  { id: "ap", keys: "ap", kind: "words", part: "top" },
  { id: "zo", keys: "zo", kind: "words", part: "top" },
  { id: "vn", keys: "vn", kind: "words", part: "bottom" },
  { id: "cb", keys: "cb", kind: "words", part: "bottom" },
  { id: "xw", keys: "xw", kind: "words", part: "bottom" },
  { id: "comma", keys: ",;:!", kind: "words", part: "bottom" },
  { id: "eacute", keys: "éè", kind: "words", part: "accents" },
  { id: "cedilla", keys: "çàù", kind: "words", part: "accents" },
  { id: "circumflex", keys: "âêîôû", kind: "words", part: "accents" },
  { id: "apostrophe", keys: "'-", kind: "sentences", part: "accents" },
  { id: "capitals-left", keys: "QSDFGAZERTWXCVB", kind: "capitals", part: "capitals" },
  { id: "capitals-right", keys: "HJKLMYUIOPN", kind: "capitals", part: "capitals" },
  { id: "period", keys: ".?/", kind: "sentences", part: "capitals" },
  { id: "diaeresis", keys: "ëïü", kind: "words", part: "capitals" },
  { id: "digits-left", keys: "12345", kind: "numbers", part: "numbers" },
  { id: "digits-right", keys: "67890", kind: "numbers", part: "numbers" },
  { id: "quotes", keys: '"()_=+', kind: "symbols", part: "code" },
  { id: "operators", keys: "<>*%$&", kind: "symbols", part: "code" },
  { id: "braces", keys: "{}[]", kind: "symbols", part: "code" },
  { id: "altgr", keys: "#|\\@", kind: "symbols", part: "code" },
];

/** What may be typed in a lesson: its keys and those of the lessons before, and the space bar. */
export const learnedAt = (index: number): Set<string> => new Set([" ", ...LESSONS.slice(0, index + 1).flatMap((l) => [...l.keys])]);

/** The first lesson not passed yet; the last one when all are. */
export function currentLesson(passed: ReadonlySet<string>): number {
  const i = LESSONS.findIndex((l) => !passed.has(l.id));
  return i < 0 ? LESSONS.length - 1 : i;
}

/** Small seeded generator: the same seed gives the same text. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(rnd: () => number, a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;

/** Sentences and pieces of code for the later lessons; a lesson uses those it can type. */
const PHRASES = [
  "c'est l'heure, j'arrive", "l'air est doux, l'eau aussi", "il n'a rien dit, elle non plus", "d'abord l'essentiel, puis le reste", "qu'est-ce qu'il a dit",
  "aujourd'hui, tout va bien", "peut-être demain, peut-être jamais", "est-ce que tu viens ce soir", "un rendez-vous, puis un après-midi libre", "l'an dernier, j'ai appris l'italien",
  "il s'est levé tôt, comme d'habitude", "vingt-deux pages, dix-sept images", "n'oublie pas l'essentiel : respirer", "s'il pleut, on reste ici ; sinon, on sort",
  "Le train part dans une minute.", "Tu viens avec nous ce soir ?", "Elle travaille ici depuis mai.", "Pose les mains, puis respire.", "Quel est le nom de ce fichier ?",
  "Paul arrive demain matin.", "Marie habite Lyon, Hugo habite Nantes.", "Rien ne presse. On recommence.", "Qui a pris la photo ?", "Le dossier est dans src/pages.",
  "Il pleut sur Brest. Il neige sur Annecy.", "Garde les yeux sur le texte.", "Oui et/ou non ?", "Une phrase, un point. Une question, un autre signe ?",
];
const SNIPPETS = [
  "a = b + c", "total = total + 1", 'nom = "Paul"', "max(a, b)", "f(x) = x + 1", "taille_max = 10", 'print("ok")', "somme(1, 2, 3)", "(a + b) = c", "nom_de_fichier", "__init__", 'lire("a", "b")',
  "a < b", "i * 2", "x > 10", "a <= b", "a >= 0", "100 % 3", "$prix * 2", "&valeur", "a && b", "<div>", "</p>", "vector<int>", "$total = $a + $b", "i < 10 && i > 0", "50 %",
  "int[] t;", "t[0] = 1;", "{ a: 1, b: 2 }", "liste[i]", "if (a) { b(); }", "[1, 2, 3]", "x = t[i + 1];", "{ }", "() => { }", "grille[x][y]", "return { a, b };",
  "#include <vector>", "a || b", "\\n", "@Override", "# un commentaire", 'printf("%d\\n", x);', "x | y", "@media", "C:\\src", "#define MAX 10", "a || (b && c)", "\\t\\n",
];

/** Groups of keys: the new ones alone, doubled, then mixed with what surrounds them. */
function drill(rnd: () => number, fresh: string[], known: string[], groups: number): string[] {
  const out: string[] = [];
  for (const a of fresh) out.push(a.repeat(3));
  while (out.length < groups) {
    const size = 2 + Math.floor(rnd() * 3);
    out.push(Array.from({ length: size }, () => (rnd() < 0.62 || !known.length ? pick(rnd, fresh) : pick(rnd, known))).join(""));
  }
  return out.slice(0, Math.max(groups, fresh.length));
}

/** About `length` characters for a lesson: first its keys, then real words when there are enough. */
export function lessonText(index: number, seed: number, length = 170): string {
  const lesson = LESSONS[index]!;
  const rnd = random(seed);
  const may = learnedAt(index);
  const fits = (w: string) => [...w].every((c) => may.has(c));
  const fresh = [...lesson.keys];
  const letters = [...may].filter((c) => /\p{L}/u.test(c) && !fresh.includes(c) && c === c.toLowerCase());
  // Small groups stay on the home row: the hands go back there between two reaches.
  const home = letters.filter((c) => "qsdfghjklm".includes(c));
  const out: string[] = [];
  const size = () => out.join(" ").length;
  let last = "";
  const push = (w: string) => {
    if (w === last && lesson.kind !== "keys") return;
    out.push(w);
    last = w;
  };

  if (lesson.kind === "keys") {
    out.push(...drill(rnd, fresh, letters, 10));
    while (size() < length) push(drill(rnd, fresh, letters, 12).at(-1)!);
    return out.join(" ");
  }
  if (lesson.kind === "capitals") {
    const words = FR_WORDS.filter((w) => w.length > 2 && fits(w.slice(1)) && fresh.includes(w[0]!.toUpperCase()));
    out.push(...fresh.map((c) => c + c.toLowerCase()));
    while (size() < length + 30) {
      const w = pick(rnd, words);
      push(w[0]!.toUpperCase() + w.slice(1));
    }
    return out.join(" ");
  }
  if (lesson.kind === "numbers") {
    out.push(...fresh.map((c) => c.repeat(2)));
    const digits = [...may].filter((c) => /\d/.test(c));
    const nouns = ["pages", "minutes", "jours", "euros", "lignes", "fichiers", "km", "fois"];
    while (size() < length) {
      let n = "";
      for (let i = 0, k = 1 + Math.floor(rnd() * 4); i < k; i++) n += rnd() < 0.7 ? pick(rnd, fresh) : pick(rnd, digits);
      if (n.length > 1 && n[0] === "0") n = `${pick(rnd, digits.filter((d) => d !== "0"))}${n.slice(1)}`;
      push(rnd() < 0.45 ? `${n} ${pick(rnd, nouns)}` : n);
    }
    return out.join(" ");
  }

  const bank = lesson.kind === "symbols" ? SNIPPETS.filter(fits) : lesson.kind === "sentences" ? PHRASES.filter(fits) : FR_WORDS.filter(fits);
  const withNew = bank.filter((w) => fresh.some((c) => w.includes(c)));
  // The new keys alone first (a third), accents on their letter, punctuation after a word.
  const marks = !/\p{L}/u.test(lesson.keys);
  if (marks && lesson.kind === "words") {
    const plain = bank.filter((w) => w.length > 2);
    // French puts a space before the tall marks. In turn, so that none is left out.
    const inTurn = [",", " ;", ",", " :", ",", " !"];
    for (let i = 0; size() < length; i++) push(pick(rnd, plain) + (i % 2 ? inTurn[((i - 1) / 2) % inTurn.length]! : ""));
    return out.join(" ");
  }
  out.push(...drill(rnd, fresh, lesson.kind === "words" ? home : [], lesson.kind === "words" ? Math.max(9, fresh.length) : fresh.length));
  while (size() < length) {
    if (withNew.length && rnd() < 0.8) push(pick(rnd, withNew));
    else push(pick(rnd, bank));
  }
  return out.join(" ");
}

/* ── Free texts ── */

/** Words in a row, or whole sentences. Never the same word twice in a row. */
export function freeText(words: readonly string[], sentences: readonly string[] | null, count: number, rnd: () => number): string {
  const out: string[] = [];
  if (sentences) {
    let left = [...sentences];
    while (out.length < count) {
      if (!left.length) left = [...sentences];
      out.push(...left.splice(Math.floor(rnd() * left.length), 1)[0]!.split(" "));
    }
    return out.join(" ");
  }
  const bank = words.filter(canType);
  while (out.length < count) {
    const w = pick(rnd, bank);
    if (w !== out[out.length - 1]) out.push(w);
  }
  return out.join(" ");
}

/* ── Weak spots ── */

export interface Stat {
  key: string;
  hits: number;
  misses: number;
  ms: number;
  timed: number;
}
/** How much a key deserves practice: its misses, and its slowness against the student's own median. */
export function weaknesses(stats: Stat[], minCount = 5): { key: string; weight: number; missRate: number; latency: number | null }[] {
  const seen = stats.filter((s) => s.hits + s.misses >= minCount && s.key.trim().length === s.key.length);
  const times = seen.filter((s) => s.timed >= 3).map((s) => s.ms / s.timed).sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)] ?? 0;
  return seen
    .map((s) => {
      // One miss in five strokes proves little: the rate is pulled towards a usual 4 %.
      const missRate = (s.misses + 0.4) / (s.hits + s.misses + 10);
      const latency = s.timed >= 3 ? s.ms / s.timed : null;
      const slow = latency && median ? Math.max(0, latency / median - 1) : 0;
      return { key: s.key, weight: missRate * 10 + slow, missRate: s.misses / (s.hits + s.misses), latency };
    })
    .sort((a, b) => b.weight - a.weight);
}

/** Words drawn in proportion to the weak keys and pairs they hold. */
export function weakText(keys: Stat[], pairs: Stat[], words: readonly string[], count: number, rnd: () => number): string {
  const k = new Map(weaknesses(keys).slice(0, 12).map((w) => [w.key.toLowerCase(), w.weight]));
  const p = new Map(weaknesses(pairs, 3).slice(0, 25).map((w) => [w.key.toLowerCase(), w.weight]));
  const scored = words
    .filter((w) => w.length > 1 && canType(w))
    .map((w) => {
      let s = 0;
      for (let i = 0; i < w.length; i++) s += (k.get(w[i]!) ?? 0) + (p.get(w.slice(i, i + 2)) ?? 0);
      return { w, s: (s / Math.sqrt(w.length)) ** 2 + 0.002 };
    });
  const total = scored.reduce((n, x) => n + x.s, 0);
  const out: string[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    let r = rnd() * total;
    const w = scored.find((x) => (r -= x.s) <= 0)?.w ?? scored[scored.length - 1]!.w;
    // Not again within the last four words.
    if (!out.slice(-4).includes(w)) out.push(w);
  }
  return out.join(" ");
}
