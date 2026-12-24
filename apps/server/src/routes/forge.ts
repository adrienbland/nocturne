import type { FastifyReply } from "fastify";
import type { ForgeBranch, ForgeCommit, ForgeInsight, ForgeLink, ForgePreviewConfig, ForgePriority, ForgeProjectDetail, ForgeStatus, ForgeTaskState } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";
import { COLORS } from "../services/discord.js";
import { Forge } from "../services/forge.js";
import { health, minutesFromCommits } from "../services/forge-health.js";
import { Journal } from "../services/forge-journal.js";
import { ForgeStore } from "../services/forge-store.js";
import { registerForgeGithubRoutes } from "./forge-github.js";
import { registerForgeJournalRoutes } from "./forge-journal.js";
import { body, forgeKit, nameParams, repoPath, type Id, type Name } from "./forge-kit.js";
import { registerForgeToolRoutes } from "./forge-tools.js";
import { registerForgeTreeRoutes } from "./forge-tree.js";
import type { Hub } from "./module.js";
import { dateSchema, idParams, titleSchema } from "./schemas.js";

const vars = {
  type: "object",
  maxProperties: 40,
  propertyNames: { pattern: "^[A-Za-z_][A-Za-z0-9_]{0,63}$" },
  additionalProperties: { type: "string", maxLength: 1000, pattern: "^[^\\r\\n\\u0000]*$" },
} as const;
const priority = { type: "integer", minimum: 1, maximum: 3 } as const;
/** A day, or null to take it away. */
const maybeDate = { anyOf: [dateSchema, { type: "null" }] } as const;
const maybeId = { type: ["string", "null"], maxLength: 64 } as const;

