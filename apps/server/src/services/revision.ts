import type Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import { logActivity } from "./activity.js";
import { parseJson, type Chat } from "./ai.js";
import { extractPdf, officeText } from "./inbox.js";
import type { LibraryIndex } from "./library.js";

/**
 * Revision material for one unit (a prosit), written by the chat model from the unit's own
 * sources: the student's files first (return slides, reports, notes), then the subject and
 * objectives of the parcours, then the vault notes. A summary sheet (Markdown), a quiz,
 * exercises with their solution and flashcards. Made again only when the sources change.
 */

export interface QuizQuestion {
  /** multi: several right choices (past papers' "réponses multiples"), in `answers`. */
  type: "qcm" | "vf" | "open" | "multi" | "match";
  question: string;
  /** match: each element and the answer that goes with it (past papers' "association"). */
  pairs?: { left: string; right: string; image?: string }[];
  choices?: string[];
  answer: string;
  answers?: string[];
  explain: string;
  /** The past paper it comes from. */
  from?: string;
  /** The paper lost its ticks: the answer was worked out from the marker's comment. */
  inferred?: boolean;
}
export interface Exercise {
  title: string;
  statement: string;
  solution: string;
}
export interface Card {
  front: string;
  back: string;
}
export interface Revision {
  unitId: string;
  fiche: string;
  quiz: QuizQuestion[];
  exercises: Exercise[];
  cards: number;
  sources: string[];
  model: string;
  generatedAt: string;
}

export interface Source {
  label: string;
  text: string;
}

const MAX_PER_SOURCE = 18_000;
const MAX_TOTAL = 45_000;

const html = (s: string) =>
  s
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;|&rsquo;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();

export async function fileText(abs: string): Promise<string> {
  const ext = extname(abs).slice(1).toLowerCase();
  if (ext === "pptx" || ext === "docx") return officeText(abs, ext);
  if (ext === "pdf") return (await extractPdf(new Uint8Array(readFileSync(abs)))).text;
  if (ext === "html" || ext === "htm") return html(readFileSync(abs, "utf8"));
  if (ext === "md" || ext === "txt") return readFileSync(abs, "utf8");
  if (ext === "ipynb") {
    const nb = JSON.parse(readFileSync(abs, "utf8")) as { cells?: { cell_type: string; source: string | string[] }[] };
    return (nb.cells ?? []).map((c) => (Array.isArray(c.source) ? c.source.join("") : c.source)).join("\n\n");
  }
  return "";
}

/** The unit's sources, most telling first, within a budget the model reads well. */
export async function unitSources(index: LibraryIndex, unitId: string, roots: { courses: string; vault: string }): Promise<Source[]> {
  const u = index.units.get(unitId);
  if (!u) return [];
  const ai = (name: string) => /\(IA\)/.test(name);
  const rank = (f: { name: string; kind: string; ext: string }) =>
    ai(f.name)
      ? 2
      : /^Parcours - /.test(f.name)
        ? 1
        : f.kind === "return" || f.ext === "pptx"
          ? 0
          : f.kind === "subject" || f.kind === "aller"
            ? 1
            : f.ext === "docx" || f.ext === "pdf"
              ? 2
              : 3;
  const files = u.files
    .filter((f) => f.root === "courses" && /^(pptx|docx|pdf|html|md|txt|ipynb)$/.test(f.ext) && !/^Révision - /.test(f.name) && f.size < 30_000_000)
    // Of two versions of the same deck, the latest one.
    .sort((a, b) => rank(a) - rank(b) || b.mtime.localeCompare(a.mtime));
  const out: Source[] = [];
  let total = 0;
  const add = (label: string, text: string) => {
    const t = text
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, Math.min(MAX_PER_SOURCE, MAX_TOTAL - total));
    if (t.length < 200) return;
    out.push({ label, text: t });
    total += t.length;
  };
  const seenDecks = new Set<string>();
  for (const f of files) {
    if (total >= MAX_TOTAL) break;
    const deck = f.ext === "pptx" ? f.name.replace(/[_ ]*(v\d+|final|\d+slides?)[_ ]*/gi, "").slice(0, 40) : null;
    if (deck && seenDecks.has(deck)) continue;
    if (deck) seenDecks.add(deck);
    try {
      add(
        `${f.name} (${ai(f.name) ? "rédigé par l'IA après la présentation" : f.kind === "return" || f.ext === "pptx" ? "travail de l'étudiant" : /^Parcours - /.test(f.name) ? "sujet et objectifs du prosit" : "document"})`,
        await fileText(resolve(roots.courses, f.path)),
      );
    } catch {
      /* unreadable */
    }
  }
  for (const n of u.notes) {
    if (total >= MAX_TOTAL || !roots.vault) break;
    try {
      add(`${n.title} (note Obsidian)`, readFileSync(resolve(roots.vault, n.path), "utf8").replace(/^---[\s\S]*?\n---\n/, ""));
    } catch {
      /* moved */
    }
  }
  return out;
}

