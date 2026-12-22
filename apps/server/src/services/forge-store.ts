import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { ForgeLink, ForgePreviewConfig, ForgePriority, ForgeStatus, ForgeTask } from "@nocturne/shared";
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
}
interface TaskRow {
  id: string;
  project: string;
  title: string;
  priority: ForgePriority;
  done: number;
  created_at: string;
  done_at: string | null;
}
const task = (r: TaskRow): ForgeTask => ({ id: r.id, title: r.title, priority: r.priority, done: Boolean(r.done), createdAt: r.created_at, doneAt: r.done_at });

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
    const rows = this.db.prepare("SELECT * FROM forge_projects ORDER BY name").all() as (Omit<ProjectRow, "hidden" | "links" | "preview" | "summaryAt"> & {
      hidden: number;
      links_json: string;
      preview_json: string | null;
      summary_at: string | null;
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
    for (const r of this.db.prepare("SELECT * FROM forge_tasks WHERE done = 0 ORDER BY position").all() as TaskRow[])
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
  editTask(id: string, o: { title?: string; priority?: ForgePriority }): ForgeTask | null {
    const r = this.row(id);
    if (!r) return null;
    this.db.prepare("UPDATE forge_tasks SET title = ?, priority = ? WHERE id = ?").run(o.title?.trim() ?? r.title, o.priority ?? r.priority, id);
    return task(this.row(id)!);
  }
  /** Ticking pays once; unticking takes it back. */
  toggleTask(id: string) {
    const r = this.row(id);
    if (!r) return null;
    const ref = `forge-task:${id}`;
    return this.db.transaction(() => {
      this.db.prepare("UPDATE forge_tasks SET done = ?, done_at = ? WHERE id = ?").run(r.done ? 0 : 1, r.done ? null : new Date().toISOString(), id);
      const rpg = r.done ? revokeXp(this.db, ref) : awardXp(this.db, { stat: "forge", deltaXp: TASK_XP, source: "project", label: r.title, ref });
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
}
