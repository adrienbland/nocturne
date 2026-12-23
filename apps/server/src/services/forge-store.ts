import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { ForgeCodeRun, ForgeCommand, ForgeLink, ForgeMilestone, ForgeOutdated, ForgePreviewConfig, ForgePriority, ForgeStatus, ForgeTask, ForgeTaskState } from "@nocturne/shared";
import { awardXp, revokeXp } from "./rpg.service.js";

/** Projects and tasks as Nocturne keeps them; what Git says comes from the agent. */

export const TASK_XP = 20;

export interface ProjectRow {
  name: string;
  title: string;
  goal: string;
  status: ForgeStatus;
  hidden: boolean;
  links: ForgeLink[];
  preview: ForgePreviewConfig | null;
  summary: string | null;
  summaryAt: string | null;
  commands: ForgeCommand[];
  outdated: ForgeOutdated | null;
}
interface TaskRow {
  id: string;
  project: string;
  title: string;
  priority: ForgePriority;
  done: number;
  doing: number;
  due: string | null;
  notes: string;
  milestone: string | null;
  created_at: string;
  done_at: string | null;
}
const task = (r: TaskRow): ForgeTask => ({
  id: r.id,
  title: r.title,
  priority: r.priority,
  state: r.done ? "done" : r.doing ? "doing" : "todo",
  done: Boolean(r.done),
  due: r.due,
  notes: r.notes,
  milestone: r.milestone,
  createdAt: r.created_at,
  doneAt: r.done_at,
});
export interface TaskEdit {
  title?: string;
  priority?: ForgePriority;
  due?: string | null;
  notes?: string;
  milestone?: string | null;
}
const CODE_RUNS_KEPT = 30;

export class ForgeStore {
  constructor(private db: Database.Database) {}