const sourcesBlock = (sources: Source[]) => sources.map((s, i) => `=== SOURCE ${i + 1} : ${s.label} ===\n${s.text}`).join("\n\n");

const SYSTEM = `Tu es un tuteur pour un étudiant ingénieur en informatique (en alternance, apprentissage par problèmes : chaque "prosit" part d'un sujet et se termine par un retour présenté par les étudiants).
Tu écris en français, clairement, sans remplissage.
Règle absolue : tu t'appuies uniquement sur les sources fournies. Le sujet et les objectifs du prosit disent ce qui est attendu ; le support de retour (PowerPoint) et les documents de l'étudiant disent ce qui a été vu. Si une notion attendue par les objectifs manque dans le travail de l'étudiant, ou si les deux se contredisent, tu le signales au lieu d'inventer.`;

/** Cards a unit should end up with. */
export const CARDS_PER_UNIT = 25;

const asked = (instructions?: string) =>
  instructions?.trim() ? `\n\nConsignes de l'étudiant pour cette version (à suivre en priorité) : ${instructions.trim().slice(0, 1500)}` : "";

export async function generateRevision(
  chat: Chat,
  unit: { label: string; title: string },
  sources: Source[],
  o: { instructions?: string; haveCards?: string[] } = {},
) {
  const name = `${unit.label}${unit.title ? ` — ${unit.title}` : ""}`;
  const want = Math.max(0, CARDS_PER_UNIT - (o.haveCards?.length ?? 0));
  const fiche = await chat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `${sourcesBlock(sources)}

Écris la fiche de révision du ${name} en Markdown, pour réviser le CCTL (contrôle écrit individuel).
Plan :
## Objectifs
(ce qu'il faut savoir faire, d'après les objectifs du prosit)
## Notions clés
(définitions courtes et précises, une par puce, termes en **gras**)
## Méthodes et commandes
(procédures, commandes, schémas décrits en texte, avec un exemple court quand c'est utile ; blocs de code si besoin)
## Pièges fréquents
## Ce qui peut tomber
(types de questions probables, d'après les objectifs)
## À vérifier
(points attendus par les objectifs mais absents ou incertains dans les sources ; écris "Rien à signaler." s'il n'y en a pas)

Commence directement par "## Objectifs". 600 à 1200 mots.${asked(o.instructions)}`,
      },
    ],
    { maxTokens: 3500 },
  );
  const practice = await chat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `${sourcesBlock(sources)}

=== FICHE DE RÉVISION DÉJÀ ÉCRITE ===
${fiche.text}

Pour le ${name}, écris l'entraînement au CCTL, en JSON exactement de cette forme :
{"quiz":[{"type":"qcm","question":"…","choices":["…","…","…","…"],"answer":"le texte exact du bon choix","explain":"pourquoi, en une ou deux phrases"},{"type":"vf","question":"affirmation","answer":"Vrai","explain":"…"},{"type":"open","question":"…","answer":"réponse attendue, courte","explain":"…"}],
"exercises":[{"title":"…","statement":"énoncé complet, comme à l'examen (Markdown)","solution":"correction détaillée (Markdown)"}],
"cards":[{"front":"question ou terme","back":"réponse courte"}]}
Quantités : 12 questions de quiz (6 qcm, 3 vf, 3 open), 3 exercices de difficulté croissante, ${want} cartes${want ? "" : ' ("cards":[])'}. Tout doit être vérifiable dans les sources.${
          o.haveCards?.length
            ? `\nCartes que l'étudiant a déjà (n'en refais pas de semblables) :\n${o.haveCards
                .map((f) => `- ${f}`)
                .join("\n")
                .slice(0, 4000)}`
            : ""
        }${asked(o.instructions)}`,
      },
    ],
    { json: true, maxTokens: 6000 },
  );
  const p = parseJson<{ quiz?: QuizQuestion[]; exercises?: Exercise[]; cards?: Card[] }>(practice.text);
  const quiz = (p.quiz ?? []).filter((q) => q?.question && q.answer && (q.type !== "qcm" || (q.choices?.length ?? 0) >= 2)).slice(0, 20);
  const exercises = (p.exercises ?? []).filter((e) => e?.statement && e.solution).slice(0, 6);
  const cards = (p.cards ?? []).filter((c) => c?.front && c.back).slice(0, Math.max(want, 0) + 5);
  return { fiche: fiche.text.trim(), quiz, exercises, cards, model: fiche.model };
}

