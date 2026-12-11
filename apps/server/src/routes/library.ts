import type { LibraryRoot } from "@nocturne/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import type { AppConfig } from "../config.js";
import { buildIndex, MIME, rootDir, safeResolve, searchIndex, type LibraryIndex, type LibraryRoots } from "../services/library.js";

const CACHE_MS = 60_000;
const MAX_OFFICE_BYTES = 60_000_000;

const fileQuery = {
  type: "object",
  required: ["root", "path"],
  additionalProperties: false,
  properties: {
    root: { type: "string", enum: ["courses", "vault"] },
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
  if (ext !== "pdf") reply.header("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  reply.header("Content-Length", statSync(absPath).size);
  return reply.send(createReadStream(absPath));
}

export function registerLibraryRoutes(app: FastifyInstance, config: AppConfig) {
  const roots: LibraryRoots = {
    courses: config.coursesPath ? resolve(config.coursesPath) : "",
    vault: config.vaultPath ? resolve(config.vaultPath) : "",
    vaultCoursesDir: config.vaultCoursesDir,
    vaultName: config.vaultName,
  };
  const previewDir = resolve(config.dataDir === ":memory:" ? "./data" : config.dataDir, "previews");

  let cache: { at: number; index: LibraryIndex } | null = null;
  const index = (force = false) => {
    if (force || !cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), index: buildIndex(roots) };
    return cache.index;
  };

  app.get("/api/library", async () => index().overview);

  app.post("/api/library/rescan", async () => index(true).overview);

  app.get<{ Params: { id: string } }>(
    "/api/library/units/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } } } } },
    async (req, reply) => {
      const unit = index().units.get(req.params.id);
      return unit ?? reply.code(404).send({ error: "Unit not found." });
    }
  );

  app.get<{ Querystring: { q: string } }>(
    "/api/library/search",
    { schema: { querystring: { type: "object", required: ["q"], properties: { q: { type: "string", maxLength: 200 } } } } },
    async (req) => searchIndex(index(), req.query.q)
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
}
