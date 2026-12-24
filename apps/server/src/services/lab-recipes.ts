import type { LabFamily, LabHostState, LabJobId, LabPlace, LabRecipe, LabSourceId } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { getState, setState } from "../lib/state.js";
import { SMALL } from "./lab-small.js";
import { CLOSED, countOf, ENOUGH, MADE, preview, SOURCES, type Ctx } from "./lab-sources.js";

/**
 * Ready-made ideas. Each one says what is really there to learn from, how long it should take on
 * this machine, and where the result works. The words are the page's; here are the facts.
 */

interface Big {
  source: LabSourceId;
  family: LabFamily;
  place: LabPlace;
  level: 1 | 2 | 3;
  base: string;
}
export const BIG: Record<string, Big> = {
  commit: { source: "commits", family: "code", place: "git", level: 2, base: "qwen2.5-0.5b" },
  capture: { source: "notes", family: "notes", place: "captures", level: 2, base: "qwen2.5-0.5b" },
  command: { source: "commands", family: "server", place: "here", level: 1, base: "qwen2.5-0.5b" },
  rule: { source: "rules", family: "server", place: "here", level: 1, base: "qwen2.5-0.5b" },
  cards: { source: "cards", family: "school", place: "here", level: 2, base: "qwen2.5-0.5b" },
  sheet: { source: "sheets", family: "school", place: "here", level: 3, base: "qwen2.5-1.5b" },
  quiz: { source: "quiz", family: "school", place: "here", level: 3, base: "qwen2.5-1.5b" },
  english: { source: "english", family: "words", place: "here", level: 2, base: "qwen2.5-0.5b" },
  receipt: { source: "receipts", family: "money", place: "here", level: 1, base: "smollm2-360m" },
  name: { source: "names", family: "notes", place: "here", level: 2, base: "qwen2.5-0.5b" },
  review: { source: "fixes", family: "code", place: "here", level: 3, base: "qwen2.5-1.5b" },
  reply: { source: "replies", family: "words", place: "here", level: 3, base: "qwen2.5-1.5b" },
};
const LITTLE: Record<string, { family: LabFamily; place: LabPlace; level: 1 | 2 | 3 }> = {
  "spending-sort": { family: "money", place: "budget", level: 1 },
  "mail-sort": { family: "school", place: "here", level: 1 },
  "alert-sort": { family: "server", place: "alerts", level: 1 },
  "file-sort": { family: "school", place: "here", level: 2 },
  "folder-sort": { family: "notes", place: "here", level: 2 },
  "notes-search": { family: "notes", place: "search", level: 1 },
  "log-odd": { family: "server", place: "watch", level: 1 },
  "machine-odd": { family: "server", place: "watch", level: 1 },
  "portal-odd": { family: "server", place: "watch", level: 1 },
  "disk-full": { family: "server", place: "watch", level: 1 },
  "container-memory": { family: "server", place: "watch", level: 1 },
  "memory-ahead": { family: "server", place: "watch", level: 2 },
  "heat-ahead": { family: "server", place: "watch", level: 2 },
  "spending-ahead": { family: "money", place: "watch", level: 2 },
  "spending-odd": { family: "money", place: "watch", level: 1 },
  "task-time": { family: "school", place: "here", level: 3 },
};
export const RECIPES = [...Object.keys(BIG), ...Object.keys(LITTLE)];

/** Three readings of everything, within reason. */
export const stepsFor = (rows: number) => Math.max(40, Math.min(600, Math.round((rows * 3) / 4 / 10) * 10));
/** Seconds a step, before any training of one's own gave the real figure. A step costs the processor more than the card: saving energy, it is about four times slower. */
const PACE: Record<string, number> = { "smollm2-360m": 0.4, "qwen2.5-0.5b": 0.4, "qwen2.5-1.5b": 1 };

/* Counting notes and commits means reading them all: done from time to time, and remembered. */
type Counts = Partial<Record<LabSourceId, { n: number; at: number }>>;
const counting = new WeakSet<Database.Database>();
export const counted = (db: Database.Database, id: LabSourceId, n: number) => setState(db, "lab.counts", { ...getState<Counts>(db, "lab.counts", {}), [id]: { n, at: Date.now() } });
export async function countClosed(c: Ctx): Promise<void> {
  if (!c.agent || counting.has(c.db)) return;
  counting.add(c.db);
  try {
    for (const id of CLOSED) {
      const old = getState<Counts>(c.db, "lab.counts", {})[id];
      if (old && Date.now() - old.at < 12 * 3_600_000) continue;
      counted(c.db, id, (await preview(c, id)).rows.length);
    }
  } finally {
    counting.delete(c.db);
  }
}

