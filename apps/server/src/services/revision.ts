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
  type: "qcm" | "vf" | "open";
  question: string;
  choices?: string[];
  answer: string;
  explain: string;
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
const MAX_TOTAL = 60_000;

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

async function fileText(abs: string): Promise<string> {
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
  const rank = (f: { name: string; kind: string; ext: string }) =>
    /^Parcours - /.test(f.name) ? 1 : f.kind === "return" || f.ext === "pptx" ? 0 : f.kind === "subject" ? 1 : f.ext === "docx" || f.ext === "pdf" ? 2 : 3;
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
        `${f.name} (${f.kind === "return" || f.ext === "pptx" ? "travail de l'étudiant" : /^Parcours - /.test(f.name) ? "sujet et objectifs du prosit" : "document"})`,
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

export async function generateRevision(chat: Chat, unit: { label: string; title: string }, sources: Source[]) {
  const name = `${unit.label}${unit.title ? ` — ${unit.title}` : ""}`;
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

Commence directement par "## Objectifs". 600 à 1200 mots.`,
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
Quantités : 12 questions de quiz (6 qcm, 3 vf, 3 open), 3 exercices de difficulté croissante, 15 cartes. Tout doit être vérifiable dans les sources.`,
      },
    ],
    { json: true, maxTokens: 6000 },
  );
  const p = parseJson<{ quiz?: QuizQuestion[]; exercises?: Exercise[]; cards?: Card[] }>(practice.text);
  const quiz = (p.quiz ?? []).filter((q) => q?.question && q.answer && (q.type !== "qcm" || (q.choices?.length ?? 0) >= 2)).slice(0, 20);
  const exercises = (p.exercises ?? []).filter((e) => e?.statement && e.solution).slice(0, 6);
  const cards = (p.cards ?? []).filter((c) => c?.front && c.back).slice(0, 40);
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
  o: { force?: boolean } = {},
): Promise<"made" | "unchanged" | "no-sources"> {
  const u = index.units.get(unitId);
  if (!u || u.number === null) return "no-sources";
  const sources = await unitSources(index, unitId, roots);
  if (!sources.length) return "no-sources";
  const hash = sourcesHash(sources);
  const prev = db.prepare("SELECT source_hash FROM revision WHERE unit_id = ?").get(unitId) as { source_hash: string } | undefined;
  if (prev?.source_hash === hash && !o.force) return "unchanged";
  const label = u.label || `Prosit ${u.number}`;
  const r = await generateRevision(chat, { label, title: u.title ?? "" }, sources);
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "INSERT OR REPLACE INTO revision (unit_id, source_hash, model, generated_at, fiche, quiz_json, exercises_json, sources_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(unitId, hash, r.model, now, r.fiche, JSON.stringify(r.quiz), JSON.stringify(r.exercises), JSON.stringify(sources.map((s) => s.label)));
    // Cards: new ones added; those already being learnt keep their progress.
    const have = new Set((db.prepare("SELECT front FROM flashcards WHERE source_note = ?").all(unitId) as { front: string }[]).map((c) => c.front));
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