export const sourcesHash = (sources: Source[]) =>
  createHash("sha1")
    .update(sources.map((s) => `${s.label}\n${s.text}`).join("\n\0"))
    .digest("hex");

export function getRevision(db: Database.Database, unitId: string): Revision | null {
  const r = db.prepare("SELECT * FROM revision WHERE unit_id = ?").get(unitId) as
    { unit_id: string; fiche: string; quiz_json: string; exercises_json: string; sources_json: string; model: string; generated_at: string } | undefined;
  if (!r) return null;
  const cards = (db.prepare("SELECT COUNT(*) n FROM flashcards WHERE source_note = ?").get(unitId) as { n: number }).n;
  return {
    unitId: r.unit_id,
    fiche: r.fiche,
    quiz: JSON.parse(r.quiz_json),
    exercises: JSON.parse(r.exercises_json),
    cards,
    sources: JSON.parse(r.sources_json),
    model: r.model,
    generatedAt: r.generated_at,
  };
}

/** Makes (or makes again, when its sources changed) one unit's material. */
export async function reviseUnit(
  db: Database.Database,
  chat: Chat,
  index: LibraryIndex,
  unitId: string,
  roots: { courses: string; vault: string },
  o: { force?: boolean; instructions?: string } = {},
): Promise<"made" | "unchanged" | "no-sources"> {
  const u = index.units.get(unitId);
  if (!u || u.number === null) return "no-sources";
  const sources = await unitSources(index, unitId, roots);
  if (!sources.length) return "no-sources";
  const hash = sourcesHash(o.instructions?.trim() ? [...sources, { label: "consignes", text: o.instructions.trim() }] : sources);
  const prev = db.prepare("SELECT source_hash FROM revision WHERE unit_id = ?").get(unitId) as { source_hash: string } | undefined;
  if (prev?.source_hash === hash && !o.force) return "unchanged";
  const label = u.label || `Prosit ${u.number}`;
  const haveCards = (db.prepare("SELECT front FROM flashcards WHERE source_note = ?").all(unitId) as { front: string }[]).map((c) => c.front);
  const r = await generateRevision(chat, { label, title: u.title ?? "" }, sources, { instructions: o.instructions, haveCards });
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "INSERT OR REPLACE INTO revision (unit_id, source_hash, model, generated_at, fiche, quiz_json, exercises_json, sources_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(unitId, hash, r.model, now, r.fiche, JSON.stringify(r.quiz), JSON.stringify(r.exercises), JSON.stringify(sources.map((s) => s.label)));
    // Cards: new ones added; those already being learnt keep their progress.
    const have = new Set(haveCards);
    const put = db.prepare("INSERT INTO flashcards (id, source_note, front, back) VALUES (?, ?, ?, ?)");
    for (const c of r.cards) if (!have.has(c.front)) put.run(randomUUID(), unitId, c.front, c.back);
  })();
  // A copy of the sheet next to the course files, readable anywhere (Obsidian, the file viewer).
  if (u.folder) {
    try {
      const abs = resolve(roots.courses, u.folder, `Révision - ${label}${u.title ? ` - ${u.title.replace(/[\\/:*?"<>|]/g, "-")}` : ""}.md`);
      if (abs.startsWith(resolve(roots.courses) + sep)) {
        mkdirSync(dirname(abs), { recursive: true });
        const head = `---\ntype: fiche-revision\nprosit: ${label}\ngenere_par: ${r.model}\ndate: ${now.slice(0, 10)}\nsources:\n${sources.map((s) => `  - "${s.label.replace(/"/g, "'")}"`).join("\n")}\n---\n\n# ${label}${u.title ? ` — ${u.title}` : ""}\n\n`;
        writeFileSync(abs, head + r.fiche + "\n");
        statSync(abs);
      }
    } catch {
      /* the folder is read-only or gone: the sheet stays in Nocturne */
    }
  }
  logActivity(db, {
    kind: "revision",
    title: `Révision prête : ${label}${u.title ? ` — ${u.title}` : ""}`,
    detail: `Fiche, ${r.quiz.length} questions, ${r.exercises.length} exercices, ${r.cards.length} cartes`,
    unitId,
    link: `/courses/${unitId}`,
  });
  return "made";
}

/* ── A quiz made on demand ──────────────────────────────────────────────── */

export interface QuizOptions {
  /** 1 easy, 2 like the exam, 3 hard. */
  difficulty: 1 | 2 | 3;
  /** 0 the prosit only, 1 neighbouring notions, 2 further out. */
  breadth: 0 | 1 | 2;
  count: number;
  /** "annales": only questions taken from the past papers. */
  source: "prosit" | "annales" | "mix";
  /** Only these past papers (their paths); all of them when absent. */
  papers?: string[];
}
export interface Paper {
  name: string;
  text: string;
}

const LEVEL = [
  "",
  "facile : définitions et reconnaissance",
  "niveau examen : application et justification",
  "difficile : cas pratiques, pièges, raisonnement en plusieurs étapes",
];
const BREADTH = [
  "reste strictement dans les notions du prosit",
  "ajoute des notions voisines que le cours suppose (environ un tiers des questions), en le disant dans l'explication",
  "élargis aux sujets liés au-delà du cours (environ la moitié des questions), en le disant dans l'explication",
];

export async function makeQuiz(chat: Chat, what: string, sources: Source[], papers: Paper[], o: QuizOptions, avoid: string[] = []): Promise<QuizQuestion[]> {
  const n = Math.max(5, Math.min(30, Math.round(o.count)));
  const ann = papers.length ? `\n\n${papers.map((p) => `=== ANNALE : ${p.name} ===\n${p.text}`).join("\n\n")}` : "";
  const task =
    o.source === "annales"
      ? `Écris un quiz de ${n} questions sur ${what} en reprenant uniquement les questions des annales ci-dessus qui portent sur ce sujet : garde leur énoncé (adapté au format qcm, vf ou open), et indique dans "from" le nom de l'annale. Une question d'annale à plusieurs sous-questions peut donner plusieurs questions. S'il y en a moins de ${n}, arrête-toi là : n'invente rien. Les réponses s'appuient sur les sources du cours.`
      : `Écris un quiz de ${n} questions sur ${what}, ${LEVEL[o.difficulty]} ; ${BREADTH[o.breadth]}. Mélange qcm (la moitié), vf et open.`;
  const r = await chat(
    [
      {
        role: "system",
        content: SYSTEM.replace(
          "Règle absolue : tu t'appuies uniquement sur les sources fournies.",
          o.breadth > 0 && o.source === "prosit"
            ? "Tu t'appuies d'abord sur les sources fournies."
            : "Règle absolue : tu t'appuies uniquement sur les sources fournies.",
        ),
      },
      {
        role: "user",
        content: `${sourcesBlock(sources)}${ann}

${task}${
          avoid.length
            ? `\nNe reprends pas ces questions déjà posées :\n${avoid
                .map((q) => `- ${q}`)
                .join("\n")
                .slice(0, 3000)}`
            : ""
        }
Réponds en JSON : {"quiz":[{"type":"qcm","question":"…","choices":["…","…","…","…"],"answer":"le texte exact du bon choix","explain":"…","from":"annale ou vide"},{"type":"vf","question":"affirmation","answer":"Vrai","explain":"…"},{"type":"open","question":"…","answer":"réponse attendue","explain":"…"}]}`,
      },
    ],
    { json: true, maxTokens: 7000 },
  );
  const p = parseJson<{ quiz?: (QuizQuestion & { from?: string })[] }>(r.text);
  return (
    (p.quiz ?? [])
      .filter((q) => q?.question && q.answer && (q.type !== "qcm" || (q.choices?.length ?? 0) >= 2))
      .map((q) => (q.type === "vf" ? { ...q, answer: /^v/i.test(q.answer) ? "Vrai" : "Faux" } : q))
      // Only a quiz built on past papers may say where a question comes from: else the model labels course questions "prosit".
      .map(({ from, ...q }) => (papers.length && from?.trim() ? { ...q, from } : q))
      .slice(0, n)
  );
}

/** One sheet for a whole exam: what its past papers ask, built from the prosits' sheets. */
export async function makeExamFiche(chat: Chat, what: string, sheets: Source[], papers: Paper[]) {
  const r = await chat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `${sourcesBlock(sheets)}

${papers.map((p) => `=== ANNALE : ${p.name} ===\n${p.text}`).join("\n\n")}

Écris la fiche générale de révision pour ${what}, en Markdown. C'est un cours : la veille de l'examen, l'étudiant ne lit qu'elle et doit y comprendre chaque notion, pas seulement savoir qu'elle existe.
## Ce qui tombe
(5 à 10 puces : les thèmes que les annales demandent, du plus fréquent au moins fréquent, avec le prosit concerné)
## Le cours
(un "###" par notion importante, dans un ordre logique. Pour chacune : ce que c'est et à quoi ça sert, comment ça marche (mécanisme, étapes), un exemple concret, les commandes ou la configuration s'il y en a (en blocs de code), ce qui la distingue des notions voisines. Tableaux comparatifs quand c'est utile. Des phrases complètes qui expliquent, pas des listes de mots-clés.)
## Questions types et réponses attendues
(les questions des annales regroupées par type, avec la réponse attendue en 2-3 lignes et pourquoi)
## Pièges
Commence directement par "## Ce qui tombe". 3000 à 5000 mots.`,
      },
    ],
    { maxTokens: 12000 },
  );
  return { text: r.text.trim(), model: r.model };
}

/** Cards for a whole exam, from its past papers and the sheets of the prosits it covers. */
export async function makeExamCards(chat: Chat, what: string, sheets: Source[], papers: Paper[], have: string[], want: number): Promise<Card[]> {
  if (want <= 0) return [];
  const r = await chat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `${sourcesBlock(sheets)}

${papers.map((p) => `=== ANNALE : ${p.name} ===\n${p.text}`).join("\n\n")}

Écris ${want} cartes de révision pour ${what} : ce que les annales demandent le plus souvent (définitions, commandes, schémas, comparaisons), avec la réponse tirée des fiches.${
          have.length
            ? `\nCartes déjà faites (n'en refais pas de semblables) :\n${have
                .map((f) => `- ${f}`)
                .join("\n")
                .slice(0, 4000)}`
            : ""
        }
Réponds en JSON : {"cards":[{"front":"question ou terme","back":"réponse courte"}]}`,
      },
    ],
    { json: true, maxTokens: 5000 },
  );
  return (parseJson<{ cards?: Card[] }>(r.text).cards ?? []).filter((c) => c?.front && c.back).slice(0, want);
}