export function recipes(db: Database.Database, host: LabHostState | null): LabRecipe[] {
  const counts = getState<Counts>(db, "lab.counts", {});
  const readyOf = (s: LabSourceId) => (CLOSED.includes(s) ? (counts[s]?.n ?? null) : countOf(db, s));
  const setOf = db.prepare("SELECT s.dataset_id id, (SELECT COUNT(*) FROM lab_rows WHERE dataset_id = s.dataset_id) rows FROM lab_sources s WHERE s.source = ? ORDER BY s.rowid DESC LIMIT 1");
  const lineOf = db.prepare(
    `SELECT l.id, l.name, (SELECT s.score FROM lab_versions v JOIN lab_scores s ON s.run_id = v.run_id AND s.who = 'lora' WHERE v.line_id = l.id ORDER BY v.n DESC LIMIT 1) score,
       EXISTS (SELECT 1 FROM lab_plugs p WHERE p.line_id = l.id) working
     FROM lab_lines l JOIN lab_sources s ON s.dataset_id = l.dataset_id WHERE s.source = ? ORDER BY l.created_at DESC LIMIT 1`,
  );
  const smallOf = db.prepare("SELECT id, score, (watch = 1 OR job IS NOT NULL) working FROM lab_small WHERE recipe = ? ORDER BY trained_at DESC LIMIT 1");
  const runs = host?.runs ?? [];
  const big = Object.entries(BIG).map(([id, r]): LabRecipe => {
    const ready = readyOf(r.source);
    const set = (setOf.get(r.source) as { id: string; rows: number } | undefined) ?? null;
    const line = lineOf.get(r.source) as { id: string; name: string; score: number | null; working: number } | undefined;
    const steps = stepsFor(set?.rows || ready || ENOUGH[r.source]);
    const past = runs.find((x) => x.base === r.base && x.pace && x.step >= 20);
    const each = past ? past.pace!.seconds / past.step : PACE[r.base]! * (host?.eco ? 4 : 1);
    const heat = runs.flatMap((x) => x.track?.map((t) => t.temp ?? 0) ?? []);
    return {
      id,
      kind: "lora",
      family: r.family,
      place: r.place,
      job: SOURCES[r.source],
      source: r.source,
      level: r.level,
      base: r.base,
      made: MADE.includes(r.source),
      admin: true,
      ready,
      need: ENOUGH[r.source],
      // The training, plus loading the model and its two exams.
      estimate: { seconds: Math.round(steps * each + (host?.eco ? 200 : 70)), heat: heat.length ? Math.max(...heat) : null, steps, measured: !!past },
      dataset: set,
      line: line ? { id: line.id, name: line.name, score: line.score, working: !!line.working } : null,
      small: null,
      options: [],
    };
  });
  const little = Object.entries(LITTLE).map(([id, r]): LabRecipe => {
    const def = SMALL[id]!;
    const options = def.options?.(db) ?? [];
    const small = smallOf.get(id) as { id: string; score: number; working: number } | undefined;
    const ready = def.ready(db, options[0]?.id ?? null) ?? (def.source && CLOSED.includes(def.source) ? (counts[def.source]?.n ?? null) : id === "notes-search" ? (counts.names?.n ?? null) : null);
    return {
      id,
      kind: def.kind,
      ...r,
      job: def.source ? SOURCES[def.source] : null,
      source: def.source ?? null,
      base: null,
      made: false,
      admin: !!def.admin,
      ready,
      need: def.need,
      estimate: { seconds: def.kind === "search" || id === "folder-sort" ? 15 : def.kind === "odd" || def.kind === "class" ? 3 : 1, heat: null, steps: 0, measured: false },
      dataset: def.source ? ((setOf.get(def.source) as { id: string; rows: number } | undefined) ?? null) : null,
      line: null,
      small: small ? { id: small.id, score: small.score, working: !!small.working } : null,
      options,
    };
  });
  return [...big, ...little];
}
