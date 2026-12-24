import type { LabFlaw, LabNight, LabPrepared, LabSourceId } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { randomUUID } from "node:crypto";
import { JOBS, LABELS, plug } from "../services/lab-jobs.js";
import { LabError, type Loop, type TrainOrder } from "../services/lab-loop.js";
import { askFor, imagine, quality, repair, review, toReview } from "../services/lab-quality.js";
import { BIG, countClosed, RECIPES, recipes, stepsFor } from "../services/lab-recipes.js";
import { SMALL, Smalls } from "../services/lab-small.js";
import { CLOSED, preview, SOURCES, systemOf, type Ctx } from "../services/lab-sources.js";
import type { Hub } from "./module.js";
import { idParams, titleSchema } from "./schemas.js";

/** The rest of the models page: ready-made ideas, small models, care of the examples, the queue. */

const recipeParams = { type: "object", required: ["id"], properties: { id: { type: "string", enum: RECIPES } } } as const;
const FLAWS: LabFlaw[] = ["twin", "clash", "leak", "long", "empty", "private", "doubt"];
const option = { type: ["string", "null"], maxLength: 128 } as const;
export const orderSchema = {
  type: "object",
  required: ["datasetId", "base", "name", "steps", "lr", "rank"],
  additionalProperties: false,
  properties: {
    datasetId: { type: "string", maxLength: 64 },
    base: { type: "string", pattern: "^[a-z0-9.-]{1,60}$" },
    name: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,31}$" },
    steps: { type: "integer", minimum: 5, maximum: 5000 },
    lr: { type: "number", minimum: 1e-6, maximum: 1e-3 },
    rank: { type: "integer", enum: [4, 8, 16, 32] },
  },
} as const;

