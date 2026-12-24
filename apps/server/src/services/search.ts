import type Database from "better-sqlite3";
import type { SearchHit } from "@nocturne/shared";
import type { Agent } from "./agent.js";

/** One search over the whole hub: the database, the notes on the server, the containers. */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

type Source = [kind: SearchHit["kind"], sql: string, link: (r: { id: string }) => string];
/** Each query gives id, title and detail, the newest first. Small tables: read, then filtered without accents. */
const SOURCES: Source[] = [
  ["contract", "SELECT id, title, '' AS detail FROM daily_contracts ORDER BY created_at DESC LIMIT 1000", () => "/contracts"],
  ["deadline", "SELECT id, title, category AS detail FROM deadlines ORDER BY due_at DESC LIMIT 1000", () => "/deadlines"],
  ["exam", "SELECT id, title, COALESCE(notes, '') AS detail FROM exams ORDER BY starts_at DESC LIMIT 500", (r) => `/exams#exam-${r.id}`],
  ["class", "SELECT code AS id, title, COALESCE(theme, '') AS detail FROM timetable ORDER BY starts_at DESC LIMIT 1500", () => "/timeline"],
  ["card", "SELECT id, front AS title, back AS detail FROM flashcards LIMIT 8000", () => "/revision"],
  ["mail", "SELECT id, subject AS title, excerpt AS detail FROM mail_items ORDER BY received_at DESC LIMIT 1000", () => "/exams"],
  ["project", "SELECT name AS id, title, goal AS detail FROM forge_projects WHERE hidden = 0", (r) => `/projects/${encodeURIComponent(r.id)}`],
  ["task", "SELECT project AS id, title, project AS detail FROM forge_tasks ORDER BY done, position LIMIT 2000", (r) => `/projects/${encodeURIComponent(r.id)}`],
  ["series", "SELECT s.id, s.title, REPLACE(TRIM(COALESCE(c.alt_json, ''), '[]\"'), '\",\"', ', ') AS detail FROM reading_series s LEFT JOIN reading_catalog c ON c.id = s.catalog_id", (r) => `/reading/s/${r.id}`],
  ["event", "SELECT id, title, type AS detail FROM hub_events ORDER BY id DESC LIMIT 1500", () => "/server/log"],
];

export async function search(db: Database.Database, agent: Agent | null, q: string, limit = 6): Promise<SearchHit[]> {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: SearchHit[] = [];
  for (const [kind, sql, link] of SOURCES) {
    let rows: { id: string; title: string; detail: string }[];
    try {
      rows = db.prepare(sql).all() as typeof rows;
    } catch {
      continue; // an area that does not have its table yet
    }
    const seen = new Set<string>();
    const hits: (SearchHit & { rank: number })[] = [];
    for (const r of rows) {
      const title = norm(String(r.title));
      if (seen.has(title)) continue;
      const all = `${title} ${norm(String(r.detail))}`;
      if (!words.every((w) => all.includes(w))) continue;
      seen.add(title);
      hits.push({ kind, title: String(r.title).slice(0, 160), detail: String(r.detail).slice(0, 160), link: link(r), rank: words.every((w) => title.includes(w)) ? 0 : 1 });
    }
    out.push(...hits.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ rank: _rank, ...h }) => h));
  }
  if (agent) {
    const [notes, containers] = await Promise.all([
      agent.get<{ path: string; title: string; excerpt: string }[]>("/search", { q }).catch(() => []),
      agent.get<{ name: string; image: string }[]>("/docker/containers").catch(() => []),
    ]);
    out.push(...notes.slice(0, limit * 2).map((n) => ({ kind: "note" as const, title: n.title, detail: n.excerpt || n.path, link: n.path })));
    out.push(
      ...containers
        .filter((c) => words.every((w) => norm(`${c.name} ${c.image}`).includes(w)))
        .slice(0, limit)
        .map((c) => ({ kind: "container" as const, title: c.name, detail: c.image, link: `/server/containers?c=${encodeURIComponent(c.name)}` })),
    );
  }
  return out;
}
