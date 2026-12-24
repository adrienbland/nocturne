import type { LabBrain, LabBrainFull, LabRow, LabRowsPage, LabSummary, LabWorld } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { randomUUID } from "node:crypto";
import { LAB_MORE_SCHEMA } from "../db/modules/lab.js";
import { checkRows, LIMITS, parsePairs, type Pair } from "../services/lab-data.js";
import { keepRecord, recordsOf } from "../services/lab-records.js";
import { Sets } from "../services/lab-sets.js";
import { registerLabModels } from "./lab-models.js";
import { registerLabRuns } from "./lab-runs.js";
import type { Hub } from "./module.js";
import { idParams, titleSchema } from "./schemas.js";

/**
 * The lab: brains saved from the simulations, their records, and the sets of examples. The models
 * trained on them are in lab-models.ts.
 */

const WORLDS = ["circuit", "marcheurs", "labyrinthe", "chasse", "equilibre", "ecosysteme", "cachecache", "village", "football"] as const;
const BRAIN_BYTES = 200_000;
const THUMB_BYTES = 60_000;
const MAX_BRAINS = 500;

interface BrainRow {
  id: string;
  world: LabBrain["world"];
  name: string;
  score: number;
  generation: number;
  thumb: string | null;
  data_json: string;
  created_at: string;
}

