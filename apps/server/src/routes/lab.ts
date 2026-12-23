import type { LabBrain, LabBrainFull, LabChecks, LabDataset, LabHostState, LabRow, LabRowsPage, LabRun, LabSummary } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { randomUUID } from "node:crypto";
import { AgentError } from "../services/agent.js";
import { checkRows, LIMITS, parsePairs, splitRows, type Pair } from "../services/lab-data.js";
import type { Hub } from "./module.js";
import { idParams, titleSchema } from "./schemas.js";

/**
 * The lab: brains saved from the simulations, datasets, and the fine-tuning of small models, which
 * runs on the server through the host agent. Whatever starts, stops, installs or removes something
 * there needs the admin mode.
 */

const WORLDS = ["circuit", "marcheurs", "labyrinthe", "chasse", "equilibre", "ecosysteme"] as const;
const BRAIN_BYTES = 200_000;
const THUMB_BYTES = 60_000;
const MAX_BRAINS = 500;
const PAYLOAD = 4_000_000; // what the agent accepts, with some room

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
interface DatasetRow {
  id: string;
  name: string;
  system: string;
  test_share: number;
  updated_at: string;
}
interface PairRow extends Pair {
  id: number;
  split: "train" | "test";
}
interface RunRow {
  id: string;
  name: string;
  base: string;
  status: string;
  progress: number;
}

