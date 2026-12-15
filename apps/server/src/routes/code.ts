import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { resolve } from "node:path";
import type { AppConfig } from "../config.js";
import { CODE_LIMITS, CodeStore, readImport, type CodeLang } from "../services/code.js";
import { safeResolve } from "../services/library.js";
import { TwoFactor } from "../services/totp.js";
import { aiClient, parseJson } from "../services/ai.js";

/** The in-app editor's projects, and running them through the sandboxed runner. */

const LANGS = ["python", "node", "bash", "powershell"] as const;

export function registerCodeRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, dataDir: string) {
  const store = new CodeStore(dataDir);
  const chat = aiClient({
    gatewayUrl: config.aiGatewayUrl,
    gatewayKey: config.aiGatewayKey,
    model: config.aiModel,
    ollamaUrl: config.ollamaUrl,
    ollamaModel: config.ollamaModel,
  });
  const projectText = (files: Record<string, string>) =>
    Object.entries(files)
      .filter(([p]) => p !== ".nocturne.json")
      .map(([p, c]) => `### ${p}\n${c.slice(0, 12_000)}`)
      .join("\n\n")
      .slice(0, 40_000);

  /** Code Forge: a mark out of 100 with what to fix, or the questions of an oral defence (and their marking). */
  app.post<{ Body: { mode: "grade" | "oral" | "answers"; lang: CodeLang; files: Record<string, string>; output?: string; qa?: { q: string; a: string }[] } }>(
    "/api/code/review",
    {
      bodyLimit: 1_000_000,
      schema: {
        body: {
          type: "object",
          required: ["mode", "lang", "files"],
          additionalProperties: false,
          properties: {
            mode: { type: "string", enum: ["grade", "oral", "answers"] },
            lang: { type: "string", enum: [...LANGS] },
            files: { type: "object", additionalProperties: { type: "string" }, maxProperties: CODE_LIMITS.files },
            output: { type: "string", maxLength: 20_000 },
            qa: {
              type: "array",
              maxItems: 10,
              items: { type: "object", required: ["q", "a"], properties: { q: { type: "string", maxLength: 1000 }, a: { type: "string", maxLength: 4000 } } },
            },
          },
        },
      },
    },
    async (req, reply) => {
      if (!chat) return reply.code(503).send({ error: "No AI configured." });
      const code = projectText(req.body.files);
      const sys =
        req.body.mode === "grade"
          ? 'Tu es correcteur d\'école d\'ingénieurs. Note ce projet sur 100 (justesse, lisibilité, structure, robustesse/erreurs, sécurité). Sois exigeant mais juste, en français, tutoiement. JSON : {"score":0-100,"summary":"2 phrases","criteria":[{"name":"…","score":0-20,"comment":"…"}],"fixes":[{"file":"…","line":n|null,"what":"…"}]}'
          : req.body.mode === "oral"
            ? 'Tu es jury de soutenance. Pose 5 questions orales sur CE code : choix d\'architecture, complexité, cas limites, sécurité, alternatives. Questions courtes, précises, en français, tutoiement. JSON : {"questions":["…"]}'
            : 'Tu es jury de soutenance. Évalue chaque réponse de l\'étudiant à tes questions sur son code, sur 20, avec ce qui manquait. Français, tutoiement. JSON : {"score":0-20,"answers":[{"score":0-4,"comment":"…"}],"advice":"…"}';
      const user =
        req.body.mode === "answers"
          ? `${code}\n\n${(req.body.qa ?? []).map((x, i) => `Q${i + 1}. ${x.q}\nRéponse : ${x.a}`).join("\n\n")}`
          : `Langage : ${req.body.lang}\n\n${code}${req.body.output ? `\n\n### Sortie de la dernière exécution\n${req.body.output.slice(0, 4000)}` : ""}`;
      try {
        const { text } = await chat(
          [
            { role: "system", content: sys },
            { role: "user", content: user },
          ],
          { json: true, maxTokens: 3000 },
        );
        return parseJson(text);
      } catch (e) {
        return reply.code(502).send({ error: String((e as Error).message).slice(0, 300) });
      }
    },
  );

  /** The terminal's co-pilot: explains the last screen, may suggest one command (typed, never run). */
  app.post<{ Body: { output: string } }>(
    "/api/ai/terminal",
    { schema: { body: { type: "object", required: ["output"], additionalProperties: false, properties: { output: { type: "string", maxLength: 10_000 } } } } },
    async (req, reply) => {
      if (!chat) return reply.code(503).send({ error: "No AI configured." });
      try {
        const { text } = await chat(
          [
            {
              role: "system",
              content:
                'Tu aides sur un terminal bash d\'un serveur Ubuntu (Docker, homelab). Explique en français, tutoiement, en 3 à 6 phrases, ce qui se passe à la fin de cet écran (surtout une erreur) et comment la régler. Si une commande règle le problème, donne-la (une seule ligne, jamais destructive sans le dire). JSON : {"text":"…","command":"…"|null}',
            },
            { role: "user", content: req.body.output },
          ],
          { json: true, maxTokens: 900 },
        );
        const r = parseJson<{ text: string; command?: string | null }>(text);
        return { text: r.text, command: r.command || undefined };
      } catch (e) {
        return reply.code(502).send({ error: String((e as Error).message).slice(0, 300) });
      }
    },
  );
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