export function registerLabRoutes(hub: Hub) {
  const { app, db } = hub;
  db.exec(LAB_MORE_SCHEMA); // only new tables, created when missing
  const sets = new Sets(db);
  const now = () => new Date().toISOString();

  /* ── Brains ── */

  const brain = (r: Omit<BrainRow, "data_json">): LabBrain => ({ id: r.id, world: r.world, name: r.name, score: r.score, generation: r.generation, thumb: r.thumb, createdAt: r.created_at });
  const oneBrain = (id: string) => db.prepare("SELECT * FROM lab_brains WHERE id = ?").get(id) as BrainRow | undefined;
  const missing = (reply: FastifyReply) => reply.code(404).send({ error: "Introuvable." });

  app.get("/api/lab/brains", async (): Promise<LabBrain[]> =>
    (db.prepare("SELECT id, world, name, score, generation, thumb, created_at FROM lab_brains ORDER BY created_at DESC").all() as BrainRow[]).map(brain),
  );
  app.get<{ Params: { id: string } }>("/api/lab/brains/:id", { schema: { params: idParams } }, async (req, reply) => {
    const r = oneBrain(req.params.id);
    if (!r) return missing(reply);
    return { ...brain(r), data: JSON.parse(r.data_json) as unknown } satisfies LabBrainFull;
  });
  app.post<{ Body: { world: LabBrain["world"]; name: string; score: number; generation: number; thumb?: string | null; data: { world?: string } } }>(
    "/api/lab/brains",
    {
      schema: {
        body: {
          type: "object",
          required: ["world", "name", "score", "generation", "data"],
          additionalProperties: false,
          properties: {
            world: { type: "string", enum: WORLDS },
            name: titleSchema,
            score: { type: "number" },
            generation: { type: "integer", minimum: 0, maximum: 1e9 },
            thumb: { type: ["string", "null"], maxLength: THUMB_BYTES, pattern: "^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$" },
            data: { type: "object" },
          },
        },
      },
    },
    async (req, reply) => {
      const b = req.body;
      const json = JSON.stringify(b.data);
      if (b.data.world !== b.world) return reply.code(400).send({ error: "Ce cerveau vient d'un autre monde." });
      if (json.length > BRAIN_BYTES) return reply.code(413).send({ error: "Ce cerveau est trop lourd pour être enregistré." });
      if ((db.prepare("SELECT COUNT(*) n FROM lab_brains").get() as { n: number }).n >= MAX_BRAINS) return reply.code(409).send({ error: `Il y a déjà ${MAX_BRAINS} cerveaux : supprimes-en avant.` });
      const id = randomUUID();
      db.prepare("INSERT INTO lab_brains (id, world, name, score, generation, thumb, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        id, b.world, b.name.trim(), b.score, b.generation, b.thumb ?? null, json, now(),
      );
      return reply.code(201).send(brain(oneBrain(id)!));
    },
  );
  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    "/api/lab/brains/:id",
    { schema: { params: idParams, body: { type: "object", required: ["name"], additionalProperties: false, properties: { name: titleSchema } } } },
    async (req, reply) => {
      if (!db.prepare("UPDATE lab_brains SET name = ? WHERE id = ?").run(req.body.name.trim(), req.params.id).changes) return missing(reply);
      return brain(oneBrain(req.params.id)!);
    },
  );
  app.delete<{ Params: { id: string } }>("/api/lab/brains/:id", { schema: { params: idParams } }, async (req, reply) =>
    db.prepare("DELETE FROM lab_brains WHERE id = ?").run(req.params.id).changes ? { ok: true } : missing(reply),
  );

  app.get("/api/lab/summary", async (): Promise<LabSummary> => {
    const run = db.prepare("SELECT name, progress FROM lab_runs WHERE status = 'running' ORDER BY created_at DESC LIMIT 1").get() as { name: string; progress: number } | undefined;
    return { brains: (db.prepare("SELECT COUNT(*) n FROM lab_brains").get() as { n: number }).n, training: run ?? null };
  });

  app.get("/api/lab/records", async () => recordsOf(db));
  app.post<{ Body: { world: LabWorld; score: number; generation: number; seed: number; challenge?: boolean } }>(
    "/api/lab/records",
    {
      schema: {
        body: {
          type: "object",
          required: ["world", "score", "generation", "seed"],
          additionalProperties: false,
          properties: { world: { type: "string", enum: WORLDS }, score: { type: "number", minimum: -1e9, maximum: 1e9 }, generation: { type: "integer", minimum: 0, maximum: 1e9 }, seed: { type: "integer", minimum: 0, maximum: 4294967295 }, challenge: { type: "boolean" } },
        },
      },
    },
    async (req, reply) => keepRecord(db, req.body) ?? reply.code(409).send({ error: "Ce n'est pas le défi d'aujourd'hui." }),
  );

  /* ── Datasets ── */

  app.get("/api/lab/datasets", async () => sets.list());
  const setBody = { type: "object", additionalProperties: false, properties: { name: titleSchema, system: { type: "string", maxLength: 4000 }, testShare: { type: "number", minimum: 0, maximum: 0.5 } } } as const;
  app.post<{ Body: { name: string; system?: string; testShare?: number } }>("/api/lab/datasets", { schema: { body: { ...setBody, required: ["name"] } } }, async (req, reply) => {
    const id = randomUUID();
    db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, req.body.name.trim(), req.body.system ?? "", req.body.testShare ?? 0.1, now(), now());
    return reply.code(201).send(sets.describe(sets.one(id)!));
  });
  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id", { schema: { params: idParams } }, async (req, reply) => {
    const d = sets.one(req.params.id);
    return d ? { ...sets.describe(d), checks: sets.checks(d.id) } : missing(reply);
  });
  app.patch<{ Params: { id: string }; Body: { name?: string; system?: string; testShare?: number } }>("/api/lab/datasets/:id", { schema: { params: idParams, body: { ...setBody, minProperties: 1 } } }, async (req, reply) => {
    const d = sets.one(req.params.id);
    if (!d) return missing(reply);
    db.prepare("UPDATE lab_datasets SET name = ?, system = ?, test_share = ? WHERE id = ?").run(req.body.name?.trim() ?? d.name, req.body.system ?? d.system, req.body.testShare ?? d.test_share, d.id);
    db.transaction(() => sets.settle(d.id))();
    return { ...sets.describe(sets.one(d.id)!), checks: sets.checks(d.id) };
  });
  app.delete<{ Params: { id: string } }>("/api/lab/datasets/:id", { schema: { params: idParams } }, async (req, reply) =>
    db.prepare("DELETE FROM lab_datasets WHERE id = ?").run(req.params.id).changes ? { ok: true } : missing(reply),
  );

  app.get<{ Params: { id: string }; Querystring: { offset?: number; limit?: number; q?: string; only?: "issues" | "test" } }>(
    "/api/lab/datasets/:id/rows",
    { schema: { params: idParams, querystring: { type: "object", properties: { offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 200 }, q: { type: "string", maxLength: 200 }, only: { type: "string", enum: ["issues", "test"] } } } } },
    async (req, reply) => {
      const d = sets.one(req.params.id);
      if (!d) return missing(reply);
      const all = sets.rows(d.id);
      const issues = checkRows(all, d.system);
      const q = req.query.q?.trim().toLowerCase();
      const list = all.filter((r) => (!q || r.prompt.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q)) && (req.query.only === "issues" ? issues.has(r.id) : req.query.only === "test" ? r.split === "test" : true));
      const from = req.query.offset ?? 0;
      return { total: list.length, rows: list.slice(from, from + (req.query.limit ?? 50)).map((r): LabRow => ({ ...r, issues: issues.get(r.id) ?? [] })) } satisfies LabRowsPage;
    },
  );
  app.post<{ Params: { id: string }; Body: { text?: string; rows?: Pair[] } }>(
    "/api/lab/datasets/:id/rows",
    {
      bodyLimit: 8_000_000,
      schema: {
        params: idParams,
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            text: { type: "string", maxLength: 7_500_000 },
            rows: { type: "array", maxItems: 1000, items: { type: "object", required: ["prompt", "answer"], additionalProperties: false, properties: { prompt: { type: "string", minLength: 1, maxLength: LIMITS.field, pattern: "\\S" }, answer: { type: "string", minLength: 1, maxLength: LIMITS.field, pattern: "\\S" } } } },
          },
        },
      },
    },
    async (req, reply) => {
      const d = sets.one(req.params.id);
      if (!d) return missing(reply);
      const parsed = req.body.text !== undefined ? parsePairs(req.body.text) : { pairs: req.body.rows ?? [], skipped: 0, format: "table" as const };
      if (!parsed.pairs.length) return reply.code(400).send({ error: "Rien d'utilisable : il faut une question et une réponse par ligne." });
      const added = sets.add(d.id, parsed.pairs);
      return { added, skipped: parsed.skipped + parsed.pairs.length - added, format: parsed.format };
    },
  );
  app.patch<{ Params: { id: string; row: number }; Body: Partial<Pair> }>(
    "/api/lab/datasets/:id/rows/:row",
    { schema: { params: { type: "object", properties: { id: { type: "string" }, row: { type: "integer" } } }, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { prompt: { type: "string", maxLength: LIMITS.field }, answer: { type: "string", maxLength: LIMITS.field } } } } },
    async (req, reply) => {
      const r = db.prepare("SELECT prompt, answer FROM lab_rows WHERE id = ? AND dataset_id = ?").get(req.params.row, req.params.id) as Pair | undefined;
      if (!r) return missing(reply);
      db.transaction(() => {
        db.prepare("UPDATE lab_rows SET prompt = ?, answer = ? WHERE id = ?").run(req.body.prompt ?? r.prompt, req.body.answer ?? r.answer, req.params.row);
        sets.settle(req.params.id);
        sets.changed(req.params.id, 1);
      })();
      return { ok: true };
    },
  );
  app.post<{ Params: { id: string }; Body: { ids?: number[]; issues?: boolean } }>(
    "/api/lab/datasets/:id/rows/delete",
    { schema: { params: idParams, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { ids: { type: "array", maxItems: 1000, items: { type: "integer" } }, issues: { type: "boolean" } } } } },
    async (req, reply) => {
      const d = sets.one(req.params.id);
      if (!d) return missing(reply);
      const ids = req.body.issues ? [...checkRows(sets.rows(d.id), d.system).keys()] : (req.body.ids ?? []);
      const del = db.prepare("DELETE FROM lab_rows WHERE id = ? AND dataset_id = ?");
      const removed = db.transaction(() => {
        const n = ids.reduce((s, i) => s + del.run(i, d.id).changes, 0);
        sets.settle(d.id);
        return n;
      })();
      return { removed };
    },
  );
  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id/export", { schema: { params: idParams } }, async (req, reply) => {
    const d = sets.one(req.params.id);
    if (!d) return missing(reply);
    return reply
      .header("content-type", "application/x-ndjson; charset=utf-8")
      .header("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}.jsonl`)
      .send(sets.rows(d.id).map((r) => JSON.stringify({ prompt: r.prompt, answer: r.answer, split: r.split })).join("\n") + "\n");
  });

  // The course flashcards, by unit.
  app.get("/api/lab/cards", async () => db.prepare("SELECT source_note unit, COUNT(*) n FROM flashcards WHERE source_note IS NOT NULL GROUP BY source_note ORDER BY source_note").all());
  app.post<{ Params: { id: string }; Body: { units: string[] } }>(
    "/api/lab/datasets/:id/cards",
    { schema: { params: idParams, body: { type: "object", required: ["units"], additionalProperties: false, properties: { units: { type: "array", minItems: 1, maxItems: 300, items: { type: "string", maxLength: 100 } } } } } },
    async (req, reply) => {
      const d = sets.one(req.params.id);
      if (!d) return missing(reply);
      const get = db.prepare("SELECT front prompt, back answer FROM flashcards WHERE source_note = ?");
      const pairs = req.body.units.flatMap((u) => get.all(u) as Pair[]).filter((p) => p.prompt.trim() && p.answer.trim());
      return { added: pairs.length ? sets.add(d.id, pairs) : 0, skipped: 0 };
    },
  );

  registerLabRuns(hub);
  registerLabModels(hub, sets);
}
