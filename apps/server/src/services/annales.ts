import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { promisify } from "node:util";
import type { QuizQuestion } from "./revision.js";
import { fileText } from "./revision.js";

/**
 * Past papers as exported from Moodle ("Réponse attendue", ☑ on the right choices, the marker's
 * comment): read as they are, so a quiz of past papers asks their very questions, with their answers.
 */

export interface PaperInfo {
  /** "Interactions systèmes et scripting" */
  label: string;
  session: "initiale" | "rattrapage" | null;
  /** A multiple-choice test (CCTL) or a written case study (étude de cas, on paper). */
  format: "qcm" | "etude";
  /** When the paper was exported or sat: "2024-12" (or just "2024"). */
  date: string | null;
  /** Questions in the paper; those we can ask as they are (choice questions with a known answer). */
  questions: number;
  usable: number;
}

const run = promisify(execFile);

/** Poppler keeps the ☑ marks that pdf.js drops; fall back to pdf.js where it is missing. */
async function paperText(abs: string): Promise<string> {
  if (abs.toLowerCase().endsWith(".pdf"))
    try {
      return (await run("pdftotext", ["-enc", "UTF-8", abs, "-"], { maxBuffer: 20_000_000 })).stdout;
    } catch {
      /* no poppler */
    }
  return fileText(abs);
}

const cache = new Map<string, { mtime: number; info: PaperInfo; quiz: QuizQuestion[] }>();

/** The paper's info and its questions, cached until the file changes. */
export async function readPaper(abs: string, name: string): Promise<{ info: PaperInfo; quiz: QuizQuestion[] }> {
  let mtime = 0;
  try {
    mtime = statSync(abs).mtimeMs;
  } catch {
    return {
      info: { label: cleanName(name), session: null, format: /etude[ -]de[ -]cas/i.test(name) ? "etude" : "qcm", date: null, questions: 0, usable: 0 },
      quiz: [],
    };
  }
  const hit = cache.get(abs);
  if (hit && hit.mtime === mtime) return hit;
  let text = "";
  try {
    text = await paperText(abs);
  } catch {
    /* unreadable */
  }
  const parsed = parsePaper(text, name);
  const v = { mtime, ...parsed };
  cache.set(abs, v);
  return v;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9$_-]+/g, " ")
    .trim();

function cleanName(name: string) {
  return clean(
    name
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/^r-/i, "")
      .replace(/_\d{8}_\d{6}$/, "")
      .replace(/[-_](cctl|correction)[-_\d]*.*$/i, "")
      .replace(/-/g, " "),
  );
}

/** "R- Administration du S.I. : Interactions systèmes et scripting (CCTL) - R" → "Interactions systèmes et scripting". */
export function paperLabel(title: string) {
  let s = clean(title)
    .replace(/^R\s*-\s*/, "")
    .replace(/\((cctl|ccf|etude de cas|étude de cas)\)/gi, " ")
    .replace(/\s*-\s*[IRD]\s*$/, "")
    .replace(/\s+[IRD]\s*$/, "")
    .replace(/\s*-\s*[IRD](?=\s|$)/, "");
  const sep = /\s(?::|-)\s/.exec(s);
  if (sep) s = s.slice(sep.index + sep[0].length);
  return clean(s.replace(/\s*-\s*$/, ""));
}

export function parsePaper(text: string, name: string): { info: PaperInfo; quiz: QuizQuestion[] } {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\f/g, "").trim());
  const head = lines.filter(Boolean);
  const title = head[0] ?? "";
  const sub = head[1] ?? "";
  // Page numbers and the title repeated as a page header.
  const body = lines.filter((l) => !/^\d+\/\d+$/.test(l) && l !== title);

  const label = (title && paperLabel(title)) || cleanName(name);
  // The session: "… (CCTL) - I", "… - I (CCTL)", "R- …", "… Rattrapage"; else the file name's "-i_2024…".
  const t = clean(title);
  const session =
    /^R\s*-/.test(t) || /[\s-]R\s*(\(CCTL\))?$/.test(t) || /rattrapage/i.test(`${t} ${sub}`) || /-r_\d{8}|-cctl-r\b|-r-cctl/i.test(name)
      ? "rattrapage"
      : /[\s-]I\s*(\(CCTL\))?$/.test(t) || /-i_\d{8}|-cctl-i\b|-i-cctl/i.test(name)
        ? "initiale"
        : null;
  const d = /_(\d{4})(\d{2})\d{2}_/.exec(name);
  const date = d ? `${d[1]}-${d[2]}` : (/\b(20\d\d)\b/.exec(sub)?.[1] ?? null);

  // Questions: from one "Question N" to the next.
  const starts: number[] = [];
  body.forEach((l, i) => /(^|\s)Question \d+\b/.test(l) && !/^Commentaire/.test(l) && starts.push(i));
  const quiz: QuizQuestion[] = [];
  for (const [k, s] of starts.entries()) {
    const block = body.slice(s, starts[k + 1] ?? body.length);
    const q = parseQuestion(block, label);
    if (q) quiz.push(q);
  }
  const honest = quiz.filter((q) => !/sans tricher/i.test(q.question));
  const questions = starts.length - (quiz.length - honest.length);
  const format = /[ée]tude de cas/i.test(`${title} ${sub}`) || /etude-de-cas/i.test(name) ? "etude" : "qcm";
  return { info: { label, session, format, date, questions: Math.max(0, questions), usable: honest.length }, quiz: honest };
}

