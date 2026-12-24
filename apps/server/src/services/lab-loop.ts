import type { LabExamRow, LabHostState, LabJobId, LabLine, LabNight, LabQueue, LabRival, LabRun, LabScore, LabVersion } from "@nocturne/shared";
import { randomUUID } from "node:crypto";
import type { Hub } from "../routes/module.js";
import { getState, setState } from "../lib/state.js";
import { localDate } from "../lib/time.js";
import { RULE } from "./lab-made.js";
import { learnLabels, reader } from "./lab-math.js";
import { average, brief, mark, paper, type ExamRow, type Metric } from "./lab-score.js";
import { Sets } from "./lab-sets.js";

/**
 * From examples to a model at work, and again: versions of one subject, their exam, the choice
 * between the new one and the one before, and the nights when the machine learns alone.
 */

export class LabError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const PAYLOAD = 4_000_000; // what the agent accepts, with some room

interface LineRow {
  id: string;
  name: string;
  dataset_id: string | null;
  base: string;
  steps: number;
  lr: number;
  rank: number;
  active_run: string | null;
  nightly: number;
  min_new: number;
  tried_on: string | null;
}
interface VersionRow {
  run_id: string;
  line_id: string;
  n: number;
  rows: number;
  changes: number;
  auto: number;
  model: string | null;
  metric: Metric;
  exam_json: string;
  /** 0 learning, 1 exam corrected, 2 better than the one before (to install), 3 nothing left to do. */
  settled: number;
}
interface RunRow {
  id: string;
  name: string;
  base: string;
  status: LabRun["status"];
  created_at: string;
}
export interface TrainOrder {
  datasetId: string;
  base: string;
  name: string;
  steps: number;
  lr: number;
  rank: number;
}

/** When the machine may learn alone, and in what state. While it saves energy, it is left in peace unless told otherwise. */
export const NIGHT: LabNight = { from: 1, to: 6, eco: false, cool: 65 };
export const nightOf = (db: Hub["db"]): LabNight => ({ ...NIGHT, ...getState<Partial<LabNight>>(db, "lab.night", {}) });
export const within = (n: Pick<LabNight, "from" | "to">, hour: number) => (n.from <= n.to ? hour >= n.from && hour < n.to : hour >= n.from || hour < n.to);
/** What keeps a training from starting by itself: a machine that does something else, or that is hot. */
export function blocked(s: LabHostState, n: LabNight = NIGHT): NonNullable<LabQueue["why"]> | null {
  if (!s.env.ready) return "tools";
  if (s.job) return "busy";
  if (!s.gpu || s.gpu.temp >= n.cool) return "hot";
  if (s.gpu.busy > 0.1 || s.gpu.by.some((p) => p.kind === "other" && p.used > 5e8) || s.load > 0.35) return "busy";
  return s.eco && !n.eco ? "eco" : null;
}
/** Is it the right moment to learn alone? The night, and a machine that does nothing else. */
export const quiet = (s: LabHostState, hour: number, n: LabNight = NIGHT) => (within(n, hour) ? blocked(s, n) : "day");

export class Loop {
  readonly sets: Sets;
  /** The exam going on (a big model answers for minutes), one at a time. */
  exam: { run: string; who: LabRival; stop: boolean } | null = null;
  examError: string | null = null;
  private moving = false;
  /** Failures in a row of the version being moved: Ollama restarts, the card is busy. */
  private tries = { run: "", n: 0 };
  constructor(private hub: Hub) {
    this.sets = new Sets(hub.db);
  }
  private get db() {
    return this.hub.db;
  }
  private lineRow(id: string) {
    return this.db.prepare("SELECT * FROM lab_lines WHERE id = ?").get(id) as LineRow | undefined;
  }
  private version(run: string) {
    return this.db.prepare("SELECT * FROM lab_versions WHERE run_id = ?").get(run) as VersionRow | undefined;
  }
  private run(id: string) {
    return this.db.prepare("SELECT * FROM lab_runs WHERE id = ?").get(id) as RunRow | undefined;
  }

