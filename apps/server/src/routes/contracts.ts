import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { DailyContract, RpgStat } from "@nocturne/shared";
import { updateRow } from "../db/update.js";
import { daysBetween, localDate } from "../lib/time.js";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { idParams, noteSchema, statSchema, titleSchema } from "./schemas.js";

const CONTRACT_XP = 25;
const COLS = "id, priority, title, stat, completed, linked_note, created_at, completed_at, created_local_date";

interface ContractRow {
  id: string;
  priority: DailyContract["priority"];
  title: string;
  stat: RpgStat;
  completed: number;
  linked_note: string | null;
  created_at: string;
  completed_at: string | null;
  created_local_date: string | null;
}

function mapContract(r: ContractRow, today = localDate()): DailyContract {
  return {
    id: r.id,
    priority: r.priority,
    title: r.title,
    stat: r.stat,
    completed: Boolean(r.completed),
    linkedNote: r.linked_note ?? undefined,
    createdAt: r.created_at,
    // SQLite writes UTC without saying so: a browser would read it as its own hour.
    completedAt: r.completed_at?.replace(/^(\S+) (\S+)$/, "$1T$2Z") ?? undefined,
    ageDays: Math.max(0, daysBetween(r.created_local_date ?? today, today)),
  };
}

/** Open contracts (any age, they roll over) + the ones completed today. */
export function listContracts(db: Database.Database): DailyContract[] {
  const today = localDate();
  const rows = db
    .prepare(`SELECT ${COLS} FROM daily_contracts WHERE completed = 0 OR completed_local_date = ? ORDER BY priority ASC, created_at ASC`)
    .all(today) as ContractRow[];
  return rows.map((r) => mapContract(r, today));
}

export function getContract(db: Database.Database, id: string): DailyContract | undefined {
  const row = db.prepare(`SELECT ${COLS} FROM daily_contracts WHERE id = ?`).get(id) as ContractRow | undefined;
  return row && mapContract(row);
}

export function registerContractRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/contracts", async () => listContracts(db));

  app.get<{ Querystring: { limit?: number; day?: string } }>(
    "/api/contracts/history",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 50 }, day: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } },
        },
      },
    },
    async (req) => {
      const rows = db
        .prepare(`SELECT ${COLS} FROM daily_contracts WHERE completed = 1 AND (? IS NULL OR completed_local_date = ?) ORDER BY completed_at DESC LIMIT ?`)
        .all(req.query.day ?? null, req.query.day ?? null, req.query.limit ?? 50) as ContractRow[];
      return rows.map((r) => mapContract(r));
    }
  );

  app.post<{ Body: { title: string; priority?: number; stat?: RpgStat; linkedNote?: string } }>(
    "/api/contracts",
    {
      schema: {
        body: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: {
            title: titleSchema,
            priority: { type: "integer", minimum: 1, maximum: 5, default: 3 },
            stat: { ...statSchema, default: "arcana" },
            linkedNote: noteSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const { title, priority = 3, stat = "arcana", linkedNote } = req.body;
      const id = randomUUID();
      db.prepare(
        `INSERT INTO daily_contracts (id, priority, title, stat, linked_note, created_local_date) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, priority, title.trim(), stat, linkedNote ?? null, localDate());
      return reply.code(201).send(getContract(db, id));
    }
  );

  app.patch<{ Params: { id: string }; Body: { title?: string; priority?: number; stat?: RpgStat; linkedNote?: string } }>(
    "/api/contracts/:id",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          minProperties: 1,
          additionalProperties: false,
          properties: {
            title: titleSchema,
            priority: { type: "integer", minimum: 1, maximum: 5 },
            stat: statSchema,
            linkedNote: noteSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const { title, priority, stat, linkedNote } = req.body;
      const changes = updateRow(db, "daily_contracts", req.params.id, {
        title: title?.trim(),
        priority,
        stat,
        // An empty string clears the link.
        linked_note: linkedNote === undefined ? undefined : linkedNote || null,
      });
      if (changes === null) return reply.code(400).send({ error: "Nothing to update." });
      if (changes === 0) return reply.code(404).send({ error: "Contract not found." });
      return getContract(db, req.params.id);
    }
  );

  app.post<{ Params: { id: string } }>("/api/contracts/:id/toggle", { schema: { params: idParams } }, async (req, reply) => {
    const { id } = req.params;
    const row = db.prepare("SELECT id, title, stat, completed FROM daily_contracts WHERE id = ?").get(id) as
      | { id: string; title: string; stat: RpgStat; completed: number }
      | undefined;
    if (!row) return reply.code(404).send({ error: "Contract not found." });

    const nextCompleted = row.completed ? 0 : 1;
    const ref = `contract:${id}`;
    const rpg = db.transaction(() => {
      db.prepare(
        `UPDATE daily_contracts
         SET completed = ?, completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
             completed_local_date = CASE WHEN ? = 1 THEN ? ELSE NULL END
         WHERE id = ?`
      ).run(nextCompleted, nextCompleted, nextCompleted, localDate(), id);
      return nextCompleted
        ? awardXp(db, { stat: row.stat, deltaXp: CONTRACT_XP, source: "contract", label: row.title, ref })
        : revokeXp(db, ref);
    })();

    return { id, completed: Boolean(nextCompleted), rpg };
  });

  app.delete<{ Params: { id: string } }>("/api/contracts/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM daily_contracts WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Contract not found." });
    return { deleted: true, id: req.params.id };
  });
}
