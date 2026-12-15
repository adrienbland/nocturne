import type Database from "better-sqlite3";
import { logActivity } from "./activity.js";
import { ssoSession } from "./sso.js";

/**
 * The school timetable, read from the student portal (ENT) with the school login: the same JSON
 * the portal's calendar loads ("/api/seance/all", at most 30 days per request). Stored locally;
 * changes in the next two weeks (added, cancelled, moved, other room) go to the notifications.
 */

export interface Seance {
  code: string;
  startsAt: string;
  endsAt: string;
  title: string;
  subject: string | null;
  theme: string | null;
  room: string | null;
  teacher: string | null;
}

interface Raw {
  code: string | number;
  title?: string;
  start: string;
  end: string;
  matiere?: string;
  theme?: string;
  nomModule?: string;
  salles?: { nomSalle?: string }[] | null;
  intervenants?: ({ nom?: string; prenom?: string } | string)[] | null;
}

/** "2026-12-14T08:30:00+01" → ISO with a full offset. */
const iso = (s: string) => new Date(s.replace(/([+-]\d{2})$/, "$1:00")).toISOString();
const day = (d: Date) => d.toISOString().slice(0, 10);

export function parseSeances(raw: Raw[]): Seance[] {
  return raw.map((r) => ({
    code: String(r.code),
    startsAt: iso(r.start),
    endsAt: iso(r.end),
    title: (r.title || r.matiere || "Cours").trim(),
    subject: r.matiere?.trim() || r.nomModule?.trim() || null,
    theme: r.theme?.trim() || null,
    room:
      (r.salles ?? [])
        .map((x) => x.nomSalle?.trim())
        .filter(Boolean)
        .join(", ") || null,
    teacher:
      (r.intervenants ?? [])
        .map((x) => (typeof x === "string" ? x : [x.prenom, x.nom].filter(Boolean).join(" ")))
        .filter(Boolean)
        .join(", ") || null,
  }));
}

