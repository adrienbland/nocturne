import type Database from "better-sqlite3";
import type { PortalUptime } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";
import type { EventBus } from "./events.js";

/** Is each app of the page answering? Checked every few minutes, kept thirty days. */

export interface Watched {
  id: string;
  name: string;
  url: string;
  healthUrl?: string;
}
export async function ping(p: Watched, f: typeof fetch = fetch): Promise<{ online: boolean | null; ms: number | null }> {
  const url = p.healthUrl || (/^https?:/.test(p.url) ? p.url : null);
  if (!url) return { online: null, ms: null };
  const t = Date.now();
  try {
    const r = await f(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(6000) });
    await r.body?.cancel();
    return { online: r.status < 500, ms: Date.now() - t };
  } catch {
    return { online: false, ms: null };
  }
}

export class Uptime {
  /** Failures in a row; the news goes out at the second one, a single hiccup is not an outage. */
  private misses = new Map<string, number>();
  private since = new Map<string, number>();
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private list: () => Watched[],
    private look: (p: Watched) => ReturnType<typeof ping> = ping,
  ) {}

  async tick(now = new Date()) {
    const at = Math.floor(now.getTime() / 60_000);
    const add = this.db.prepare("INSERT OR REPLACE INTO portal_checks (portal, at, ok, ms) VALUES (?, ?, ?, ?)");
    await Promise.all(
      this.list().map(async (p) => {
        const r = await this.look(p);
        if (r.online === null) return;
        add.run(p.id, at, r.online ? 1 : 0, r.ms);
        const n = this.misses.get(p.id) ?? 0;
        if (!r.online) {
          this.misses.set(p.id, n + 1);
          if (n === 0) this.since.set(p.id, at);
          if (n === 1) this.bus.publish({ type: "app.down", level: "error", title: `${p.name} ne répond plus.`, data: { name: p.name } });
        } else {
          if (n >= 2) this.bus.publish({ type: "app.up", level: "success", title: `${p.name} répond de nouveau, après ${at - this.since.get(p.id)!} min.`, data: { name: p.name, minutes: at - this.since.get(p.id)! } });
          this.misses.delete(p.id);
        }
      }),
    );
    this.db.prepare("DELETE FROM portal_checks WHERE at < ?").run(at - 30 * 1440);
  }

  view(now = new Date()): PortalUptime[] {
    // Counted by the hour in the database: a month of checks is a quarter of a million lines.
    const rows = this.db.prepare("SELECT portal, (at / 60) * 60 AS at, COUNT(*) AS n, SUM(ok) AS ok FROM portal_checks GROUP BY portal, at / 60 ORDER BY 2").all() as { portal: string; at: number; n: number; ok: number }[];
    const recent = this.db.prepare("SELECT ms FROM portal_checks WHERE portal = ? AND at > ? AND ms IS NOT NULL ORDER BY ms");
    const dayAgo = Math.floor(now.getTime() / 60_000) - 1440;
    const days = Array.from({ length: 30 }, (_, i) => localDateMinus(29 - i, now));
    const by = new Map<string, typeof rows>();
    for (const r of rows) (by.get(r.portal) ?? by.set(r.portal, []).get(r.portal)!).push(r);
    return this.list().map((p) => {
      const mine = by.get(p.id) ?? [];
      const perDay = new Map<string, { n: number; ok: number }>();
      for (const r of mine) {
        const d = localDate(new Date(r.at * 60_000));
        const x = perDay.get(d) ?? { n: 0, ok: 0 };
        x.n += r.n;
        x.ok += r.ok;
        perDay.set(d, x);
      }
      const ms = (recent.all(p.id, dayAgo) as { ms: number }[]).map((r) => r.ms);
      return {
        id: p.id,
        share: mine.length ? mine.reduce((n, r) => n + r.ok, 0) / mine.reduce((n, r) => n + r.n, 0) : null,
        median: ms.length ? ms[Math.floor(ms.length / 2)]! : null,
        days: days.map((date) => {
          const d = perDay.get(date);
          return { date, ok: d ? d.ok / d.n : null };
        }),
      };
    });
  }
}