export function registerForgeRoutes(hub: Hub) {
  const { app, db, bus, agent, chat } = hub;
  const store = new ForgeStore(db);
  const forge = new Forge(store, bus, agent, (title, description, good) => {
    // Nocturne's own bot already posts every event.
    if (hub.discord.bot) return;
    hub.discord.send("git", { title, description: description.slice(0, 500), color: good ? COLORS.sage : COLORS.crimson }).catch((e) => app.log.warn({ err: String(e) }, "forge discord"));
  });
  const kit = forgeKit(hub, store, forge);
  const { fail, needAgent, unknown, patient } = kit;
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

  /* ── Projects ── */

  app.get("/api/forge/projects", async () => forge.projects());
  app.get("/api/forge/ci", async () => forge.runs());
  app.get("/api/forge/summary", async () => forge.summary());

  app.get<Name>("/api/forge/projects/:name", { schema: { params: nameParams } }, async (req, reply) => {
    const { name } = req.params;
    const found = await forge.one(name);
    const row = store.project(name);
    if (!found || !row) return reply.code(404).send({ error: "Projet inconnu." });
    const [git, insight] = found.project.repo
      ? await Promise.all([
          agent!.get<{ branches: ForgeBranch[]; branchCount: number; commits: ForgeCommit[]; dockerfiles: string[] }>("/forge/repo", { repo: name }).catch(() => null),
          agent!.get<ForgeInsight>("/forge/insight", { repo: name }).then(
            (v) => (Array.isArray(v.languages) ? v : null),
            () => null,
          ),
        ])
      : [null, null];
    const tasks = store.tasks(name);
    const today = localDate();
    const monday = localDateMinus((new Date(`${today}T12:00:00`).getDay() + 6) % 7);
    const first = `${today.slice(0, 8)}01`;
    const spent = (from: string) => ({ focus: store.focus(from, today).get(name) ?? 0, commits: minutesFromCommits(git?.commits ?? [], Date.parse(`${from}T00:00:00`)) });
    const detail: ForgeProjectDetail = {
      ...found,
      tasks,
      milestones: store.milestones(name),
      insight,
      // Without the agent nothing is known: silence is not a problem of the project.
      health: found.agent ? health({ repo: found.project.repo, containers: found.project.containers, branches: git?.branches ?? [], tasks, insight, outdated: row.outdated }, today) : [],
      time: { week: spent(monday), month: spent(first), total: store.focus("", "9999").get(name) ?? 0 },
      outdated: row.outdated,
      commands: row.commands,
      branches: git?.branches ?? [],
      branchCount: git?.branchCount ?? 0,
      commits: git?.commits ?? [],
      dockerfiles: git?.dockerfiles ?? [],
      // Its variables may hold secrets
      preview: row.preview && !hub.isAdmin(req) ? { ...row.preview, buildArgs: {}, env: {}, locked: true } : row.preview,
      journal: (journal?.entries({ limit: 400 }) ?? []).filter((e) => e.projects.some((p) => p.name === name)).slice(0, 12),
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

  app.post<Name & { Body: { title: string; priority?: ForgePriority; due?: string | null; milestone?: string | null; state?: ForgeTaskState } }>(
    "/api/forge/projects/:name/tasks",
    { schema: { params: nameParams, body: body({ title: titleSchema, priority, due: maybeDate, milestone: maybeId, state: { type: "string", enum: ["todo", "doing"] } }, ["title"]) } },
    async (req, reply) => {
      if (unknown(reply, req.params.name)) return;
      const { title, priority: p = 2, due, milestone, state } = req.body;
      if (milestone && !store.milestones(req.params.name).some((m) => m.id === milestone)) return noMilestone(reply);
      let t = store.addTask(req.params.name, title, p);
      if (due || milestone) t = store.editTask(t.id, { due, milestone }) as typeof t;
      if (state === "doing") t = store.moveTask(t.id, "doing")!.task;
      return reply.code(201).send(t);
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
  const noMilestone = (reply: FastifyReply) => reply.code(404).send({ error: "Jalon introuvable." });
  const noTask = (reply: FastifyReply) => reply.code(404).send({ error: "Tâche introuvable." });
  app.patch<Id & { Body: { title?: string; priority?: ForgePriority; due?: string | null; notes?: string; milestone?: string | null } }>(
    "/api/forge/tasks/:id",
    { schema: { params: idParams, body: body({ title: titleSchema, priority, due: maybeDate, notes: { type: "string", maxLength: 5000 }, milestone: maybeId }) } },
    async (req, reply) => {
      const t = store.editTask(req.params.id, req.body);
      return t === "milestone" ? noMilestone(reply) : (t ?? noTask(reply));
    },
  );
  /** On the board: the column, and the order of the column it lands in. */
  app.post<Id & { Body: { state: ForgeTaskState; ids?: string[] } }>(
    "/api/forge/tasks/:id/move",
    { schema: { params: idParams, body: body({ state: { type: "string", enum: ["todo", "doing", "done"] }, ids: { type: "array", maxItems: 500, items: { type: "string", maxLength: 64 } } }, ["state"]) } },
    async (req, reply) => {
      const r = store.moveTask(req.params.id, req.body.state);
      if (!r) return noTask(reply);
      if (req.body.ids) store.orderTasks(store.projectOf(req.params.id)!, req.body.ids);
      return r;
    },
  );
  app.post<{ Params: { id: string } }>("/api/forge/tasks/:id/toggle", { schema: { params: idParams } }, async (req, reply) => store.toggleTask(req.params.id) ?? noTask(reply));
  app.delete<{ Params: { id: string } }>("/api/forge/tasks/:id", { schema: { params: idParams } }, async (req, reply) =>
    store.deleteTask(req.params.id) ? { deleted: true } : noTask(reply),
  );

  /* ── Milestones, and time ── */

  app.post<Name & { Body: { title: string; due?: string | null } }>(
    "/api/forge/projects/:name/milestones",
    { schema: { params: nameParams, body: body({ title: titleSchema, due: maybeDate }, ["title"]) } },
    async (req, reply) => (unknown(reply, req.params.name) ? undefined : reply.code(201).send(store.addMilestone(req.params.name, req.body.title, req.body.due ?? null))),
  );
  app.patch<Id & { Body: { title?: string; due?: string | null; done?: boolean } }>(
    "/api/forge/milestones/:id",
    { schema: { params: idParams, body: body({ title: titleSchema, due: maybeDate, done: { type: "boolean" } }) } },
    async (req, reply) => store.editMilestone(req.params.id, req.body) ?? noMilestone(reply),
  );
  app.delete<Id>("/api/forge/milestones/:id", { schema: { params: idParams } }, async (req, reply) => (store.deleteMilestone(req.params.id) ? { deleted: true } : noMilestone(reply)));
  app.post<Name & { Body: { session: string } }>(
    "/api/forge/projects/:name/focus",
    { schema: { params: nameParams, body: body({ session: { type: "string", minLength: 1, maxLength: 64 } }, ["session"]) } },
    async (req, reply) => {
      if (unknown(reply, req.params.name)) return;
      return store.tieFocus(req.body.session, req.params.name) ? { saved: true } : reply.code(404).send({ error: "Séance introuvable." });
    },
  );

  /* ── Previews: the state is open to read; changing anything needs the admin mode ── */

  app.get("/api/forge/previews", async () => forge.previews());
  app.get<{ Params: { id: string } }>("/api/forge/previews/:id/log", { schema: { params: idParams } }, async (req, reply) => {
    // A build may print what it was given.
    if (needAgent(reply) || hub.needAdmin(req, reply)) return;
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
                pattern: { type: "string", maxLength: 300, pattern: "^[\\w./*!, -]*$" },
                root: { type: "boolean" },
                notify: { type: "boolean" },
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
      hub.audit(req.ip, "preview.config", `${name} ${c ? `${c.dockerfile} :${c.port} ${c.memory} Mo${c.root ? " root" : ""}${c.auto ? " auto" : ""}` : "removed"}`);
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

  app.post<Id & { Body: { hours: number } }>(
    "/api/forge/previews/:id/extend",
    { schema: { params: idParams, body: body({ hours: { type: "integer", minimum: 1, maximum: 336 } }, ["hours"]) } },
    async (req, reply) => {
      if (needAgent(reply) || hub.needAdmin(req, reply)) return;
      hub.audit(req.ip, "preview.extend", `${req.params.id} ${req.body.hours} h`);
      try {
        return await agent!.post("/forge/preview-extend", { id: req.params.id, hours: req.body.hours });
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  /** A small picture of its page, taken again after 10 minutes or when it is built anew. */
  const shots = new Map<string, { mark: string; at: number; png: Promise<Buffer> }>();
  app.get<Id>("/api/forge/previews/:id/shot", { schema: { params: idParams } }, async (req, reply) => {
    if (needAgent(reply)) return;
    const { items } = await forge.previews();
    const live = items.find((p) => p.id === req.params.id)?.live;
    if (!live) return reply.code(404).send({ error: "Cet aperçu n'est pas en ligne." });
    const mark = `${live.port} ${live.startedAt}`;
    let shot = shots.get(req.params.id);
    if (!shot || shot.mark !== mark || Date.now() - shot.at > 10 * 60_000) {
      const png = agent!.post<{ png: string }>("/shot", { port: live.port, width: 1280, height: 800 }).then((r) => Buffer.from(r.png, "base64"));
      shot = { mark, at: Date.now(), png };
      if (shots.size > 20) shots.clear();
      shots.set(req.params.id, shot);
    }
    try {
      const png = await shot.png;
      return reply.header("content-type", "image/png").header("cache-control", "private, max-age=60").send(png);
    } catch (e) {
      shots.delete(req.params.id);
      return fail(reply, e);
    }
  });
  /** What the container itself says: it may hold more than a build does. */
  app.get<Id>("/api/forge/previews/:id/output", { schema: { params: idParams } }, async (req, reply) => {
    if (needAgent(reply) || hub.needAdmin(req, reply)) return;
    try {
      return await agent!.get("/forge/preview-output", { id: req.params.id });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post("/api/forge/previews/clean", async (req, reply) => {
    if (needAgent(reply) || hub.needAdmin(req, reply)) return;
    hub.audit(req.ip, "preview.clean");
    try {
      return await agent!.post("/forge/preview-clean", {});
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
  const workspace = <B extends object>(method: "POST" | "DELETE", url: string, action: string, path: string, schema?: object) =>
    app.route<Name & { Body: B | undefined }>({
      method,
      url: `/api/forge/projects/:name/workspace${url}`,
      schema: { params: nameParams, ...(schema ? { body: schema } : {}) },
      handler: async (req, reply) => {
        const { name } = req.params;
        if (needAgent(reply) || unknown(reply, name) || hub.needAdmin(req, reply)) return;
        hub.audit(req.ip, action, [name, ...Object.values(req.body ?? {})].join(" "));
        try {
          return await agent!.post(path, { ...(req.body as object | undefined), repo: name });
        } catch (e) {
          return fail(reply, e);
        }
      },
    });
  // Without a folder: the whole repository.
  workspace<{ dir?: string }>("POST", "", "workspace.start", "/forge/workspace", { type: ["object", "null"], additionalProperties: false, properties: { dir: { anyOf: [repoPath, { const: "." }] } } });
  workspace<{ hours: number }>("POST", "/extend", "workspace.extend", "/forge/workspace-extend", body({ hours: { type: "integer", minimum: 1, maximum: 12 } }, ["hours"]));
  workspace("DELETE", "", "workspace.stop", "/forge/workspace-stop");
  app.get<Name>("/api/forge/projects/:name/folders", { schema: { params: nameParams } }, async (req, reply) => {
    if (needAgent(reply) || unknown(reply, req.params.name)) return;
    try {
      return await agent!.get("/forge/repo-folders", { repo: req.params.name });
    } catch (e) {
      return fail(reply, e);
    }
  });

  registerForgeGithubRoutes(kit);
  registerForgeToolRoutes(kit);
  registerForgeTreeRoutes(kit);
  registerForgeJournalRoutes(kit, journal);
}
