import { type Box, parseMatches } from "./annales-match.js";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Chat } from "./ai.js";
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

/** A question whose ticks were lost in the export: its answer is left to the comment and the AI. */
export interface Unresolved {
  question: string;
  choices: string[];
  explain: string;
  multi: boolean;
  from: string;
}

/* ── Answers worked out by the AI, kept on disk per paper (path + mtime) ── */

let oracle: { chat: Chat; file: string } | null = null;
let inferred: Record<string, { mtime: number; answers: Record<string, string[]> }> = {};
const working = new Set<string>();
/* ── Cells cut out of a paper as pictures (code, a command's output) ── */

let pictures = "";
/** A picture's file, from its name in a quiz; null when it isn't one. */
export function annalesPicture(name: string): string | null {
  return pictures && /^[a-f0-9]{40}\.png$/.test(name) && existsSync(join(pictures, name)) ? join(pictures, name) : null;
}
/** Cuts a box out of a page (at 144 dpi: 2 px a point); its name, or null. */
async function cutOut(abs: string, mtime: number, b: Box): Promise<string | null> {
  if (!pictures) return null;
  const name = `${createHash("sha1").update(`${abs}|${mtime}|${b.page}|${b.x}|${b.y}|${b.w}|${b.h}`).digest("hex")}.png`;
  const out = join(pictures, name);
  if (existsSync(out)) return name;
  mkdirSync(pictures, { recursive: true });
  const px = (n: number) => String(Math.round(n * 2));
  const page = String(b.page + 1);
  const r = await run("pdftoppm", [
    "-f",
    page,
    "-l",
    page,
    "-r",
    "144",
    "-x",
    px(b.x),
    "-y",
    px(b.y),
    "-W",
    px(b.w),
    "-H",
    px(b.h),
    "-png",
    "-singlefile",
    abs,
    out.slice(0, -4),
  ]).catch(() => null);
  return r && existsSync(out) ? name : null;
}

/** After a failure (rate limit…), the paper waits before the AI is asked again. */
const failedAt = new Map<string, number>();
const RETRY_MS = 10 * 60_000;
export function setAnswerOracle(chat: Chat | null, dataDir: string) {
  pictures = join(dataDir, "annales-img");
  if (!chat) return;
  const file = join(dataDir, "annales-answers.json");
  oracle = { chat, file };
  try {
    if (existsSync(file)) inferred = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    inferred = {};
  }
}

const qKey = (q: string) => norm(q).slice(0, 160);

/** Asks the AI, once per paper, which choices the comments point to. Runs in the background. */
async function inferAnswers(abs: string, mtime: number, list: Unresolved[]) {
  if (!oracle || working.has(abs) || !list.length || Date.now() - (failedAt.get(abs) ?? 0) < RETRY_MS) return;
  working.add(abs);
  try {
    const items = list.map((q, i) => ({ id: i, multi: q.multi, question: q.question, choices: q.choices, comment: q.explain.slice(0, 1500) }));
    const { text } = await oracle.chat(
      [
        {
          role: "system",
          content:
            'Tu corriges des QCM d\'examen dont les cases cochées ont été perdues. Pour chaque question, déduis la ou les bonnes réponses en t\'appuyant d\'abord sur le commentaire de correction, puis sur tes connaissances. multi=true : plusieurs réponses possibles. Si tu n\'es pas sûr, renvoie une liste vide. Réponds en JSON : {"answers":[{"id":0,"right":[indices des bonnes réponses, à partir de 0],"sure":true|false}]}',
        },
        { role: "user", content: JSON.stringify(items) },
      ],
      { json: true, maxTokens: 4000 },
    );
    const parsed = JSON.parse(text.replace(/^```(json)?|```$/g, "").trim()) as { answers?: { id: number; right: number[]; sure?: boolean }[] };
    const answers: Record<string, string[]> = {};
    for (const a of parsed.answers ?? []) {
      const q = list[a.id];
      if (!q || a.sure === false || !Array.isArray(a.right) || !a.right.length) continue;
      const right = a.right.filter((i) => Number.isInteger(i) && q.choices[i] !== undefined).map((i) => q.choices[i]!);
      if (!right.length || (!q.multi && right.length !== 1)) continue;
      answers[qKey(q.question)] = right;
    }
    inferred[abs] = { mtime, answers };
    writeFileSync(oracle.file, JSON.stringify(inferred));
    cache.delete(abs);
  } catch {
    failedAt.set(abs, Date.now());
  } finally {
    working.delete(abs);
  }
}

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
  // Matching questions: read from the words' positions, the plain text mixes their two columns.
  if (abs.toLowerCase().endsWith(".pdf") && /Question d'association/.test(text))
    try {
      const xml = (await run("pdftotext", ["-bbox-layout", "-enc", "UTF-8", abs, "-"], { maxBuffer: 80_000_000 })).stdout;
      for (const m of parseMatches(xml))
        parsed.quiz.push({
          type: "match",
          question: m.question,
          pairs: await Promise.all(
            m.pairs.map(async ({ box, ...p }) => {
              const pic = box && (await cutOut(abs, mtime, box));
              return pic ? { ...p, image: `/api/annales/picture/${pic}` } : p;
            }),
          ),
          answer: m.pairs.map((p) => `${p.left.replace(/\n/g, " ")} → ${p.right}`).join(" | "),
          explain: m.explain,
          from: parsed.info.label,
        });
      parsed.info.usable = parsed.quiz.length;
    } catch {
      /* no poppler: the plain questions only */
    }
  const known = inferred[abs]?.mtime === mtime ? inferred[abs]!.answers : null;
  if (known) {
    for (const u of parsed.unresolved) {
      const right = known[qKey(u.question)];
      if (!right) continue;
      parsed.quiz.push(
        u.multi || right.length > 1
          ? {
              type: "multi",
              question: u.question,
              choices: u.choices,
              answer: right.join(" | "),
              answers: right,
              explain: u.explain,
              from: u.from,
              inferred: true,
            }
          : { type: "qcm", question: u.question, choices: u.choices, answer: right[0]!, explain: u.explain, from: u.from, inferred: true },
      );
    }
    parsed.info.usable = parsed.quiz.length;
  } else void inferAnswers(abs, mtime, parsed.unresolved);
  const v = { mtime, info: parsed.info, quiz: parsed.quiz };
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

export function parsePaper(text: string, name: string): { info: PaperInfo; quiz: QuizQuestion[]; unresolved: Unresolved[] } {
  // Private-use glyphs are the export's icons (a flag before "Question N").
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[\f\uE000-\uF8FF]/g, "").trim());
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
  const unresolved: Unresolved[] = [];
  for (const [k, s] of starts.entries()) {
    const block = body.slice(s, starts[k + 1] ?? body.length);
    const q = parseQuestion(block, label);
    if (q && "unresolved" in q) {
      if (!/sans tricher/i.test(q.unresolved.question)) unresolved.push(q.unresolved);
    } else if (q) quiz.push(q);
  }
  const honest = quiz.filter((q) => !/sans tricher/i.test(q.question));
  const questions = starts.length - (quiz.length - honest.length);
  const format = /[ée]tude de cas/i.test(`${title} ${sub}`) || /etude-de-cas/i.test(name) ? "etude" : "qcm";
  return { info: { label, session, format, date, questions: Math.max(0, questions), usable: honest.length }, quiz: honest, unresolved };
}

