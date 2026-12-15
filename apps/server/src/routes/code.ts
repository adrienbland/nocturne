import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { resolve } from "node:path";
import type { AppConfig } from "../config.js";
import { CODE_LIMITS, CodeStore, readImport, type CodeLang } from "../services/code.js";
import { safeResolve } from "../services/library.js";
import { TwoFactor } from "../services/totp.js";

/** The in-app editor's projects, and running them through the sandboxed runner. */

const LANGS = ["python", "node", "bash", "powershell"] as const;

export function registerCodeRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, dataDir: string) {
  const store = new CodeStore(dataDir);
  const twoFactor = new TwoFactor(db, config.dataDir);
  const roots = { courses: config.coursesPath ? resolve(config.coursesPath) : "", vault: config.vaultPath ? resolve(config.vaultPath) : "" };

  app.get("/api/code/projects", async () => ({
    projects: store.list(),
    canRun: !!config.runnerUrl && (config.authDisabled || twoFactor.enabled()),
    runner: !!config.runnerUrl,
    twoFactor: twoFactor.enabled(),
  }));

  app.post<{ Body: { name: string; lang?: CodeLang; from?: { root: "courses" | "vault"; path: string } } }>(
    "/api/code/projects",
    {
      schema: {
        body: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: {
            name: { type: "string", minLength: 1, maxLength: 120 },
            lang: { type: "string", enum: [...LANGS] },
            from: {
              type: "object",
              required: ["root", "path"],
              additionalProperties: false,
              properties: { root: { type: "string", enum: ["courses", "vault"] }, path: { type: "string", minLength: 1, maxLength: 1000 } },
            },
          },
        },
      },
    },
    async (req, reply) => {
      let files: Record<string, string> = {};
      let skipped = 0;
      if (req.body.from) {
        const abs = safeResolve(roots[req.body.from.root], req.body.from.path);
        if (!abs) return reply.code(404).send({ error: "File not found." });
        ({ files, skipped } = await readImport(abs));
        if (!Object.keys(files).length) return reply.code(400).send({ error: "No text file to open in the editor.", skipped });
      }
      const project = store.create(req.body.name, files, { lang: req.body.lang, source: req.body.from?.path ?? null });
      return { project, skipped };
    },
  );

  app.get<{ Params: { id: string } }>("/api/code/projects/:id", async (req, reply) => {
    const project = store.meta(req.params.id);
    if (!project) return reply.code(404).send({ error: "Not found." });
    return { project, files: store.files(req.params.id) };
  });

  app.patch<{ Params: { id: string }; Body: { name?: string; lang?: CodeLang; entry?: string } }>(
    "/api/code/projects/:id",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            name: { type: "string", minLength: 1, maxLength: 120 },
            lang: { type: "string", enum: [...LANGS] },
            entry: { type: "string", minLength: 1, maxLength: 240 },
          },
        },
      },
    },
    async (req, reply) => store.update(req.params.id, req.body) ?? reply.code(404).send({ error: "Not found." }),
  );

  app.delete<{ Params: { id: string } }>("/api/code/projects/:id", async (req, reply) =>
    store.remove(req.params.id) ? { deleted: true } : reply.code(404).send({ error: "Not found." }),
  );

  app.put<{ Params: { id: string }; Body: { path: string; content: string } }>(
    "/api/code/projects/:id/file",
    {
      bodyLimit: CODE_LIMITS.fileBytes * 2,
      schema: {
        body: {
          type: "object",
          required: ["path", "content"],
          additionalProperties: false,
          properties: { path: { type: "string", minLength: 1, maxLength: 240 }, content: { type: "string" } },
        },
      },
    },
    async (req, reply) =>
      store.write(req.params.id, req.body.path, req.body.content) ? { saved: true } : reply.code(400).send({ error: "File refused (path or size)." }),
  );

  app.delete<{ Params: { id: string }; Querystring: { path: string } }>("/api/code/projects/:id/file", async (req, reply) =>
    store.remove(req.params.id, req.query.path ?? "") ? { deleted: true } : reply.code(404).send({ error: "Not found." }),
  );

  /** Runs the files the editor holds (saved or not). Needs the two-step login on. */
  app.post<{ Body: { lang: CodeLang; entry: string; files: Record<string, string>; stdin?: string } }>(
    "/api/code/run",
    {
      bodyLimit: 1_000_000,
      schema: {
        body: {
          type: "object",
          required: ["lang", "entry", "files"],
          additionalProperties: false,
          properties: {
            lang: { type: "string", enum: [...LANGS] },
            entry: { type: "string", minLength: 1, maxLength: 240 },
            files: { type: "object", additionalProperties: { type: "string" }, maxProperties: CODE_LIMITS.files },
            stdin: { type: "string", maxLength: 100_000 },
          },
        },
      },
    },
    async (req, reply) => {
      if (!config.runnerUrl) return reply.code(503).send({ error: "No runner configured." });
      if (!config.authDisabled && !twoFactor.enabled()) return reply.code(403).send({ error: "Turn on the two-step login first.", needs2fa: true });
      const files = Object.fromEntries(Object.entries(req.body.files).filter(([p]) => p !== ".nocturne.json"));
      try {
        const res = await fetch(new URL("/run", config.runnerUrl), {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${config.runnerToken}` },
          body: JSON.stringify({ ...req.body, files }),
          signal: AbortSignal.timeout(45_000),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (res.status === 429) return reply.code(429).send({ error: "Two runs already going: try again in a moment." });
        if (!res.ok) return reply.code(400).send({ error: String(data.error ?? "Run refused.") });
        req.log.info({ lang: req.body.lang, files: Object.keys(files).length, exit: data.exitCode, ms: data.ms }, "code run");
        return data;
      } catch (e) {
        req.log.error({ err: e }, "runner unreachable");
        return reply.code(502).send({ error: "The runner is not answering." });
      }
    },
  );
}
