import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { listExams } from "../routes/exams.js";
import type { LibraryIndex } from "./library.js";

/**
 * An exam's parts ("épreuves"): a CCTL day often holds two papers, each with its own grade and
 * its own past papers. Parts come from the semester report (the block's CCTL assessments) or,
 * before any report, from the notice's list. Past papers go to the part whose own words they
 * carry ("…-securite-du-s-i-cctl.pdf" → "Sécurité du S.I.").
 */

export interface ExamPart {
  id: string;
  title: string;
  grade: string | null;
  note: number | null;
  papers: { name: string; path: string; preview: string; kind: string; unitId: string }[];
}

const STOP = new Set(["cctl", "correction", "corrige", "pdf", "docx", "des", "les", "une", "pour", "avec", "sur", "etude", "cas", "sujet", "semestre"]);
const words = (s: string) =>
  new Set(
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );

/** Each part's own words: those not shared by all parts of the exam. */
function ownWords(titles: string[]) {
  const sets = titles.map(words);
  const common = new Set([...(sets[0] ?? [])].filter((w) => sets.every((s) => s.has(w))));
  return sets.map((s) => new Set([...s].filter((w) => sets.length === 1 || !common.has(w))));
}
/** The index of the part a text belongs to, or -1 when none or a tie. */
export function bestPart(titles: string[], text: string): number {
  const own = ownWords(titles);
  const w = words(text);
  const scores = own.map((o) => [...o].filter((x) => w.has(x)).length);
  const max = Math.max(0, ...scores);
  return max > 0 && scores.filter((s) => s === max).length === 1 ? scores.indexOf(max) : -1;
}

interface GradeRow {
  title: string;
  kind: string | null;
  grade: string | null;
  note: number | null;
}
/** The block's CCTL assessments in the latest semester that has them. */
function blockCctls(db: Database.Database, group: number): GradeRow[] {
  return db
    .prepare(
      `SELECT g.title, g.kind, g.grade, g.note FROM grades g JOIN grade_units u ON u.semester = g.semester AND u.code = g.ue
       WHERE u.group_num = ? AND g.kind LIKE '%cctl%' ORDER BY g.semester DESC, g.pos`,
    )
    .all(group) as GradeRow[];
}

/** Creates the parts of exams that have none yet. */
export function ensureExamParts(db: Database.Database) {
  const has = db.prepare("SELECT 1 FROM exam_parts WHERE exam_id = ? LIMIT 1");
  const put = db.prepare("INSERT INTO exam_parts (id, exam_id, position, title) VALUES (?, ?, ?, ?)");
  for (const e of listExams(db)) {
    if (has.get(e.id)) continue;
    let titles: string[] = [];
    if (e.group !== null && e.kind === "cctl") titles = blockCctls(db, e.group).map((g) => g.title);
    if (!titles.length)
      titles = (e.notes ?? "")
        .split("\n")
        .map((l) => /^\s*[•\-*]\s*(.+)$/.exec(l)?.[1]?.trim())
        .filter((t): t is string => !!t && t.length > 3);
    if (titles.length < 2) continue; // one paper: the exam itself
    db.transaction(() => titles.forEach((t, i) => put.run(randomUUID(), e.id, i, t)))();
  }
}

export function examParts(db: Database.Database, index: LibraryIndex, examId: string): { parts: ExamPart[]; otherPapers: ExamPart["papers"] } {
  ensureExamParts(db);
  const exam = listExams(db).find((e) => e.id === examId);
  if (!exam) return { parts: [], otherPapers: [] };
  const rows = db.prepare("SELECT id, title FROM exam_parts WHERE exam_id = ? ORDER BY position").all(examId) as { id: string; title: string }[];
  const papers =
    exam.group === null
      ? []
      : [...index.units.values()]
          .filter((u) => u.group === exam.group)
          .flatMap((u) =>
            u.files.filter((f) => f.kind === "past_exam").map((f) => ({ name: f.name, path: f.path, preview: f.preview, kind: f.kind, unitId: u.id })),
          );
  const titles = rows.map((r) => r.title);
  const grades = exam.group === null ? [] : blockCctls(db, exam.group);
  // Its grade: the assessment with the same name, or the one whose own words point to it.
  const parts: ExamPart[] = rows.map((r, i) => {
    const g = grades.find((x) => x.title === r.title) ?? grades.find((x) => bestPart(titles, x.title) === i);
    return { id: r.id, title: r.title, grade: g?.grade ?? null, note: g?.note ?? null, papers: [] };
  });
  const otherPapers: ExamPart["papers"] = [];
  for (const p of papers) {
    const i = rows.length ? bestPart(titles, p.name) : -1;
    if (i >= 0) parts[i]!.papers.push(p);
    else otherPapers.push(p);
  }
  return { parts, otherPapers };
}