  state<T>(key: string): T | null {
    const r = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(`forge.${key}`) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as T) : null;
  }
  setState(key: string, value: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(`forge.${key}`, JSON.stringify(value));
  }

  /** Every repository the agent shows has its line here. */
  ensure(names: string[]) {
    const ins = this.db.prepare("INSERT OR IGNORE INTO forge_projects (name, title) VALUES (?, ?)");
    this.db.transaction(() => names.forEach((n) => ins.run(n, n)))();
  }
  projects(): ProjectRow[] {
    const rows = this.db.prepare("SELECT * FROM forge_projects ORDER BY name").all() as (Omit<ProjectRow, "hidden" | "links" | "preview" | "summaryAt" | "commands" | "outdated"> & {
      hidden: number;
      links_json: string;
      preview_json: string | null;
      summary_at: string | null;
      commands_json: string;
      outdated_json: string | null;
    })[];
    return rows.map((r) => ({
      name: r.name,
      title: r.title,
      goal: r.goal,
      status: r.status,
      hidden: Boolean(r.hidden),
      links: JSON.parse(r.links_json) as ForgeLink[],
      preview: r.preview_json ? (JSON.parse(r.preview_json) as ForgePreviewConfig) : null,
      summary: r.summary,
      summaryAt: r.summary_at,
      commands: JSON.parse(r.commands_json) as ForgeCommand[],
      outdated: r.outdated_json ? (JSON.parse(r.outdated_json) as ForgeOutdated) : null,
    }));
  }
  project(name: string) {
    return this.projects().find((p) => p.name === name) ?? null;
  }
  titles(): Map<string, string> {
    return new Map(this.projects().map((p) => [p.name, p.title]));
  }
  update(name: string, o: { title?: string; goal?: string; status?: ForgeStatus; hidden?: boolean; links?: ForgeLink[] }) {
    const p = this.project(name)!;
    const n = { ...p, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) };
    this.db
      .prepare("UPDATE forge_projects SET title = ?, goal = ?, status = ?, hidden = ?, links_json = ? WHERE name = ?")
      .run(n.title.trim() || name, n.goal.trim(), n.status, n.hidden ? 1 : 0, JSON.stringify(n.links), name);
  }
  setPreview(name: string, c: ForgePreviewConfig | null) {
    this.db.prepare("UPDATE forge_projects SET preview_json = ? WHERE name = ?").run(c && JSON.stringify(c), name);
  }
  setCommands(name: string, c: ForgeCommand[]) {
    this.db.prepare("UPDATE forge_projects SET commands_json = ? WHERE name = ?").run(JSON.stringify(c), name);
  }
  setOutdated(name: string, o: ForgeOutdated) {
    this.db.prepare("UPDATE forge_projects SET outdated_json = ? WHERE name = ?").run(JSON.stringify(o), name);
  }
  setSummary(name: string, text: string) {
    const at = new Date().toISOString();
    this.db.prepare("UPDATE forge_projects SET summary = ?, summary_at = ? WHERE name = ?").run(text, at, name);
    return { text, at };
  }

  /** Open ones in the user's order, then the ticked ones, newest first. */
  tasks(project: string): ForgeTask[] {
    return (
      this.db.prepare("SELECT * FROM forge_tasks WHERE project = ? ORDER BY done, CASE done WHEN 0 THEN position END, done_at DESC").all(project) as TaskRow[]
    ).map(task);
  }
  openTasks(): Map<string, ForgeTask[]> {
    const out = new Map<string, ForgeTask[]>();
    for (const r of this.db.prepare("SELECT * FROM forge_tasks WHERE done = 0 ORDER BY doing DESC, position").all() as TaskRow[])
      out.set(r.project, [...(out.get(r.project) ?? []), task(r)]);
    return out;
  }
  private row(id: string) {
    return this.db.prepare("SELECT * FROM forge_tasks WHERE id = ?").get(id) as TaskRow | undefined;
  }
  addTask(project: string, title: string, priority: ForgePriority): ForgeTask {
    const id = randomUUID();
    const { p } = this.db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM forge_tasks WHERE project = ?").get(project) as { p: number };
    this.db
      .prepare("INSERT INTO forge_tasks (id, project, title, priority, position, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, project, title.trim(), priority, p, new Date().toISOString());
    return task(this.row(id)!);
  }
  projectOf(id: string) {
    return this.row(id)?.project;
  }
  /** null: no such task. "milestone": not one of this project. */
  editTask(id: string, o: TaskEdit): ForgeTask | "milestone" | null {
    const r = this.row(id);
    if (!r) return null;
    if (o.milestone && this.milestoneProject(o.milestone) !== r.project) return "milestone";
    this.db
      .prepare("UPDATE forge_tasks SET title = ?, priority = ?, due = ?, notes = ?, milestone = ?, touched_at = ? WHERE id = ?")
      .run(o.title?.trim() ?? r.title, o.priority ?? r.priority, o.due === undefined ? r.due : o.due, o.notes ?? r.notes, o.milestone === undefined ? r.milestone : o.milestone, new Date().toISOString(), id);
    return task(this.row(id)!);
  }
  toggleTask(id: string) {
    const r = this.row(id);
    return r ? this.moveTask(id, r.done ? "todo" : "done") : null;
  }
  /** Finishing pays once; reopening takes it back. */
  moveTask(id: string, state: ForgeTaskState) {
    const r = this.row(id);
    if (!r) return null;
    const ref = `forge-task:${id}`;
    const now = new Date().toISOString();
    const done = state === "done";
    return this.db.transaction(() => {
      this.db.prepare("UPDATE forge_tasks SET done = ?, doing = ?, done_at = ?, touched_at = ? WHERE id = ?").run(done ? 1 : 0, state === "doing" ? 1 : 0, done ? (r.done_at ?? now) : null, now, id);
      const rpg = done === Boolean(r.done) ? null : done ? awardXp(this.db, { stat: "forge", deltaXp: TASK_XP, source: "project", label: r.title, ref }) : revokeXp(this.db, ref);
      return { task: task(this.row(id)!), rpg };
    })();
  }
  /** The given ids first, in that order; anything missing keeps its place after them. */
  orderTasks(project: string, ids: string[]) {
    const open = this.tasks(project).filter((t) => !t.done);
    const asked = [...new Set(ids)].filter((id) => open.some((t) => t.id === id));
    const all = [...asked, ...open.map((t) => t.id).filter((id) => !asked.includes(id))];
    const up = this.db.prepare("UPDATE forge_tasks SET position = ? WHERE id = ?");
    this.db.transaction(() => all.forEach((id, i) => up.run(i + 1, id)))();
  }
  deleteTask(id: string) {
    return this.db.prepare("DELETE FROM forge_tasks WHERE id = ?").run(id).changes > 0;
  }

  /* ── Milestones ── */

  milestones(project: string): ForgeMilestone[] {
    return this.db
      .prepare(
        `SELECT m.id, m.title, m.due, m.done_at AS doneAt, COUNT(t.id) AS tasks, COALESCE(SUM(t.done), 0) AS tasksDone
         FROM forge_milestones m LEFT JOIN forge_tasks t ON t.milestone = m.id WHERE m.project = ?
         GROUP BY m.id ORDER BY m.done_at IS NOT NULL, m.due IS NULL, m.due, m.created_at`,
      )
      .all(project) as ForgeMilestone[];
  }
  private milestoneProject(id: string) {
    return (this.db.prepare("SELECT project FROM forge_milestones WHERE id = ?").get(id) as { project: string } | undefined)?.project;
  }
  addMilestone(project: string, title: string, due: string | null) {
    const id = randomUUID();
    this.db.prepare("INSERT INTO forge_milestones (id, project, title, due, created_at) VALUES (?, ?, ?, ?, ?)").run(id, project, title.trim(), due, new Date().toISOString());
    return this.milestones(project).find((m) => m.id === id)!;
  }
  editMilestone(id: string, o: { title?: string; due?: string | null; done?: boolean }) {
    const project = this.milestoneProject(id);
    if (!project) return null;
    const m = this.milestones(project).find((x) => x.id === id)!;
    const doneAt = o.done === undefined ? m.doneAt : o.done ? (m.doneAt ?? new Date().toISOString()) : null;
    this.db.prepare("UPDATE forge_milestones SET title = ?, due = ?, done_at = ? WHERE id = ?").run(o.title?.trim() ?? m.title, o.due === undefined ? m.due : o.due, doneAt, id);
    return this.milestones(project).find((x) => x.id === id)!;
  }
  /** Its tasks stay, without a milestone. */
  deleteMilestone(id: string) {
    return this.db.prepare("DELETE FROM forge_milestones WHERE id = ?").run(id).changes > 0;
  }

  /* ── Notes of the vault, by hand ── */

  notes(project: string) {
    return this.db.prepare("SELECT path, title FROM forge_notes WHERE project = ? ORDER BY added_at DESC").all(project) as { path: string; title: string }[];
  }
  addNote(project: string, path: string, title: string) {
    this.db.prepare("INSERT OR IGNORE INTO forge_notes (project, path, title, added_at) VALUES (?, ?, ?, ?)").run(project, path, title, new Date().toISOString());
  }
  removeNote(project: string, path: string) {
    return this.db.prepare("DELETE FROM forge_notes WHERE project = ? AND path = ?").run(project, path).changes > 0;
  }

  /* ── Time and finished tasks ── */

  /** Ties a focus session to a project; false when there is no such session. */
  tieFocus(session: string, project: string) {
    if (!this.db.prepare("SELECT 1 FROM focus_sessions WHERE id = ? AND status != 'cancelled'").get(session)) return false;
    this.db.prepare("INSERT OR REPLACE INTO forge_focus (session, project) VALUES (?, ?)").run(session, project);
    return true;
  }
  /** Minutes of finished sessions by project, on local days `from` to `to`. */
  focus(from: string, to: string): Map<string, number> {
    const rows = this.db
      .prepare("SELECT f.project, SUM(s.minutes) AS n FROM forge_focus f JOIN focus_sessions s ON s.id = f.session WHERE s.status = 'completed' AND s.local_date BETWEEN ? AND ? GROUP BY f.project")
      .all(from, to) as { project: string; n: number }[];
    return new Map(rows.map((r) => [r.project, r.n]));
  }
  /** Titles of the tasks finished between two instants, by project. */
  finished(from: Date, to: Date): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const r of this.db.prepare("SELECT project, title FROM forge_tasks WHERE done = 1 AND done_at >= ? AND done_at < ? ORDER BY done_at").all(from.toISOString(), to.toISOString()) as { project: string; title: string }[])
      out.set(r.project, [...(out.get(r.project) ?? []), r.title]);
    return out;
  }

  /* ── The playground's runs ── */

  codeRuns(code: string): ForgeCodeRun[] {
    return this.db
      .prepare("SELECT id, at, lang, entry, stdin, exit_code AS exitCode, ms, output FROM forge_code_runs WHERE code = ? ORDER BY at DESC, rowid DESC")
      .all(code) as ForgeCodeRun[];
  }
  codeRunFiles(id: string): Record<string, string> | null {
    const r = this.db.prepare("SELECT files_json FROM forge_code_runs WHERE id = ?").get(id) as { files_json: string } | undefined;
    return r ? (JSON.parse(r.files_json) as Record<string, string>) : null;
  }
  addCodeRun(code: string, r: Omit<ForgeCodeRun, "id" | "at"> & { files: Record<string, string> }) {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO forge_code_runs (id, code, at, lang, entry, stdin, exit_code, ms, output, files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, code, new Date().toISOString(), r.lang, r.entry, r.stdin, r.exitCode, r.ms, r.output, JSON.stringify(r.files));
    this.db
      .prepare("DELETE FROM forge_code_runs WHERE code = ? AND id NOT IN (SELECT id FROM forge_code_runs WHERE code = ? ORDER BY at DESC, rowid DESC LIMIT ?)")
      .run(code, code, CODE_RUNS_KEPT);
    return id;
  }
  clearCodeRuns(code: string) {
    this.db.prepare("DELETE FROM forge_code_runs WHERE code = ?").run(code);
  }
}
