import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { logActivity } from "./activity.js";
import { blockOfName, schoolYear } from "./moodle.js";
import { ssoSession } from "./sso.js";

/**
 * Grades from the school portal's "dossier de synthèse" (one PDF per semester): teaching units
 * (UE) with their grade and credits, and each assessment (EE: CCTL, deliverable, defence…) with
 * its grade and weight. Read every few hours; new grades go to the notifications, the PDFs are
 * kept in "<courses>/Divers/Notes".
 */

export interface PdfItem {
  page: number;
  x: number;
  y: number;
  str: string;
}
export interface GradeUnit {
  code: string;
  title: string;
  grade: string | null;
  ects: number | null;
  items: GradeItem[];
}
export interface GradeItem {
  title: string;
  kind: string | null;
  grade: string | null;
  note: number | null;
  coeff: number | null;
}

const num = (s: string | undefined) => (s && /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : null);

/** The table of one dossier, read by column (columns placed from the header line). */
export function parseDossier(items: PdfItem[]): GradeUnit[] {
  const units: GradeUnit[] = [];
  let unit: GradeUnit | null = null;
  for (const page of [...new Set(items.map((i) => i.page))].sort((a, b) => a - b)) {
    const on = items.filter((i) => i.page === page && i.str.trim());
    const head = on.find((i) => /^AXE\s*\/\s*U\.E/i.test(i.str.trim()));
    if (!head) continue;
    const headRow = on.filter((i) => Math.abs(i.y - head.y) < 2);
    const col = (re: RegExp, nth = 0) => headRow.filter((i) => re.test(i.str)).sort((a, b) => a.x - b.x)[nth]?.x;
    const xNote = col(/^Notes?$/i) ?? 260;
    const xEval = col(/^[ÉE]valuation$/i) ?? 315;
    const xCoeff = col(/^Coeff/i) ?? 390;
    const xUe = col(/^[ÉE]valuation$/i, 1) ?? 440;
    const xEcts = col(/^Cr[ée]dits/i) ?? 510;
    const legend = on.find((i) => /^[ÉE]valuation de E\.E/i.test(i.str.trim()))?.y ?? -Infinity;
    const body = on.filter((i) => i.y < head.y - 12 && i.y > legend + 2);
    // Lines, top to bottom.
    const lines: PdfItem[][] = [];
    for (const i of body.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const l = lines.at(-1);
      if (l && Math.abs(l[0]!.y - i.y) < 2) l.push(i);
      else lines.push([i]);
    }
    let prev: { y: number; target: { title: string } } | null = null;
    for (const l of lines) {
      const y = l[0]!.y;
      const at = (from: number, to: number) =>
        l
          .filter((i) => i.x >= from && i.x < to)
          .map((i) => i.str.trim())
          .join(" ") || undefined;
      const label = l
        .filter((i) => i.x < xNote - 6)
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str.trim())
        .join(" ");
      const note = at(xNote - 6, xEval - 4);
      const grade = at(xEval - 4, xCoeff - 4);
      const coeff = at(xCoeff - 4, xUe - 4);
      const ueGrade = at(xUe - 4, xEcts - 6);
      const ects = at(xEcts - 6, Infinity);
      const ue = /^UE\s+(\d+(?:\.\d+)?)\s*(.*)$/.exec(label);
      if (ue) {
        unit = { code: ue[1]!, title: ue[2]!.trim(), grade: ueGrade ?? null, ects: num(ects), items: [] };
        units.push(unit);
        prev = { y, target: unit };
      } else if (unit && (note || grade || coeff)) {
        const it: GradeItem = { title: label, kind: null, grade: grade ?? null, note: num(note), coeff: num(coeff) };
        unit.items.push(it);
        prev = { y, target: it };
      } else if (label && prev && prev.y - y < 11) {
        prev.target.title = `${prev.target.title} ${label}`.replace(/\s+/g, " ");
        prev = { y, target: prev.target };
      } else prev = null; // a heading ("Sciences de base")
    }
  }
  for (const u of units)
    for (const it of u.items) {
      const k = /\(([^()]+)\)\s*$/.exec(it.title)?.[1] ?? null;
      it.kind = k && /cctl|livrable|soutenance|[ée]tude de cas|appr[ée]ciation|projet|oral|examen/i.test(k) ? k : null;
    }
  return units;
}

export async function pdfItems(data: Uint8Array): Promise<PdfItem[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  try {
    const out: PdfItem[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      for (const i of content.items as { str?: string; transform?: number[] }[])
        if (i.str && i.transform) out.push({ page: n, x: i.transform[4]!, y: i.transform[5]!, str: i.str });
    }
    return out;
  } finally {
    await task.destroy();
  }
}

export interface StoredGrade extends GradeItem {
  semester: number;
  ue: string;
  ueTitle: string;
  ueGrade: string | null;
  ects: number | null;
  group: number | null;
}