  lines(): LabLine[] {
    return (this.db.prepare("SELECT * FROM lab_lines ORDER BY created_at DESC").all() as LineRow[]).map((l) => {
      const versions = this.db.prepare("SELECT v.*, r.name, r.status, r.created_at FROM lab_versions v JOIN lab_runs r ON r.id = v.run_id WHERE v.line_id = ? ORDER BY v.n DESC").all(l.id) as (VersionRow & RunRow)[];
      return {
        id: l.id,
        name: l.name,
        datasetId: l.dataset_id,
        base: l.base,
        steps: l.steps,
        lr: l.lr,
        rank: l.rank,
        nightly: !!l.nightly,
        minNew: l.min_new,
        fresh: l.dataset_id && versions[0] ? Math.max(0, this.sets.changes(l.dataset_id) - versions[0].changes) : 0,
        active: l.active_run,
        jobs: (this.db.prepare("SELECT job FROM lab_plugs WHERE line_id = ?").all(l.id) as { job: LabJobId }[]).map((p) => p.job),
        versions: versions.map((v): LabVersion => ({ runId: v.run_id, n: v.n, name: v.name, at: v.created_at, status: v.status, rows: v.rows, installed: v.model, auto: !!v.auto, scores: this.scores(v) })),
      };
    });
  }
  scores(v: Pick<VersionRow, "run_id" | "metric">): LabScore[] {
    return (this.db.prepare("SELECT who, model, score, total, done, ms FROM lab_scores WHERE run_id = ?").all(v.run_id) as Omit<LabScore, "metric">[]).map((s) => ({ ...s, metric: v.metric }));
  }
  /** The corrected paper of a version, row by row. */
  paper(run: string): { scores: LabScore[]; rows: LabExamRow[] } | null {
    const v = this.version(run);
    if (!v) return null;
    const rows = (JSON.parse(v.exam_json) as ExamRow[]).map((r) => ({
      prompt: r.prompt,
      expected: r.answer,
      said: Object.fromEntries(Object.entries(r.said).map(([k, text]) => [k, { text, score: mark(v.metric, text, r.answer) }])),
    }));
    return { scores: this.scores(v), rows };
  }

