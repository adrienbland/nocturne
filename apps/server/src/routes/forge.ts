import type { FastifyReply } from "fastify";
import type { ForgeBranch, ForgeCommit, ForgeJournal, ForgeJournalSettings, ForgeLink, ForgePreviewConfig, ForgePriority, ForgeProjectDetail, ForgeStatus } from "@nocturne/shared";
import { localDate } from "../lib/time.js";
import { AgentError } from "../services/agent.js";
import { Forge } from "../services/forge.js";
import { ForeignNote, Journal } from "../services/forge-journal.js";
import { ForgeStore } from "../services/forge-store.js";
import type { Hub } from "./module.js";
import { dateSchema, idParams, titleSchema } from "./schemas.js";

const nameParams = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: { name: { type: "string", pattern: "^[\\w.-]{1,100}$" } },
} as const;
const dateParams = { type: "object", required: ["date"], additionalProperties: false, properties: { date: dateSchema } } as const;
const body = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", additionalProperties: false, required, properties, minProperties: 1 });
const vars = {
  type: "object",
  maxProperties: 40,
  propertyNames: { pattern: "^[A-Za-z_][A-Za-z0-9_]{0,63}$" },
  additionalProperties: { type: "string", maxLength: 1000, pattern: "^[^\\r\\n\\u0000]*$" },
} as const;
const priority = { type: "integer", minimum: 1, maximum: 3 } as const;
/** A path inside a repository: no leading slash or dash, no "..". */
const repoPath = { type: "string", maxLength: 200, pattern: "^(?!-)(?!.*(^|/)\\.\\.(/|$))[\\w.-]+(/[\\w.-]+)*$" } as const;

type Name = { Params: { name: string } };

