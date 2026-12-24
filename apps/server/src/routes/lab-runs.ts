import type { LabSimRun } from "@nocturne/shared";
import { randomUUID } from "node:crypto";
import { LAB_SIMS_SCHEMA } from "../db/modules/lab-sims.js";
import type { Hub } from "./module.js";
import { idParams, titleSchema } from "./schemas.js";

/** Runs of the simulations that were kept, to be laid over one another. */

const MAX_RUNS = 200;
const RUN_BYTES = 120_000;
/** One name per place: a short word of small letters. */
const place = { type: "string", pattern: "^[a-z]{3,20}$" } as const;
const numbers = { type: "array", maxItems: 400, items: { type: "number" } } as const;

interface Row {
  id: string;
  place: string;
  name: string;
  params_json: string;
  curves_json: string;
  created_at: string;
}

export function registerLabRuns({ app, db }: Hub) {
  db.exec(LAB_SIMS_SCHEMA);
  const out = (r: Row): LabSimRun => ({ id: r.id, place: r.place, name: r.name, params: JSON.parse(r.params_json) as LabSimRun["params"], ...(JSON.parse(r.curves_json) as Pick<LabSimRun, "x" | "y">), createdAt: r.created_at });

  app.get<{ Querystring: { place: string } }>(
    "/api/lab/sim-runs",
    { schema: { querystring: { type: "object", required: ["place"], properties: { place } } } },
    async (req): Promise<LabSimRun[]> => (db.prepare("SELECT * FROM lab_sim_runs WHERE place = ? ORDER BY created_at DESC LIMIT 40").all(req.query.place) as Row[]).map(out),
  );
  app.post<{ Body: Pick<LabSimRun, "place" | "name" | "params" | "x" | "y"> }>(
    "/api/lab/sim-runs",
    {
      schema: {
        body: {
          type: "object",
          required: ["place", "name", "params", "x", "y"],
          additionalProperties: false,
          properties: {
            place,
            name: titleSchema,
            params: { type: "object", maxProperties: 40, additionalProperties: { type: "number" } },
            x: { ...numbers, minItems: 2 },
            y: { type: "object", maxProperties: 30, additionalProperties: numbers },
          },
        },
      },
    },
    async (req, reply) => {
      const b = req.body;
      if (Object.values(b.y).some((v) => v.length !== b.x.length)) return reply.code(400).send({ error: "Ces courbes n'ont pas toutes la même longueur." });
      const curves = JSON.stringify({ x: b.x, y: b.y });
      if (curves.length > RUN_BYTES) return reply.code(413).send({ error: "Cette partie est trop longue pour être gardée." });
      if ((db.prepare("SELECT COUNT(*) n FROM lab_sim_runs").get() as { n: number }).n >= MAX_RUNS) return reply.code(409).send({ error: `Il y a déjà ${MAX_RUNS} parties gardées : supprimes-en avant.` });
      const id = randomUUID();
      db.prepare("INSERT INTO lab_sim_runs (id, place, name, params_json, curves_json, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, b.place, b.name.trim(), JSON.stringify(b.params), curves, new Date().toISOString());
      return reply.code(201).send(out(db.prepare("SELECT * FROM lab_sim_runs WHERE id = ?").get(id) as Row));
    },
  );
  app.delete<{ Params: { id: string } }>("/api/lab/sim-runs/:id", { schema: { params: idParams } }, async (req, reply) =>
    db.prepare("DELETE FROM lab_sim_runs WHERE id = ?").run(req.params.id).changes ? { ok: true } : reply.code(404).send({ error: "Introuvable." }),
  );
}
