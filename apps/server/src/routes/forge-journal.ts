import type { ForgeJournal, ForgeJournalSettings } from "@nocturne/shared";
import { localDate } from "../lib/time.js";
import type { Journal } from "../services/forge-journal.js";
import { isWeek, weekDays } from "../services/forge-note.js";
import { body, query, type ForgeKit } from "./forge-kit.js";
import { dateSchema } from "./schemas.js";

/** A day ("2030-01-02") or a week ("2030-W01"). */
const KEY = "^\\d{4}-(\\d{2}-\\d{2}|W\\d{2})$";
const keyParams = { type: "object", required: ["key"], additionalProperties: false, properties: { key: { type: "string", pattern: KEY } } } as const;
const names = { type: "array", maxItems: 100, items: { type: "string", pattern: "^[\\w.-]{1,100}$" } } as const;
type Key = { Params: { key: string } };

/** Exists, and has begun. */
const okKey = (key: string) => {
  const first = isWeek(key) ? weekDays(key)?.[0] : localDate(new Date(`${key}T12:00:00`)) === key ? key : null;
  return Boolean(first && first <= localDate());
};

export function registerForgeJournalRoutes({ hub, store, fail, needAgent, patient }: ForgeKit, journal: Journal | null) {
  const { app, agent, chat } = hub;
  const badKey = { error: "Date refusée." };

  app.get("/api/forge/journal", async (_req, reply) => {
    if (needAgent(reply)) return;
    const roots = await agent!.get<string[]>("/forge/roots").catch(() => null);
    const out: ForgeJournal = {
      agent: Boolean(roots),
      chat: Boolean(chat),
      roots: roots ?? [],
      repos: store.projects().map((p) => p.name),
      settings: journal!.settings(),
      lastError: journal!.lastError(),
      writing: journal!.writing,
      entries: journal!.entries(),
      weeks: journal!.weeks(),
    };
    return out;
  });
  app.get<{ Querystring: { from?: string; to?: string; q?: string } }>(
    "/api/forge/journal/entries",
    { schema: { querystring: query({ from: dateSchema, to: dateSchema, q: { type: "string", maxLength: 100 } }) } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      const { q, ...range } = req.query;
      return q !== undefined ? journal!.search(q) : journal!.entries({ ...range, limit: 400 });
    },
  );
  app.get<Key>("/api/forge/journal/:key/note", { schema: { params: keyParams } }, async (req, reply) => {
    if (needAgent(reply)) return;
    try {
      const text = await journal!.note(req.params.key);
      return text === null ? reply.code(404).send({ error: "La note n'est plus là." }) : { text };
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<Key & { Querystring: { only?: string } }>(
    "/api/forge/journal/:key/draft",
    { schema: { params: keyParams, querystring: query({ only: { type: "string", maxLength: 6000, pattern: "^[\\w.,-]*$" } }) } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      if (!okKey(req.params.key)) return reply.code(400).send(badKey);
      try {
        return await journal!.draft(req.params.key, req.query.only === undefined ? undefined : req.query.only.split(",").filter(Boolean));
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.post<Key & { Body: { only?: string[]; fresh?: boolean } }>(
    "/api/forge/journal/:key/summaries",
    { schema: { params: keyParams, body: { ...body({ only: names, fresh: { type: "boolean" } }), minProperties: 0 } } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      if (!okKey(req.params.key)) return reply.code(400).send(badKey);
      if (!chat) return reply.code(503).send({ error: "Aucun modèle n'est configuré." });
      try {
        const r = await patient(journal!.summaries(req.params.key, req.body.only, Boolean(req.body.fresh)));
        return r === "pending" ? reply.code(202).send({ pending: true }) : r;
      } catch {
        return reply.code(502).send({ error: "Le modèle n'a pas répondu. Réessaie plus tard." });
      }
    },
  );
  /** What was read, and maybe changed, in the page. */
  app.put<Key & { Body: { text: string; sha: string | null; only?: string[] } }>(
    "/api/forge/journal/:key",
    { bodyLimit: 1_200_000, schema: { params: keyParams, body: body({ text: { type: "string", minLength: 1, maxLength: 900_000 }, sha: { type: ["string", "null"], maxLength: 100 }, only: names }, ["text", "sha"]) } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      if (!okKey(req.params.key)) return reply.code(400).send(badKey);
      hub.audit(req.ip, "journal.write", req.params.key);
      try {
        await journal!.writeText(req.params.key, req.body);
        return { saved: true };
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.post<{ Body: { date?: string } }>(
    "/api/forge/journal/write",
    { schema: { body: { type: "object", additionalProperties: false, properties: { date: { type: "string", pattern: KEY } } } } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      const key = req.body.date ?? localDate();
      if (!okKey(key)) return reply.code(400).send(badKey);
      hub.audit(req.ip, "journal.write", key);
      try {
        const entry = await patient<unknown>(isWeek(key) ? journal!.writeWeek(key) : journal!.write(key));
        return entry === "pending" ? reply.code(202).send({ pending: true }) : { entry };
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.put<{ Body: ForgeJournalSettings }>(
    "/api/forge/journal/settings",
    {
      schema: {
        body: body(
          {
            enabled: { type: "boolean" },
            root: { type: "string", minLength: 1, maxLength: 60 },
            // No hidden folder, no "..".
            folder: { type: "string", maxLength: 300, pattern: "^(?!.*(^|/)\\.)[^\\\\\\u0000]*$" },
            time: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
            excluded: { type: "array", maxItems: 200, items: { type: "string", maxLength: 100 } },
            tasks: { type: "boolean" },
            focus: { type: "boolean" },
            weekly: { type: "boolean" },
          },
          ["enabled", "root", "folder", "time", "excluded"],
        ),
      },
    },
    async (req, reply) => {
      if (needAgent(reply)) return;
      const now = journal!.settings();
      // Where it writes on the server is a server setting.
      if (req.body.root !== now.root || req.body.folder !== now.folder) {
        if (hub.needAdmin(req, reply)) return;
        hub.audit(req.ip, "journal.folder", `${req.body.root}:${req.body.folder}`);
      }
      journal!.setSettings({ ...now, ...req.body });
      return journal!.settings();
    },
  );
}
