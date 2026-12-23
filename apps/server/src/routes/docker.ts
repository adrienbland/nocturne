import type { FastifyReply, FastifyRequest } from "fastify";
import type { BulkRun, Container, ContainerDetails, ContainerLinks, DockerStorage, ImageUpdate, ImageUpdates, Job, LogLines, ServiceCheck, ServiceCommit, ServiceDraft, ServiceFiles, ServiceSaved, ServiceVersion, StorageRemoval } from "@nocturne/shared";
import WebSocket from "ws";
import { AgentError } from "../services/agent.js";
import { bulkOrder } from "../services/docker-order.js";
import { TEMPLATES } from "../services/docker-templates.js";
import { type Counters, DockerUsage } from "../services/docker-usage.js";
import { isAdmin } from "./auth.js";
import type { Hub } from "./module.js";

/**
 * Containers in full, services written from the app, what Docker keeps. Seeing the state needs the
 * session; settings, logs, files and every change need the admin mode. What changes goes to the
 * audit log: names only, never a value of .env.
 */

const NAME = { type: "string", pattern: "^\\w[\\w.-]{0,127}$" } as const;
const SERVICE = { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,40}$" } as const;
const params = (name: object) => ({ type: "object", required: ["name"], properties: { name } }) as const;
const shape = <R extends string>(required: R[], properties: Record<string, object>) => ({ type: "object", required, additionalProperties: false, properties }) as const;
const META = shape([], { title: { type: "string", maxLength: 80 }, category: { type: "string", maxLength: 40 }, about: { type: "string", maxLength: 500 }, url: { type: "string", maxLength: 300 }, note: { type: "string", maxLength: 500 } });
const DRAFT = {
  compose: { type: "string", minLength: 1, maxLength: 200_000 },
  env: { type: "string", maxLength: 100_000 },
  meta: META,
  base: { type: "string", maxLength: 64 },
  message: { type: "string", maxLength: 200 },
  apply: { type: "boolean" },
};
/** An image is not asked again before an hour, unless its container changed. */
const FRESH = 3_600_000;

