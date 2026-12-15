import { readPaper } from "../services/annales.js";
import { examParts } from "../services/exam-parts.js";
import multipart from "@fastify/multipart";
import type { InboxItem, LibraryFileKind, LibraryLink, TimelineItem, UnitDates, LibraryRoot, LibrarySuggestion, LibraryUnit } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply } from "fastify";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { AppConfig } from "../config.js";
import { extractDocument, safeFileName, suggest } from "../services/inbox.js";
import { unzip } from "../services/unzip.js";
import yazl from "yazl";
import { listBosses } from "./bosses.js";
import { queryDeadlines } from "./deadlines.js";
import { listExams } from "./exams.js";
import {
  buildIndex,
  fileKind,
  MIME,
  previewMode,
  rootDir,
  safeResolve,
  searchIndex,
  targetFolder,
  unitId,
  type LibraryIndex,
  type LibraryRoots,
} from "../services/library.js";

const CACHE_MS = 60_000;
const MAX_OFFICE_BYTES = 60_000_000;

const fileQuery = {
  type: "object",
  required: ["root", "path"],
  additionalProperties: false,
  properties: {
    root: { type: "string", enum: ["courses", "vault", "inbox"] },
    path: { type: "string", minLength: 1, maxLength: 1024 },
    download: { type: "string", enum: ["1"] },
  },
} as const;

type FileQuery = { root: LibraryRoot; path: string; download?: "1" };

/** Inline-safe delivery: only PDF and images render as themselves; everything else is plain text or a download. */
function sendSafe(reply: FastifyReply, absPath: string, download: boolean) {
  const ext = extname(absPath).slice(1).toLowerCase();
  const name = basename(absPath);
  const encoded = encodeURIComponent(name);
  const mime = MIME[ext];
  reply.header("Cache-Control", "private, max-age=300");
  if (download || !mime) {
    reply.header("Content-Type", download ? "application/octet-stream" : "text/plain; charset=utf-8");
    reply.header("Content-Disposition", `${download ? "attachment" : "inline"}; filename*=UTF-8''${encoded}`);
  } else {
    reply.header("Content-Type", mime);
    reply.header("Content-Disposition", `inline; filename*=UTF-8''${encoded}`);
  }
  // Same-origin embedding for the viewer; never scriptable (Chrome's PDF viewer breaks under CSP sandbox).
  reply.header("X-Frame-Options", "SAMEORIGIN");
  if (ext !== "pdf")
    reply.header("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self' data:; font-src 'self' data:; style-src 'unsafe-inline'");
  reply.header("Content-Length", statSync(absPath).size);
  return reply.send(createReadStream(absPath));
}

// A whole OneDrive folder downloaded as a zip can be big.
const MAX_UPLOAD_BYTES = 1_000_000_000;

interface InboxRow {
  id: string;
  name: string;
  size: number;
  created_at: string;
  excerpt: string;
  links_json: string;
  suggestion_json: string | null;
}

const toInboxItem = (r: InboxRow): InboxItem => ({
  id: r.id,
  name: r.name,
  size: r.size,
  createdAt: r.created_at,
  preview: previewMode(extname(r.name).slice(1).toLowerCase(), r.size),
  excerpt: r.excerpt,
  links: JSON.parse(r.links_json) as InboxItem["links"],
  suggestion: r.suggestion_json ? (JSON.parse(r.suggestion_json) as LibrarySuggestion) : null,
});

/** "a.pdf" → "a (2).pdf" until the name is free. */
function freeName(dir: string, name: string): string {
  if (!existsSync(join(dir, name))) return name;
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) if (!existsSync(join(dir, `${stem} (${i})${ext}`))) return `${stem} (${i})${ext}`;
}

