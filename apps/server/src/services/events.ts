import type Database from "better-sqlite3";
import { localDate, localDateMinus } from "../lib/time.js";

/**
 * The hub's event bus. Any part of the app publishes what happened ("container.stopped",
 * "budget.imported", "git.push"); events are kept 60 days, shown in the log, and handed to
 * whoever subscribed (the automations, for one). Types are "area.what", lower case.
 */

export type EventLevel = "info" | "success" | "warn" | "error";
export interface HubEvent {
  id: number;
  at: string;
  type: string;
  source: string;
  title: string;
  level: EventLevel;
  data: Record<string, unknown>;
}
export interface NewEvent {
  type: string;
  title: string;
  source?: string;
  level?: EventLevel;
  data?: Record<string, unknown>;
}

const KEEP_DAYS = 60;
export const EVENT_TYPE_RE = /^[a-z0-9_-]{1,40}(\.[a-z0-9_-]{1,40}){1,3}$/;

export class EventBus {
  private listeners = new Set<(e: HubEvent) => void>();
  private purgedAt = 0;
  constructor(private db: Database.Database) {}

  publish(e: NewEvent): HubEvent {
    if (!EVENT_TYPE_RE.test(e.type)) throw new Error(`Bad event type: ${e.type}`);
    const row = {
      at: new Date().toISOString(),
      type: e.type,
      source: e.source ?? "nocturne",
      title: e.title.slice(0, 300),
      level: e.level ?? ("info" as EventLevel),
      data: e.data ?? {},
    };
    const id = Number(
      this.db
        .prepare("INSERT INTO hub_events (at, type, source, title, level, data_json) VALUES (?, ?, ?, ?, ?, ?)")
        .run(row.at, row.type, row.source, row.title, row.level, JSON.stringify(row.data)).lastInsertRowid,
    );
    if (Date.now() - this.purgedAt > 6 * 3_600_000) {
      this.purgedAt = Date.now();
      this.db.prepare("DELETE FROM hub_events WHERE at < ?").run(new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
    }
    const event = { id, ...row };
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
        /* a subscriber's failure never stops the publisher */
      }
    }
    return event;
  }

  subscribe(fn: (e: HubEvent) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** Newest first. `type` may be a prefix ("container."); `find` looks in the title and the type; `day` is a local date. */
  list(o: { type?: string; before?: number; limit?: number; find?: string; day?: string } = {}): HubEvent[] {
    const [from, to] = o.day ? [new Date(`${o.day}T00:00:00`).toISOString(), new Date(`${o.day}T23:59:59.999`).toISOString()] : ["", "9"];
    const rows = this.db
      .prepare(`SELECT * FROM hub_events WHERE id < ? AND at >= ? AND at <= ? AND ${MATCH} ORDER BY id DESC LIMIT ?`)
      .all(o.before ?? Number.MAX_SAFE_INTEGER, from, to, ...match(o), Math.min(200, o.limit ?? 50)) as (Omit<HubEvent, "data"> & { data_json: string })[];
    return rows.map(({ data_json, ...r }) => ({ ...r, data: JSON.parse(data_json) as Record<string, unknown> }));
  }

  /** How many a day over the last `n` days, and how many of them were errors. */
  days(n: number, o: { type?: string; find?: string } = {}): { day: string; n: number; bad: number }[] {
    const by = new Map(Array.from({ length: n }, (_, i) => [localDateMinus(n - 1 - i), { n: 0, bad: 0 }]));
    const from = new Date(`${localDateMinus(n - 1)}T00:00:00`).toISOString();
    for (const e of this.db.prepare(`SELECT at, level FROM hub_events WHERE at >= ? AND ${MATCH}`).iterate(from, ...match(o)) as Iterable<{ at: string; level: EventLevel }>) {
      const d = by.get(localDate(new Date(e.at)));
      if (d) (d.n++, (d.bad += Number(e.level === "error")));
    }
    return [...by].map(([day, d]) => ({ day, ...d }));
  }
}
const MATCH = "(? = '' OR type = ? OR substr(type, 1, length(?)) = ?) AND (? = '' OR instr(lower(title || ' ' || type), lower(?)) > 0)";
const match = (o: { type?: string; find?: string }) => [...Array(4).fill(o.type ?? ""), ...Array(2).fill(o.find ?? "")];
