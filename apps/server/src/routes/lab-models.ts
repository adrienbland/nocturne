import type { LabJobId, LabJobInput, LabLines, LabPlayPart, LabSource, LabSourceId, LabVerdict } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { randomUUID } from "node:crypto";
import { getState } from "../lib/state.js";
import { AgentError } from "../services/agent.js";
import { CAPTURE_DEFAULT } from "../services/capture.js";
import { JOBS, jobStates, judge, plug, suggest, uses } from "../services/lab-jobs.js";
import { LabError, Loop, type TrainOrder } from "../services/lab-loop.js";
import type { Sets } from "../services/lab-sets.js";
import { CLOSED, countOf, preview, SOURCES, systemOf, type SourceOptions } from "../services/lab-sources.js";
import type { Hub } from "./module.js";
import { idParams, titleSchema } from "./schemas.js";

/**
 * The fine-tuning of small models, which runs on the server through the host agent: examples made
 * from the hub's own data, trainings, versions, exams, and what each model is plugged into.
 * Whatever starts, stops, installs or removes something on the server needs the admin mode.
 */

const NAME = { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,31}$" } as const;
const MODEL = { type: "string", pattern: "^[\\w.:/-]{1,120}$" } as const;
const IDS = Object.keys(SOURCES) as LabSourceId[];
const sourceParams = { type: "object", required: ["id"], properties: { id: { type: "string", enum: IDS } } } as const;
const jobParams = { type: "object", required: ["job"], properties: { job: { type: "string", enum: JOBS } } } as const;
const options = { units: { type: "array", maxItems: 300, items: { type: "string", maxLength: 100 } }, repo: { type: "string", pattern: "^[\\w.-]{1,100}$" }, assistant: { type: "boolean" } } as const;
const str = (max: number) => ({ type: "string", minLength: 1, maxLength: max, pattern: "\\S" }) as const;
const INPUTS: Record<LabJobId, object> = {
  category: { type: "object", required: ["label", "cents"], additionalProperties: false, properties: { label: str(300), cents: { type: "integer" } } },
  commit: { type: "object", required: ["diff"], additionalProperties: false, properties: { diff: str(400_000) } },
  capture: { type: "object", required: ["text"], additionalProperties: false, properties: { text: str(20_000) } },
  alert: { type: "object", required: ["type", "title"], additionalProperties: false, properties: { type: str(100), title: str(500) } },
  ask: { type: "object", required: ["prompt"], additionalProperties: false, properties: { prompt: str(8000) } },
  review: { type: "object", required: ["diff"], additionalProperties: false, properties: { diff: str(400_000) } },
  ...(Object.fromEntries((["command", "rule", "receipt", "english", "sheet", "quiz", "name", "reply", "mail", "file"] as const).map((j) => [j, { type: "object", required: ["text"], additionalProperties: false, properties: { text: str(20_000) } }])) as Record<"command" | "rule" | "receipt" | "english" | "sheet" | "quiz" | "name" | "reply" | "mail" | "file", object>),
};