export function registerLabRoutes(hub: Hub) {
  const { app, db, bus, agent } = hub;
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

  /* ── Datasets ── */

  const oneSet = (id: string) => db.prepare("SELECT * FROM lab_datasets WHERE id = ?").get(id) as DatasetRow | undefined;
  const rowsOf = (id: string) => db.prepare("SELECT id, prompt, answer, split FROM lab_rows WHERE dataset_id = ? ORDER BY id").all(id) as PairRow[];
  const dataset = (d: DatasetRow): LabDataset => {
    const c = db.prepare("SELECT COUNT(*) n, SUM(split = 'test') t FROM lab_rows WHERE dataset_id = ?").get(d.id) as { n: number; t: number | null };
    return { id: d.id, name: d.name, system: d.system, testShare: d.test_share, rows: c.n, train: c.n - (c.t ?? 0), test: c.t ?? 0, updatedAt: d.updated_at };
  };
  /** After any change of the rows: who is in the test, and the date. */
  const settle = (id: string) => {
    const d = oneSet(id)!;
    const rows = rowsOf(id);
    const test = splitRows(rows, d.test_share);
    const up = db.prepare("UPDATE lab_rows SET split = ? WHERE id = ?");
    for (const r of rows) {
      const s = test.has(r.id) ? "test" : "train";
      if (s !== r.split) up.run(s, r.id);
    }
    db.prepare("UPDATE lab_datasets SET updated_at = ? WHERE id = ?").run(now(), id);
  };
  const add = db.transaction((id: string, pairs: Pair[]) => {
    const room = LIMITS.rows - (db.prepare("SELECT COUNT(*) n FROM lab_rows WHERE dataset_id = ?").get(id) as { n: number }).n;
    const ins = db.prepare("INSERT INTO lab_rows (dataset_id, prompt, answer) VALUES (?, ?, ?)");
    const kept = pairs.slice(0, Math.max(0, room));
    for (const p of kept) ins.run(id, p.prompt, p.answer);
    settle(id);
    return kept.length;
  });
  const checks = (id: string): LabChecks => {
    const d = oneSet(id)!;
    const rows = rowsOf(id);
    const found = [...checkRows(rows, d.system).values()].flat();
    const n = (k: string) => found.filter((x) => x === k).length;
    const test = rows.filter((r) => r.split === "test").length;
    return { duplicates: n("duplicate"), long: n("long"), empty: n("empty"), few: rows.length < LIMITS.few, train: rows.length - test, test };
  };

  app.get("/api/lab/datasets", async () => (db.prepare("SELECT * FROM lab_datasets ORDER BY updated_at DESC").all() as DatasetRow[]).map(dataset));
  const setBody = { type: "object", additionalProperties: false, properties: { name: titleSchema, system: { type: "string", maxLength: 1000 }, testShare: { type: "number", minimum: 0, maximum: 0.5 } } } as const;
  app.post<{ Body: { name: string; system?: string; testShare?: number } }>("/api/lab/datasets", { schema: { body: { ...setBody, required: ["name"] } } }, async (req, reply) => {
    const id = randomUUID();
    db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, req.body.name.trim(), req.body.system ?? "", req.body.testShare ?? 0.1, now(), now());
    return reply.code(201).send(dataset(oneSet(id)!));
  });
  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id", { schema: { params: idParams } }, async (req, reply) => {
    const d = oneSet(req.params.id);
    return d ? { ...dataset(d), checks: checks(d.id) } : missing(reply);
  });
  app.patch<{ Params: { id: string }; Body: { name?: string; system?: string; testShare?: number } }>("/api/lab/datasets/:id", { schema: { params: idParams, body: { ...setBody, minProperties: 1 } } }, async (req, reply) => {
    const d = oneSet(req.params.id);
    if (!d) return missing(reply);
    db.prepare("UPDATE lab_datasets SET name = ?, system = ?, test_share = ? WHERE id = ?").run(req.body.name?.trim() ?? d.name, req.body.system ?? d.system, req.body.testShare ?? d.test_share, d.id);
    db.transaction(settle)(d.id);
    return { ...dataset(oneSet(d.id)!), checks: checks(d.id) };
  });
  app.delete<{ Params: { id: string } }>("/api/lab/datasets/:id", { schema: { params: idParams } }, async (req, reply) =>
    db.prepare("DELETE FROM lab_datasets WHERE id = ?").run(req.params.id).changes ? { ok: true } : missing(reply),
  );

  app.get<{ Params: { id: string }; Querystring: { offset?: number; limit?: number; q?: string; only?: "issues" | "test" } }>(
    "/api/lab/datasets/:id/rows",
    { schema: { params: idParams, querystring: { type: "object", properties: { offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 200 }, q: { type: "string", maxLength: 200 }, only: { type: "string", enum: ["issues", "test"] } } } } },
    async (req, reply) => {
      const d = oneSet(req.params.id);
      if (!d) return missing(reply);
      const all = rowsOf(d.id);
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
      const d = oneSet(req.params.id);
      if (!d) return missing(reply);
      const parsed = req.body.text !== undefined ? parsePairs(req.body.text) : { pairs: req.body.rows ?? [], skipped: 0, format: "table" as const };
      if (!parsed.pairs.length) return reply.code(400).send({ error: "Rien d'utilisable : il faut une question et une réponse par ligne." });
      const added = add(d.id, parsed.pairs);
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
        settle(req.params.id);
      })();
      return { ok: true };
    },
  );
  app.post<{ Params: { id: string }; Body: { ids?: number[]; issues?: boolean } }>(
    "/api/lab/datasets/:id/rows/delete",
    { schema: { params: idParams, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { ids: { type: "array", maxItems: 1000, items: { type: "integer" } }, issues: { type: "boolean" } } } } },
    async (req, reply) => {
      const d = oneSet(req.params.id);
      if (!d) return missing(reply);
      const ids = req.body.issues ? [...checkRows(rowsOf(d.id), d.system).keys()] : (req.body.ids ?? []);
      const del = db.prepare("DELETE FROM lab_rows WHERE id = ? AND dataset_id = ?");
      const removed = db.transaction(() => {
        const n = ids.reduce((s, i) => s + del.run(i, d.id).changes, 0);
        settle(d.id);
        return n;
      })();
      return { removed };
    },
  );
  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id/export", { schema: { params: idParams } }, async (req, reply) => {
    const d = oneSet(req.params.id);
    if (!d) return missing(reply);
    return reply
      .header("content-type", "application/x-ndjson; charset=utf-8")
      .header("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}.jsonl`)
      .send(rowsOf(d.id).map((r) => JSON.stringify({ prompt: r.prompt, answer: r.answer, split: r.split })).join("\n") + "\n");
  });

  // The course flashcards, by unit.
  app.get("/api/lab/cards", async () => db.prepare("SELECT source_note unit, COUNT(*) n FROM flashcards WHERE source_note IS NOT NULL GROUP BY source_note ORDER BY source_note").all());
  app.post<{ Params: { id: string }; Body: { units: string[] } }>(
    "/api/lab/datasets/:id/cards",
    { schema: { params: idParams, body: { type: "object", required: ["units"], additionalProperties: false, properties: { units: { type: "array", minItems: 1, maxItems: 300, items: { type: "string", maxLength: 100 } } } } } },
    async (req, reply) => {
      const d = oneSet(req.params.id);
      if (!d) return missing(reply);
      const get = db.prepare("SELECT front prompt, back answer FROM flashcards WHERE source_note = ?");
      const pairs = req.body.units.flatMap((u) => get.all(u) as Pair[]).filter((p) => p.prompt.trim() && p.answer.trim());
      return { added: pairs.length ? add(d.id, pairs) : 0, skipped: 0 };
    },
  );

  /* ── Models, through the agent ── */

  const fail = (reply: FastifyReply, e: unknown) =>
    e instanceof AgentError ? reply.code(e.status >= 500 ? 502 : e.status).send({ error: e.message }) : reply.code(502).send({ error: "L'agent du serveur ne répond pas." });
  const noAgent = (reply: FastifyReply) => (agent ? false : (reply.code(503).send({ error: "Aucun agent de serveur n'est configuré.", noAgent: true }), true));

  /** Compares what the agent says with what was known, and tells the rest of the hub what ended. */
  const sync = (runs: LabRun[]) => {
    for (const known of db.prepare("SELECT * FROM lab_runs WHERE status = 'running'").all() as RunRow[]) {
      const r = runs.find((x) => x.id === known.id);
      if (r?.status === "running") {
        db.prepare("UPDATE lab_runs SET progress = ? WHERE id = ?").run(r.steps ? Math.min(1, r.step / r.steps) : 0, r.id);
        continue;
      }
      db.prepare("UPDATE lab_runs SET status = ?, progress = 1 WHERE id = ?").run(r?.status ?? "failed", known.id);
      const last = r?.evalLoss.at(-1)?.loss ?? r?.loss.at(-1)?.loss;
      if (r?.status === "done")
        bus.publish({ type: "lab.training_done", title: `L'entraînement « ${known.name} » est terminé.`, level: "success", source: "lab", data: { id: known.id, name: known.name, base: known.base, loss: last ?? null } });
      else if (r?.status !== "stopped")
        bus.publish({ type: "lab.training_failed", title: `L'entraînement « ${known.name} » a échoué.`, level: "error", source: "lab", data: { id: known.id, name: known.name, base: known.base, error: r?.error ?? "introuvable" } });
    }
  };
  const state = async () => {
    const s = await agent!.get<LabHostState>("/lab/state");
    sync(s.runs);
    return s;
  };
  const running = () => !!db.prepare("SELECT 1 FROM lab_runs WHERE status = 'running'").get();
  hub.every(1, "lab trainings", async () => {
    if (agent && running()) await state();
  });

  app.get("/api/lab/models", async (_req, reply) => {
    if (noAgent(reply)) return;
    try {
      return await state();
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post("/api/lab/setup", async (req, reply) => {
    if (noAgent(reply) || hub.needAdmin(req, reply)) return;
    try {
      const r = await agent!.post("/lab/setup", {});
      hub.audit(req.ip, "lab.setup");
      return r;
    } catch (e) {
      return fail(reply, e);
    }
  });
  /** Whatever is running: the installation of the tools, a training, a move into Ollama. */
  app.post("/api/lab/stop", async (req, reply) => {
    if (noAgent(reply) || hub.needAdmin(req, reply)) return;
    try {
      const r = await agent!.post("/lab/stop", {});
      hub.audit(req.ip, "lab.stop");
      return r;
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post<{ Body: { datasetId: string; base: string; name: string; steps: number; lr: number; rank: number } }>(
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
            name: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,39}$" },
            steps: { type: "integer", minimum: 5, maximum: 5000 },
            lr: { type: "number", minimum: 1e-6, maximum: 1e-3 },
            rank: { type: "integer", enum: [4, 8, 16, 32] },
          },
        },
      },
    },
    async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      const b = req.body;
      const d = oneSet(b.datasetId);
      if (!d) return missing(reply);
      const rows = rowsOf(d.id);
      const bad = checkRows(rows, d.system);
      const keep = (s: string) => rows.filter((r) => r.split === s && !bad.has(r.id)).map(({ prompt, answer }) => ({ prompt, answer }));
      const train = keep("train");
      const test = keep("test");
      if (train.length < 4) return reply.code(400).send({ error: "Il faut au moins quatre lignes valables pour l'entraînement." });
      const payload = { name: b.name, base: b.base, steps: b.steps, lr: b.lr, rank: b.rank, system: d.system, train, test };
      if (Buffer.byteLength(JSON.stringify(payload)) > PAYLOAD) return reply.code(413).send({ error: "Le jeu de données est trop gros (4 Mo au plus)." });
      const id = randomUUID();
      try {
        await agent!.post("/lab/train", { id, ...payload });
      } catch (e) {
        return fail(reply, e);
      }
      db.prepare("INSERT INTO lab_runs (id, name, base, dataset_id, created_at) VALUES (?, ?, ?, ?, ?)").run(id, b.name, b.base, d.id, now());
      hub.audit(req.ip, "lab.train", `${b.name} (${b.base}, ${b.steps} pas, ${train.length} lignes)`);
      return reply.code(201).send({ id });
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
      try {
        const r = await agent!.post<object>(`/lab/runs/${encodeURIComponent(id)}/${action}`, {});
        if (action === "delete") db.prepare("DELETE FROM lab_runs WHERE id = ?").run(id);
        hub.audit(req.ip, `lab.${action}`, name);
        return r;
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { prompt: string } }>(
    "/api/lab/runs/:id/ask",
    { schema: { params: idParams, body: { type: "object", required: ["prompt"], additionalProperties: false, properties: { prompt: { type: "string", minLength: 1, maxLength: 4000 } } } } },
    async (req, reply) => {
      if (noAgent(reply)) return;
      try {
        return await agent!.post(`/lab/runs/${encodeURIComponent(req.params.id)}/ask`, { prompt: req.body.prompt });
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
}
