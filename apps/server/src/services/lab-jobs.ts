import type { LabJobId, LabJobInput, LabJobState, LabSuggestion, LabUse, LabVerdict } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { Agent } from "./agent.js";
import { safeCommand } from "./lab-made.js";
import { loadClassifier, reader, type Reader } from "./lab-math.js";
import { Sets } from "./lab-sets.js";
import { ask, categoryId, readNoteAnswer, SYSTEM } from "./lab-sources.js";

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

export const JOBS: readonly LabJobId[] = ["category", "commit", "capture", "alert", "ask", "command", "rule", "receipt", "english", "sheet", "quiz", "name", "review", "reply", "mail", "file"];
/** Those that answer by one label: a small model of the processor can hold them too. */
export const LABELS: readonly LabJobId[] = ["category", "alert", "mail", "file"];
const LIMIT_MS = 8_000;
const KEEP = 2_000; // suggestions remembered per job
/** Longest answer worth waiting for. */
const LONGEST: Record<LabJobId, number> = { category: 16, commit: 60, capture: 80, alert: 6, ask: 300, command: 60, rule: 90, receipt: 50, english: 120, sheet: 260, quiz: 220, name: 24, review: 60, reply: 260, mail: 10, file: 24 };
/** Seconds a proposal that suits saves, and that one to correct costs: to read and to retype. Shown beside the total. */
const WORTH: Record<LabJobId, { won: number; lost: number }> = {
  category: { won: 6, lost: 3 },
  commit: { won: 40, lost: 10 },
  capture: { won: 25, lost: 8 },
  alert: { won: 4, lost: 2 },
  ask: { won: 20, lost: 10 },
  command: { won: 45, lost: 15 },
  rule: { won: 60, lost: 20 },
  receipt: { won: 25, lost: 8 },
  english: { won: 40, lost: 10 },
  sheet: { won: 180, lost: 60 },
  quiz: { won: 180, lost: 60 },
  name: { won: 10, lost: 4 },
  review: { won: 60, lost: 20 },
  reply: { won: 120, lost: 40 },
  mail: { won: 8, lost: 3 },
  file: { won: 10, lost: 4 },
};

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

/** A small model of the processor holds the job instead: it answers at once, even while the card works. */
interface Small {
  id: string;
  name: string;
  trained_at: string;
}
const smallOf = (db: Database.Database, job: LabJobId) => db.prepare("SELECT id, name, trained_at FROM lab_small WHERE job = ? AND kind = 'class'").get(job) as Small | undefined;
/** Under this certainty it keeps quiet: a wrong proposal costs more than none. */
const SURE = 0.4;
const readers = new WeakMap<Database.Database, Map<string, { at: string; read: Reader }>>();
export function readerOf(db: Database.Database, s: Pick<Small, "id" | "trained_at">): Reader {
  let known = readers.get(db);
  if (!known) readers.set(db, (known = new Map()));
  const old = known.get(s.id);
  if (old?.at === s.trained_at) return old.read;
  const { model_json } = db.prepare("SELECT model_json FROM lab_small WHERE id = ?").get(s.id) as { model_json: string };
  const read = reader(loadClassifier(JSON.parse(model_json) as Parameters<typeof loadClassifier>[0]));
  if (known.size > 12) known.clear();
  known.set(s.id, { at: s.trained_at, read });
  return read;
}

/** Is there someone to ask? Lets a page skip the whole thing without waiting. */
export const plugged = (db: Database.Database, job: LabJobId): boolean => !!smallOf(db, job) || !!plugOf(db, job)?.model;

