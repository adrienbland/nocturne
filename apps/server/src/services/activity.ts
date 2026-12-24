import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";

/**
 * What arrived by itself (Moodle files, prosits unlocked, deadlines, timetable changes, exam
 * notices): the notifications space lists it, the desktop app turns it into notifications.
 */
export type ActivityKind = "file" | "file-updated" | "prosit" | "prosit-tab" | "deadline" | "deadline-moved" | "timetable" | "exam" | "grade" | "revision" | "reading" | "sync-error";

export interface Activity {
  id: string;
  at: string;
  kind: ActivityKind;
  title: string;
  detail: string | null;
  unitId: string | null;
  link: string | null;
  read: boolean;
}

export function logActivity(
  db: Database.Database,
  a: { kind: ActivityKind; title: string; detail?: string | null; unitId?: string | null; link?: string | null },
) {
  db.prepare("INSERT INTO activity (id, at, kind, title, detail, unit_id, link) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    randomUUID(),
    new Date().toISOString(),
    a.kind,
    a.title.slice(0, 300),
    a.detail?.slice(0, 500) ?? null,
    a.unitId ?? null,
    a.link ?? null,
  );
}

export function listActivity(db: Database.Database, limit = 200): Activity[] {
  return (
    db.prepare("SELECT id, at, kind, title, detail, unit_id, link, read FROM activity ORDER BY at DESC, rowid DESC LIMIT ?").all(limit) as {
      id: string;
      at: string;
      kind: ActivityKind;
      title: string;
      detail: string | null;
      unit_id: string | null;
      link: string | null;
      read: number;
    }[]
  ).map((r) => ({ id: r.id, at: r.at, kind: r.kind, title: r.title, detail: r.detail, unitId: r.unit_id, link: r.link, read: !!r.read }));
}
