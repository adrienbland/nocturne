import type { ContainerUsage } from "@nocturne/shared";
import type Database from "better-sqlite3";

/** What each container used, one line a minute, kept a week. Reads the kernel's counters through the agent. */

export interface Counters {
  at: number;
  containers: Record<string, { id: string; cpuUsec: number; mem: number }>;
}
export const KEEP_MINUTES = 7 * 24 * 60;

export class DockerUsage {
  private last: Counters | null = null;
  private ids = new Map<string, number>();
  private pruned = 0;
  constructor(private db: Database.Database) {}

  /** The processor time is a counter: a share is the difference between two looks at the same container. */
  record(now: Counters): number {
    const minute = Math.floor(now.at / 60_000);
    const before = this.last;
    this.last = now;
    const put = this.db.prepare("INSERT OR REPLACE INTO docker_samples (name_id, at, cpu, mem) VALUES (?, ?, ?, ?)");
    let n = 0;
    this.db.transaction(() => {
      for (const [name, c] of Object.entries(now.containers)) {
        const old = before?.containers[name];
        const span = before ? (now.at - before.at) * 1000 : 0;
        const cpu = old && old.id === c.id && c.cpuUsec >= old.cpuUsec && span > 0 && span < 600e6 ? Math.round(((c.cpuUsec - old.cpuUsec) / span) * 1000) : null;
        put.run(this.nameId(name), minute, cpu, Math.round(c.mem / 1024));
        n++;
      }
      if (minute - this.pruned >= 60) {
        this.pruned = minute;
        this.db.prepare("DELETE FROM docker_samples WHERE at < ?").run(minute - KEEP_MINUTES);
        this.db.prepare("DELETE FROM docker_names WHERE id NOT IN (SELECT DISTINCT name_id FROM docker_samples)").run();
        this.ids.clear();
      }
    })();
    return n;
  }

  private nameId(name: string): number {
    const had = this.ids.get(name);
    if (had) return had;
    this.db.prepare("INSERT OR IGNORE INTO docker_names (name) VALUES (?)").run(name);
    const id = this.db.prepare("SELECT id FROM docker_names WHERE name = ?").pluck().get(name) as number;
    this.ids.set(name, id);
    return id;
  }

  /** At most 240 points: averages over equal steps, empty ones left out. */
  read(name: string, hours: number, now = Date.now()): ContainerUsage {
    const to = Math.floor(now / 60_000);
    const step = Math.max(1, Math.ceil((hours * 60) / 240));
    const from = Math.ceil((to - hours * 60) / step) * step;
    const rows = this.db
      .prepare(
        `SELECT (at / @step) * @step AS at, AVG(cpu) AS cpu, AVG(mem) AS mem FROM docker_samples
         WHERE name_id = (SELECT id FROM docker_names WHERE name = @name) AND at >= @from GROUP BY 1 ORDER BY 1`,
      )
      .all({ step, name, from }) as { at: number; cpu: number | null; mem: number }[];
    return { step: step * 60, from: from * 60_000, to: to * 60_000, points: rows.map((r) => ({ at: r.at * 60_000, cpu: r.cpu === null ? null : r.cpu / 1000, mem: r.mem * 1024 })) };
  }
}