  /** The first version of a new subject, or the next one of `line`. */
  async train(order: TrainOrder, o: { line?: string; auto?: boolean; gentle?: boolean } = {}): Promise<{ id: string; line: string }> {
    const { db } = this;
    const d = this.sets.one(order.datasetId);
    if (!d) throw new LabError("Ces exemples n'existent plus.", 404);
    if (!o.line && db.prepare("SELECT 1 FROM lab_lines WHERE name = ?").get(order.name)) throw new LabError(`Il y a déjà un modèle « ${order.name} ».`, 409);
    const { train, test } = this.sets.usable(d.id);
    if (train.length < 4) throw new LabError("Il faut au moins quatre lignes valables pour l'entraînement.");
    const n = o.line ? (db.prepare("SELECT COALESCE(MAX(n), 0) + 1 n FROM lab_versions WHERE line_id = ?").get(o.line) as { n: number }).n : 1;
    const name = `${order.name}-v${n}`;
    const payload = { name, base: order.base, steps: order.steps, lr: order.lr, rank: order.rank, system: d.system, train, test, gentle: !!o.gentle };
    if (Buffer.byteLength(JSON.stringify(payload)) > PAYLOAD) throw new LabError("Le jeu de données est trop gros (4 Mo au plus).", 413);
    const id = randomUUID();
    await this.hub.agent!.post("/lab/train", { id, ...payload });
    const p = paper(train, test);
    const at = new Date().toISOString();
    const line = o.line ?? randomUUID();
    db.transaction(() => {
      if (!o.line) db.prepare("INSERT INTO lab_lines (id, name, dataset_id, base, steps, lr, rank, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(line, order.name, d.id, order.base, order.steps, order.lr, order.rank, at);
      db.prepare("INSERT INTO lab_runs (id, name, base, dataset_id, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, order.base, d.id, at);
      db.prepare("INSERT INTO lab_versions (run_id, line_id, n, rows, changes, auto, metric, exam_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, line, n, train.length + test.length, this.sets.changes(d.id), o.auto ? 1 : 0, p.metric, JSON.stringify(p.rows));
      for (const who of ["frequent", "nearest"] as const) this.grade(id, who, "");
    })();
    void this.simple(id, d.id, train, p.metric).catch(() => {});
    return { id, line };
  }
  /** Two more rivals that need no card: a small model that learns in a second, and a rule of a few lines. When one of them wins, the page says so. */
  private async simple(run: string, set: string, train: { prompt: string; answer: string }[], metric: Metric) {
    const job = (this.db.prepare("SELECT job FROM lab_sources WHERE dataset_id = ?").get(set) as { job: LabJobId } | undefined)?.job;
    const rule = job && RULE[job];
    if (rule) {
      this.write(run, (l) => l.forEach((r) => (r.said.rule = rule(r.prompt))));
      this.grade(run, "rule", "");
    }
    if (metric !== "exact" || new Set(train.map((r) => r.answer)).size < 2) return;
    const read = reader(await learnLabels(train.slice(-3000)));
    this.write(run, (l) => l.forEach((r) => (r.said.small = read(r.prompt)[0]!.label)));
    this.grade(run, "small", "");
  }
  /** The same settings on the examples of today; more examples, more steps. */
  async again(id: string, o: { gentle?: boolean } = {}) {
    const l = this.lineRow(id);
    if (!l) throw new LabError("Modèle introuvable.", 404);
    if (!l.dataset_id) throw new LabError("Ses exemples ont été supprimés.", 409);
    const first = this.db.prepare("SELECT rows FROM lab_versions WHERE line_id = ? ORDER BY n LIMIT 1").get(id) as { rows: number } | undefined;
    const rows = this.sets.rows(l.dataset_id).length;
    const steps = Math.max(10, Math.min(5000, Math.round((l.steps * rows) / Math.max(1, first?.rows ?? rows))));
    return this.train({ datasetId: l.dataset_id, base: l.base, name: l.name, steps, lr: l.lr, rank: l.rank }, { line: id, auto: true, gentle: o.gentle });
  }

  /** Marks what one rival said on the paper of a run. */
  private grade(run: string, who: LabRival, model: string, ms: number | null = null) {
    const v = this.version(run);
    if (!v) return 0;
    const rows = JSON.parse(v.exam_json) as ExamRow[];
    const marks = rows.filter((r) => r.said[who] !== undefined).map((r) => mark(v.metric, r.said[who]!, r.answer));
    const score = average(marks);
    this.db
      .prepare("INSERT INTO lab_scores (run_id, who, model, score, total, done, ms) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(run_id, who) DO UPDATE SET model = excluded.model, score = excluded.score, total = excluded.total, done = excluded.done, ms = excluded.ms")
      .run(run, who, model, score, rows.length, marks.length, ms);
    return score;
  }
  private write(run: string, change: (rows: ExamRow[]) => void) {
    const v = this.version(run);
    if (!v) return;
    const rows = JSON.parse(v.exam_json) as ExamRow[];
    change(rows);
    this.db.prepare("UPDATE lab_versions SET exam_json = ? WHERE run_id = ?").run(JSON.stringify(rows), run);
  }

  /** The paper of a run, when an exam can start now. */
  ready(run: string) {
    const v = this.version(run);
    if (!v) throw new LabError("Entraînement introuvable.", 404);
    if (this.exam) throw new LabError("Un examen est déjà en cours.", 409);
    if (this.db.prepare("SELECT 1 FROM lab_runs WHERE status = 'running'").get()) throw new LabError("La carte graphique est prise par un entraînement.", 409);
    const rows = JSON.parse(v.exam_json) as ExamRow[];
    if (!rows.length) throw new LabError("Ce jeu n'a pas de lignes de test.", 409);
    return { v, rows };
  }
  /** Has a model of Ollama answer the paper of a run, question after question. */
  async examine(run: string, who: "big" | "previous", model: string): Promise<void> {
    const { v, rows } = this.ready(run);
    const line = this.lineRow(v.line_id);
    const set = line?.dataset_id ? this.sets.one(line.dataset_id) : undefined;
    const system = who === "big" ? brief(set?.system ?? "", v.metric, set ? this.sets.usable(set.id).train : []) : (set?.system ?? "");
    const mine = (this.exam = { run, who, stop: false });
    this.examError = null;
    this.write(run, (l) => l.forEach((r) => delete r.said[who]));
    this.grade(run, who, model);
    let spent = 0;
    try {
      for (let i = 0; i < rows.length && !mine.stop; i++) {
        const r = await this.hub.agent!.post<{ answer: string; ms: number }>("/lab/chat", { model, system, prompt: rows[i]!.prompt, temperature: 0, maxTokens: v.metric === "exact" ? 24 : 120, timeout: 180_000 });
        if (i) spent += r.ms; // the first one also loads the model
        this.write(run, (l) => l[i] && (l[i]!.said[who] = r.answer));
        this.grade(run, who, model, i ? spent / i : r.ms);
      }
    } catch (e) {
      this.examError = e instanceof Error ? e.message : "?";
      throw e;
    } finally {
      this.exam = null;
    }
  }

  async state(): Promise<LabHostState> {
    const s = await this.hub.agent!.get<LabHostState>("/lab/state");
    this.sync(s.runs);
    void this.move(s).catch(() => {});
    return s;
  }
  /** Compares what the agent says with what was known, and tells the rest of the hub what ended. */
  private sync(runs: LabRun[]) {
    const { db } = this;
    for (const r of runs) {
      const v = this.version(r.id);
      if (!v || r.installing || v.model === r.installed) continue;
      db.prepare("UPDATE lab_versions SET model = ? WHERE run_id = ?").run(r.installed, r.id);
      const l = this.lineRow(v.line_id)!;
      if (r.installed && !l.active_run) db.prepare("UPDATE lab_lines SET active_run = ? WHERE id = ?").run(r.id, l.id);
      if (!r.installed && l.active_run === r.id) db.prepare("UPDATE lab_lines SET active_run = NULL WHERE id = ?").run(l.id);
    }
    // Someone went on with a training that had been cut.
    for (const r of runs) if (r.status === "running") db.prepare("UPDATE lab_runs SET status = 'running' WHERE id = ? AND status IN ('stopped', 'failed')").run(r.id);
    for (const known of db.prepare("SELECT * FROM lab_runs WHERE status = 'running'").all() as RunRow[]) {
      const r = runs.find((x) => x.id === known.id);
      if (r?.status === "running") {
        db.prepare("UPDATE lab_runs SET progress = ? WHERE id = ?").run(r.steps ? Math.min(1, r.step / r.steps) : 0, r.id);
        continue;
      }
      db.prepare("UPDATE lab_runs SET status = ?, progress = 1 WHERE id = ?").run(r?.status ?? "failed", known.id);
      if (r?.status === "done") this.correct(r);
      const last = r?.evalLoss.at(-1)?.loss ?? r?.loss.at(-1)?.loss;
      const score = db.prepare("SELECT score FROM lab_scores WHERE run_id = ? AND who = 'lora'").get(known.id) as { score: number } | undefined;
      const { bus } = this.hub;
      if (r?.status === "done")
        bus.publish({ type: "lab.training_done", title: `L'entraînement « ${known.name} » est terminé${score ? ` : ${Math.round(score.score * 100)} % à l'examen` : ""}.`, level: "success", source: "lab", data: { id: known.id, name: known.name, base: known.base, loss: last ?? null, score: score?.score ?? null } });
      else if (r?.status !== "stopped")
        bus.publish({ type: "lab.training_failed", title: `L'entraînement « ${known.name} » a échoué.`, level: "error", source: "lab", data: { id: known.id, name: known.name, base: known.base, error: r?.error ?? "introuvable" } });
    }
  }
  /** The answers before and after the training, marked. */
  private correct(r: LabRun) {
    this.write(r.id, (rows) =>
      rows.forEach((x, i) => {
        const a = r.answers[i];
        if (!a || a.prompt !== x.prompt) return;
        x.said.base = a.before;
        if (a.after !== null) x.said.lora = a.after;
      }),
    );
    this.grade(r.id, "base", r.base);
    this.grade(r.id, "lora", r.name);
    this.db.prepare("UPDATE lab_versions SET settled = 1 WHERE run_id = ?").run(r.id);
  }

  /** A retraining goes on by itself: exam of the version before, installation if the new one is as good, then it takes over. */
  async move(s: LabHostState): Promise<void> {
    if (this.moving || this.exam || s.job) return;
    const { db } = this;
    const v = db.prepare("SELECT v.* FROM lab_versions v JOIN lab_runs r ON r.id = v.run_id WHERE v.auto = 1 AND v.settled IN (1, 2) AND r.status = 'done' ORDER BY r.created_at LIMIT 1").get() as VersionRow | undefined;
    if (!v) return;
    this.moving = true;
    const settle = (n: number) => db.prepare("UPDATE lab_versions SET settled = ? WHERE run_id = ?").run(n, v.run_id);
    try {
      const l = this.lineRow(v.line_id)!;
      const old = l.active_run && l.active_run !== v.run_id ? this.version(l.active_run) : undefined;
      const name = this.run(v.run_id)!.name;
      const lora = this.scores(v).find((x) => x.who === "lora")?.score ?? 0;
      if (v.settled === 1) {
        if (old?.model) {
          await this.examine(v.run_id, "previous", old.model);
          const before = this.scores(v).find((x) => x.who === "previous")?.score ?? 0;
          if (lora < before) {
            settle(3);
            this.hub.bus.publish({ type: "lab.version_refused", title: `« ${name} » fait moins bien que la version d'avant : l'ancienne reste.`, source: "lab", data: { id: v.run_id, before, after: lora } });
            return;
          }
        }
        settle(2);
        return;
      }
      const run = s.runs.find((r) => r.id === v.run_id);
      if (!run) return void settle(3);
      if (run.installError) return void settle(3);
      if (!run.installed) return void (await this.hub.agent!.post(`/lab/runs/${v.run_id}/install`, {}));
      this.use(v.run_id);
      settle(3);
      this.hub.bus.publish({ type: "lab.version_active", title: `« ${name} » est au travail : ${Math.round(lora * 100)} % à l'examen.`, level: "success", source: "lab", data: { id: v.run_id, score: lora } });
      // The one before stays ready for a way back; the older ones leave Ollama, their training is kept.
      for (const o of db.prepare("SELECT run_id FROM lab_versions WHERE line_id = ? AND model IS NOT NULL AND run_id NOT IN (?, ?)").all(l.id, v.run_id, old?.run_id ?? "") as { run_id: string }[]) await this.hub.agent!.post(`/lab/runs/${o.run_id}/uninstall`, {});
    } catch (e) {
      this.tries = { run: v.run_id, n: this.tries.run === v.run_id ? this.tries.n + 1 : 1 };
      if (this.tries.n >= 5) {
        settle(3);
        this.hub.bus.publish({ type: "lab.version_stuck", title: `Une nouvelle version n'a pas pu être mise au travail : ${(e as Error).message}`, level: "warn", source: "lab", data: { id: v.run_id } });
      }
      throw e;
    } finally {
      this.moving = false;
    }
  }
  /** Which version answers; the way back is the same button. */
  use(run: string) {
    const v = this.version(run);
    if (!v) throw new LabError("Version introuvable.", 404);
    this.db.prepare("UPDATE lab_lines SET active_run = ? WHERE id = ?").run(run, v.line_id);
  }

  /** Every few minutes: is there something new to learn, and nobody to disturb? */
  async night(s: LabHostState, at = new Date()): Promise<string | null> {
    if (this.exam || quiet(s, at.getHours(), nightOf(this.db))) return null;
    const today = localDate(at);
    for (const l of this.lines()) {
      if (!l.nightly || l.fresh < l.minNew || !l.versions.length || !l.datasetId) continue;
      if (this.lineRow(l.id)!.tried_on === today) continue;
      this.db.prepare("UPDATE lab_lines SET tried_on = ? WHERE id = ?").run(today, l.id);
      const r = await this.again(l.id, { gentle: true });
      this.hub.audit(undefined, "lab.train", `${l.name}, la nuit (${l.fresh} nouveaux exemples)`);
      return r.id;
    }
    return null;
  }

  /* ── The queue ── */

  queue(s: LabHostState | null, at = new Date()): LabQueue {
    const night = nightOf(this.db);
    const waiting = (this.db.prepare("SELECT id, order_json, line_id, night, at, error FROM lab_queue ORDER BY rowid").all() as { id: string; order_json: string; line_id: string | null; night: number; at: string; error: string | null }[]).map((q) => {
      const o = JSON.parse(q.order_json) as TrainOrder;
      return { id: q.id, name: o.name, rows: this.sets.one(o.datasetId) ? this.sets.rows(o.datasetId).length : 0, steps: o.steps, base: o.base, when: q.night ? ("night" as const) : ("next" as const), at: q.at, error: q.error };
    });
    const why = !s ? "busy" : (blocked(s, waiting.some((w) => w.when === "next") ? { ...night, eco: true } : night) ?? (waiting.length && waiting.every((w) => w.when === "night") && !within(night, at.getHours()) ? "day" : null));
    return { waiting, night, why };
  }
  wait(order: TrainOrder, o: { line?: string; night: boolean }): string {
    if (!this.sets.one(order.datasetId)) throw new LabError("Ces exemples n'existent plus.", 404);
    if ((this.db.prepare("SELECT COUNT(*) n FROM lab_queue").get() as { n: number }).n >= 20) throw new LabError("La file est pleine.", 409);
    if (!o.line && this.db.prepare("SELECT 1 FROM lab_lines WHERE name = ?").get(order.name)) throw new LabError(`Il y a déjà un modèle « ${order.name} ».`, 409);
    const id = randomUUID();
    this.db.prepare("INSERT INTO lab_queue (id, order_json, line_id, night, at) VALUES (?, ?, ?, ?, ?)").run(id, JSON.stringify(order), o.line ?? null, o.night ? 1 : 0, new Date().toISOString());
    return id;
  }
  /** The next version of a subject, for the queue. */
  orderOf(line: string): TrainOrder {
    const l = this.lineRow(line);
    if (!l?.dataset_id) throw new LabError("Ses exemples ont été supprimés.", 409);
    return { datasetId: l.dataset_id, base: l.base, name: l.name, steps: l.steps, lr: l.lr, rank: l.rank };
  }
  leave(id: string) {
    return this.db.prepare("DELETE FROM lab_queue WHERE id = ?").run(id).changes > 0;
  }
  setNight(n: Partial<LabNight>) {
    setState(this.db, "lab.night", { ...nightOf(this.db), ...n });
  }
  /** Starts the first one that may: those asked for "as soon as possible" only wait for the card; those of the night for the night. */
  async advance(s: LabHostState, at = new Date()): Promise<string | null> {
    if (this.exam) return null;
    const night = nightOf(this.db);
    const rows = this.db.prepare("SELECT id, order_json, line_id, night FROM lab_queue WHERE error IS NULL ORDER BY night, rowid").all() as { id: string; order_json: string; line_id: string | null; night: number }[];
    for (const q of rows) {
      if (q.night ? quiet(s, at.getHours(), night) : blocked(s, { ...night, eco: true })) continue;
      try {
        const r = q.line_id ? await this.again(q.line_id, { gentle: !!q.night }) : await this.train(JSON.parse(q.order_json) as TrainOrder, { gentle: !!q.night });
        this.leave(q.id);
        this.hub.audit(undefined, "lab.train", `file d'attente (${r.id})`);
        return r.id;
      } catch (e) {
        // Said beside it, and the next one has its chance.
        this.db.prepare("UPDATE lab_queue SET error = ? WHERE id = ?").run((e as Error).message.slice(0, 300), q.id);
        this.hub.bus.publish({ type: "lab.queue_failed", title: `Un entraînement en attente n'a pas pu commencer : ${(e as Error).message}`, level: "warn", source: "lab", data: { id: q.id } });
      }
    }
    return null;
  }

  /** After a training is deleted: a subject without any version has nothing left to show. */
  tidy() {
    this.db.prepare("UPDATE lab_lines SET active_run = NULL WHERE active_run IS NOT NULL AND active_run NOT IN (SELECT run_id FROM lab_versions)").run();
    this.db.prepare("DELETE FROM lab_lines WHERE id NOT IN (SELECT line_id FROM lab_versions)").run();
  }
}