export function registerForgeRoutes(hub: Hub) {
  const { app, db, bus, agent, chat } = hub;
  const store = new ForgeStore(db);
  const forge = new Forge(store, bus, agent);
  const journal = agent && new Journal({ db, store, bus, agent, chat, log: (msg, e) => app.log.warn({ err: String(e) }, msg) });

  /** One run at a time: a slow one is not joined by the next. */
  const alone = (run: () => Promise<unknown>) => {
    let busy = false;
    return async () => {
      if (busy) return;
      busy = true;
      try {
        await run();
      } finally {
        busy = false;
      }
    };
  };
  if (agent) {
    hub.every(1, "forge journal", alone(() => journal!.tick()));
    hub.every(1, "forge previews", alone(() => forge.previews()));
    hub.every(2, "forge watch", alone(() => forge.watch()));
  }

  /** A slow local model must not hold the page: after a while the answer is "still working". */
  const PATIENCE_MS = 40_000;
  const patient = async <T>(work: Promise<T>): Promise<T | "pending"> => {
    let timer: NodeJS.Timeout | undefined;
    work.catch((e) => app.log.warn({ err: String(e) }, "forge"));
    try {
      return await Promise.race([work, new Promise<"pending">((r) => (timer = setTimeout(() => r("pending"), PATIENCE_MS)))]);
    } finally {
      clearTimeout(timer);
    }
  };
  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof ForeignNote) return reply.code(409).send({ error: e.message });
    if (e instanceof AgentError) return reply.code(e.status >= 500 || e.status === 401 ? 502 : e.status).send({ error: e.message });
    return reply.code(502).send({ error: "L'agent du serveur ne répond pas." });
  };
  const needAgent = (reply: FastifyReply) => (agent ? false : (reply.code(503).send({ error: "Aucun agent du serveur n'est configuré.", noAgent: true }), true));
  /** Sends the 404 and returns true when Nocturne does not know this project. */
  const unknown = (reply: FastifyReply, name: string) => (store.project(name) ? false : (reply.code(404).send({ error: "Projet inconnu." }), true));

  /* ── Projects ── */

  app.get("/api/forge/projects", async () => forge.projects());
  app.get("/api/forge/ci", async () => forge.runs());
  app.get("/api/forge/summary", async () => forge.summary());

  app.get<Name>("/api/forge/projects/:name", { schema: { params: nameParams } }, async (req, reply) => {
    const { name } = req.params;
    const found = await forge.one(name);
    const row = store.project(name);
    if (!found || !row) return reply.code(404).send({ error: "Projet inconnu." });
    const git = found.project.repo
      ? await agent!.get<{ branches: ForgeBranch[]; branchCount: number; commits: ForgeCommit[]; dockerfiles: string[] }>("/forge/repo", { repo: name }).catch(() => null)
      : null;
    const detail: ForgeProjectDetail = {
      ...found,
      tasks: store.tasks(name),
      branches: git?.branches ?? [],
      branchCount: git?.branchCount ?? 0,
      commits: git?.commits ?? [],
      dockerfiles: git?.dockerfiles ?? [],
      preview: row.preview,
      journal: (journal?.entries(400) ?? []).filter((e) => e.projects.some((p) => p.name === name)).slice(0, 12),
      canSummarize: Boolean(chat),
      summary: row.summary && row.summaryAt ? { text: row.summary, at: row.summaryAt } : null,
    };
    return detail;
  });

  app.patch<Name & { Body: { title?: string; goal?: string; status?: ForgeStatus; hidden?: boolean; links?: ForgeLink[] } }>(
    "/api/forge/projects/:name",
    {
      schema: {
        params: nameParams,
        body: body({
          title: { type: "string", maxLength: 80 },
          goal: { type: "string", maxLength: 300 },
          status: { type: "string", enum: ["active", "paused", "done"] },
          hidden: { type: "boolean" },
          links: {
            type: "array",
            maxItems: 12,
            items: {
              type: "object",
              required: ["label", "url"],
              additionalProperties: false,
              properties: { label: { type: "string", minLength: 1, maxLength: 60 }, url: { type: "string", maxLength: 500, pattern: "^https?://\\S+$" } },
            },
          },
        }),
      },
    },
    async (req, reply) => {
      if (unknown(reply, req.params.name)) return;
      store.update(req.params.name, req.body);
      return { saved: true };
    },
  );

  app.post<Name>("/api/forge/projects/:name/summary", { schema: { params: nameParams } }, async (req, reply) => {
    if (unknown(reply, req.params.name)) return;
    if (!chat) return reply.code(503).send({ error: "Aucun modèle n'est configuré." });
    try {
      const r = await patient(forge.summarize(req.params.name, chat));
      return r === "pending" ? reply.code(202).send({ pending: true }) : r;
    } catch {
      return reply.code(502).send({ error: "Le modèle n'a pas répondu. Réessaie plus tard." });
    }
  });

  /* ── Tasks ── */

  app.post<Name & { Body: { title: string; priority?: ForgePriority } }>(
    "/api/forge/projects/:name/tasks",
    { schema: { params: nameParams, body: body({ title: titleSchema, priority }, ["title"]) } },
    async (req, reply) => {
      if (unknown(reply, req.params.name)) return;
      return reply.code(201).send(store.addTask(req.params.name, req.body.title, req.body.priority ?? 2));
    },
  );
  app.put<Name & { Body: { ids: string[] } }>(
    "/api/forge/projects/:name/tasks/order",
    { schema: { params: nameParams, body: body({ ids: { type: "array", maxItems: 500, items: { type: "string", maxLength: 64 } } }, ["ids"]) } },
    async (req, reply) => {
      if (unknown(reply, req.params.name)) return;
      store.orderTasks(req.params.name, req.body.ids);
      return store.tasks(req.params.name);
    },
  );
  const noTask = (reply: FastifyReply) => reply.code(404).send({ error: "Tâche introuvable." });
  app.patch<{ Params: { id: string }; Body: { title?: string; priority?: ForgePriority } }>(
    "/api/forge/tasks/:id",
    { schema: { params: idParams, body: body({ title: titleSchema, priority }) } },
    async (req, reply) => store.editTask(req.params.id, req.body) ?? noTask(reply),
  );
  app.post<{ Params: { id: string } }>("/api/forge/tasks/:id/toggle", { schema: { params: idParams } }, async (req, reply) => store.toggleTask(req.params.id) ?? noTask(reply));
  app.delete<{ Params: { id: string } }>("/api/forge/tasks/:id", { schema: { params: idParams } }, async (req, reply) =>
    store.deleteTask(req.params.id) ? { deleted: true } : noTask(reply),
  );

  /* ── Previews: the state is open to read; changing anything needs the admin mode ── */

  app.get("/api/forge/previews", async () => forge.previews());
  app.get<{ Params: { id: string } }>("/api/forge/previews/:id/log", { schema: { params: idParams } }, async (req, reply) => {
    if (needAgent(reply)) return;
    try {
      return await agent!.get("/forge/preview-log", { id: req.params.id });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.put<Name & { Body: { config: ForgePreviewConfig | null } }>(
    "/api/forge/projects/:name/preview",
    {
      schema: {
        params: nameParams,
        body: body(
          {
            config: {
              type: ["object", "null"],
              additionalProperties: false,
              required: ["dockerfile", "context", "port", "memory", "buildArgs", "env", "auto"],
              properties: {
                dockerfile: repoPath,
                context: repoPath,
                port: { type: "integer", minimum: 1, maximum: 65535 },
                memory: { type: "integer", minimum: 64, maximum: 4096 },
                buildArgs: vars,
                env: vars,
                auto: { type: "boolean" },
              },
            },
          },
          ["config"],
        ),
      },
    },
    async (req, reply) => {
      const { name } = req.params;
      if (unknown(reply, name) || hub.needAdmin(req, reply)) return;
      const c = req.body.config;
      hub.audit(req.ip, "preview.config", `${name} ${c ? `${c.dockerfile} :${c.port} ${c.memory} Mo${c.auto ? " auto" : ""}` : "removed"}`);
      store.setPreview(name, c);
      return { saved: true };
    },
  );
  app.post<Name & { Body: { branch: string } }>(
    "/api/forge/projects/:name/previews",
    { schema: { params: nameParams, body: body({ branch: { type: "string", minLength: 1, maxLength: 200 } }, ["branch"]) } },
    async (req, reply) => {
      const { name } = req.params;
      if (needAgent(reply) || unknown(reply, name) || hub.needAdmin(req, reply)) return;
      const config = store.project(name)!.preview;
      if (!config) return reply.code(400).send({ error: "Règle d'abord l'aperçu de ce projet." });
      hub.audit(req.ip, "preview.start", `${name} ${req.body.branch}`);
      try {
        const r = await forge.startPreview(name, req.body.branch, config);
        const p = (await forge.previews()).items.find((i) => i.id === r.id);
        if (p) forge.markTried(name, req.body.branch, p.commit);
        return r;
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.post<{ Params: { id: string } }>("/api/forge/previews/:id/stop", { schema: { params: idParams } }, async (req, reply) => {
    if (needAgent(reply) || hub.needAdmin(req, reply)) return;
    hub.audit(req.ip, "preview.stop", req.params.id);
    try {
      return await agent!.post("/forge/preview-stop", { id: req.params.id });
    } catch (e) {
      return fail(reply, e);
    }
  });

  /* ── Workspaces: admin mode for all of it, the answer holds the password ── */

  app.get<Name>("/api/forge/projects/:name/workspace", { schema: { params: nameParams } }, async (req, reply) => {
    if (needAgent(reply) || unknown(reply, req.params.name) || hub.needAdmin(req, reply)) return;
    try {
      reply.header("cache-control", "no-store");
      return await agent!.get("/forge/workspace", { repo: req.params.name });
    } catch (e) {
      return fail(reply, e);
    }
  });
  const workspace = (method: "POST" | "DELETE", action: string, path: string) =>
    app.route<Name>({
      method,
      url: "/api/forge/projects/:name/workspace",
      schema: { params: nameParams },
      handler: async (req, reply) => {
        const { name } = req.params;
        if (needAgent(reply) || unknown(reply, name) || hub.needAdmin(req, reply)) return;
        hub.audit(req.ip, action, name);
        try {
          return await agent!.post(path, { repo: name });
        } catch (e) {
          return fail(reply, e);
        }
      },
    });
  workspace("POST", "workspace.start", "/forge/workspace");
  workspace("DELETE", "workspace.stop", "/forge/workspace-stop");

  /* ── Journal ── */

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
    };
    return out;
  });
  app.get<{ Params: { date: string } }>("/api/forge/journal/:date/note", { schema: { params: dateParams } }, async (req, reply) => {
    if (needAgent(reply)) return;
    try {
      const text = await journal!.note(req.params.date);
      return text === null ? reply.code(404).send({ error: "La note n'est plus là." }) : { text };
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post<{ Body: { date?: string } }>(
    "/api/forge/journal/write",
    { schema: { body: { type: "object", additionalProperties: false, properties: { date: dateSchema } } } },
    async (req, reply) => {
      if (needAgent(reply)) return;
      const date = req.body.date ?? localDate();
      if (Number.isNaN(Date.parse(`${date}T00:00:00`)) || date > localDate()) return reply.code(400).send({ error: "Date refusée." });
      hub.audit(req.ip, "journal.write", date);
      try {
        const entry = await patient(journal!.write(date));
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
      journal!.setSettings(req.body);
      return journal!.settings();
    },
  );
}
