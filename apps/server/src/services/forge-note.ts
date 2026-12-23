import { createHash } from "node:crypto";
import { localDate } from "../lib/time.js";

/** The notes of a day and of a week for Obsidian: pure text, no I/O. */

export interface NoteCommit {
  hash: string;
  branch: string;
  subject: string;
  date: string;
}
export interface NoteProject {
  name: string;
  title: string;
  commits: NoteCommit[];
  summary: string | null;
  /** Titles of the tasks finished. */
  tasks?: string[];
  /** Minutes. */
  focus?: number;
}

/** Of a day ("2030-01-02") or of a week ("2030-W01"). */
export const noteName = (key: string) => `${key}_Journal.md`;
export const isWeek = (key: string) => /^\d{4}-W\d{2}$/.test(key);

const noon = (date: string) => new Date(`${date}T12:00:00`);
const plusDays = (date: string, n: number) => {
  const d = noon(date);
  d.setDate(d.getDate() + n);
  return localDate(d);
};
/** ISO week of a local day: the year is the one of its Thursday. */
export function weekOf(date: string): string {
  const thursday = plusDays(date, 3 - ((noon(date).getDay() + 6) % 7));
  const year = thursday.slice(0, 4);
  const n = Math.round((Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${year}-01-01T00:00:00Z`)) / 86_400_000);
  return `${year}-W${String(Math.floor(n / 7) + 1).padStart(2, "0")}`;
}
/** Its seven days from Monday; null for a week that does not exist. */
export function weekDays(week: string): string[] | null {
  const jan4 = `${week.slice(0, 4)}-01-04`;
  const monday = plusDays(jan4, -((noon(jan4).getDay() + 6) % 7) + (Number(week.slice(6)) - 1) * 7);
  return isWeek(week) && weekOf(monday) === week ? [0, 1, 2, 3, 4, 5, 6].map((i) => plusDays(monday, i)) : null;
}

const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** Text from a commit, kept from turning into links, tags or HTML in the note. */
export function plain(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[[\]<*]/g, "\\$&")
    .replace(/(^|\s)#(?=\p{L})/gu, "$1\\#")
    .replace(/%%/g, "% %");
}
/** A name usable as a wikilink and as a heading. */
const linkName = (s: string) => s.replace(/[[\]|#^\n\r]/g, " ").replace(/\s+/g, " ").trim();

/** What the user wrote under "## Notes", as it is; null when that heading is not there. */
export function userNotes(text: string): string | null {
  const m = /^## Notes[ \t]*\r?$/m.exec(text);
  return m ? text.slice(m.index + m[0].length).replace(/^\n/, "") : null;
}

/** What Nocturne writes of a note, hashed: line ends and trailing blanks do not count, nor what is under "## Notes". */
export function managedSha(text: string): string {
  const m = /^## Notes[ \t]*\r?$/m.exec(text);
  const mine = (m ? text.slice(0, m.index) : text).replace(/[ \t]*\r?\n/g, "\n").trimEnd();
  return createHash("sha256").update(m ? mine : `no notes heading\n${mine}`).digest("hex");
}

export const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`);
/** "3 commits, 1 tâche finie et 50 min de concentration sur 2 projets." */
function total(projects: NoteProject[]) {
  const sum = (f: (p: NoteProject) => number) => projects.reduce((n, p) => n + f(p), 0);
  const [commits, tasks, focus] = [sum((p) => p.commits.length), sum((p) => p.tasks?.length ?? 0), sum((p) => p.focus ?? 0)];
  const parts = [...(commits || (!tasks && !focus) ? [plural(commits, "commit")] : []), ...(tasks ? [plural(tasks, "tâche finie", "tâches finies")] : []), ...(focus ? [`${duration(focus)} de concentration`] : [])];
  const last = parts.pop()!;
  return `${parts.length ? `${parts.join(", ")} et ` : ""}${last} sur ${plural(projects.length, "projet")}.`;
}
/** "## Notes" belongs to the user. */
const heading = (title: string) => (/^notes$/i.test(title) ? `Projet ${title}` : title);
const REWRITTEN = "Cette note est réécrite par Nocturne ; ce qui est sous « Notes » est gardé.";

export function buildNote(o: { date: string; projects: NoteProject[]; previous?: string | null }): string {
  const titles = o.projects.map((p) => linkName(p.title) || p.name);
  const day = longDate(o.date);
  const links = [...new Set(["Index Logs Dev", "Tableau de bord", ...titles.slice(0, 3)])].map((t) => `[[${t}]]`);
  const q = (s: string) => JSON.stringify(s);
  const head = [
    "---",
    "type: journal-dev",
    "projet:",
    ...titles.map((t) => `  - ${q(t)}`),
    "statut: auto",
    `date: ${o.date}`,
    "tags:",
    "  - journal",
    "  - dev",
    "aliases:",
    `  - ${q(`Journal dev du ${day.replace(/^\S+ /, "")}`)}`,
    "---",
    "",
    `# Journal du ${day}`,
    "",
    `> ${links.join(" | ")}`,
    "",
    `${total(o.projects)} ${REWRITTEN}`,
    "",
  ];
  const body = o.projects.flatMap((p, i) => [
    `## ${heading(titles[i]!)}`,
    "",
    ...(p.summary ? [plain(p.summary), ""] : []),
    ...p.commits.map((c) => `- \`${c.hash.slice(0, 7)}\` ${plain(c.subject)}${c.branch ? ` (${plain(c.branch)})` : ""}`),
    ...(p.tasks ?? []).map((t) => `- Tâche finie : ${plain(t)}`),
    ...(p.focus ? [`- Concentration : ${duration(p.focus)}`] : []),
    "",
  ]);
  return [...head, ...body, "## Notes", ""].join("\n") + ((o.previous && userNotes(o.previous)) ?? "");
}

const WEEK_SUBJECTS = 12;
export function buildWeek(o: { week: string; days: string[]; written: string[]; projects: NoteProject[]; summary: string | null; previous?: string | null }): string {
  const titles = o.projects.map((p) => linkName(p.title) || p.name);
  const short = (d: string) => noon(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const span = `du ${short(o.days[0]!)} au ${short(o.days[6]!)} ${o.days[6]!.slice(0, 4)}`;
  const n = Number(o.week.slice(6));
  const links = [...new Set(["Index Logs Dev", "Tableau de bord", ...titles.slice(0, 3)])].map((t) => `[[${t}]]`);
  const lines = [
    "---",
    "type: journal-dev",
    "projet:",
    ...titles.map((t) => `  - ${JSON.stringify(t)}`),
    "statut: auto",
    `date: ${o.days[6]}`,
    `semaine: ${o.week}`,
    "tags:",
    "  - journal",
    "  - semaine",
    "aliases:",
    `  - ${JSON.stringify(`Journal de la semaine ${n} de ${o.week.slice(0, 4)}`)}`,
    "---",
    "",
    `# Semaine ${n}, ${span}`,
    "",
    `> ${links.join(" | ")}`,
    "",
    `${total(o.projects)} ${REWRITTEN}`,
    "",
    ...(o.summary ? [plain(o.summary), ""] : []),
    ...o.projects.flatMap((p, i) => [
      `## ${heading(titles[i]!)}`,
      "",
      ...p.commits.slice(0, WEEK_SUBJECTS).map((c) => `- ${plain(c.subject)}`),
      ...(p.commits.length > WEEK_SUBJECTS ? [`- et ${p.commits.length - WEEK_SUBJECTS} de plus`] : []),
      ...(p.tasks ?? []).map((t) => `- Tâche finie : ${plain(t)}`),
      ...(p.focus ? [`- Concentration : ${duration(p.focus)}`] : []),
      "",
    ]),
    ...(o.written.length ? ["## Jour par jour", "", ...o.written.map((d) => `- [[${noteName(d).replace(/\.md$/, "")}|${longDate(d)}]]`), ""] : []),
  ];
  return [...lines, "## Notes", ""].join("\n") + ((o.previous && userNotes(o.previous)) ?? "");
}