/** What the caller can use as it is, or null. */
export function tidy(db: Database.Database, job: LabJobId, raw: string): string | null {
  const text = raw.trim();
  const line = text.split("\n")[0]!.trim().replace(/^["«“\s]+|["»”\s]+$/g, "");
  if (!text) return null;
  if (job === "category") return categoryId(db, line) ? line.replace(/\.$/, "") : null;
  if (job === "commit") return line.slice(0, 200) || null;
  if (job === "capture") return readNoteAnswer(text) ? text.split("\n").slice(0, 3).join("\n") : null;
  if (job === "alert") return /^important\b/i.test(line) ? "important" : /^normal\b/i.test(line) ? "normal" : null;
  // Only read, never run: and what could break something is not even shown.
  if (job === "command") return safeCommand(line);
  if (job === "rule") {
    const kept = text.split("\n").filter((l) => /^(Quand|Contient|Heure|Jours|Action|Avec)\s*:\s*\S/.test(l));
    return kept.some((l) => l.startsWith("Quand")) && kept.some((l) => l.startsWith("Action")) ? kept.join("\n") : null;
  }
  if (job === "name" || job === "file" || job === "mail") return line.replace(/\.$/, "").slice(0, 120) || null;
  if (job === "review" || job === "english") return line.slice(0, 500) || null;
  return text;
}
/** Remembers a proposal, to know later what it was worth. */
function note(db: Database.Database, job: LabJobId, by: { id: string; model: string }, input: string, text: string, ms: number): LabSuggestion {
  const id = randomUUID();
  db.prepare("INSERT INTO lab_suggestions (id, at, job, line_id, model, input, output, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, new Date().toISOString(), job, by.id, by.model, input, text, ms);
  db.prepare("DELETE FROM lab_suggestions WHERE job = ? AND id NOT IN (SELECT id FROM lab_suggestions WHERE job = ? ORDER BY at DESC, rowid DESC LIMIT ?)").run(job, job, KEEP);
  return { id, text, model: by.model, ms };
}

let waiting = 0; // the small models answer one after the other: a long queue helps nobody
export async function suggest<J extends LabJobId>(hub: Host, job: J, input: LabJobInput[J], o: { timeoutMs?: number } = {}): Promise<LabSuggestion | null> {
  try {
    const { db, agent } = hub;
    const small = smallOf(db, job);
    const p = small ? undefined : plugOf(db, job);
    if (!small && (!agent || !p?.model || waiting >= 3)) return null;
    if (!small && db.prepare("SELECT 1 FROM lab_runs WHERE status = 'running'").get()) return null; // the card is taken
    const prompt = (ask[job] as (i: LabJobInput[J]) => string)(input);
    if (!prompt) return null;
    if (small) {
      const at = performance.now();
      const [best] = readerOf(db, small)(prompt);
      const text = best && best.p >= SURE ? tidy(db, job, best.label) : null;
      return text ? note(db, job, { id: small.id, model: small.name }, prompt, text, Math.max(1, Math.round(performance.now() - at))) : null;
    }
    if (!agent || !p?.model) return null;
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
    return note(db, job, { id: p.line, model: p.model }, prompt, text, Date.now() - at);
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
    const set = (db.prepare("SELECT dataset_id d FROM lab_lines WHERE id = ? UNION SELECT dataset_id FROM lab_small WHERE id = ?").get(s.line_id, s.line_id) as { d: string | null } | undefined)?.d;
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
    const small = smallOf(db, job);
    const p = small ? undefined : plugOf(db, job);
    const c = db.prepare("SELECT COUNT(*) n, SUM(verdict = 'kept') k, SUM(verdict = 'corrected') c, SUM(verdict = 'dismissed') d FROM lab_suggestions WHERE job = ?").get(job) as { n: number; k: number | null; c: number | null; d: number | null };
    const ms = (db.prepare("SELECT ms FROM (SELECT ms FROM lab_suggestions WHERE job = ? ORDER BY at DESC LIMIT 100) ORDER BY ms").all(job) as { ms: number }[]).map((r) => r.ms);
    return {
      job,
      line: small ? { id: small.id, name: small.name, model: small.name, version: null, small: true } : p ? { id: p.line, name: p.name, model: p.model, version: p.n } : null,
      asked: c.n,
      kept: c.k ?? 0,
      corrected: c.c ?? 0,
      dismissed: c.d ?? 0,
      ms: ms.length ? ms[ms.length >> 1]! : null,
      recent: db.prepare("SELECT id, at, input, output, verdict, correction, ms FROM lab_suggestions WHERE job = ? ORDER BY at DESC, rowid DESC LIMIT 8").all(job) as LabJobState["recent"],
    };
  });
}

/** Who holds a job: a line, a small model, or nobody. One at a time. */
export function plug(db: Database.Database, job: LabJobId, by: { line?: string; small?: string } | null): void {
  db.transaction(() => {
    db.prepare("DELETE FROM lab_plugs WHERE job = ?").run(job);
    db.prepare("UPDATE lab_small SET job = NULL WHERE job = ?").run(job);
    if (by?.line) db.prepare("INSERT INTO lab_plugs (job, line_id, at) VALUES (?, ?, ?)").run(job, by.line, new Date().toISOString());
    if (by?.small) db.prepare("UPDATE lab_small SET job = ? WHERE id = ?").run(job, by.small);
  })();
}

/** Week after week, what became of the proposals, and the time they were worth. */
export function uses(db: Database.Database, weeks = 12): LabUse[] {
  const rows = db
    .prepare(
      `SELECT job, date(at, 'localtime', 'weekday 0', '-6 days') w, SUM(verdict = 'kept') k, SUM(verdict = 'corrected') c, SUM(verdict = 'dismissed') d, SUM(verdict IS NULL) s
       FROM lab_suggestions GROUP BY job, w ORDER BY w`,
    )
    .all() as { job: LabJobId; w: string; k: number | null; c: number | null; d: number | null; s: number }[];
  return JOBS.flatMap((job) => {
    const mine = rows.filter((r) => r.job === job);
    if (!mine.length) return [];
    const each = WORTH[job];
    const n = (k: "k" | "c" | "d") => mine.reduce((s, r) => s + (r[k] ?? 0), 0);
    return [
      {
        job,
        weeks: mine.slice(-weeks).map((r) => ({ from: r.w, kept: r.k ?? 0, corrected: r.c ?? 0, dismissed: r.d ?? 0, silent: r.s })),
        minutes: Math.round((n("k") * each.won - (n("c") + n("d")) * each.lost) / 6) / 10,
        each,
      },
    ];
  });
}
