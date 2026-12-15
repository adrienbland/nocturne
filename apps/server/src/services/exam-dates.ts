import type Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createExam, listExams } from "../routes/exams.js";
import { logActivity } from "./activity.js";
import type { LibraryIndex } from "./library.js";
import { blockOfName } from "./moodle.js";

/**
 * The school's table of exam dates (a Moodle page: block, first sitting, resit, what is sat).
 * Each block's first sitting becomes an exam, at a placeholder time until its notice arrives by
 * mail (the mail then completes it). An exam the user deleted is not brought back.
 */

export const PLANNED = "Horaire à confirmer par la convocation.";

export interface ExamDateRow {
  block: string;
  first: string | null;
  resit: string | null;
  what: string;
}

const MONTHS: Record<string, number> = {
  janv: 1,
  jan: 1,
  fevr: 2,
  fev: 2,
  mars: 3,
  avr: 4,
  mai: 5,
  juin: 6,
  juil: 7,
  aout: 8,
  sept: 9,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const text = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** "jeu. 19 nov. 2026" → "2026-11-19" (the first date of the cell). */
export function frenchDate(s: string): string | null {
  const m = /(\d{1,2})\s+([a-zéû]+)\.?\s+(\d{4})/i.exec(s);
  const month = m ? MONTHS[plain(m[2]!)] : undefined;
  if (!m || !month) return null;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}

export function parseExamDates(html: string): ExamDateRow[] {
  for (const table of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const rows = (table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []).map((r) => (r.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/gi) ?? []).map(text));
    const head = rows.findIndex((r) => r.some((c) => /session/i.test(c)) && r.some((c) => /rattrapage/i.test(c)));
    if (head < 0) continue;
    const h = rows[head]!;
    const col = (re: RegExp) => h.findIndex((c) => re.test(c));
    const [cFirst, cResit, cWhat] = [col(/session/i), col(/rattrapage/i), col(/[ée]preuve/i)];
    return rows
      .slice(head + 1)
      .filter((r) => r.length >= 3 && r[0])
      .map((r) => ({ block: r[0]!, first: frenchDate(r[cFirst] ?? ""), resit: frenchDate(r[cResit] ?? ""), what: (cWhat >= 0 ? r[cWhat] : "") ?? "" }));
  }
  return [];
}

const sameDay = (iso: string, day: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }) === day;
/** 08:30 Paris time on that day, whatever the season. */
function morning(day: string): string {
  const guess = new Date(`${day}T08:30:00Z`);
  const paris = Number(guess.toLocaleString("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }));
  return new Date(guess.getTime() - (paris - 8) * 3600_000).toISOString();
}

export function importExamDates(db: Database.Database, rows: ExamDateRow[], index: LibraryIndex, source: string, now = new Date()) {
  const done = new Set<string>(
    JSON.parse((db.prepare("SELECT value FROM app_state WHERE key = 'examdates.done'").get() as { value: string } | undefined)?.value ?? "[]"),
  );
  let added = 0;
  for (const r of rows) {
    const group = blockOfName(db, r.block);
    if (group === null || !r.first) continue;
    const key = `${group}|${r.first}`;
    if (done.has(key)) continue;
    done.add(key);
    if (listExams(db).some((e) => e.group === group && sameDay(e.startsAt, r.first!))) continue;
    const past = new Date(`${r.first}T23:59:59`).getTime() < now.getTime();
    const units = [...index.units.values()].filter((u) => u.group === group && u.number !== null).sort((a, b) => a.number! - b.number!);
    const title = `CCTL ${r.block.replace(/\s*:\s*/g, " : ")}`;
    createExam(db, {
      title,
      kind: "cctl",
      startsAt: morning(r.first),
      group,
      unitIds: units.map((u) => u.id),
      notes: [
        r.what && `Épreuves : ${r.what}`,
        r.resit &&
          `Rattrapage : ${new Date(`${r.resit}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`,
        PLANNED,
        `D'après « ${source} » sur Moodle.`,
      ]
        .filter(Boolean)
        .join("\n"),
      bossSteps: past ? undefined : [...units.map((u) => `Réviser ${u.label}`), "Faire une annale", "Fiche de synthèse"],
    });
    added++;
    if (!past)
      logActivity(db, {
        kind: "exam",
        title: `Examen ajouté : ${title}`,
        detail: new Date(`${r.first}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }),
        link: "/exams",
      });
  }
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('examdates.done', ?)").run(JSON.stringify([...done]));
  return added;
}

/** After a Moodle sync: every filed page (or HTML document) that holds an exam-dates table. */
export function importExamPages(db: Database.Database, coursesDir: string, index: LibraryIndex, now = new Date()) {
  let added = 0;
  const pages = db.prepare("SELECT path FROM moodle_items WHERE kind IN ('page', 'file') AND path LIKE '%.htm%'").all() as { path: string }[];
  for (const p of pages) {
    if (!/examen/i.test(p.path)) continue;
    try {
      const rows = parseExamDates(readFileSync(resolve(coursesDir, p.path), "utf8"));
      if (rows.length)
        added += importExamDates(
          db,
          rows,
          index,
          p.path
            .split("/")
            .pop()!
            .replace(/\.html$/, ""),
          now,
        );
    } catch {
      /* the page moved or was deleted */
    }
  }
  return added;
}