function parseQuestion(block: string[], from: string): QuizQuestion | { unresolved: Unresolved } | null {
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
  // A page break inside the choices repeats the column header ("Réponse attendue"): not part of a choice.
  const zone = block
    .slice(startChoices, end < 0 ? block.length : end)
    .filter((l, i, z) => !(l === "Réponse" && z[i + 1] === "attendue") && !(l === "attendue" && z[i - 1] === "Réponse") && l !== "Réponse attendue");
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
  unmark(choices);
  if (choices.length < 2 || !stem) return null;

  let right = choices.filter((c) => c.marked).map((c) => c.text);
  if (!right.length) {
    // No marks in this export: the marker's comment names the answer.
    const e = ` ${norm(explain)} `;
    // Only for a single answer, and only when the comment names exactly one choice; the rest goes to the AI.
    if (!multi) {
      right = choices.filter((c) => norm(c.text).length > 1 && e.includes(` ${norm(c.text)} `)).map((c) => c.text);
      right = right.filter((r) => !right.some((o) => o !== r && norm(o).includes(norm(r))));
    }
    if (!right.length || (!multi && right.length !== 1))
      return explain ? { unresolved: { question: stem, choices: choices.map((c) => c.text), explain, multi, from } } : null;
  }
  if (!right.length || (!multi && right.length !== 1)) return null;
  const texts = choices.map((c) => c.text);
  return multi || right.length > 1
    ? { type: "multi", question: stem, choices: texts, answer: right.join(" | "), answers: right, explain, from }
    : { type: "qcm", question: stem, choices: texts, answer: right[0]!, explain, from };
}

/**
 * Correction exports number words 1, 2, 3… through a question's choices ("Une 1 portabilité accrue").
 * Those marks go when they make most of the numbers there and run 1, 2, 3…; real ones stay.
 */
const MARK = /(?<=[\p{L}’',] )(\d{1,2}) (?=\p{L})/gu;
function unmark(cs: { text: string }[]) {
  const all = cs.flatMap((c, i) => [...c.text.matchAll(MARK)].map((m) => ({ i, at: m.index, n: Number(m[1]) })));
  // Every number there is 1…k once each (choices shuffled), or 1, 2, 3… in order among a few real ones.
  const ns = all.map((t) => t.n).sort((a, b) => a - b);
  let take: typeof all = [];
  if (ns.length >= 3 && ns.every((n, i) => n === i + 1)) take = all;
  else for (const t of all) if (t.n === take.length + 1) take.push(t);
  if (take.length < 3 || take.length < all.length - 2) return;
  take.sort((a, b) => a.i - b.i || a.at - b.at);
  for (const t of take.reverse()) cs[t.i]!.text = cs[t.i]!.text.slice(0, t.at) + cs[t.i]!.text.slice(t.at + String(t.n).length + 1);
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