function parseQuestion(block: string[], from: string): QuizQuestion | null {
  const joined = block.join(" ");
  if (/association/i.test(joined.slice(0, 200)) && /Élément à associer/i.test(joined)) return null;
  const multi = /réponses\s+multiples/i.test(joined.slice(0, 200));
  const ans = block.findIndex((l, i) => (/^Réponse$/.test(l) && /^attendue$/.test(block[i + 1] ?? "")) || /^Réponse attendue$/.test(l));
  if (ans < 0) return null;
  const stem = clean(
    block
      .slice(0, ans)
      .join(" ")
      .replace(/Question \d+/g, " ")
      .replace(/Question à réponses?\s*(multiples|unique)?/gi, " ")
      .replace(/Question d'association/gi, " "),
  );
  const startChoices = /^attendue$/.test(block[ans + 1] ?? "") ? ans + 2 : ans + 1;
  const end = block.findIndex((l) => /^Commentaire de correction/.test(l));
  const zone = block.slice(startChoices, end < 0 ? block.length : end);
  const explain =
    end < 0
      ? ""
      : clean(
          block
            .slice(end + 1)
            .join("\n")
            .replace(/\n/g, " "),
        );

  const choices: { text: string; marked: boolean | null }[] = [];
  let cur: { text: string[]; marked: boolean | null } | null = null;
  const push = () => cur && cur.text.length && choices.push({ text: clean(cur.text.join(" ")), marked: cur.marked });
  for (const l of zone) {
    if (/^[A-H]$/.test(l)) {
      push();
      cur = { text: [], marked: null };
      continue;
    }
    if (!cur || !l) continue;
    const m = /^([☑■☐✓✔])\s*(.*)$/.exec(l);
    if (m) {
      cur.marked = m[1] !== "■" && m[1] !== "☐";
      if (m[2]) cur.text.push(m[2]);
    } else cur.text.push(l);
  }
  push();
  if (choices.length < 2 || !stem) return null;

  let right = choices.filter((c) => c.marked).map((c) => c.text);
  if (!right.length) {
    // No marks in this export: the marker's comment names the answer.
    const e = ` ${norm(explain)} `;
    // Only for a single answer, and only when the comment names exactly one choice: a guess is worse than nothing.
    if (multi) return null;
    right = choices.filter((c) => norm(c.text).length > 1 && e.includes(` ${norm(c.text)} `)).map((c) => c.text);
    right = right.filter((r) => !right.some((o) => o !== r && norm(o).includes(norm(r))));
  }
  if (!right.length || (!multi && right.length !== 1)) return null;
  const texts = choices.map((c) => c.text);
  return multi || right.length > 1
    ? { type: "multi", question: stem, choices: texts, answer: right.join(" | "), answers: right, explain, from }
    : { type: "qcm", question: stem, choices: texts, answer: right[0]!, explain, from };
}

/** A quiz of the papers' own questions: those not asked last time first, in a random order. */
export function pickQuestions(all: QuizQuestion[], n: number, avoid: string[]): QuizQuestion[] {
  const seen = new Set(avoid.map(norm));
  const shuffle = <T>(a: T[]) =>
    a
      .map((x) => [Math.random(), x] as const)
      .sort((p, q) => p[0] - q[0])
      .map(([, x]) => x);
  const fresh = shuffle(all.filter((q) => !seen.has(norm(q.question))));
  const again = shuffle(all.filter((q) => seen.has(norm(q.question))));
  const out: QuizQuestion[] = [];
  const stems = new Set<string>();
  for (const q of [...fresh, ...again]) {
    const k = norm(q.question);
    if (stems.has(k)) continue;
    stems.add(k);
    out.push(q);
    if (out.length >= n) break;
  }
  return out;
}