export function registerDockerRoutes(hub: Hub) {
  const { app, db, config, agent, bus, needAdmin, audit } = hub;
  const via = async <T>(reply: FastifyReply, run: (a: NonNullable<typeof agent>) => Promise<T>) => {
    if (!agent) return reply.code(503).send({ error: "No server agent configured.", noAgent: true });
    try {
      return await run(agent);
    } catch (e) {
      if (e instanceof AgentError) return reply.code(e.status >= 500 ? 502 : e.status).send({ error: e.message });
      return reply.code(502).send({ error: "The server agent is not answering." });
    }
  };
  type Named = { Params: { name: string } };

  /* ── One container ── */

  const container = { schema: { params: params(NAME) } };
  app.get<Named>("/api/server/docker/containers/:name", container, (req, reply) =>
    via(reply, async (a) => {
      const c = await a.get<ContainerDetails>("/docker/container", { name: req.params.name });
      return isAdmin(db, config, req) ? c : { ...c, env: null, command: null, entrypoint: [], healthcheck: null, healthLog: null };
    }),
  );
  const usage = new DockerUsage(db);
  app.get<Named & { Querystring: { hours?: string } }>("/api/server/docker/containers/:name/usage", container, async (req) => {
    const hours = Number(req.query.hours);
    return usage.read(req.params.name, [1, 6, 24, 168].includes(hours) ? hours : 24);
  });
  app.get<Named & { Querystring: { tail?: string; since?: string } }>("/api/server/docker/containers/:name/logs", container, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, (a) => a.get<LogLines>("/docker/logs", { name: req.params.name, tail: String(Math.min(5000, Number(req.query.tail) || 500)), since: req.query.since }));
  });
  app.get<Named>("/api/server/docker/containers/:name/logs.txt", container, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "container.logs", req.params.name);
    return via(reply, async (a) => {
      const { lines } = await a.get<LogLines>("/docker/logs", { name: req.params.name, tail: "50000" });
      return reply
        .header("content-type", "text/plain; charset=utf-8")
        .header("content-disposition", `attachment; filename="${req.params.name}.log"`)
        .send(lines.map((l) => `${l.at} ${l.text}\n`).join(""));
    });
  });
  app.post<Named & { Body: { memory?: number; cpus?: number; policy?: string } }>(
    "/api/server/docker/containers/:name/limits",
    {
      schema: {
        params: params(NAME),
        body: { ...shape([], { memory: { type: "integer", minimum: 0 }, cpus: { type: "number", minimum: 0, maximum: 1024 }, policy: { type: "string", enum: ["no", "always", "unless-stopped", "on-failure"] } }), minProperties: 1 },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "container.limits", `${req.params.name} ${JSON.stringify(req.body)}`);
      return via(reply, (a) => a.post<ContainerDetails>("/docker/limits", { ...req.body, name: req.params.name }));
    },
  );
  app.post<Named>("/api/server/docker/containers/:name/update", container, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "container.update", req.params.name);
    return via(reply, (a) => a.post<Job>("/docker/update", { name: req.params.name }));
  });
  app.delete<Named>("/api/server/docker/containers/:name", container, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "container.remove", req.params.name);
    return via(reply, async (a) => {
      const r = await a.post("/docker/remove", { name: req.params.name });
      bus.publish({ type: "container.removed", title: `${req.params.name} a été supprimé.`, data: { name: req.params.name } });
      return r;
    });
  });

  /** A shell inside the container, like /api/term: same origin, admin mode, closed when it ends. */
  app.get<Named & { Querystring: { cols?: string; rows?: string } }>("/api/server/docker/containers/:name/term", { websocket: true, ...container }, (socket, req) => {
    const { origin, host } = req.headers;
    const sameOrigin = !origin || (host && URL.canParse(origin) && new URL(origin).host === host) || origin === config.appOrigin;
    if (!agent || !sameOrigin || !isAdmin(db, config, req)) {
      socket.send("\r\n\x1b[31mOuvre le mode admin pour utiliser le terminal.\x1b[0m\r\n");
      return socket.close(4403, "admin");
    }
    const { name } = req.params;
    audit(req.ip, "container.term", name);
    const started = Date.now();
    const up = new WebSocket(agent.wsUrl("/term", { container: name, cols: Number(req.query.cols) || 100, rows: Number(req.query.rows) || 30 }), { headers: { authorization: `Bearer ${agent.token}` } });
    const pending: string[] = [];
    up.on("open", () => pending.splice(0).forEach((m) => up.send(m)));
    up.on("message", (m) => socket.readyState === 1 && socket.send(m.toString()));
    up.on("close", () => socket.close());
    up.on("error", () => (socket.send("\r\n\x1b[31mImpossible d'ouvrir un terminal dans ce conteneur.\x1b[0m\r\n"), socket.close()));
    const watch = setInterval(() => {
      if (isAdmin(db, config, req)) return;
      socket.send("\r\n\x1b[33mMode admin expiré : terminal fermé.\x1b[0m\r\n");
      socket.close();
    }, 15_000);
    socket.on("message", (m: Buffer) => (up.readyState === 1 ? up.send(m.toString()) : pending.length < 200 && pending.push(m.toString())));
    socket.on("close", () => {
      clearInterval(watch);
      up.close();
      audit(req.ip, "container.term.close", `${name} ${Math.round((Date.now() - started) / 1000)} s`);
    });
  });

  /* ── Several at once ── */

  const links = () => agent!.get<ContainerLinks>("/docker/links");
  app.get("/api/server/docker/links", (_req, reply) => via(reply, links));
  let bulk: BulkRun | null = null;
  app.get("/api/server/docker/bulk", async () => bulk);
  app.post<{ Body: { action: BulkRun["action"]; names: string[] } }>(
    "/api/server/docker/bulk",
    { schema: { body: shape(["action", "names"], { action: { type: "string", enum: ["start", "stop", "restart"] }, names: { type: "array", minItems: 1, maxItems: 100, uniqueItems: true, items: NAME } }) } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      if (bulk && !bulk.endedAt) return reply.code(409).send({ error: "Un autre groupe est en cours." });
      return via(reply, async () => {
        const { action, names } = req.body;
        const run: BulkRun = { action, startedAt: new Date().toISOString(), endedAt: null, items: names.map((name) => ({ name, state: "waiting", error: null })) };
        bulk = run;
        try {
          const order = bulkOrder(names, await links(), action);
          run.items.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
        } catch (e) {
          bulk = null;
          throw e;
        }
        audit(req.ip, `container.bulk.${action}`, names.join(", ").slice(0, 1000));
        void oneByOne(run, req);
        return run;
      });
    },
  );
  /** Through the route of a single container: same rights, same log, same events. */
  const oneByOne = async (run: BulkRun, req: FastifyRequest) => {
    const { cookie, authorization, origin, host } = req.headers;
    const headers = Object.fromEntries(Object.entries({ cookie, authorization, origin, host }).filter(([, v]) => v)) as Record<string, string>;
    for (const i of run.items) {
      i.state = "running";
      const r = await app.inject({ method: "POST", url: `/api/server/containers/${encodeURIComponent(i.name)}`, headers, body: { action: run.action }, remoteAddress: req.ip }).catch(() => null);
      i.state = r?.statusCode === 200 ? "done" : "failed";
      if (i.state === "failed") i.error = ((r?.json() as { error?: string } | undefined)?.error ?? "Pas de réponse.").slice(0, 300);
    }
    run.endedAt = new Date().toISOString();
  };

  /* ── Newer images ── */

  type Row = { container: string; image: string; image_id: string; state: ImageUpdate["state"]; newer: string | null; error: string | null; checked_at: string };
  type Seen = Container & { imageId: string; stack: string | null };
  let checking: ImageUpdates["checking"] = null;
  const watched = async () => (await agent!.get<Seen[]>("/docker/containers")).filter((c) => c.owner !== "game" && c.owner !== "nocturne");
  const rows = () => new Map((db.prepare("SELECT * FROM docker_updates").all() as Row[]).map((r) => [r.container, r]));
  const updates = async (): Promise<ImageUpdates> => {
    const known = rows();
    const items = (await watched()).map((c): ImageUpdate => {
      const r = known.get(c.name);
      // Another image since the last answer: that answer says nothing of this one.
      const row = r && r.image_id === c.imageId && r.image === c.image ? r : null;
      return { container: c.name, owner: c.owner, stack: c.stack, image: c.image, state: row?.state ?? null, newer: row?.newer ?? null, error: row?.error ?? null, checkedAt: row?.checked_at ?? null, can: !c.self && (c.owner === "git" || c.owner === "compose") };
    });
    return { items, checking, checkedAt: items.map((i) => i.checkedAt).filter((x): x is string => !!x).sort().at(-1) ?? null };
  };
  app.get("/api/server/docker/updates", (_req, reply) => via(reply, updates));
  app.post<{ Body: { name?: string } }>("/api/server/docker/updates", { schema: { body: shape([], { name: NAME }) } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, async (a) => {
      if (checking) return updates();
      const known = rows();
      const old = (c: Seen) => {
        const r = known.get(c.name);
        return !r || r.image_id !== c.imageId || r.image !== c.image || Date.now() - Date.parse(r.checked_at) > (r.state === "unknown" ? FRESH / 6 : FRESH);
      };
      const all = await watched();
      const todo = all.filter((c) => (!req.body.name || c.name === req.body.name) && old(c));
      audit(req.ip, "docker.updates", req.body.name);
      for (const name of known.keys()) if (!all.some((c) => c.name === name)) db.prepare("DELETE FROM docker_updates WHERE container = ?").run(name);
      if (todo.length) {
        const state = (checking = { done: 0, total: todo.length });
        const queue = [...todo];
        const worker = async () => {
          for (let c = queue.shift(); c; c = queue.shift()) {
            const r = await a.post<{ image: string; imageId: string; state: string; newer: string | null; error: string | null }>("/docker/update-check", { name: c.name }).catch(() => null);
            if (r) db.prepare("INSERT OR REPLACE INTO docker_updates VALUES (?, ?, ?, ?, ?, ?, ?)").run(c.name, r.image, r.imageId, r.state, r.newer, r.error, new Date().toISOString());
            state.done++;
          }
        };
        void Promise.all([worker(), worker(), worker()])
          .then(async () => {
            const n = (await updates()).items.filter((i) => i.state === "new" || i.newer).length;
            if (!req.body.name && n) bus.publish({ type: "docker.updates", title: n > 1 ? `${n} conteneurs ont une image plus récente.` : "Un conteneur a une image plus récente.", data: { count: n } });
          })
          .catch((e) => app.log.warn({ err: String(e) }, "docker updates"))
          .finally(() => (checking = null));
      }
      return updates();
    });
  });

  /* ── Images, volumes, networks ── */

  app.get<{ Querystring: { fresh?: string } }>("/api/server/docker/storage", (req, reply) => via(reply, (a) => a.get<DockerStorage>("/docker/storage", { fresh: req.query.fresh === "1" ? "1" : undefined })));
  app.post<{ Body: { what: "image" | "volume" | "network"; ids: string[]; confirm?: string } }>(
    "/api/server/docker/storage/remove",
    {
      schema: {
        body: shape(["what", "ids"], {
          what: { type: "string", enum: ["image", "volume", "network"] },
          ids: { type: "array", minItems: 1, maxItems: 300, uniqueItems: true, items: { type: "string", pattern: "^\\w[\\w.:-]{0,255}$" } },
          confirm: { type: "string", maxLength: 256 },
        }),
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      const { what, ids } = req.body;
      if (what === "volume" && (ids.length !== 1 || req.body.confirm !== ids[0])) return reply.code(409).send({ error: "Un volume se supprime seul, en écrivant son nom." });
      audit(req.ip, `docker.${what}.remove`, ids.map((x) => x.replace(/^sha256:(.{12}).*/, "$1")).join(", ").slice(0, 1000));
      return via(reply, async (a) => {
        const r = await a.post<StorageRemoval>("/docker/storage-remove", req.body);
        if (what === "volume" && r.removed.length) bus.publish({ type: "docker.volume.removed", level: "warn", title: `Le volume ${ids[0]} a été supprimé.`, data: { name: ids[0] } });
        return r;
      });
    },
  );

  /* ── Services described in Git ── */

  app.get("/api/server/docker/templates", async () => TEMPLATES);
  app.get<{ Querystring: { near?: string } }>("/api/server/docker/free-port", (req, reply) => via(reply, (a) => a.get<{ port: number; bind: string; subnet: string }>("/docker/free-port", { near: String(Number(req.query.near) || 4410) })));

  const service = { schema: { params: params(SERVICE) } };
  app.get<Named>("/api/server/docker/services/:name", service, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, (a) => a.get<ServiceFiles>("/docker/service", { name: req.params.name }));
  });
  app.get<Named>("/api/server/docker/services/:name/env", service, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "service.env.read", req.params.name);
    reply.header("cache-control", "no-store");
    return via(reply, (a) => a.get<{ text: string }>("/docker/service-env", { name: req.params.name }));
  });
  app.get<Named>("/api/server/docker/services/:name/history", service, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, (a) => a.get<ServiceCommit[]>("/docker/service-history", { name: req.params.name }));
  });
  app.get<{ Params: { name: string; hash: string } }>(
    "/api/server/docker/services/:name/history/:hash",
    { schema: { params: { type: "object", required: ["name", "hash"], properties: { name: SERVICE, hash: { type: "string", pattern: "^[0-9a-f]{7,40}$" } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      return via(reply, (a) => a.get<ServiceVersion>("/docker/service-version", req.params));
    },
  );
  app.post<Named & { Body: ServiceDraft & { create?: boolean } }>(
    "/api/server/docker/services/:name/check",
    { schema: { params: params(SERVICE), body: shape(["compose"], { ...DRAFT, create: { type: "boolean" } }) } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      return via(reply, (a) => a.post<ServiceCheck>("/docker/service-check", { ...req.body, name: req.params.name }));
    },
  );
  const write = (create: boolean) => async (req: FastifyRequest<Named & { Body: ServiceDraft }>, reply: FastifyReply) => {
    if (needAdmin(req, reply)) return reply;
    const { name } = req.params;
    const what = [req.body.compose && "compose.yaml", req.body.env !== undefined && ".env", req.body.meta && "nocturne.json"].filter(Boolean).join(", ");
    audit(req.ip, create ? "service.create" : "service.edit", `${name} (${what})`);
    return via(reply, async (a) => {
      const r = await a.post<ServiceSaved>("/docker/service-save", { ...req.body, name, create });
      bus.publish({ type: create ? "service.created" : "service.edited", title: create ? `Nouveau service : ${name}.` : `Service ${name} modifié.`, data: { name, commit: r.commit } });
      if (!create || !req.body.apply) return r;
      // Launched here rather than by a second request: closing the page in between must not leave it off.
      audit(req.ip, "stack.enable", name);
      try {
        const job = await a.post<Job>("/docker/stack", { name, action: "enable" });
        bus.publish({ type: "stack.enable", title: `Service ${name} : lancement.`, data: { name, action: "enable" } });
        return { ...r, job };
      } catch (e) {
        return { ...r, launchError: e instanceof Error ? e.message : String(e) };
      }
    });
  };
  const draft = { schema: { params: params(SERVICE), body: shape(["compose"], DRAFT) } };
  app.post<Named & { Body: ServiceDraft }>("/api/server/docker/services/:name", draft, write(true));
  app.put<Named & { Body: ServiceDraft }>("/api/server/docker/services/:name", draft, write(false));
  app.delete<Named & { Body: { confirm: string; volumes?: boolean } }>(
    "/api/server/docker/services/:name",
    { schema: { params: params(SERVICE), body: shape(["confirm"], { confirm: { type: "string", maxLength: 60 }, volumes: { type: "boolean" } }) } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      const { name } = req.params;
      audit(req.ip, "service.delete", `${name}${req.body.volumes ? " (avec ses volumes)" : ""}`);
      return via(reply, async (a) => {
        const j = await a.post<Job>("/docker/service-delete", { name, confirm: req.body.confirm, volumes: req.body.volumes === true });
        bus.publish({ type: "service.deleted", level: "warn", title: `Service ${name} supprimé${req.body.volumes ? " avec ses volumes" : ""}.`, data: { name } });
        return j;
      });
    },
  );

  hub.every(1, "container usage", async () => {
    if (agent) usage.record(await agent.get<Counters>("/docker/usage"));
  });
}