export function registerLabModels(hub: Hub, sets: Sets) {
  const { app, db, agent } = hub;
  const loop = new Loop(hub);

  const fail = (reply: FastifyReply, e: unknown) =>
    e instanceof LabError
      ? reply.code(e.status).send({ error: e.message })
      : e instanceof AgentError
        ? reply.code(e.status >= 500 ? 502 : e.status).send({ error: e.message })
        : (app.log.error(e), reply.code(502).send({ error: "L'agent du serveur ne répond pas." }));
  const noAgent = (reply: FastifyReply) => (agent ? false : (reply.code(503).send({ error: "Aucun agent de serveur n'est configuré.", noAgent: true }), true));
  const missing = (reply: FastifyReply) => reply.code(404).send({ error: "Introuvable." });
  /** Runs `f` and turns what goes wrong into an answer. */
  const safely = async <T>(reply: FastifyReply, f: () => Promise<T> | T) => {
    try {
      return await f();
    } catch (e) {
      return fail(reply, e);
    }
  };

  /* ── What the hub already holds ── */

  const context = () => ({ db, agent, notes: (({ root, folder }) => ({ root, folder }))({ ...CAPTURE_DEFAULT, ...getState<Partial<typeof CAPTURE_DEFAULT>>(db, "capture.to", {}) }) });
  // The whole folder of notes, not only where the captures land: that is where the person's own filing is.
  const everywhere = () => ({ ...context(), notes: { ...context().notes, folder: "" } });
  const madeFrom = (id: LabSourceId) => db.prepare("SELECT s.dataset_id id, (SELECT COUNT(*) FROM lab_rows WHERE dataset_id = s.dataset_id) rows FROM lab_sources s WHERE s.source = ? ORDER BY s.rowid DESC LIMIT 1").get(id) as { id: string; rows: number } | undefined;

  app.get("/api/lab/sources", async (): Promise<LabSource[]> => IDS.map((id) => ({ id, job: SOURCES[id], count: countOf(db, id), dataset: madeFrom(id) ?? null })));
  app.post<{ Params: { id: LabSourceId }; Body: SourceOptions }>("/api/lab/sources/:id/preview", { schema: { params: sourceParams, body: { type: "object", additionalProperties: false, properties: options } } }, async (req, reply) => {
    const { id } = req.params;
    // Code of every repository, notes of every folder: as closed as the files themselves.
    if (CLOSED.includes(id) && (noAgent(reply) || hub.needAdmin(req, reply))) return;
    const set = madeFrom(id);
    return safely(reply, () => preview(everywhere(), id, req.body, set ? sets.known(set.id) : undefined));
  });
  /** Makes the set, or completes it: the same reading as the preview, minus what was refused, with what was corrected. */
  app.post<{ Params: { id: LabSourceId }; Body: SourceOptions & { name: string; into?: string; drop?: string[]; fix?: Record<string, string> } }>(
    "/api/lab/sources/:id",
    {
      bodyLimit: 4_000_000,
      schema: {
        params: sourceParams,
        body: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: { ...options, name: titleSchema, into: { type: "string", maxLength: 64 }, drop: { type: "array", maxItems: 5000, items: { type: "string", maxLength: 500 } }, fix: { type: "object", maxProperties: 5000, additionalProperties: str(2000) } },
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const { name, into, drop = [], fix = {}, ...o } = req.body;
      if (CLOSED.includes(id) && (noAgent(reply) || hub.needAdmin(req, reply))) return;
      if (into && !sets.one(into)) return missing(reply);
      return safely(reply, async () => {
        const p = await preview(everywhere(), id, o);
        const no = new Set(drop);
        const rows = p.rows.filter((r) => !no.has(r.key)).map((r) => (Object.hasOwn(fix, r.key) ? { ...r, answer: fix[r.key]!.trim() } : r));
        if (!rows.length) throw new LabError("Il ne reste aucun exemple.");
        const set = into ?? randomUUID();
        const added = db.transaction(() => {
          if (!into) {
            const at = new Date().toISOString();
            // Enough held-out rows for an exam that means something, without starving the training.
            const share = Math.round(Math.min(0.2, Math.max(0.05, 40 / rows.length)) * 100) / 100;
            db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(set, name.trim(), systemOf(id), share, at, at);
            db.prepare("INSERT INTO lab_sources (dataset_id, source, job) VALUES (?, ?, ?)").run(set, id, SOURCES[id]);
          }
          return sets.take(set, rows, drop);
        })();
        return reply.code(into ? 200 : 201).send({ id: set, added });
      });
    },
  );

  /* ── The machine and its trainings ── */

  const busy = () => !!db.prepare("SELECT 1 FROM lab_runs WHERE status = 'running' UNION SELECT 1 FROM lab_versions WHERE auto = 1 AND settled IN (1, 2)").get();
  hub.every(1, "lab trainings", async () => {
    if (agent && busy()) await loop.state();
  });
  hub.every(10, "lab nights", async () => {
    if (agent && db.prepare("SELECT 1 FROM lab_lines WHERE nightly = 1").get()) await loop.night(await loop.state());
  });

  app.get("/api/lab/models", async (_req, reply) => (noAgent(reply) ? undefined : safely(reply, () => loop.state())));
  /** What acts on the server: agent there, admin mode open, written down. */
  const act = (path: string, action: string, f: () => Promise<unknown>) =>
    app.post(path, async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      return safely(reply, async () => {
        const r = await f();
        hub.audit(req.ip, action);
        return r;
      });
    });
  act("/api/lab/setup", "lab.setup", () => agent!.post("/lab/setup", {}));
  /** Whatever is running: the installation of the tools, a training, a move into Ollama. */
  act("/api/lab/stop", "lab.stop", () => agent!.post("/lab/stop", {}));
  act("/api/lab/unload", "lab.unload", () => agent!.post("/lab/unload", {}));

  app.post<{ Body: TrainOrder }>(
    "/api/lab/runs",
    {
      schema: {
        body: {
          type: "object",
          required: ["datasetId", "base", "name", "steps", "lr", "rank"],
          additionalProperties: false,
          properties: {
            datasetId: { type: "string", maxLength: 64 },
            base: { type: "string", pattern: "^[a-z0-9.-]{1,60}$" },
            name: NAME,
            steps: { type: "integer", minimum: 5, maximum: 5000 },
            lr: { type: "number", minimum: 1e-6, maximum: 1e-3 },
            rank: { type: "integer", enum: [4, 8, 16, 32] },
          },
        },
      },
    },
    async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      return safely(reply, async () => {
        const r = await loop.train(req.body);
        hub.audit(req.ip, "lab.train", `${req.body.name} (${req.body.base}, ${req.body.steps} pas)`);
        return reply.code(201).send(r);
      });
    },
  );
  /** Stop, install in Ollama, uninstall, delete: one fixed list. */
  app.post<{ Params: { id: string }; Body: { action: "stop" | "install" | "uninstall" | "delete" } }>(
    "/api/lab/runs/:id",
    { schema: { params: idParams, body: { type: "object", required: ["action"], additionalProperties: false, properties: { action: { type: "string", enum: ["stop", "install", "uninstall", "delete"] } } } } },
    async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      const { id } = req.params;
      const { action } = req.body;
      const name = (db.prepare("SELECT name FROM lab_runs WHERE id = ?").get(id) as { name: string } | undefined)?.name ?? id;
      return safely(reply, async () => {
        const r = await agent!.post<object>(`/lab/runs/${encodeURIComponent(id)}/${action}`, {});
        if (action === "delete") {
          db.prepare("DELETE FROM lab_runs WHERE id = ?").run(id);
          loop.tidy();
        }
        if (action === "uninstall") {
          db.prepare("UPDATE lab_versions SET model = NULL WHERE run_id = ?").run(id);
          db.prepare("UPDATE lab_lines SET active_run = NULL WHERE active_run = ?").run(id);
        }
        hub.audit(req.ip, `lab.${action}`, name);
        return r;
      });
    },
  );

  /* ── Versions and exams ── */

  app.get("/api/lab/lines", async (): Promise<LabLines> => ({ lines: loop.lines(), exam: loop.exam && { run: loop.exam.run, who: loop.exam.who }, examError: loop.examError }));
  app.post<{ Params: { id: string } }>("/api/lab/lines/:id/train", { schema: { params: idParams } }, async (req, reply) => {
    if (noAgent(reply) || hub.needAdmin(req, reply)) return;
    return safely(reply, async () => {
      const r = await loop.again(req.params.id);
      hub.audit(req.ip, "lab.train", `nouvelle version (${r.id})`);
      return reply.code(201).send(r);
    });
  });
  app.patch<{ Params: { id: string }; Body: { nightly?: boolean; minNew?: number; active?: string } }>(
    "/api/lab/lines/:id",
    { schema: { params: idParams, body: { type: "object", minProperties: 1, additionalProperties: false, properties: { nightly: { type: "boolean" }, minNew: { type: "integer", minimum: 5, maximum: 1000 }, active: { type: "string", maxLength: 64 } } } } },
    async (req, reply) => {
      const l = db.prepare("SELECT id, name FROM lab_lines WHERE id = ?").get(req.params.id) as { id: string; name: string } | undefined;
      if (!l) return missing(reply);
      const { nightly, minNew, active } = req.body;
      if (nightly !== undefined) {
        // It will start work on the server by itself: that is decided with the admin mode open.
        if (nightly && hub.needAdmin(req, reply)) return;
        db.prepare("UPDATE lab_lines SET nightly = ? WHERE id = ?").run(nightly ? 1 : 0, l.id);
        hub.audit(req.ip, nightly ? "lab.nightly_on" : "lab.nightly_off", l.name);
      }
      if (minNew !== undefined) db.prepare("UPDATE lab_lines SET min_new = ? WHERE id = ?").run(minNew, l.id);
      if (active !== undefined) {
        if (!db.prepare("SELECT 1 FROM lab_versions WHERE run_id = ? AND line_id = ? AND model IS NOT NULL").get(active, l.id)) return reply.code(409).send({ error: "Installe d'abord cette version dans Ollama." });
        loop.use(active);
      }
      return { ok: true };
    },
  );
  app.get<{ Params: { id: string } }>("/api/lab/runs/:id/paper", { schema: { params: idParams } }, async (req, reply) => loop.paper(req.params.id) ?? missing(reply));
  /** A big model, not trained, takes the same exam: minutes of work, followed row by row. */
  app.post<{ Params: { id: string }; Body: { model: string } }>("/api/lab/runs/:id/exam", { schema: { params: idParams, body: { type: "object", required: ["model"], additionalProperties: false, properties: { model: MODEL } } } }, async (req, reply) => {
    if (noAgent(reply) || hub.needAdmin(req, reply)) return;
    return safely(reply, () => {
      loop.ready(req.params.id);
      void loop.examine(req.params.id, "big", req.body.model).catch((e: unknown) => app.log.warn(e, "lab exam"));
      hub.audit(req.ip, "lab.exam", req.body.model);
      return reply.code(202).send({ ok: true });
    });
  });
  app.post("/api/lab/exam/stop", async () => {
    if (loop.exam) loop.exam.stop = true;
    return { ok: true };
  });

  /* ── Models at work ── */

  app.get("/api/lab/jobs", async () => jobStates(db));
  app.get("/api/lab/uses", async () => uses(db));
  app.put<{ Params: { job: LabJobId }; Body: { line?: string | null; small?: string } }>("/api/lab/jobs/:job", { schema: { params: jobParams, body: { type: "object", additionalProperties: false, properties: { line: { type: ["string", "null"], maxLength: 64 }, small: { type: "string", maxLength: 64 } } } } }, async (req, reply) => {
    const { job } = req.params;
    const { line, small } = req.body;
    if (line && !db.prepare("SELECT 1 FROM lab_lines WHERE id = ?").get(line)) return missing(reply);
    if (small && !db.prepare("SELECT 1 FROM lab_small WHERE id = ? AND kind = 'class'").get(small)) return missing(reply);
    plug(db, job, line ? { line } : small ? { small } : null);
    return jobStates(db).find((j) => j.job === job);
  });
  for (const job of JOBS)
    app.post<{ Body: LabJobInput[typeof job] }>(`/api/lab/jobs/${job}/suggest`, { schema: { body: INPUTS[job] } }, async (req) => ({ suggestion: await suggest(hub, job, req.body, { timeoutMs: 30_000 }) }));
  app.post<{ Params: { id: string }; Body: { verdict: LabVerdict; final?: string } }>(
    "/api/lab/suggestions/:id",
    { schema: { params: idParams, body: { type: "object", required: ["verdict"], additionalProperties: false, properties: { verdict: { type: "string", enum: ["kept", "corrected", "dismissed"] }, final: { type: "string", maxLength: 4000 } } } } },
    async (req, reply) => (judge(db, req.params.id, req.body.verdict, req.body.final) ? { ok: true } : missing(reply)),
  );

  /* ── Playground ── */

  app.get("/api/lab/ollama", async (_req, reply) => (noAgent(reply) ? undefined : safely(reply, async () => (await agent!.get<{ models: unknown[] }>("/lab/ollama")).models)));
  /** The answer as it is written: one JSON object per line, until the last one (`stats` or `error`). */
  app.post<{ Body: { model: string; prompt: string; system?: string; temperature?: number } }>(
    "/api/lab/play",
    { schema: { body: { type: "object", required: ["model", "prompt"], additionalProperties: false, properties: { model: MODEL, prompt: str(8000), system: { type: "string", maxLength: 8000 }, temperature: { type: "number", minimum: 0, maximum: 2 } } } } },
    async (req, reply) => {
      if (noAgent(reply)) return;
      let id: string;
      try {
        ({ id } = await agent!.post<{ id: string }>("/lab/play", req.body));
      } catch (e) {
        return fail(reply, e);
      }
      reply.hijack();
      const out = reply.raw;
      out.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
      const say = (p: LabPlayPart) => out.write(`${JSON.stringify(p)}\n`);
      let gone = false;
      out.on("close", () => (gone = true));
      try {
        for (let from = 0; !gone; ) {
          const r = await agent!.get<Required<LabPlayPart> & { done: boolean }>(`/lab/play/${id}`, { from: String(from) });
          from += r.words.length;
          if (r.words.length) say({ words: r.words });
          if (r.done) {
            say({ error: r.error, stats: r.stats });
            break;
          }
        }
        if (gone) await agent!.post(`/lab/play/${id}/stop`, {});
      } catch (e) {
        if (!gone) say({ error: e instanceof Error ? e.message : "?" });
      }
      out.end();
    },
  );
}
