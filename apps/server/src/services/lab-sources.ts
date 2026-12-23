import type { LabJobId, LabJobInput, LabSourceId, LabSourcePair, LabSourcePreview } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { Agent } from "./agent.js";
import { LONG, promptKey } from "./lab-data.js";

/**
 * Examples made from what the hub already holds. Everything is only read, here and on this machine.
 * A job is asked its question with the very words its examples were written with: both use `ask`.
 */

export const SYSTEM: Record<LabJobId, string> = {
  category: "Tu ranges des dépenses. Réponds seulement par le nom de la catégorie.",
  commit: "Tu écris des messages de commit. À partir du résumé des changements, écris le message, et rien d'autre.",
  capture: "Tu ranges des notes. Réponds en trois lignes : Titre, Dossier, Tags.",
  alert: "Tu tries les messages d'un serveur. Réponds par « important » ou « normal ».",
  ask: "",
};
export const SOURCES: Record<LabSourceId, LabJobId> = { budget: "category", cards: "ask", commits: "commit", notes: "capture", events: "alert" };
const CARDS = "Tu réponds aux questions de cours, en quelques mots.";
export const systemOf = (s: LabSourceId) => (s === "cards" ? CARDS : SYSTEM[SOURCES[s]]);
/** Below this, a set teaches little: said before the training, never hidden. */
export const ENOUGH: Record<LabSourceId, number> = { budget: 60, cards: 40, commits: 60, notes: 60, events: 60 };
const MOST = 5000;

const one = (s: string) => s.replace(/\s+/g, " ").trim();
const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

export const ask: { [J in LabJobId]: (i: LabJobInput[J]) => string } = {
  category: (i) => `${one(i.label).slice(0, 200)} | ${euros(i.cents)}`,
  commit: (i) => diffSummary(i.diff),
  capture: (i) => noteText(i.text),
  alert: (i) => `${i.type} | ${one(i.title).slice(0, 300)}`,
  ask: (i) => i.prompt.trim(),
};

/** What a commit changed, in a few lines: files, sizes, and the first words of each change. */
export function diffSummary(patch: string, room = 1100): string {
  const files: { path: string; add: number; del: number; lines: string[]; kind: string }[] = [];
  let f: (typeof files)[number] | null = null;
  let inHunk = false;
  for (const l of patch.split("\n")) {
    const head = /^diff --git a\/(.+?) b\/(.+)$/.exec(l);
    if (head) {
      files.push((f = { path: head[2]!, add: 0, del: 0, lines: [], kind: "" }));
      inHunk = false;
    } else if (!f) continue;
    else if (l.startsWith("@@")) inHunk = true;
    else if (!inHunk) {
      if (l.startsWith("new file")) f.kind = " (nouveau)";
      else if (l.startsWith("deleted file")) f.kind = " (supprimé)";
      else if (l.startsWith("rename from")) f.kind = " (renommé)";
    } else if (l[0] === "+" || l[0] === "-") {
      if (l[0] === "+") f.add++;
      else f.del++;
      const text = one(l.slice(1));
      if (f.lines.length < 6 && text.length > 3 && /\p{L}{2}/u.test(text)) f.lines.push(`${l[0]} ${text.slice(0, 90)}`);
    }
  }
  if (!files.length) return one(patch).slice(0, room);
  // Generated files say little: they come last.
  const dull = (p: string) => /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|.*\.min\.\w+|.*\.svg|.*\.map)$/.test(p);
  files.sort((a, b) => Number(dull(a.path)) - Number(dull(b.path)) || b.add + b.del - a.add - a.del);
  const out: string[] = [];
  let left = room;
  const put = (s: string) => left > s.length + 1 && (out.push(s), (left -= s.length + 1), true);
  for (const x of files.slice(0, 12)) if (!put(`${x.path}${x.kind} +${x.add} -${x.del}`)) break;
  if (files.length > 12) put(`et ${files.length - 12} autres fichiers`);
  for (const x of files.filter((x) => !dull(x.path)).slice(0, 5)) for (const l of x.lines) if (!put(l)) return out.join("\n");
  return out.join("\n");
}