/** Stores a semester's grades; new or changed ones go to the notifications (not on the first import). */
export function storeGrades(db: Database.Database, semester: number, units: GradeUnit[], now = new Date()) {
  const first = !db.prepare("SELECT 1 FROM grades LIMIT 1").get();
  const old = new Map(
    (
      db.prepare("SELECT ue, title, grade, note FROM grades WHERE semester = ?").all(semester) as {
        ue: string;
        title: string;
        grade: string | null;
        note: number | null;
      }[]
    ).map((r) => [`${r.ue}|${r.title}`, r]),
  );
  const oldUnits = new Map(
    (db.prepare("SELECT code, grade FROM grade_units WHERE semester = ?").all(semester) as { code: string; grade: string | null }[]).map((r) => [
      r.code,
      r.grade,
    ]),
  );
  let added = 0;
  db.transaction(() => {
    db.prepare("DELETE FROM grades WHERE semester = ?").run(semester);
    db.prepare("DELETE FROM grade_units WHERE semester = ?").run(semester);
    for (const u of units) {
      const group = blockOfName(db, u.title);
      db.prepare("INSERT INTO grade_units (semester, code, title, grade, ects, group_num) VALUES (?, ?, ?, ?, ?, ?)").run(
        semester,
        u.code,
        u.title,
        u.grade,
        u.ects,
        group,
      );
      if (!first && u.grade && oldUnits.get(u.code) !== u.grade)
        logActivity(db, { kind: "grade", title: `UE ${u.code} ${u.title} : ${u.grade}`, detail: u.ects ? `${u.ects} crédits ECTS` : null, link: "/exams" });
      u.items.forEach((it, i) => {
        db.prepare("INSERT INTO grades (semester, ue, pos, title, kind, grade, note, coeff, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
          semester,
          u.code,
          i,
          it.title,
          it.kind,
          it.grade,
          it.note,
          it.coeff,
          now.toISOString(),
        );
        const was = old.get(`${u.code}|${it.title}`);
        if ((it.grade || it.note !== null) && (!was || was.grade !== it.grade || was.note !== it.note)) {
          added++;
          if (!first)
            logActivity(db, {
              kind: "grade",
              title: `Note : ${it.title}`,
              detail: [it.grade, it.note !== null ? `${it.note}/20` : null].filter(Boolean).join(" · "),
              link: "/exams",
            });
        }
      });
    }
  })();
  if (first && added)
    logActivity(db, { kind: "grade", title: "Notes importées", detail: `${added} évaluation(s) notée(s) au semestre ${semester}`, link: "/exams" });
  return { units: units.length, graded: added };
}

export function listGrades(db: Database.Database) {
  const units = db.prepare("SELECT semester, code, title, grade, ects, group_num AS 'group' FROM grade_units ORDER BY semester, code").all() as {
    semester: number;
    code: string;
    title: string;
    grade: string | null;
    ects: number | null;
    group: number | null;
  }[];
  const items = db.prepare("SELECT semester, ue, title, kind, grade, note, coeff FROM grades ORDER BY semester, ue, pos").all() as (GradeItem & {
    semester: number;
    ue: string;
  })[];
  return units.map((u) => ({ ...u, items: items.filter((i) => i.semester === u.semester && i.ue === u.code).map(({ semester: _s, ue: _u, ...i }) => i) }));
}

interface Semester {
  numeroSemestre: string;
  urlDossier: string;
}
interface Session {
  codeSession: string;
  libelleSession: string;
  semestres?: Semester[];
}

/** This school year's semesters: "FISA INFO 26-29" in 2026-2027 → its first two. */
export function currentSemesters(sessions: Session[], now = new Date()): Semester[] {
  const year = Number(schoolYear(now)[0]!.slice(2, 4));
  for (const s of [...sessions].reverse()) {
    const m = /\b(\d{2})\s*-\s*(\d{2})\b/.exec(s.libelleSession);
    if (!m || !s.semestres?.length) continue;
    const from = Number(m[1]);
    const to = Number(m[2]);
    if (year < from || year >= to) continue;
    const k = year - from;
    return s.semestres.slice(2 * k, 2 * k + 2);
  }
  return [];
}

export async function syncGrades(
  db: Database.Database,
  portal: string,
  account: { username: string; password: string },
  coursesDir: string,
  f: typeof fetch = fetch,
  now = new Date(),
) {
  const s = ssoSession(account.username, account.password, f);
  await s.open(`${portal}/`);
  const page = await s.open(`${portal}/mes-notes`);
  const person = /data-code-personne="(\d+)"/.exec(page.html)?.[1];
  if (!person) throw new Error("Grades: the portal page did not open (login?).");
  const r = await s.fetch(`${portal}/api/semestre/all?codePersonne=${person}`, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`Grades: HTTP ${r.status}`);
  const semesters = currentSemesters((await r.json()) as Session[], now);
  const out: { semester: number; units: number; graded: number }[] = [];
  for (const sem of semesters) {
    const url = new URL(sem.urlDossier, portal);
    if (url.origin !== new URL(portal).origin) continue;
    const d = await s.fetch(url.href, { headers: { accept: "application/pdf,*/*" } });
    if (!d.ok || !/pdf/.test(d.headers.get("content-type") ?? "")) continue;
    const data = new Uint8Array(await d.arrayBuffer());
    const n = Number(sem.numeroSemestre);
    const units = parseDossier(await pdfItems(data.slice()));
    if (!units.length) continue;
    out.push({ semester: n, ...storeGrades(db, n, units, now) });
    // The latest dossier, kept with the courses (it is generated: replaced when it changes).
    const hash = createHash("sha1").update(data).digest("hex");
    const key = `grades.pdf.${n}`;
    const prev = db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined;
    if (prev?.value !== hash && coursesDir) {
      // "S5", not "semestre 5": the library would read a block number in it.
      const dir = resolve(coursesDir, "Divers", "Notes");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `Dossier de synthèse S${n}.pdf`), data);
      db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, hash);
    }
  }
  return out;
}