export function registerLibraryRoutes(
  app: FastifyInstance,
  config: AppConfig,
  db: Database.Database,
): { index: (fresh?: boolean) => LibraryIndex; dataDir: string } {
  const dataDir = config.dataDir === ":memory:" ? mkdtempSync(join(tmpdir(), "nocturne-data-")) : resolve(config.dataDir);
  const inboxDir = join(dataDir, "inbox");
  const roots: LibraryRoots = {
    courses: config.coursesPath ? resolve(config.coursesPath) : "",
    vault: config.vaultPath ? resolve(config.vaultPath) : "",
    vaultCoursesDir: config.vaultCoursesDir,
    vaultName: config.vaultName,
    inbox: inboxDir,
    kindOf: (path) => kindOverrides().get(path),
  };
  mkdirSync(inboxDir, { recursive: true });
  const previewDir = join(dataDir, "previews");

  const kindOverrides = () =>
    new Map((db.prepare("SELECT path, kind FROM library_file_meta").all() as { path: string; kind: LibraryFileKind }[]).map((r) => [r.path, r.kind]));
  let cache: { at: number; index: LibraryIndex } | null = null;
  const index = (force = false) => {
    if (force || !cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), index: buildIndex(roots) };
    return cache.index;
  };

  const inboxCount = () => (db.prepare("SELECT COUNT(*) AS n FROM library_inbox WHERE status = 'pending'").get() as { n: number }).n;
  const linksOf = (id: string): LibraryLink[] =>
    (
      db.prepare("SELECT id, url, label, source_path, created_at FROM library_links WHERE unit_id = ? ORDER BY created_at, rowid").all(id) as {
        id: string;
        url: string;
        label: string;
        source_path: string | null;
        created_at: string;
      }[]
    ).map((r) => ({ id: r.id, url: r.url, label: r.label, sourcePath: r.source_path, createdAt: r.created_at }));

  const datesOf = (id: string): UnitDates => {
    const r = db.prepare("SELECT starts_on, ends_on FROM unit_dates WHERE unit_id = ?").get(id) as
      { starts_on: string | null; ends_on: string | null } | undefined;
    return { startsOn: r?.starts_on ?? null, endsOn: r?.ends_on ?? null };
  };

  /** Overview + each unit's aller/retour dates (the "missing" dots only concern started units). */
  const overview = (fresh = false) => {
    const o = index(fresh).overview;
    const dates = new Map(
      (db.prepare("SELECT unit_id, starts_on, ends_on FROM unit_dates").all() as { unit_id: string; starts_on: string | null; ends_on: string | null }[]).map(
        (r) => [r.unit_id, r],
      ),
    );
    return {
      ...o,
      groups: o.groups.map((g) => ({
        ...g,
        units: g.units.map((u) => ({ ...u, startsOn: dates.get(u.id)?.starts_on ?? null, endsOn: dates.get(u.id)?.ends_on ?? null })),
      })),
      inboxCount: inboxCount(),
    };
  };
  app.get("/api/library", async () => overview());

  app.post("/api/library/rescan", async () => overview(true));

  app.get<{ Params: { id: string } }>(
    "/api/library/units/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } } } } },
    async (req, reply) => {
      const unit = index().units.get(req.params.id);
      if (unit)
        return {
          ...unit,
          links: linksOf(unit.id),
          dates: datesOf(unit.id),
          deadlines: queryDeadlines(db, "unit_id = ?", [unit.id]),
          exams: listExams(db, "e.id IN (SELECT exam_id FROM exam_units WHERE unit_id = ?)", [unit.id]).map(({ id, title, kind, startsAt }) => ({
            id,
            title,
            kind,
            startsAt,
          })),
        } satisfies LibraryUnit;
      return reply.code(404).send({ error: "Unit not found." });
    },
  );

  app.get<{ Querystring: { q: string } }>(
    "/api/library/search",
    { schema: { querystring: { type: "object", required: ["q"], properties: { q: { type: "string", maxLength: 200 } } } } },
    async (req) => searchIndex(index(), req.query.q),
  );

  app.get<{ Querystring: FileQuery }>("/api/library/file", { schema: { querystring: fileQuery } }, async (req, reply) => {
    const abs = safeResolve(rootDir(roots, req.query.root), req.query.path);
    if (!abs) return reply.code(404).send({ error: "File not found." });
    return sendSafe(reply, abs, req.query.download === "1");
  });

  // Office documents → PDF through Gotenberg (LibreOffice), cached on disk by path + size + mtime.
  let queue: Promise<unknown> = Promise.resolve();
  app.get<{ Querystring: FileQuery }>("/api/library/preview", { schema: { querystring: fileQuery } }, async (req, reply) => {
    const abs = safeResolve(rootDir(roots, req.query.root), req.query.path);
    if (!abs) return reply.code(404).send({ error: "File not found." });
    const st = statSync(abs);
    if (!config.gotenbergUrl) return reply.code(501).send({ error: "Document conversion is not configured (GOTENBERG_URL)." });
    if (st.size > MAX_OFFICE_BYTES) return reply.code(413).send({ error: "File too large to preview." });

    const key = createHash("sha256").update(`${req.query.root}\0${req.query.path}\0${st.size}\0${st.mtimeMs}`).digest("hex").slice(0, 32);
    const out = join(previewDir, `${key}.pdf`);
    if (!existsSync(out)) {
      const job = queue.then(async () => {
        if (existsSync(out)) return;
        const form = new FormData();
        form.append("files", new Blob([await readFile(abs)]), basename(abs));
        const res = await fetch(`${config.gotenbergUrl.replace(/\/$/, "")}/forms/libreoffice/convert`, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(120_000),
        });
        if (!res.ok) throw new Error(`Conversion failed (${res.status}).`);
        mkdirSync(previewDir, { recursive: true });
        writeFileSync(out, Buffer.from(await res.arrayBuffer()));
      });
      queue = job.catch(() => undefined);
      try {
        await job;
      } catch (err) {
        req.log.warn({ err }, "office preview failed");
        return reply.code(502).send({ error: "The document could not be converted." });
      }
    }
    reply.header("X-Frame-Options", "SAMEORIGIN");
    reply.header("Content-Type", "application/pdf");
    reply.header("Cache-Control", "private, max-age=3600");
    reply.header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(basename(abs, extname(abs)))}.pdf`);
    return reply.send(createReadStream(out));
  });

  /* ── Import: inbox, filing, links ─────────────────────────── */

  // preservePath: a dropped folder sends "Prosit 7/x.pdf"; the path is only a hint, files are stored by base name.
  void app.register(multipart, { preservePath: true, limits: { fileSize: MAX_UPLOAD_BYTES, files: 200, fields: 10 } });

  const linkStmt = db.prepare(
    "INSERT INTO library_links (id, unit_id, url, label, source_path, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(unit_id, url) DO UPDATE SET label = CASE WHEN library_links.label = '' THEN excluded.label ELSE library_links.label END",
  );

  /** Moves an inbox file into the course folder of (group, unit) and attaches its links to the unit. */
  function fileItem(id: string, group: number | null, unit: number | null, rename?: string, kind?: LibraryFileKind) {
    const row = db.prepare("SELECT * FROM library_inbox WHERE id = ? AND status = 'pending'").get(id) as InboxRow | undefined;
    if (!row) return null;
    if (!roots.courses) throw Object.assign(new Error("The course folder is not configured (COURSES_PATH)."), { statusCode: 501 });
    const src = join(inboxDir, id, row.name);
    const folderRel = targetFolder(index(), group, unit);
    const destDir = resolve(roots.courses, folderRel);
    if (!destDir.startsWith(resolve(roots.courses) + sep)) throw Object.assign(new Error("Invalid destination."), { statusCode: 400 });
    mkdirSync(destDir, { recursive: true });
    const name = freeName(destDir, safeFileName(rename || row.name));
    // copy + unlink: the inbox and the course folder are usually different mounts (rename would fail with EXDEV)
    copyFileSync(src, join(destDir, name));
    rmSync(join(inboxDir, id), { recursive: true, force: true });
    const relPath = `${folderRel}/${name}`;
    const uid = unitId(group, unit);
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare("UPDATE library_inbox SET status = 'filed', filed_path = ? WHERE id = ?").run(relPath, id);
      const sug = row.suggestion_json ? (JSON.parse(row.suggestion_json) as LibrarySuggestion) : null;
      const k = kind ?? sug?.kind;
      if (k && k !== fileKind(name, extname(name).slice(1).toLowerCase()))
        db.prepare("INSERT OR REPLACE INTO library_file_meta (path, kind) VALUES (?, ?)").run(relPath, k);
      for (const l of JSON.parse(row.links_json) as { url: string; label: string }[]) linkStmt.run(randomUUID(), uid, l.url, l.label, relPath, now);
    })();
    index(true);
    return { path: relPath, unitId: uid };
  }

  app.get("/api/library/inbox", async () =>
    (db.prepare("SELECT * FROM library_inbox WHERE status = 'pending' ORDER BY created_at DESC").all() as InboxRow[]).map(toInboxItem),
  );

  /** Upload one or more files. With ?unit=<id> they are filed straight into that unit; otherwise they wait in the inbox. */
  app.post<{ Querystring: { unit?: string; keepZip?: boolean } }>(
    "/api/library/inbox",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { unit: { type: "string", pattern: "^[a-z0-9-]{1,40}$" }, keepZip: { type: "boolean" } },
        },
      },
    },
    async (req, reply) => {
      if (!req.isMultipart()) return reply.code(415).send({ error: "Send the files as multipart/form-data." });
      const target = req.query.unit ? /^(?:b(\d+)|nogroup)-(?:u(\d+)|general)$/.exec(req.query.unit) : null;
      if (req.query.unit && !target) return reply.code(400).send({ error: "Unknown unit." });
      const created: InboxItem[] = [];
      const filed: { path: string; unitId: string }[] = [];
      let skipped = 0;
      /** One file on disk in inbox/<id>/: read it, suggest a place, then keep it in the inbox or file it. */
      const ingest = async (id: string, name: string, hint: string) => {
        const abs = join(inboxDir, id, name);
        const { text, links } = await extractDocument(abs);
        // The path it came with ("Bloc 2/Prosit 7/sujet.pdf" from a zip or a dropped folder) helps the guess.
        const sug = suggest(index(), hint.replace(/[_+]+/g, " "), text); // "OneDrive_1_Bloc 2" → "OneDrive 1 Bloc 2"
        const row: InboxRow = {
          id,
          name,
          size: statSync(abs).size,
          created_at: new Date().toISOString(),
          excerpt: text.slice(0, 600),
          links_json: JSON.stringify(links),
          suggestion_json: JSON.stringify(sug),
        };
        db.prepare(
          "INSERT INTO library_inbox (id, name, size, created_at, excerpt, links_json, suggestion_json) VALUES (@id, @name, @size, @created_at, @excerpt, @links_json, @suggestion_json)",
        ).run(row);
        if (target) {
          const res = fileItem(id, target[1] ? Number(target[1]) : null, target[2] ? Number(target[2]) : null);
          if (res) filed.push(res);
        } else created.push(toInboxItem(row));
      };
      for await (const part of req.files()) {
        const id = randomUUID();
        // Dropped folders send "Prosit 7/sujet.pdf": keep the path as a hint, store the base name only.
        const hint = String(part.filename ?? "")
          .replace(/\\/g, "/")
          .slice(0, 400);
        const name = safeFileName(hint.split("/").pop() || "file");
        mkdirSync(join(inboxDir, id), { recursive: true });
        const abs = join(inboxDir, id, name);
        await pipeline(part.file, createWriteStream(abs));
        if (part.file.truncated) {
          rmSync(join(inboxDir, id), { recursive: true, force: true });
          return reply.code(413).send({ error: `${name} is larger than ${MAX_UPLOAD_BYTES / 1_000_000} MB.` });
        }
        if (/\.zip$/i.test(name) && !req.query.keepZip) {
          // A zip (OneDrive, Teams, Moodle download) is unpacked: every file inside becomes its own item.
          try {
            const ids = new Map<string, string>();
            const out = await unzip(
              abs,
              (zipPath) => {
                const fid = randomUUID();
                ids.set(zipPath, fid);
                return join(inboxDir, fid);
              },
              safeFileName,
            );
            skipped += out.skipped;
            for (const f of out.files) await ingest(ids.get(f.zipPath)!, f.name, `${hint.replace(/\.zip$/i, "")}/${f.zipPath}`);
            rmSync(join(inboxDir, id), { recursive: true, force: true });
            continue;
          } catch {
            // Not a readable zip: keep it as a file.
          }
        }
        await ingest(id, name, hint);
      }
      return { inbox: created, filed, skipped };
    },
  );

  app.post<{ Params: { id: string }; Body: { group: number | null; unit: number | null; name?: string; kind?: LibraryFileKind } }>(
    "/api/library/inbox/:id/file",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", format: "uuid" } } },
        body: {
          type: "object",
          required: ["group", "unit"],
          additionalProperties: false,
          properties: {
            group: { type: ["integer", "null"], minimum: 0, maximum: 99 },
            unit: { type: ["integer", "null"], minimum: 0, maximum: 99 },
            name: { type: "string", minLength: 1, maxLength: 180 },
            kind: {
              type: "string",
              enum: ["subject", "aller", "return", "workshop", "past_exam", "slides", "document", "notebook", "image", "code", "data", "archive", "other"],
            },
          },
        },
      },
    },
    async (req, reply) => {
      const res = fileItem(req.params.id, req.body.group, req.body.unit, req.body.name, req.body.kind);
      return res ?? reply.code(404).send({ error: "Item not found." });
    },
  );

  /** Files every pending item whose suggestion is confident. */
  app.post("/api/library/inbox/file-confident", async () => {
    const rows = db.prepare("SELECT * FROM library_inbox WHERE status = 'pending'").all() as InboxRow[];
    const filed = [];
    for (const r of rows) {
      const s = r.suggestion_json ? (JSON.parse(r.suggestion_json) as LibrarySuggestion) : null;
      if (s?.confidence === "high" && s.unit !== null) {
        const res = fileItem(r.id, s.group, s.unit);
        if (res) filed.push(res);
      }
    }
    return { filed };
  });

  app.delete<{ Params: { id: string } }>(
    "/api/library/inbox/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } } },
    async (req, reply) => {
      const r = db.prepare("UPDATE library_inbox SET status = 'dismissed' WHERE id = ? AND status = 'pending'").run(req.params.id);
      if (!r.changes) return reply.code(404).send({ error: "Item not found." });
      rmSync(join(inboxDir, req.params.id), { recursive: true, force: true });
      return { ok: true };
    },
  );

  app.post<{ Params: { id: string }; Body: { url: string; label?: string } }>(
    "/api/library/units/:id/links",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } } },
        body: {
          type: "object",
          required: ["url"],
          additionalProperties: false,
          properties: { url: { type: "string", pattern: "^https?://", maxLength: 2000 }, label: { type: "string", maxLength: 200 } },
        },
      },
    },
    async (req) => {
      linkStmt.run(randomUUID(), req.params.id, req.body.url, req.body.label ?? "", null, new Date().toISOString());
      return linksOf(req.params.id);
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/library/links/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } } },
    async (req, reply) => {
      const r = db.prepare("DELETE FROM library_links WHERE id = ?").run(req.params.id);
      return r.changes ? { ok: true } : reply.code(404).send({ error: "Link not found." });
    },
  );

  app.put<{ Body: { path: string; kind: LibraryFileKind } }>(
    "/api/library/file-kind",
    {
      schema: {
        body: {
          type: "object",
          required: ["path", "kind"],
          additionalProperties: false,
          properties: {
            path: { type: "string", minLength: 1, maxLength: 1024 },
            kind: {
              type: "string",
              enum: ["subject", "aller", "return", "workshop", "past_exam", "slides", "document", "notebook", "image", "code", "data", "archive", "other"],
            },
          },
        },
      },
    },
    async (req, reply) => {
      if (!safeResolve(roots.courses, req.body.path)) return reply.code(404).send({ error: "File not found." });
      db.prepare("INSERT OR REPLACE INTO library_file_meta (path, kind) VALUES (?, ?)").run(req.body.path, req.body.kind);
      index(true);
      return { ok: true };
    },
  );

  const DAY = { type: ["string", "null"], pattern: "^(\\d{4}-\\d{2}-\\d{2})?$" } as const;
  app.put<{ Params: { id: string }; Body: { startsOn: string | null; endsOn: string | null } }>(
    "/api/library/units/:id/dates",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } } },
        body: { type: "object", required: ["startsOn", "endsOn"], additionalProperties: false, properties: { startsOn: DAY, endsOn: DAY } },
      },
    },
    async (req, reply) => {
      const s = req.body.startsOn || null;
      const e = req.body.endsOn || null;
      if (s && e && e < s) return reply.code(400).send({ error: "The return date is before the start date." });
      if (!s && !e) db.prepare("DELETE FROM unit_dates WHERE unit_id = ?").run(req.params.id);
      else db.prepare("INSERT OR REPLACE INTO unit_dates (unit_id, starts_on, ends_on, origin) VALUES (?, ?, ?, 'user')").run(req.params.id, s, e);
      return datesOf(req.params.id);
    },
  );

  /** Everything dated, for the timeline: exams, deliverables, unit periods, boss due dates. */
  app.get("/api/timeline", async () => {
    const idx = index();
    const label = (id: string | null) => {
      const u = id ? idx.units.get(id) : undefined;
      return u ? [u.label, u.title].filter(Boolean).join(" — ") : null;
    };
    const items: TimelineItem[] = [];
    for (const e of listExams(db))
      items.push({
        id: e.id,
        kind: "exam",
        title: e.title,
        subtitle:
          [
            e.room,
            e.unitIds
              .map((u) => idx.units.get(u)?.label)
              .filter(Boolean)
              .join(", "),
          ]
            .filter(Boolean)
            .join(" · ") || null,
        start: e.startsAt,
        end: e.durationMin ? new Date(Date.parse(e.startsAt) + e.durationMin * 60_000).toISOString() : null,
        done: Date.parse(e.startsAt) < Date.now(),
        group: e.group,
        unitId: e.unitIds[0] ?? null,
        href: `/exams#${e.id}`,
        meta: e.kind, // the client translates it; room is in the subtitle line
      });
    for (const d of queryDeadlines(db))
      items.push({
        id: d.id,
        kind: "deadline",
        title: d.title,
        subtitle: label(d.unitId ?? null),
        start: d.dueAt,
        end: null,
        done: d.completed,
        group: d.unitId ? (idx.units.get(d.unitId)?.group ?? null) : null,
        unitId: d.unitId ?? null,
        href: d.unitId ? `/courses/${d.unitId}` : "/deadlines",
        meta: d.category,
      });
    for (const r of db.prepare("SELECT unit_id, starts_on, ends_on FROM unit_dates").all() as {
      unit_id: string;
      starts_on: string | null;
      ends_on: string | null;
    }[]) {
      const u = idx.units.get(r.unit_id);
      const start = r.starts_on ?? r.ends_on;
      const m = /^b(\d+)-u(\d+)$/.exec(r.unit_id);
      if (!start) continue;
      items.push({
        id: `unit:${r.unit_id}`,
        kind: "unit",
        title: u?.label || (m ? `${idx.overview.unitWord} ${m[2]}` : r.unit_id),
        subtitle: u?.title || null,
        start,
        end: r.starts_on && r.ends_on ? r.ends_on : null,
        done: Boolean(r.ends_on && r.ends_on < new Date().toISOString().slice(0, 10)),
        group: u?.group ?? (m ? Number(m[1]) : null),
        unitId: r.unit_id,
        href: `/courses/${r.unit_id}`,
        meta: u?.status ?? null,
      });
    }
    const examBosses = new Set(
      listExams(db)
        .map((e) => e.bossId)
        .filter(Boolean),
    );
    for (const b of listBosses(db))
      if (b.dueAt && !examBosses.has(b.id))
        items.push({
          id: b.id,
          kind: "boss",
          title: b.title,
          subtitle: null,
          start: b.dueAt,
          end: null,
          done: b.defeated,
          group: null,
          unitId: null,
          href: "/bosses",
          meta: `${b.currentHp}/${b.maxHp}`,
        });
    return items.sort((a, b) => a.start.localeCompare(b.start));
  });

  /** Past exam papers of a block (every unit of the group), for the exams page. */
  app.get<{ Querystring: { group: number } }>(
    "/api/library/past-exams",
    { schema: { querystring: { type: "object", required: ["group"], properties: { group: { type: "integer", minimum: 0, maximum: 99 } } } } },
    async (req) =>
      [...index().units.values()]
        .filter((u) => u.group === req.query.group)
        .flatMap((u) => u.files.filter((f) => f.kind === "past_exam").map((f) => ({ ...f, unitId: u.id, unitLabel: u.label }))),
  );
  /** An exam's parts, each with its grade and its past papers; the papers no part claims apart. */
  /** The exam's parts and past papers, each paper read: its subject, session, date and questions. */
  app.get<{ Params: { id: string } }>("/api/exams/:id/parts", async (req) => {
    const { parts, otherPapers } = examParts(db, index(), req.params.id);
    const withInfo = async <T extends { path: string; name: string }>(list: T[]) =>
      Promise.all(list.map(async (p) => ({ ...p, info: (await readPaper(resolve(roots.courses, p.path), p.name)).info })));
    return {
      parts: await Promise.all(parts.map(async (p) => ({ ...p, papers: await withInfo(p.papers) }))),
      otherPapers: await withInfo(otherPapers),
    };
  });
  /* ── File operations (course folder only; the vault stays read-only) ── */

  const TRASH = ".corbeille"; // hidden from the index (dot folder)
  const relOf = (abs: string) =>
    abs
      .slice(realpathSync(roots.courses).length + 1)
      .split(sep)
      .join("/");
  /** Moves within the course folder and keeps the file's metadata (type, link sources) attached. */
  const moveCourseFile = (fromAbs: string, toDir: string, name: string) => {
    mkdirSync(toDir, { recursive: true });
    const dest = join(toDir, freeName(toDir, name));
    renameSync(fromAbs, dest); // same mount: a real move
    const from = relOf(fromAbs);
    const to = relOf(dest);
    db.transaction(() => {
      db.prepare("UPDATE library_file_meta SET path = ? WHERE path = ?").run(to, from);
      db.prepare("UPDATE library_links SET source_path = ? WHERE source_path = ?").run(to, from);
    })();
    index(true);
    return to;
  };
  const courseFile = (path: string) => {
    if (!roots.courses) throw Object.assign(new Error("The course folder is not configured (COURSES_PATH)."), { statusCode: 501 });
    const abs = safeResolve(roots.courses, path);
    if (!abs) throw Object.assign(new Error("File not found."), { statusCode: 404 });
    return abs;
  };
  const pathSchema = { type: "string", minLength: 1, maxLength: 1000 } as const;

  /** The whole unit as one zip: its course files and its notes (notes under "Notes/"). */
  app.get<{ Params: { id: string } }>(
    "/api/library/units/:id/zip",
    { schema: { params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } } } } },
    async (req, reply) => {
      const unit = index().units.get(req.params.id);
      if (!unit) return reply.code(404).send({ error: "Unit not found." });
      const zip = new yazl.ZipFile();
      const used = new Set<string>();
      const add = (root: string, rel: string, inZip: string) => {
        const abs = root ? safeResolve(root, rel) : null;
        if (!abs || used.has(inZip)) return;
        used.add(inZip);
        zip.addFile(abs, inZip, { compress: !/\.(zip|png|jpe?g|gif|webp|mp4|mp3|pdf|pptx|docx|xlsx)$/i.test(inZip) });
      };
      const base = unit.folder ? `${unit.folder}/` : "";
      for (const f of unit.files) add(roots.courses, f.path, f.path.startsWith(base) ? f.path.slice(base.length) : f.name);
      for (const n of unit.notes) add(roots.vault, n.path, `Notes/${basename(n.path)}`);
      zip.end();
      const name = [unit.label, unit.title].filter(Boolean).join(" - ") || "unit";
      reply.header("Content-Type", "application/zip");
      reply.header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name.replace(/[\\/:*?"<>|]/g, " "))}.zip`);
      return reply.send(zip.outputStream);
    },
  );

  app.post<{ Body: { path: string; unitId: string } }>(
    "/api/library/files/move",
    {
      schema: {
        body: {
          type: "object",
          required: ["path", "unitId"],
          additionalProperties: false,
          properties: { path: pathSchema, unitId: { type: "string", pattern: "^(b\\d+|nogroup)-(u\\d+|general)$" } },
        },
      },
    },
    async (req) => {
      const abs = courseFile(req.body.path);
      const m = /^(?:b(\d+)|nogroup)-(?:u(\d+)|general)$/.exec(req.body.unitId)!;
      const folder = resolve(roots.courses, targetFolder(index(), m[1] ? Number(m[1]) : null, m[2] ? Number(m[2]) : null));
      if (!folder.startsWith(resolve(roots.courses) + sep)) throw Object.assign(new Error("Invalid destination."), { statusCode: 400 });
      return { path: moveCourseFile(abs, folder, basename(abs)) };
    },
  );

  app.post<{ Body: { path: string; name: string } }>(
    "/api/library/files/rename",
    {
      schema: {
        body: {
          type: "object",
          required: ["path", "name"],
          additionalProperties: false,
          properties: { path: pathSchema, name: { type: "string", minLength: 1, maxLength: 180 } },
        },
      },
    },
    async (req) => {
      const abs = courseFile(req.body.path);
      let name = safeFileName(req.body.name);
      if (!extname(name) && extname(abs)) name += extname(abs); // keep the extension if it was left out
      if (name === basename(abs)) return { path: req.body.path };
      return { path: moveCourseFile(abs, dirname(abs), name) };
    },
  );

  /** To the hidden trash folder, never deleted outright: the answer carries what "undo" needs. */
  app.post<{ Body: { path: string } }>(
    "/api/library/files/trash",
    { schema: { body: { type: "object", required: ["path"], additionalProperties: false, properties: { path: pathSchema } } } },
    async (req) => {
      const abs = courseFile(req.body.path);
      const from = relOf(abs);
      const day = new Date().toISOString().slice(0, 10);
      const to = moveCourseFile(abs, join(realpathSync(roots.courses), TRASH, day, dirname(from)), basename(abs));
      return { trashPath: to, originalPath: from };
    },
  );

  app.post<{ Body: { trashPath: string; originalPath: string } }>(
    "/api/library/files/restore",
    {
      schema: {
        body: {
          type: "object",
          required: ["trashPath", "originalPath"],
          additionalProperties: false,
          properties: { trashPath: pathSchema, originalPath: pathSchema },
        },
      },
    },
    async (req, reply) => {
      if (!req.body.trashPath.startsWith(`${TRASH}/`)) return reply.code(400).send({ error: "Not in the trash." });
      const abs = courseFile(req.body.trashPath);
      const dest = resolve(realpathSync(roots.courses), req.body.originalPath);
      if (!dest.startsWith(realpathSync(roots.courses) + sep) || req.body.originalPath.startsWith(TRASH))
        return reply.code(400).send({ error: "Invalid destination." });
      return { path: moveCourseFile(abs, dirname(dest), basename(dest)) };
    },
  );

  return { index: (fresh?: boolean) => index(fresh), dataDir };
}
