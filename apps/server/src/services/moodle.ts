import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { unzip } from "./unzip.js";
import { dirname, extname, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { safeFileName } from "./inbox.js";
import { groupNumber, unitId, unitMatch, type LibraryIndex } from "./library.js";

/**
 * Moodle, through the official mobile-app web services (the same API as the Moodle app):
 * every course, every section ("onglet"), files, pages, links and assignments, with a personal
 * token instead of a password (works with CAS / ENT logins). Read-only on the Moodle side.
 *
 * Sync rules: sections named like a unit ("Prosit 3 - …") go to that unit's folder, created as
 * "<Bloc folder>/Prosit 3 - <title>" when missing. Nothing local is ever deleted or overwritten
 * unless Nocturne wrote it and it is untouched.
 */

export interface MoodleDeps {
  index: (fresh?: boolean) => LibraryIndex;
  coursesDir: string;
  fetch?: typeof fetch;
}

const state = (db: Database.Database, key: string) =>
  (db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
const setState = (db: Database.Database, key: string, value: string | null) =>
  value === null
    ? db.prepare("DELETE FROM app_state WHERE key = ?").run(key)
    : db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, value);

/** A raw token (32 hex), or what the login page hands to the app: "moodlemobile://token=BASE64(sig:::token:::private)". */
export function parseToken(input: string): string | null {
  const s = input.trim();
  if (/^[a-f0-9]{32}$/i.test(s)) return s.toLowerCase();
  const m = /token=([A-Za-z0-9+/=_-]+)/.exec(s);
  if (!m) return null;
  try {
    const parts = Buffer.from(m[1]!.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8").split(":::");
    const tok = parts[1] ?? "";
    return /^[a-f0-9]{32}$/i.test(tok) ? tok.toLowerCase() : null;
  } catch {
    return null;
  }
}

/* ── API ───────────────────────────────────────────────────────── */

export type Params = Record<string, string | number | (string | number)[]>;

export class MoodleError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

/** How Nocturne talks to Moodle: the web-service token, or a signed-in browser session (moodle-session.ts). */
export interface MoodleConn {
  call<T>(fn: string, params?: Params): Promise<T>;
  fileUrl(u: string): string;
  fetch(url: string, init?: RequestInit): Promise<Response>;
  /** Session mode: pages come with the whole Moodle layout around them. */
  pages?: "full";
}

export function moodleClient(base: string, token: string, f: typeof fetch = fetch): MoodleConn {
  const call = async <T>(fn: string, params: Params = {}): Promise<T> => {
    const body = new URLSearchParams({ wstoken: token, wsfunction: fn, moodlewsrestformat: "json" });
    for (const [k, v] of Object.entries(params)) {
      if (Array.isArray(v)) v.forEach((x, i) => body.append(`${k}[${i}]`, String(x)));
      else body.append(k, String(v));
    }
    const res = await f(`${base}/webservice/rest/server.php`, { method: "POST", body, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new MoodleError(`Moodle answered ${res.status}.`, "http");
    const data = (await res.json()) as T & { exception?: string; errorcode?: string; message?: string };
    if (data && typeof data === "object" && "exception" in data && data.exception)
      throw new MoodleError(data.message ?? data.errorcode ?? "Moodle error.", data.errorcode === "invalidtoken" ? "token" : (data.errorcode ?? "moodle"));
    return data;
  };
  /** pluginfile URLs need the token (webservice/pluginfile.php). */
  const fileUrl = (u: string) => `${u}${u.includes("?") ? "&" : "?"}token=${token}`;
  return { call, fileUrl, fetch: (u, init) => f(u, init) };
}

interface SiteInfo {
  sitename: string;
  userid: number;
  fullname: string;
}
interface Course {
  id: number;
  fullname: string;
  shortname: string;
  enddate?: number;
  visible?: number;
  hidden?: boolean;
}
interface ModContent {
  type: "file" | "url" | "content";
  filename: string;
  filepath?: string | null;
  fileurl?: string;
  filesize?: number;
  timemodified?: number;
}
interface Module {
  id: number;
  name: string;
  modname: string;
  url?: string;
  description?: string;
  visible?: number;
  uservisible?: boolean;
  contents?: ModContent[];
}
interface Section {
  id: number;
  name: string;
  summary: string;
  visible?: number;
  uservisible?: boolean;
  modules: Module[];
}
interface Assignment {
  id: number;
  cmid: number;
  name: string;
  duedate: number;
}

/* ── Plan: what a sync would do ────────────────────────────────── */

export interface PlanItem {
  kind: "file" | "page" | "link" | "assign" | "summary";
  key: string;
  name: string;
  url?: string;
  /** Path relative to the course folder (files, pages). */
  path?: string;
  size?: number;
  timemodified?: number;
  dueAt?: string;
  html?: string;
  /** Assignments outside a unit tab: the unit named in them, if any. */
  unitId?: string | null;
}
export interface PlanSection {
  course: string;
  section: string;
  unitId: string | null;
  unitLabel: string | null;
  folder: string | null;
  items: PlanItem[];
  /** Sections with no unit in their name are listed but left alone. */
  skipped: boolean;
}
export interface MoodlePlan {
  site: string;
  user: string;
  courses: { id: number; name: string; group: number | null; sections: number }[];
  sections: PlanSection[];
  totals: { files: number; bytes: number; pages: number; links: number; assignments: number; newFolders: number; skippedSections: number };
}

const stripTags = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const titleOf = (name: string) =>
  name
    .replace(/^.*?\b(prosit|chapitre|chapter|unit[eé]?|lesson|le[cç]on|tp|td|sprint)\s*[_-]?\s*\d{1,2}\s*[-–:.]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

/** Which block a course belongs to: "Bloc 2" in its name, else the block whose title words it contains. */
function courseGroup(index: LibraryIndex, c: Course): number | null {
  const name = `${c.fullname} ${c.shortname}`;
  const n = groupNumber(name);
  if (n !== null) return n;
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const words = new Set(
    norm(name)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3),
  );
  let best: { n: number; score: number } | null = null;
  for (const g of index.overview.groups) {
    if (g.number === null || !g.title) continue;
    const gw = norm(g.title)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    const hits = gw.filter((w) => words.has(w)).length;
    if (hits >= 2 && (!best || hits > best.score)) best = { n: g.number, score: hits };
  }
  return best?.n ?? null;
}

export async function buildPlan(db: Database.Database, deps: MoodleDeps, base: string, token: string | MoodleConn): Promise<MoodlePlan> {
  const m = typeof token === "string" ? moodleClient(base, token, deps.fetch) : token;
  const site = await m.call<SiteInfo>("core_webservice_get_site_info");
  const all = await m.call<Course[]>("core_enrol_get_users_courses", { userid: site.userid });
  const recent = Date.now() / 1000 - 120 * 86400;
  const courses = all.filter((c) => !c.hidden && c.visible !== 0 && (!c.enddate || c.enddate > recent));
  const index = deps.index();
  const assigns = new Map<number, Assignment>();
  try {
    const a = await m.call<{ courses: { id: number; assignments: Assignment[] }[] }>("mod_assign_get_assignments", { courseids: courses.map((c) => c.id) });
    for (const c of a.courses) for (const x of c.assignments) assigns.set(x.cmid, x);
  } catch {
    /* assignments not available to this token: files and links still work */
  }

  const out: PlanSection[] = [];
  const planCourses: MoodlePlan["courses"] = [];
  const unitOfName = (name: string, group: number | null) => {
    const um = unitMatch(name);
    return um ? unitId(group, um.number) : null;
  };
  for (const c of courses) {
    const group = courseGroup(index, c);
    const sections = await m.call<Section[]>("core_course_get_contents", { courseid: c.id });
    planCourses.push({ id: c.id, name: c.fullname, group, sections: sections.length });
    for (const s of sections) {
      if (s.uservisible === false) continue;
      const mods = s.modules.filter((x) => x.uservisible !== false);
      const um = unitMatch(s.name) ?? (mods.length ? unitMatch(mods[0]!.name) : null);
      const uid = um ? unitId(group, um.number) : null;
      const existing = uid ? index.units.get(uid) : undefined;
      const gFolder =
        group === null ? "Divers" : (index.groupFolders.get(group) ?? `${index.overview.groups.find((g) => g.number === group)?.label || `Bloc ${group}`}`);
      const title = titleOf(s.name) || (mods[0] ? titleOf(mods[0].name) : "");
      const folder = um ? (existing?.folder ?? `${gFolder}/${um.word} ${um.number}${title ? ` - ${safeFileName(title).slice(0, 80)}` : ""}`) : null;
      const items: PlanItem[] = [];
      if (stripTags(s.summary || "").length > 40)
        items.push({
          kind: "summary",
          key: `section:${s.id}`,
          name: s.name || "Section",
          path: folder ? `${folder}/Moodle - ${safeFileName(s.name || "section").slice(0, 80)}.html` : undefined,
          html: s.summary,
        });
      for (const mod of mods) {
        const contents = mod.contents ?? [];
        if (mod.modname === "url" && contents[0]?.fileurl) items.push({ kind: "link", key: `url:${mod.id}`, name: mod.name, url: contents[0].fileurl });
        else if (mod.modname === "page") {
          const idx = contents.find((x) => x.filename === "index.html");
          if (idx?.fileurl)
            items.push({
              kind: "page",
              key: `page:${mod.id}`,
              name: mod.name,
              url: idx.fileurl,
              timemodified: idx.timemodified,
              path: folder ? `${folder}/${safeFileName(mod.name).slice(0, 100)}.html` : undefined,
            });
        } else if (mod.modname === "label" && mod.description && stripTags(mod.description).length > 40)
          items.push({
            kind: "summary",
            key: `label:${mod.id}`,
            name: mod.name,
            html: mod.description,
            path: folder ? `${folder}/Moodle - ${safeFileName(mod.name).slice(0, 60)}.html` : undefined,
          });
        else if (mod.modname === "assign") {
          const a = assigns.get(mod.id);
          if (a?.duedate) items.push({ kind: "assign", key: `assign:${a.id}`, name: a.name, dueAt: new Date(a.duedate * 1000).toISOString(), url: mod.url });
        } else
          for (const f of contents)
            if (f.type === "file" && f.fileurl && f.filename) {
              const sub = mod.modname === "folder" ? `${safeFileName(mod.name)}/${(f.filepath ?? "/").replace(/^\/|\/$/g, "")}` : "";
              const rel = [folder, sub.replace(/\/$/, ""), safeFileName(f.filename)].filter(Boolean).join("/");
              items.push({
                kind: "file",
                key: `file:${f.fileurl.replace(/[?&]forcedownload=1/, "")}`,
                name: f.filename,
                url: f.fileurl,
                size: f.filesize,
                timemodified: f.timemodified,
                path: folder ? rel : undefined,
              });
            }
      }
      // Deadlines count wherever they sit ("Session locale", "Rendus"…): tied to the unit named in them if any.
      if (!um) for (const it of items) if (it.kind === "assign") it.unitId = unitOfName(it.name, group);
      out.push({ course: c.fullname, section: s.name, unitId: uid, unitLabel: um ? `${um.word} ${um.number}` : null, folder, items, skipped: !um });
    }
  }
  // Everything else Moodle has a due date for (quizzes, workshops, other activities), from the calendar.
  try {
    const seen = new Set(out.flatMap((s) => s.items.filter((i) => i.kind === "assign").map((i) => i.key)));
    const ev = await m.call<{
      events: { id: number; name: string; timesort: number; url?: string; modulename?: string; instance?: number; course?: { id: number; fullname: string } }[];
    }>("core_calendar_get_action_events_by_timesort", { timesortfrom: Math.floor(Date.now() / 1000) - 30 * 86400, limittonum: 50 });
    const items: PlanItem[] = [];
    for (const e of ev.events) {
      const key = e.modulename === "assign" && e.instance ? `assign:${e.instance}` : `event:${e.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = courses.find((x) => x.id === e.course?.id);
      const name = e.name.replace(/\s+(est à remettre|is due|doit être terminé|closes|ferme)\b.*$/i, "").trim();
      items.push({
        kind: "assign",
        key,
        name,
        dueAt: new Date(e.timesort * 1000).toISOString(),
        url: e.url,
        unitId: unitOfName(`${e.name}`, c ? courseGroup(index, c) : null),
      });
    }
    if (items.length) out.push({ course: "", section: "Calendrier", unitId: null, unitLabel: null, folder: null, items, skipped: true });
  } catch {
    /* calendar not available to this token */
  }
  const active = out.filter((s) => !s.skipped);
  const known = (key: string) => !!db.prepare("SELECT 1 FROM moodle_items WHERE key = ?").get(key);
  const files = active.flatMap((s) => s.items.filter((i) => i.kind === "file" && !known(i.key)));
  return {
    site: site.sitename,
    user: site.fullname,
    courses: planCourses,
    sections: out,
    totals: {
      files: files.length,
      bytes: files.reduce((n, f) => n + (f.size ?? 0), 0),
      pages: active.flatMap((s) => s.items.filter((i) => i.kind === "page" || i.kind === "summary")).length,
      links: active.flatMap((s) => s.items.filter((i) => i.kind === "link")).length,
      assignments: out.flatMap((s) => s.items.filter((i) => i.kind === "assign")).length,
      newFolders: new Set(active.filter((s) => s.folder && !existsSync(join(deps.coursesDir, s.folder))).map((s) => s.folder)).size,
      skippedSections: out.filter((s) => s.skipped && s.items.length).length,
    },
  };
}

/* ── Sync ──────────────────────────────────────────────────────── */

export interface MoodleSyncResult {
  files: number;
  pages: number;
  links: number;
  deadlines: number;
  folders: number;
  skipped: number;
  errors: string[];
}

const MAX_FILE = 300 * 1024 ** 2;
const MAX_TOTAL = 3 * 1024 ** 3;

function freeName(abs: string): string {
  if (!existsSync(abs)) return abs;
  const ext = extname(abs);
  const stem = abs.slice(0, abs.length - ext.length);
  for (let i = 2; ; i++) if (!existsSync(`${stem} (${i})${ext}`)) return `${stem} (${i})${ext}`;
}

export async function runSync(db: Database.Database, deps: MoodleDeps, base: string, token: string | MoodleConn): Promise<MoodleSyncResult> {
  const m = typeof token === "string" ? moodleClient(base, token, deps.fetch) : token;
  const plan = await buildPlan(db, deps, base, m);
  const root = resolve(deps.coursesDir);
  const res: MoodleSyncResult = { files: 0, pages: 0, links: 0, deadlines: 0, folders: 0, skipped: 0, errors: [] };
  const get = db.prepare("SELECT path, size, timemodified FROM moodle_items WHERE key = ?");
  const put = db.prepare("INSERT OR REPLACE INTO moodle_items (key, kind, unit_id, path, size, timemodified, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const link = db.prepare(
    "INSERT INTO library_links (id, unit_id, url, label, source_path, created_at) VALUES (?, ?, ?, ?, 'moodle', ?) ON CONFLICT(unit_id, url) DO NOTHING",
  );
  let total = 0;
  const inside = (rel: string) => {
    const abs = resolve(root, rel);
    if (!abs.startsWith(root + sep)) throw new Error(`refused path ${rel}`);
    return abs;
  };
  /** Writes where Nocturne wrote before if the local copy is untouched, else next to it. */
  const target = (key: string, rel: string) => {
    const prev = get.get(key) as { path: string | null; size: number | null } | undefined;
    if (prev?.path) {
      const abs = inside(prev.path);
      if (existsSync(abs) && statSync(abs).size === prev.size) return abs;
    }
    return freeName(inside(rel));
  };

  const deadline = (it: PlanItem, unit: string | null) => {
    const row = db.prepare("SELECT ref_id FROM moodle_items WHERE key = ?").get(it.key) as { ref_id: string | null } | undefined;
    const exists = row?.ref_id && db.prepare("SELECT 1 FROM deadlines WHERE id = ?").get(row.ref_id);
    if (exists) db.prepare("UPDATE deadlines SET due_at = ? WHERE id = ? AND completed = 0").run(it.dueAt, row!.ref_id);
    else if (!row) {
      const id = randomUUID();
      db.prepare("INSERT INTO deadlines (id, title, category, due_at, url, unit_id) VALUES (?, ?, 'academic', ?, ?, ?)").run(
        id,
        it.name.slice(0, 200),
        it.dueAt,
        it.url ?? null,
        unit,
      );
      put.run(it.key, "assign", unit, null, null, null, id);
      res.deadlines++;
    }
  };
  for (const s of plan.sections) {
    for (const it of s.items) if (it.kind === "assign") deadline(it, s.unitId ?? it.unitId ?? null);
    if (s.skipped || !s.folder || !s.unitId) continue;
    const folderAbs = inside(s.folder);
    if (!existsSync(folderAbs)) {
      mkdirSync(folderAbs, { recursive: true });
      res.folders++;
    }
    for (const it of s.items) {
      try {
        const prev = get.get(it.key) as { path: string | null; size: number | null; timemodified: number | null } | undefined;
        if (it.kind === "link") {
          if (link.run(randomUUID(), s.unitId, it.url!, it.name.slice(0, 200), new Date().toISOString()).changes) res.links++;
          put.run(it.key, "link", s.unitId, null, null, null, null);
        } else if (it.kind === "assign") {
          continue;
        } else if (it.kind === "summary") {
          if (prev) continue;
          const abs = target(it.key, it.path!);
          const html = `<!doctype html><meta charset="utf-8"><title>${it.name}</title><body style="font-family:system-ui;max-width:52rem;margin:2rem auto;line-height:1.55">${it.html}</body>`;
          writeFileSync(abs, html);
          put.run(
            it.key,
            "summary",
            s.unitId,
            abs
              .slice(root.length + 1)
              .split(sep)
              .join("/"),
            statSync(abs).size,
            null,
            null,
          );
          res.pages++;
        } else {
          // file or page: skip when unchanged upstream.
          if (prev && (prev.timemodified ?? 0) >= (it.timemodified ?? 0)) continue;
          if ((it.size ?? 0) > MAX_FILE || total + (it.size ?? 0) > MAX_TOTAL) {
            res.skipped++;
            continue;
          }
          const abs = target(it.key, it.path!);
          mkdirSync(dirname(abs), { recursive: true });
          const r = await m.fetch(m.fileUrl(it.url!), { signal: AbortSignal.timeout(10 * 60_000) });
          if (!r.ok || !r.body) throw new Error(`${it.name}: HTTP ${r.status}`);
          // Moodle answers errors as JSON with a 200: never save that as the file.
          if ((r.headers.get("content-type") ?? "").includes("application/json") && !/\.json$/i.test(it.name))
            throw new Error(`${it.name}: ${(await r.text()).slice(0, 120)}`);
          let n = 0;
          const guard = new Transform({
            transform(chunk: Buffer, _e, cb) {
              n += chunk.length;
              cb(n > MAX_FILE ? new Error("file too large") : null, chunk);
            },
          });
          const tmp = `${abs}.part`;
          await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), guard, createWriteStream(tmp));
          const { renameSync } = await import("node:fs");
          renameSync(tmp, abs);
          total += n;
          // Session mode: keep only the page's own content, not the Moodle layout around it.
          if (it.kind === "page" && m.pages === "full") {
            const html = readFileSync(abs, "utf8");
            const main = /<div[^>]*role="main"[^>]*>([\s\S]*?)<\/div>\s*<\/section>/i.exec(html)?.[1] ?? /<section[^>]*id="region-main"[^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1];
            if (main)
              writeFileSync(
                abs,
                `<!doctype html><meta charset="utf-8"><title>${it.name}</title><body style="font-family:system-ui;max-width:52rem;margin:2rem auto;line-height:1.55">${main}</body>`,
              );
          }
          // A whole Moodle folder comes as a zip: unpacked next to it.
          if (it.url?.includes("/mod/folder/download_folder.php") && abs.endsWith(".zip")) {
            const dir = dirname(abs);
            await unzip(abs, (zp) => join(dir, dirname(zp)), safeFileName);
            rmSync(abs, { force: true });
          }
          put.run(
            it.key,
            it.kind,
            s.unitId,
            abs
              .slice(root.length + 1)
              .split(sep)
              .join("/"),
            n,
            it.timemodified ?? null,
            null,
          );
          if (it.kind === "page") res.pages++;
          else res.files++;
        }
      } catch (e) {
        res.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  }
  setState(db, "moodle.lastrun", new Date().toISOString());
  setState(db, "moodle.lastresult", JSON.stringify(res));
  deps.index(true);
  return res;
}

export const moodleState = { get: state, set: setState };
