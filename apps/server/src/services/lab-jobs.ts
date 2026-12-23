import type { LabJobId, LabJobInput, LabJobState, LabSuggestion, LabVerdict } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { Agent } from "./agent.js";
import { ask, categoryId, readNoteAnswer, SYSTEM } from "./lab-sources.js";
import { Sets } from "./lab-sets.js";

/**
 * The trained models at work in the rest of the hub. One function to call from anywhere:
 *
 *   const s = await suggest(hub, "category", { label, cents });
 *   if (s) …show s.text as a proposal…
 *   judge(hub.db, s.id, "corrected", "Courses");   // or "kept", or "dismissed"
 *
 * It never throws and never lasts longer than its time limit: no model plugged, a training in
 * progress, a silent Ollama or an answer that means nothing all give null. A correction becomes a
 * new example for the next version.
 */

export const JOBS: readonly LabJobId[] = ["category", "commit", "capture", "alert", "ask"];
const LIMIT_MS = 8_000;
const KEEP = 2_000; // suggestions remembered per job
/** Longest answer worth waiting for. */
const LONGEST: Record<LabJobId, number> = { category: 16, commit: 60, capture: 80, alert: 6, ask: 300 };

type Host = { db: Database.Database; agent: Agent | null };
interface Plug {
  line: string;
  name: string;
  dataset: string | null;
  system: string | null;
  run: string | null;
  model: string | null;
  n: number | null;
}
const PLUG = `SELECT l.id line, l.name, l.dataset_id dataset, d.system, l.active_run run, v.model, v.n
  FROM lab_plugs p JOIN lab_lines l ON l.id = p.line_id LEFT JOIN lab_datasets d ON d.id = l.dataset_id LEFT JOIN lab_versions v ON v.run_id = l.active_run WHERE p.job = ?`;
const plugOf = (db: Database.Database, job: LabJobId) => db.prepare(PLUG).get(job) as Plug | undefined;

/** Is there someone to ask? Lets a page skip the whole thing without waiting. */
export const plugged = (db: Database.Database, job: LabJobId): boolean => !!plugOf(db, job)?.model;

/** What the caller can use as it is, or null. */
export function tidy(db: Database.Database, job: LabJobId, raw: string): string | null {
  const text = raw.trim();
  const line = text.split("\n")[0]!.trim().replace(/^["«“\s]+|["»”\s]+$/g, "");
  if (!text) return null;
  if (job === "category") return categoryId(db, line) ? line.replace(/\.$/, "") : null;
  if (job === "commit") return line.slice(0, 200) || null;
  if (job === "capture") return readNoteAnswer(text) ? text.split("\n").slice(0, 3).join("\n") : null;
  if (job === "alert") return /^important\b/i.test(line) ? "important" : /^normal\b/i.test(line) ? "normal" : null;
  return text;
}

let waiting = 0; // the small models answer one after the other: a long queue helps nobody
export async function suggest<J extends LabJobId>(hub: Host, job: J, input: LabJobInput[J], o: { timeoutMs?: number } = {}): Promise<LabSuggestion | null> {
  try {
    const { db, agent } = hub;
    const p = plugOf(db, job);
    if (!agent || !p?.model || waiting >= 3) return null;
    if (db.prepare("SELECT 1 FROM lab_runs WHERE status = 'running'").get()) return null; // the card is taken
    const prompt = (ask[job] as (i: LabJobInput[J]) => string)(input);
    if (!prompt) return null;
    const limit = o.timeoutMs ?? LIMIT_MS;
    const at = Date.now();
    waiting++;
    let bell: NodeJS.Timeout | undefined;
    const said = await Promise.race([
      agent.post<{ answer: string }>("/lab/chat", { model: p.model, system: p.system || SYSTEM[job] || undefined, prompt, maxTokens: LONGEST[job], temperature: 0, timeout: limit }).finally(() => waiting--),
      new Promise<null>((r) => (bell = setTimeout(() => r(null), limit))),
    ]);
    clearTimeout(bell);
    const text = said && tidy(db, job, said.answer);
    if (!text) return null;
    const id = randomUUID();
    const ms = Date.now() - at;
    db.prepare("INSERT INTO lab_suggestions (id, at, job, line_id, model, input, output, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, new Date().toISOString(), job, p.line, p.model, prompt, text, ms);
    db.prepare("DELETE FROM lab_suggestions WHERE job = ? AND id NOT IN (SELECT id FROM lab_suggestions WHERE job = ? ORDER BY at DESC, rowid DESC LIMIT ?)").run(job, job, KEEP);
    return { id, text, model: p.model, ms };
  } catch {
    return null;
  }
}

/** What became of a suggestion. `final` is what the person wrote or chose instead: it joins the examples. */
export function judge(db: Database.Database, id: string, verdict: LabVerdict, final?: string): boolean {
  const s = db.prepare("SELECT input, output, line_id, verdict FROM lab_suggestions WHERE id = ?").get(id) as { input: string; output: string; line_id: string | null; verdict: string | null } | undefined;
  if (!s) return false;
  const right = final?.trim();
  const what: LabVerdict = right ? (right === s.output ? "kept" : "corrected") : verdict === "corrected" ? "dismissed" : verdict;
  db.transaction(() => {
    db.prepare("UPDATE lab_suggestions SET verdict = ?, correction = ? WHERE id = ?").run(what, what === "corrected" ? right! : null, id);
    const set = (db.prepare("SELECT dataset_id d FROM lab_lines WHERE id = ?").get(s.line_id) as { d: string | null } | undefined)?.d;
    if (what !== "corrected" || !set) return;
    const sets = new Sets(db);
    const known = db.prepare("SELECT id FROM lab_rows WHERE dataset_id = ? AND prompt = ? LIMIT 1").get(set, s.input) as { id: number } | undefined;
    if (known) {
      db.prepare("UPDATE lab_rows SET answer = ? WHERE id = ?").run(right!, known.id);
      sets.settle(set);
      sets.changed(set, 1);
    } else sets.add(set, [{ prompt: s.input, answer: right! }]);
  })();
  return true;
}

export function jobStates(db: Database.Database): LabJobState[] {
  return JOBS.map((job) => {
    const p = plugOf(db, job);
    const c = db.prepare("SELECT COUNT(*) n, SUM(verdict = 'kept') k, SUM(verdict = 'corrected') c, SUM(verdict = 'dismissed') d FROM lab_suggestions WHERE job = ?").get(job) as { n: number; k: number | null; c: number | null; d: number | null };
    const ms = (db.prepare("SELECT ms FROM (SELECT ms FROM lab_suggestions WHERE job = ? ORDER BY at DESC LIMIT 100) ORDER BY ms").all(job) as { ms: number }[]).map((r) => r.ms);
    return {
      job,
      line: p ? { id: p.line, name: p.name, model: p.model, version: p.n } : null,
      asked: c.n,
      kept: c.k ?? 0,
      corrected: c.c ?? 0,
      dismissed: c.d ?? 0,
      ms: ms.length ? ms[ms.length >> 1]! : null,
      recent: db.prepare("SELECT id, at, input, output, verdict, correction, ms FROM lab_suggestions WHERE job = ? ORDER BY at DESC, rowid DESC LIMIT 8").all(job) as LabJobState["recent"],
    };
  });
}
