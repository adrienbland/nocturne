import type Database from "better-sqlite3";
import type { BackupSettings, Job } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import { localDate } from "../lib/time.js";
import type { Agent } from "./agent.js";
import type { EventBus } from "./events.js";

/** What is copied every night to the S3 storage, and whether it worked. The copying is the agent's. */

export const BACKUP_DEFAULT: BackupSettings = { on: false, at: "04:15", items: [], keep: { daily: 7, weekly: 4, monthly: 6 } };
interface State {
  /** The last night it was started. */
  day: string | null;
  job: string | null;
  last: { at: string; ok: boolean; log: string } | null;
}
const EMPTY: State = { day: null, job: null, last: null };

export class Backups {
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private agent: Agent | null,
  ) {}
  settings = (): BackupSettings => ({ ...BACKUP_DEFAULT, ...getState<Partial<BackupSettings>>(this.db, "backup.settings", {}) });
  state = (): State => ({ ...EMPTY, ...getState<Partial<State>>(this.db, "backup.state", {}) });
  save(s: BackupSettings) {
    setState(this.db, "backup.settings", s);
  }
  private set(p: Partial<State>) {
    setState(this.db, "backup.state", { ...this.state(), ...p });
  }

  async run(): Promise<Job> {
    if (!this.agent) throw new Error("L'agent du serveur ne répond pas.");
    const s = this.settings();
    if (!s.items.length) throw new Error("Rien à sauvegarder : choisis d'abord quoi garder.");
    // Tells how the last one ended if it just did; two at once would fight for the same store.
    if (this.state().job) await this.tick();
    if (this.state().job) throw Object.assign(new Error("Une sauvegarde est déjà en cours."), { status: 409 });
    const j = await this.agent.post<Job>("/backup/run", { items: s.items, keep: s.keep });
    this.set({ job: j.id });
    return j;
  }

  /** Every minute: starts the night's backup, and tells how the running one ended. */
  async tick(now = new Date()) {
    if (!this.agent) return;
    const st = this.state();
    if (st.job) {
      const j = await this.agent.get<Job>("/docker/job", { id: st.job }).catch((e: { status?: number }) => (e.status === 404 ? null : undefined));
      if (j === undefined) return;
      if (j === null || j.endedAt) {
        // The agent forgets its jobs when it restarts: nobody knows how that one ended.
        const ok = j?.state === "done";
        this.set({ job: null, last: { at: j?.endedAt ?? now.toISOString(), ok, log: j ? j.log.slice(-4000) : "L'agent a redémarré pendant la sauvegarde." } });
        this.bus.publish({ type: ok ? "backup.done" : "backup.failed", level: ok ? "success" : "error", title: ok ? "La sauvegarde est faite." : "La sauvegarde a échoué, au moins en partie." });
      }
      return;
    }
    const s = this.settings();
    const today = localDate(now);
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    // Later the same day too: a machine that slept through the hour still gets its copy.
    if (!s.on || !s.items.length || st.day === today || hhmm < s.at) return;
    this.set({ day: today });
    try {
      await this.run();
    } catch (e) {
      this.set({ last: { at: now.toISOString(), ok: false, log: (e as Error).message } });
      this.bus.publish({ type: "backup.failed", level: "error", title: `La sauvegarde n'a pas pu commencer : ${(e as Error).message}` });
    }
  }
}
