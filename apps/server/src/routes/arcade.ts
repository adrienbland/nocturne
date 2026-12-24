import type { ArcadePack, ArcadeState, GateRun, GateRunResult } from "@nocturne/shared";
import { arcadePack, arcadeState, GATES, keepRun } from "../services/arcade.js";
import type { Hub } from "./module.js";

/** The gates: their records, and what the games are made of. They change nothing else. */
export function registerArcadeRoutes({ app, db }: Hub) {
  app.get("/api/arcade", async (): Promise<ArcadeState> => arcadeState(db));
  app.get("/api/arcade/pack", async (): Promise<ArcadePack> => arcadePack(db));
  app.post<{ Body: GateRun }>(
    "/api/arcade/runs",
    {
      schema: {
        body: {
          type: "object",
          required: ["gate", "score"],
          additionalProperties: false,
          properties: {
            gate: { enum: [...GATES] },
            score: { type: "integer", minimum: 0, maximum: 1_000_000 },
            red: { type: "boolean" },
            day: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            pace: { type: "array", maxItems: 60, items: { type: "integer", minimum: 0, maximum: 1_000_000 } },
          },
        },
      },
    },
    async (req, reply): Promise<GateRunResult> => (reply.code(201), keepRun(db, req.body)),
  );
}