/** A note without what the hub itself writes around it. */
export function noteText(body: string, title = ""): string {
  return body
    .split("\n")
    .filter((l) => !/^Liens\s*:/.test(l) && !(title && /^#\s/.test(l) && one(l.replace(/^#+/, "")) === one(title)))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 900);
}
export const noteAnswer = (n: { title: string; folder: string; tags: string[] }) => `Titre : ${n.title}\nDossier : ${n.folder || "/"}\nTags : ${n.tags.join(", ") || "aucun"}`;
/** Reads the three lines back; null when the model did not follow the form. */
export function readNoteAnswer(text: string): { title: string; folder: string; tags: string[] } | null {
  const get = (k: string) => new RegExp(`^${k}\\s*:\\s*(.+)$`, "im").exec(text)?.[1]?.trim();
  const title = get("Titre");
  if (!title) return null;
  const folder = get("Dossier") ?? "";
  const tags = get("Tags") ?? "";
  return { title, folder: folder === "/" ? "" : folder.replace(/^\/+|\/+$/g, ""), tags: tags === "aucun" ? [] : tags.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean) };
}
/** The tags of a note's header: `tags: [a, b]`, `tags: a, b` or a list. */
export function headTags(head: string): string[] {
  const m = /^tags[ \t]*:[ \t]*(.*)((?:\n\s*-\s.*)*)/m.exec(head);
  if (!m) return [];
  const inline = m[1]!.trim().replace(/^\[|\]$/g, "");
  const list = inline ? inline.split(",") : m[2]!.split("\n").map((l) => l.replace(/^\s*-\s*/, ""));
  return list.map((t) => t.trim().replace(/^["'#]+|["']+$/g, "")).filter(Boolean).slice(0, 6);
}

/** Names of the categories; two with the same name are told apart by their group. */
export function categoryNames(db: Database.Database): Map<string, string> {
  const rows = db.prepare("SELECT id, grp, name FROM budget_categories").all() as { id: string; grp: string; name: string }[];
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.name, (n.get(r.name) ?? 0) + 1);
  return new Map(rows.map((r) => [r.id, n.get(r.name)! > 1 ? `${r.name} (${r.grp})` : r.name]));
}
/** The category a model named, or null when there is none like it. */
export function categoryId(db: Database.Database, text: string): string | null {
  const flat = (s: string) => one(s).toLowerCase().replace(/[.»«"]/g, "").trim();
  for (const [id, name] of categoryNames(db)) if (flat(name) === flat(text)) return id;
  return null;
}

interface Found {
  pairs: LabSourcePair[];
  assistant: number;
  short: number;
  repos?: string[];
}
export interface Ctx {
  db: Database.Database;
  agent: Agent | null;
  /** Where the notes are: a folder the agent may read. */
  notes: { root: string; folder: string };
}

const read: Record<LabSourceId, (c: Ctx, o: { units?: string[]; repo?: string; assistant?: boolean }) => Promise<Found> | Found> = {
  budget({ db }) {
    const names = categoryNames(db);
    // What the person chose, by hand or by a rule; never what the hub guessed.
    const rows = db
      .prepare(
        `SELECT id, label, raw_label, amount_cents, category_id FROM budget_ops
         WHERE category_id IS NOT NULL AND cat_source IN ('user', 'rule') AND deleted_at IS NULL AND kind = 'normal' AND is_split = 0 ORDER BY date DESC LIMIT ?`,
      )
      .all(MOST) as { id: string; label: string; raw_label: string; amount_cents: number; category_id: string }[];
    const pairs = rows.map((r) => ({ key: r.id, prompt: ask.category({ label: r.raw_label || r.label, cents: r.amount_cents }), answer: names.get(r.category_id) ?? "" }));
    return { pairs, assistant: 0, short: 0 };
  },
  cards({ db }, o) {
    const rows = db.prepare("SELECT id, source_note unit, front, back FROM flashcards LIMIT ?").all(MOST) as { id: string; unit: string | null; front: string; back: string }[];
    return { pairs: rows.filter((r) => !o.units?.length || o.units.includes(r.unit ?? "")).map((r) => ({ key: r.id, prompt: r.front.trim(), answer: r.back.trim() })), assistant: 0, short: 0 };
  },
  events({ db }) {
    const rows = db.prepare("SELECT id, type, title, level FROM hub_events ORDER BY id DESC LIMIT ?").all(MOST) as { id: number; type: string; title: string; level: string }[];
    // A first opinion, that the person corrects: what the hub called a warning or an error.
    return { pairs: rows.map((r) => ({ key: String(r.id), prompt: ask.alert(r), answer: r.level === "warn" || r.level === "error" ? "important" : "normal" })), assistant: 0, short: 0 };
  },
  async commits({ agent }, o) {
    const r = await agent!.get<{ repos: string[]; commits: { repo: string; hash: string; message: string; patch: string }[] }>("/lab/commits", { repo: o.repo });
    let assistant = 0;
    let short = 0;
    const pairs: LabSourcePair[] = [];
    for (const c of r.commits) {
      if (!o.assistant && /^co-authored-by:.*(claude|copilot|gpt|gemini|codex|cursor|\bbot\b)/im.test(c.message)) {
        assistant++;
        continue;
      }
      const answer = one(c.message.split("\n")[0]!);
      const prompt = diffSummary(c.patch);
      if (answer.length < 6 || prompt.length < 10) {
        short++;
        continue;
      }
      pairs.push({ key: c.hash, prompt, answer: answer.slice(0, 200) });
    }
    return { pairs, assistant, short, repos: r.repos };
  },
  async notes({ agent, notes }) {
    const r = await agent!.get<{ notes: { folder: string; title: string; head: string; body: string }[] }>("/lab/notes", notes);
    let short = 0;
    const pairs: LabSourcePair[] = [];
    for (const n of r.notes) {
      const title = n.title.replace(/^\d{4}-\d\d-\d\d( \d\dh\d\d)?\s*/, "") || n.title;
      const prompt = noteText(n.body, title);
      if (prompt.length < 60) {
        short++;
        continue;
      }
      pairs.push({ key: `${n.folder}/${n.title}`, prompt, answer: noteAnswer({ title, folder: n.folder, tags: headTags(n.head) }) });
    }
    return { pairs, assistant: 0, short };
  },
};

export type SourceOptions = Parameters<(typeof read)["cards"]>[1];
export async function preview(c: Ctx, id: LabSourceId, o: SourceOptions = {}, known = new Set<string>()): Promise<LabSourcePreview> {
  const f = await read[id](c, o);
  const seen = new Set<string>();
  let twice = 0;
  let { short } = f;
  const rows = f.pairs.filter((p) => {
    if (!p.prompt || !p.answer || p.prompt.length + p.answer.length > LONG) return (short++, false);
    const k = promptKey(p.prompt);
    if (seen.has(k)) return (twice++, false);
    return (seen.add(k), true);
  });
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.answer, (by.get(r.answer) ?? 0) + 1);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return {
    id,
    system: systemOf(id),
    rows,
    fresh: rows.filter((r) => !known.has(r.key)).length,
    skipped: { assistant: f.assistant, short, twice },
    answers: by.size,
    top: top ? { answer: top[0], share: top[1] / rows.length } : null,
    enough: rows.length >= ENOUGH[id] && by.size > 1,
    repos: f.repos ?? [],
  };
}

/** How many there are, when counting is only a question to the database. */
export function countOf(db: Database.Database, id: LabSourceId): number | null {
  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  if (id === "budget") return n("SELECT COUNT(*) n FROM budget_ops WHERE category_id IS NOT NULL AND cat_source IN ('user', 'rule') AND deleted_at IS NULL AND kind = 'normal' AND is_split = 0");
  if (id === "cards") return n("SELECT COUNT(*) n FROM flashcards");
  if (id === "events") return n("SELECT COUNT(*) n FROM hub_events");
  return null;
}