export function registerLabMore(hub: Hub, loop: Loop, everywhere: () => Ctx, safely: <T>(reply: FastifyReply, f: () => Promise<T> | T) => Promise<unknown>) {
  const { app, db, agent } = hub;
  const { sets } = loop;
  const small = new Smalls(db, everywhere, hub.bus);
  const missing = (reply: FastifyReply) => reply.code(404).send({ error: "Introuvable." });
  const noAgent = (reply: FastifyReply) => (agent ? false : (reply.code(503).send({ error: "Aucun agent de serveur n'est configuré.", noAgent: true }), true));

  /* ── Ideas ── */

  app.get("/api/lab/recipes", async () => {
    void countClosed(everywhere()).catch(() => {});
    return recipes(db, agent ? await loop.state().catch(() => null) : null);
  });
  /** One button: the examples are gathered, and what learns in seconds learns at once. A long training is only made ready. */
  app.post<{ Params: { id: string }; Body: { name: string; option?: string | null } }>(
    "/api/lab/recipes/:id/prepare",
    { schema: { params: recipeParams, body: { type: "object", required: ["name"], additionalProperties: false, properties: { name: titleSchema, option } } } },
    async (req, reply) => {
      const { id } = req.params;
      const def = SMALL[id];
      const source: LabSourceId | undefined = BIG[id]?.source ?? def?.source;
      if (((source && CLOSED.includes(source)) || def?.admin) && (noAgent(reply) || hub.needAdmin(req, reply))) return;
      return safely(reply, async (): Promise<LabPrepared> => {
        const out: LabPrepared = {};
        if (source) {
          const p = await preview(everywhere(), source);
          const old = db.prepare("SELECT dataset_id id FROM lab_sources WHERE source = ? ORDER BY rowid DESC LIMIT 1").get(source) as { id: string } | undefined;
          // Nobody wrote replies down yet: the set is opened empty, to be written by hand.
          if (!p.rows.length && !old && source !== "replies") throw new LabError("Il n'y a encore aucun exemple pour cette idée.", 409);
          const set = (out.dataset = old?.id ?? randomUUID());
          out.added = db.transaction(() => {
            if (!old) make(set, req.body.name, source, p.rows.length);
            return p.rows.length ? sets.take(set, p.rows) : 0;
          })();
        }
        if (def) {
          out.small = await small.learn({ recipe: id, name: req.body.name.trim(), option: req.body.option, dataset: out.dataset });
          hub.audit(req.ip, "lab.small", req.body.name.trim());
        } else out.settings = { base: BIG[id]!.base, steps: stepsFor(sets.rows(out.dataset!).length), lr: 2e-4, rank: 16 };
        return out;
      });
    },
  );
  function make(set: string, name: string, source: LabSourceId, rows: number) {
    const at = new Date().toISOString();
    // Enough held-out rows for an exam that means something, without starving the training.
    const share = Math.round(Math.min(0.2, Math.max(0.05, 40 / Math.max(1, rows))) * 100) / 100;
    db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(set, name.trim(), systemOf(source), share, at, at);
    db.prepare("INSERT INTO lab_sources (dataset_id, source, job) VALUES (?, ?, ?)").run(set, source, SOURCES[source]);
  }

  /* ── Small models ── */

  hub.every(15, "lab small models", () => small.tick());
  app.get("/api/lab/small", async () => small.list());
  app.get<{ Params: { id: string } }>("/api/lab/small/:id", { schema: { params: idParams } }, async (req, reply) => {
    // Lines of logs, titles of notes: closed like what they come from.
    if (small.admin(req.params.id) && hub.needAdmin(req, reply)) return;
    return small.one(req.params.id) ?? missing(reply);
  });
  app.patch<{ Params: { id: string }; Body: { watch?: boolean; job?: boolean } }>(
    "/api/lab/small/:id",
    { schema: { params: idParams, body: { type: "object", minProperties: 1, additionalProperties: false, properties: { watch: { type: "boolean" }, job: { type: "boolean" } } } } },
    async (req, reply) => {
      const s = small.one(req.params.id);
      if (!s) return missing(reply);
      return safely(reply, () => {
        if (req.body.watch !== undefined) small.watch(s.id, req.body.watch);
        if (req.body.job !== undefined) {
          const source = SMALL[s.recipe]?.source;
          const job = source && SOURCES[source];
          if (!job || !LABELS.includes(job)) throw new LabError("Ce modèle ne se branche pas.", 409);
          plug(db, job, req.body.job ? { small: s.id } : null);
        }
        return { ok: true };
      });
    },
  );
  app.post<{ Params: { id: string } }>("/api/lab/small/:id/learn", { schema: { params: idParams } }, async (req, reply) => {
    if (small.admin(req.params.id) && hub.needAdmin(req, reply)) return;
    return safely(reply, async () => ({ id: await small.again(req.params.id) }));
  });
  app.delete<{ Params: { id: string } }>("/api/lab/small/:id", { schema: { params: idParams } }, async (req, reply) => (small.remove(req.params.id) ? { ok: true } : missing(reply)));
  const text = { type: "string", minLength: 1, maxLength: 8000, pattern: "\\S" } as const;
  app.post<{ Params: { id: string }; Body: { text: string } }>("/api/lab/small/:id/try", { schema: { params: idParams, body: { type: "object", required: ["text"], additionalProperties: false, properties: { text } } } }, async (req, reply) => {
    if (small.admin(req.params.id) && hub.needAdmin(req, reply)) return;
    return safely(reply, () => small.try(req.params.id, req.body.text));
  });
  /** An answer written from the notes found, by a model of this machine, with where it was read. */
  app.post<{ Params: { id: string }; Body: { text: string; model: string } }>(
    "/api/lab/small/:id/answer",
    { schema: { params: idParams, body: { type: "object", required: ["text", "model"], additionalProperties: false, properties: { text, model: { type: "string", pattern: "^[\\w.:/-]{1,120}$" } } } } },
    async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      return safely(reply, async () => {
        const found = (small.try(req.params.id, req.body.text, 5).found ?? []).filter((f) => f.score > 0.2);
        if (!found.length) return { answer: null, found: [] };
        const r = await agent!.post<{ answer: string }>("/lab/chat", {
          model: req.body.model,
          system: "Tu réponds à une question avec les notes fournies, et rien d'autre. Deux ou trois phrases simples. Termine chaque phrase par le numéro de la note utilisée, entre crochets : [1]. Si les notes ne donnent pas la réponse, écris seulement : « Mes notes ne le disent pas. »",
          prompt: `${found.map((f, i) => `[${i + 1}] ${f.title}\n${f.text}`).join("\n\n")}\n\nQuestion : ${req.body.text}`,
          maxTokens: 300,
          temperature: 0,
          timeout: 120_000,
        });
        return { answer: r.answer, found };
      });
    },
  );

  /* ── Care of the examples ── */

  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id/quality", { schema: { params: idParams } }, async (req, reply) => safely(reply, () => quality(db, req.params.id)));
  app.post<{ Params: { id: string }; Body: { flaw: LabFlaw } }>("/api/lab/datasets/:id/repair", { schema: { params: idParams, body: { type: "object", required: ["flaw"], additionalProperties: false, properties: { flaw: { type: "string", enum: FLAWS } } } } }, async (req, reply) =>
    safely(reply, async () => ({ changed: await repair(db, req.params.id, req.body.flaw) })),
  );
  app.get<{ Params: { id: string } }>("/api/lab/datasets/:id/review", { schema: { params: idParams } }, async (req) => toReview(db, req.params.id));
  app.post<{ Params: { id: string }; Body: { row: number; answer?: string; drop?: boolean } }>(
    "/api/lab/datasets/:id/review",
    { schema: { params: idParams, body: { type: "object", required: ["row"], additionalProperties: false, properties: { row: { type: "integer" }, answer: { type: "string", maxLength: 8000 }, drop: { type: "boolean" } } } } },
    async (req, reply) => (review(db, req.params.id, req.body.row, req.body) ? { ok: true } : missing(reply)),
  );
  /**
   * New examples written by a bigger model. Without `agree`, only shows the text that would leave;
   * with a model of this machine nothing leaves.
   */
  app.post<{ Params: { id: string }; Body: { wish?: string; n?: number; model?: string; agree?: boolean } }>(
    "/api/lab/datasets/:id/imagine",
    { schema: { params: idParams, body: { type: "object", additionalProperties: false, properties: { wish: { type: "string", maxLength: 1000 }, n: { type: "integer", minimum: 1, maximum: 15 }, model: { type: "string", pattern: "^[\\w.:/-]{1,120}$" }, agree: { type: "boolean" } } } } },
    async (req, reply) => {
      const { wish = "", n = req.body.model ? 5 : 10, model, agree } = req.body;
      return safely(reply, async () => {
        if (!model && !agree) return { sent: askFor(db, req.params.id, n, wish).map((m) => m.content).join("\n\n"), gateway: !!hub.chat };
        if (!model) hub.audit(req.ip, "lab.imagine", sets.one(req.params.id)?.name);
        return imagine(hub, req.params.id, { n, wish, model });
      });
    },
  );

  /* ── The queue and the nights ── */

  hub.every(2, "lab queue", async () => {
    if (agent && db.prepare("SELECT 1 FROM lab_queue WHERE error IS NULL").get()) await loop.advance(await loop.state());
  });
  app.get("/api/lab/queue", async () => loop.queue(agent ? await loop.state().catch(() => null) : null));
  app.post<{ Body: { order?: TrainOrder; line?: string; night: boolean } }>(
    "/api/lab/queue",
    { schema: { body: { type: "object", required: ["night"], additionalProperties: false, properties: { order: orderSchema, line: { type: "string", maxLength: 64 }, night: { type: "boolean" } } } } },
    async (req, reply) => {
      if (noAgent(reply) || hub.needAdmin(req, reply)) return;
      return safely(reply, () => {
        const { line, night } = req.body;
        const order = line ? loop.orderOf(line) : req.body.order;
        if (!order) throw new LabError("Rien à mettre dans la file.");
        const id = loop.wait(order, { line, night });
        hub.audit(req.ip, "lab.queue", `${order.name} (${night ? "cette nuit" : "dès que possible"})`);
        return reply.code(201).send({ id });
      });
    },
  );
  app.delete<{ Params: { id: string } }>("/api/lab/queue/:id", { schema: { params: idParams } }, async (req, reply) => (loop.leave(req.params.id) ? { ok: true } : missing(reply)));
  app.put<{ Body: Partial<LabNight> }>(
    "/api/lab/night",
    { schema: { body: { type: "object", minProperties: 1, additionalProperties: false, properties: { from: { type: "integer", minimum: 0, maximum: 23 }, to: { type: "integer", minimum: 0, maximum: 23 }, eco: { type: "boolean" }, cool: { type: "integer", minimum: 45, maximum: 80 } } } } },
    async (req, reply) => {
      if (hub.needAdmin(req, reply)) return;
      loop.setNight(req.body);
      hub.audit(req.ip, "lab.night", JSON.stringify(req.body));
      return { ok: true };
    },
  );

  /** Is there someone to answer? For the pages that would like to offer it. */
  app.get("/api/lab/ready", async () => Object.fromEntries(JOBS.map((j) => [j, !!(db.prepare("SELECT 1 FROM lab_small WHERE job = ? UNION SELECT 1 FROM lab_plugs p JOIN lab_lines l ON l.id = p.line_id WHERE p.job = ? AND l.active_run IS NOT NULL").get(j, j))])));
  return { make };
}
