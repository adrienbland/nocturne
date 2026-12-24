import type { ReadingBook, ReadingFile, ReadingMood, ReadingSettings, ReadingSheet, ReadingStatus, ReadingStep } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { createWriteStream, rmSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Catalogue, GENRES, type Question, TYPES } from "../services/reading-catalogue.js";
import { ReadingFiles } from "../services/reading-files.js";
import { type Change, Reading } from "../services/reading.js";
import type { Hub } from "./module.js";

/**
 * Readings. What is followed and how far, with the public catalogue behind it. No chapter is fetched,
 * framed or relayed from anywhere: links are bookmarks, and the reader opens the user's own files only.
 */
const STATUS = { type: "string", enum: ["reading", "planned", "paused", "dropped", "done"] } as const;
const NUM = { type: "integer", minimum: 1 } as const;
const CHAPTER = { type: "number", minimum: 0, maximum: 99_999 } as const;
const ONE = { type: "object", required: ["id"], properties: { id: NUM } } as const;
const FILE = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[0-9a-f-]{36}$" }, n: { type: "integer", minimum: 0, maximum: 5000 } } } as const;
const body = <P extends object>(properties: P, required: string[] = []) => ({ type: "object", additionalProperties: false, required, properties }) as const;
const many = (enumOf: readonly string[]) => ({ type: "array", maxItems: 12, items: { type: "string", enum: enumOf } }) as const;

type Id = { Params: { id: number } };
type FileId = { Params: { id: string } };

