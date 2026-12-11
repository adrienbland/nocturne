import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { Scratchpad } from "@nocturne/shared";

export function getScratchpad(db: Database.Database): Scratchpad {
  const row = db.prepare("SELECT content, updated_at FROM scratchpad WHERE id = 1").get() as
    | { content: string; updated_at: string | null }
    | undefined;
  return { content: row?.content ?? "", updatedAt: row?.updated_at ?? null };
}

export function registerScratchpadRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/scratchpad", async () => getScratchpad(db));

  app.put<{ Body: { content: string } }>(
    "/api/scratchpad",
    {
      schema: {
        body: {
          type: "object",
          required: ["content"],
          additionalProperties: false,
          properties: { content: { type: "string", maxLength: 100_000 } },
        },
      },
    },
    async (req) => {
      db.prepare(
        `INSERT INTO scratchpad (id, content, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`
      ).run(req.body.content, new Date().toISOString());
      return getScratchpad(db);
    }
  );
}
