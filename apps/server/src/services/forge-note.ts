/** The day's note for Obsidian: pure text, no I/O. */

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
}

export const noteName = (date: string) => `${date}_Journal.md`;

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

export function buildNote(o: { date: string; projects: NoteProject[]; previous?: string | null }): string {
  const titles = o.projects.map((p) => linkName(p.title) || p.name);
  const total = o.projects.reduce((n, p) => n + p.commits.length, 0);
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
    `${plural(total, "commit")} sur ${plural(o.projects.length, "projet")}. Cette note est réécrite par Nocturne ; ce qui est sous « Notes » est gardé.`,
    "",
  ];
  const body = o.projects.flatMap((p, i) => [
    // "## Notes" belongs to the user.
    `## ${/^notes$/i.test(titles[i]!) ? `Projet ${titles[i]}` : titles[i]}`,
    "",
    ...(p.summary ? [plain(p.summary), ""] : []),
    ...p.commits.map((c) => `- \`${c.hash.slice(0, 7)}\` ${plain(c.subject)}${c.branch ? ` (${plain(c.branch)})` : ""}`),
    "",
  ]);
  return [...head, ...body, "## Notes", ""].join("\n") + ((o.previous && userNotes(o.previous)) ?? "");
}