export function registerReadingRoutes(hub: Hub) {
  const { app, db, bus } = hub;
  const catalogue = new Catalogue(db, hub.dataDir, undefined, process.env.NODE_ENV === "test" ? 0 : undefined);
  const reading = new Reading(db, bus, catalogue, (msg, e) => app.log.warn({ err: String(e) }, msg));
  const files = new ReadingFiles(db, hub.dataDir);

  const run = async <T>(reply: FastifyReply, f: () => Promise<T> | T) => {
    try {
      return await f();
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (!status) throw e;
      return reply.code(status).send({ error: (e as Error).message });
    }
  };

  app.get("/api/reading", async () => reading.state());
  app.put<{ Body: Partial<ReadingSettings> }>(
    "/api/reading/settings",
    { schema: { body: body({ adult: { type: "boolean" }, habit: { type: ["string", "null"], maxLength: 64 }, minutes: { type: "number", minimum: 0.5, maximum: 60 }, notify: { type: "boolean" } }) } },
    async (req) => (reading.saveSettings(req.body), reading.settings()),
  );

  /* ── Series ── */

  app.post<{ Body: { catalogId?: number | null; title?: string; status?: ReadingStatus; chapter?: number } }>(
    "/api/reading/series",
    { schema: { body: body({ catalogId: { type: ["integer", "null"] }, title: { type: "string", maxLength: 200 }, status: STATUS, chapter: CHAPTER }) } },
    async (req, reply) => run(reply, () => reading.add(req.body)),
  );
  app.patch<Id & { Body: Change }>(
    "/api/reading/series/:id",
    {
      schema: {
        params: ONE,
        body: body({
          title: { type: "string", minLength: 1, maxLength: 200 },
          status: STATUS,
          score: { type: ["integer", "null"], minimum: 1, maximum: 10 },
          mood: { type: ["string", "null"], enum: ["cosy", "thrill", "laugh", "tears", "dark", "epic", null] satisfies (ReadingMood | null)[] },
          notes: { type: "string", maxLength: 20_000 },
          link: { type: ["string", "null"], maxLength: 1000 },
          mute: { type: "boolean" },
          officialOnly: { type: "boolean" },
          shelves: { type: "array", maxItems: 50, items: NUM },
        }),
      },
    },
    async (req, reply) => run(reply, () => reading.change(req.params.id, req.body)),
  );
  app.delete<Id>("/api/reading/series/:id", { schema: { params: ONE } }, async (req, reply) => run(reply, () => (reading.remove(req.params.id), { ok: true })));
  app.post<Id & { Body: { catalogId: number } }>("/api/reading/series/:id/tie", { schema: { params: ONE, body: body({ catalogId: NUM }, ["catalogId"]) } }, async (req, reply) => run(reply, () => reading.tie(req.params.id, req.body.catalogId)));
  app.post<Id & { Body: { chapter: number; read?: boolean } }>(
    "/api/reading/series/:id/chapter",
    { schema: { params: ONE, body: body({ chapter: CHAPTER, read: { type: "boolean" } }, ["chapter"]) } },
    async (req, reply) => run(reply, () => reading.go(req.params.id, req.body.chapter, req.body.read)),
  );
  app.post<Id>("/api/reading/log/:id/undo", { schema: { params: ONE } }, async (req, reply) => run(reply, () => reading.undo(req.params.id)));
  app.get("/api/reading/log", async () => reading.history(null, 80));

  const sheet = async (catalogId: number | null, id: number | null): Promise<ReadingSheet> => {
    const s = await reading.sheet(catalogId, id);
    return { ...s, files: s.mine ? files.list(s.mine.id) : [] };
  };
  app.get<Id>("/api/reading/series/:id", { schema: { params: ONE } }, async (req, reply) => run(reply, () => sheet(null, req.params.id)));
  app.get<Id>("/api/reading/catalog/:id", { schema: { params: ONE } }, async (req, reply) => run(reply, () => sheet(req.params.id, null)));
  app.get<Id>("/api/reading/cover/:id", { schema: { params: ONE } }, async (req, reply) => {
    const c = await catalogue.cover(req.params.id);
    if (!c) return reply.code(404).header("Cache-Control", "private, max-age=600").send({ error: "Pas de couverture." });
    return reply.header("Content-Type", c.mime).header("Cache-Control", "private, max-age=2592000").send(c.data);
  });

  app.post<{ Body: { name: string } }>("/api/reading/shelves", { schema: { body: body({ name: { type: "string", minLength: 1, maxLength: 60, pattern: "\\S" } }, ["name"]) } }, async (req) => reading.addShelf(req.body.name));
  app.patch<Id & { Body: { name: string } }>(
    "/api/reading/shelves/:id",
    { schema: { params: ONE, body: body({ name: { type: "string", minLength: 1, maxLength: 60, pattern: "\\S" } }, ["name"]) } },
    async (req, reply) => run(reply, () => (reading.renameShelf(req.params.id, req.body.name), reading.shelves())),
  );
  app.delete<Id>("/api/reading/shelves/:id", { schema: { params: ONE } }, async (req) => (reading.removeShelf(req.params.id), { ok: true }));

  /* ── The catalogue ── */

  app.get("/api/reading/words", async () => ({ genres: GENRES, types: TYPES }));
  app.post<{ Body: Question }>(
    "/api/reading/search",
    {
      schema: {
        body: body({
          text: { type: "string", maxLength: 120 },
          types: many(TYPES),
          genres: many(GENRES),
          tag: { type: "string", maxLength: 80 },
          state: { type: "string", enum: ["any", "over", "going"] },
          year: { type: "string", pattern: "^\\d{4}$" },
          rating: { type: "number", minimum: 0, maximum: 10 },
          order: { type: "string", enum: ["score", "rating", "year", "week_pos", "month3_pos", "date_added", "title"] },
          page: { type: "integer", minimum: 1, maximum: 25 },
        }),
      },
    },
    async (req, reply) => run(reply, () => reading.search(req.body)),
  );
  app.post("/api/reading/check", async (_req, reply) => run(reply, async () => ({ news: await reading.check() })));

  app.get<{ Querystring: { over?: boolean; bold?: boolean; type?: string } }>(
    "/api/reading/suggest",
    { schema: { querystring: { type: "object", additionalProperties: false, properties: { over: { type: "boolean" }, bold: { type: "boolean" }, type: { type: "string", enum: TYPES } } } } },
    async (req) => {
      const s = reading.suggest(req.query);
      return s;
    },
  );
  /** Asked by the page of suggestions when it opens: a few more records, at the catalogue's pace. */
  app.post("/api/reading/suggest/more", async () => (void reading.feed(10), { ok: true }));
  app.put<{ Body: { name: string; hand: number } }>(
    "/api/reading/tastes",
    { schema: { body: body({ name: { type: "string", minLength: 1, maxLength: 80 }, hand: { type: "integer", minimum: -2, maximum: 1 } }, ["name", "hand"]) } },
    async (req) => (reading.setHand(req.body.name, req.body.hand), { ok: true }),
  );
  app.post<Id & { Body: { no: boolean } }>("/api/reading/catalog/:id/refuse", { schema: { params: ONE, body: body({ no: { type: "boolean" } }, ["no"]) } }, async (req) => (reading.refuse(req.params.id, req.body.no), { ok: true }));

  /* ── An open page, a list ── */

  const PAGE = { url: { type: "string", maxLength: 2000 }, title: { type: "string", maxLength: 500 } } as const;
  app.post<{ Body: { url?: string; title?: string } }>("/api/reading/now", { schema: { body: body(PAGE) } }, async (req, reply) => run(reply, () => reading.seen(req.body.url ?? "", req.body.title ?? "")));
  app.post<{ Body: { url: string; title: string; seriesId?: number; catalogId?: number; chapter: number | null } }>(
    "/api/reading/now/confirm",
    { schema: { body: body({ ...PAGE, seriesId: NUM, catalogId: NUM, chapter: { type: ["number", "null"], minimum: 0, maximum: 99_999 } }, ["url", "title", "chapter"]) } },
    async (req, reply) => run(reply, () => reading.confirm(req.body)),
  );
  app.get("/api/reading/import", async () => {
    const rows = reading.importRows();
    if (rows.some((r) => r.state === "waiting")) void reading.match();
    return rows;
  });
  app.post<{ Body: { text: string } }>("/api/reading/import", { bodyLimit: 8_000_000, schema: { body: body({ text: { type: "string", minLength: 1, maxLength: 7_000_000 } }, ["text"]) } }, async (req, reply) =>
    run(reply, () => ({ n: reading.startImport(req.body.text) })),
  );
  app.post<{ Body: { picks: { id: number; catalogId: number | null; skip?: boolean }[] } }>(
    "/api/reading/import/accept",
    { schema: { body: body({ picks: { type: "array", maxItems: 2000, items: body({ id: NUM, catalogId: { type: ["integer", "null"] }, skip: { type: "boolean" } }, ["id", "catalogId"]) } }, ["picks"]) } },
    async (req, reply) => run(reply, () => ({ n: reading.accept(req.body.picks) })),
  );
  app.delete("/api/reading/import", async () => (reading.dropImport(), { ok: true }));

  app.get("/api/reading/stats", async () => reading.stats());

  /* ── The user's own files ── */

  app.get("/api/reading/files", async () => files.list());
  app.post("/api/reading/files", async (req, reply) => {
    if (!req.isMultipart()) return reply.code(415).send({ error: "Envoie les fichiers en multipart/form-data." });
    const work = files.room();
    return run(reply, async () => {
      try {
        const made: ReadingFile[] = [];
        const bad: string[] = [];
        const loose: { path: string; abs: string }[] = [];
        let n = 0;
        for await (const part of req.files()) {
          const path = String(part.filename ?? "").replace(/\\/g, "/").slice(0, 400);
          const abs = join(work, String(n++));
          await pipeline(part.file, createWriteStream(abs, { mode: 0o600 }));
          if (part.file.truncated) throw Object.assign(new Error("Ce fichier est trop lourd."), { status: 413 });
          if (/\.(cbz|zip)$/i.test(path)) {
            // One archive that cannot be read does not lose the others.
            await files.archive(abs, path, path.split("/").at(-2) ?? "").then((l) => made.push(...l), (e: Error) => bad.push(e.message));
            rmSync(abs, { force: true });
          } else if (/\.(jpe?g|png|webp|gif|avif)$/i.test(path)) loose.push({ path, abs });
          else bad.push(`« ${path.split("/").pop()} » : il faut un CBZ, un ZIP ou des images.`);
        }
        const by = new Map<string, typeof loose>();
        for (const l of loose) by.set(l.path.split("/").slice(0, -1).join("/"), [...(by.get(l.path.split("/").slice(0, -1).join("/")) ?? []), l]);
        for (const [dir, l] of by) made.push(files.pictures(l, dir || l[0]!.path));
        if (!made.length) throw Object.assign(new Error(bad[0] ?? "Aucun fichier reçu."), { status: 415 });
        return { files: made, bad };
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    });
  });
  app.get<FileId>("/api/reading/files/:id", { schema: { params: FILE } }, async (req, reply) => run<ReadingBook>(reply, () => files.book(req.params.id)));
  app.get<{ Params: { id: string; n: number } }>("/api/reading/files/:id/pages/:n", { schema: { params: FILE } }, async (req, reply) =>
    run(reply, () => {
      const p = files.page(req.params.id, req.params.n);
      return reply.header("Content-Type", p.mime).header("Content-Length", p.size).header("Cache-Control", "private, max-age=31536000, immutable").send(p.stream);
    }),
  );
  app.patch<FileId & { Body: { title?: string; chapter?: number | null; seriesId?: number | null; page?: number; offset?: number; read?: boolean } }>(
    "/api/reading/files/:id",
    {
      schema: {
        params: FILE,
        body: body({ title: { type: "string", minLength: 1, maxLength: 200 }, chapter: { type: ["number", "null"], minimum: 0, maximum: 99_999 }, seriesId: { type: ["integer", "null"] }, page: { type: "integer", minimum: 0, maximum: 5000 }, offset: { type: "number", minimum: 0, maximum: 1 }, read: { type: "boolean" } }),
      },
    },
    async (req, reply) =>
      run(reply, () => {
        if (req.body.seriesId) reading.row(req.body.seriesId);
        return files.change(req.params.id, req.body);
      }),
  );
  /** The last picture has been turned: the file is read, and its series moves forward. */
  app.post<FileId>("/api/reading/files/:id/finish", { schema: { params: FILE } }, async (req, reply) =>
    run(reply, () => {
      const f = files.change(req.params.id, { read: true, page: 0, offset: 0 });
      let step: ReadingStep | null = null;
      if (f.seriesId && f.chapter !== null && f.chapter > reading.row(f.seriesId).chapter) step = reading.go(f.seriesId, f.chapter);
      return { file: f, step, rpg: step?.rpg ?? null };
    }),
  );
  app.delete<FileId>("/api/reading/files/:id", { schema: { params: FILE } }, async (req, reply) => run(reply, () => (files.remove(req.params.id), { ok: true })));

  hub.every(60, "readings", () => reading.tick());
  // A restart in the afternoon does not wait an hour.
  if (process.env.NODE_ENV !== "test") {
    const t = setTimeout(() => void reading.tick().catch((e) => app.log.warn({ err: String(e) }, "readings")), 90_000);
    t.unref();
    app.addHook("onClose", async () => clearTimeout(t));
  }
}