export async function syncTimetable(
  db: Database.Database,
  portal: string,
  account: { username: string; password: string },
  f: typeof fetch = fetch,
  now = new Date(),
  since?: Date,
) {
  const s = ssoSession(account.username, account.password, f);
  await s.open(`${portal}/`);
  const page = await s.open(`${portal}/mon-emploi-du-temps`);
  const person = /data-code-personne-courante="(\d+)"/.exec(page.html)?.[1];
  if (!person) throw new Error("Timetable: the portal page did not open (login?).");
  const from = since ?? new Date(now.getTime() - 7 * 86400_000);
  const to = new Date(now.getTime() + 120 * 86400_000);
  const all: Seance[] = [];
  for (let a = from; a < to;) {
    // The portal refuses more than 30 days per request.
    const b = new Date(Math.min(a.getTime() + 28 * 86400_000, to.getTime()));
    const r = await s.fetch(`${portal}/api/seance/all?start=${day(a)}T00:00:00&end=${day(b)}T00:00:00&codePersonne=${person}`, {
      headers: { accept: "application/json" },
    });
    if (!r.ok) throw new Error(`Timetable: HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
    // A slice without classes (holidays) comes back empty.
    const text = await r.text();
    all.push(...parseSeances(text.trim() ? (JSON.parse(text) as Raw[]) : []));
    a = b;
  }
  return storeTimetable(db, all, from, to, now);
}

/** Replaces the stored range; returns what changed. */
export function storeTimetable(db: Database.Database, seances: Seance[], from: Date, to: Date, now = new Date()) {
  const first = !db.prepare("SELECT 1 FROM timetable LIMIT 1").get();
  const old = new Map(
    (
      db
        .prepare("SELECT code, starts_at, ends_at, title, room FROM timetable WHERE starts_at >= ? AND starts_at < ?")
        .all(from.toISOString(), to.toISOString()) as {
        code: string;
        starts_at: string;
        ends_at: string;
        title: string;
        room: string | null;
      }[]
    ).map((r) => [r.code, r]),
  );
  const soon = (iso: string) => new Date(iso).getTime() >= now.getTime() && new Date(iso).getTime() < now.getTime() + 14 * 86400_000;
  const when = (iso: string) =>
    new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const changes = { added: 0, removed: 0, changed: 0, total: seances.length };
  const fetchedAt = now.toISOString();
  db.transaction(() => {
    const seen = new Set<string>();
    const up = db.prepare(
      "INSERT OR REPLACE INTO timetable (code, starts_at, ends_at, title, subject, theme, room, teacher, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const x of seances) {
      if (seen.has(x.code)) continue;
      seen.add(x.code);
      const o = old.get(x.code);
      up.run(x.code, x.startsAt, x.endsAt, x.title, x.subject, x.theme, x.room, x.teacher, fetchedAt);
      if (first) continue;
      if (!o) {
        changes.added++;
        if (soon(x.startsAt))
          logActivity(db, {
            kind: "timetable",
            title: `Nouveau créneau : ${x.title}`,
            detail: `${when(x.startsAt)}${x.room ? ` · ${x.room}` : ""}`,
            link: "/timeline",
          });
      } else if (o.starts_at !== x.startsAt || o.ends_at !== x.endsAt || (o.room ?? null) !== x.room) {
        changes.changed++;
        if (soon(x.startsAt) || soon(o.starts_at))
          logActivity(db, {
            kind: "timetable",
            title: `${x.title} modifié`,
            detail: o.starts_at !== x.startsAt ? `${when(o.starts_at)} → ${when(x.startsAt)}` : `Salle : ${o.room ?? "—"} → ${x.room ?? "—"}`,
            link: "/timeline",
          });
      }
    }
    for (const [code, o] of old)
      if (!seen.has(code)) {
        db.prepare("DELETE FROM timetable WHERE code = ?").run(code);
        changes.removed++;
        if (!first && soon(o.starts_at)) logActivity(db, { kind: "timetable", title: `${o.title} annulé`, detail: when(o.starts_at), link: "/timeline" });
      }
    if (first && seances.length)
      logActivity(db, {
        kind: "timetable",
        title: "Emploi du temps importé",
        detail: `${seances.length} créneaux sur les 4 prochains mois`,
        link: "/timeline",
      });
  })();
  return changes;
}

/** September 1st of the current school year. */
export function schoolYearStart(now = new Date()): Date {
  return new Date(now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1, 8, 1);
}

/**
 * Unit dates from the timetable's own titles ("Prosit 7 Retour", "Prosit 8 Aller"): the aller is
 * the start, the retour the end. The block is the one of the first exam after the session (blocks
 * end with their exam); dates set by hand stay. Returns the units changed.
 */
/** Which unit a session is ("Prosit 7 Retour" before the block-2 exam → b2-u7), and which side. */
export function seanceUnits(db: Database.Database) {
  const exams = (
    db.prepare("SELECT starts_at, group_num FROM exams WHERE group_num IS NOT NULL ORDER BY starts_at").all() as { starts_at: string; group_num: number }[]
  ).map((e) => ({ at: e.starts_at, group: e.group_num }));
  return (s: { startsAt: string; title: string; theme: string | null }) => {
    const re = /^\s*prosit\s*(\d{1,2})\b(?:.*?\b(aller|retour)\b)?/i;
    const m = re.exec(s.title) ?? re.exec(s.theme ?? "");
    if (!m) return null;
    const group = exams.find((e) => e.at >= s.startsAt)?.group;
    if (group === undefined) return null;
    return { unitId: `b${group}-u${Number(m[1])}`, side: (m[2]?.toLowerCase() ?? null) as "aller" | "retour" | null };
  };
}

export function unitDatesFromTimetable(db: Database.Database): number {
  const unitOf = seanceUnits(db);
  const found = new Map<string, { aller?: string; retour?: string }>();
  for (const r of db.prepare("SELECT starts_at, title, theme FROM timetable ORDER BY starts_at").all() as {
    starts_at: string;
    title: string;
    theme: string | null;
  }[]) {
    const u = unitOf({ startsAt: r.starts_at, title: r.title, theme: r.theme });
    if (!u?.side) continue;
    const id = u.unitId;
    const day = new Date(r.starts_at).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    const f = found.get(id) ?? {};
    // The first aller, the last retour.
    if (u.side === "aller") f.aller ??= day;
    else f.retour = day;
    found.set(id, f);
  }
  let n = 0;
  const get = db.prepare("SELECT starts_on, ends_on, origin FROM unit_dates WHERE unit_id = ?");
  for (const [id, f] of found) {
    const row = get.get(id) as { starts_on: string | null; ends_on: string | null; origin: string } | undefined;
    if (row?.origin === "user") continue;
    const s = f.aller ?? (row?.origin === "ent" ? row.starts_on : null) ?? row?.starts_on ?? null;
    const e = f.retour ?? (row?.origin === "ent" ? row.ends_on : null) ?? null;
    if (row && row.starts_on === s && row.ends_on === e && row.origin === "ent") continue;
    db.prepare("INSERT OR REPLACE INTO unit_dates (unit_id, starts_on, ends_on, origin) VALUES (?, ?, ?, 'ent')").run(id, s, e && s && e < s ? null : e);
    n++;
  }
  return n;
}

export function listTimetable(db: Database.Database, from: string, to: string): Seance[] {
  return (
    db
      .prepare("SELECT code, starts_at, ends_at, title, subject, theme, room, teacher FROM timetable WHERE starts_at < ? AND ends_at > ? ORDER BY starts_at")
      .all(to, from) as {
      code: string;
      starts_at: string;
      ends_at: string;
      title: string;
      subject: string | null;
      theme: string | null;
      room: string | null;
      teacher: string | null;
    }[]
  ).map((r) => ({
    code: r.code,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    title: r.title,
    subject: r.subject,
    theme: r.theme,
    room: r.room,
    teacher: r.teacher,
  }));
}
