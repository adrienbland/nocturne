import type { FastifyReply } from "fastify";
import type { BackupItem, BackupSettings, BackupsState, Job, NewBucket, Power, ServerMarks, Snapshot, SnapshotFolder, Storage } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import type { Agent } from "../services/agent.js";
import type { Backups } from "../services/backups.js";
import { closeDay, history, type HistoryRange, record } from "../services/metrics.js";
import { Uptime, type Watched } from "../services/uptime.js";
import type { Hub } from "./module.js";

/** The machine over time, availability of the apps, S3 storage and backups. */

interface Tools {
  backups: Backups;
  via<T>(reply: FastifyReply, run: (a: Agent) => Promise<T>): Promise<T | FastifyReply>;
}
interface Metrics {
  cpu: { use: number | null; temp: number | null };
  mem: { total: number; free: number; available: number | null };
  gpu: { use: number; temp: number } | null;
  disks: { label: string; size: number; used: number }[];
}
const ITEM = { type: "string", pattern: "^(vol|dir):.{1,400}$" } as const;

export function registerWatchRoutes(hub: Hub, { backups, via }: Tools) {
  const { app, db, agent, bus, needAdmin, audit } = hub;

  /* ── The machine over time ── */

  app.get<{ Querystring: { range?: HistoryRange } }>(
    "/api/server/history",
    { schema: { querystring: { type: "object", properties: { range: { type: "string", enum: ["3h", "24h", "7d", "90d"] } } } } },
    async (req) => history(db, req.query.range ?? "24h"),
  );
  let n = 0;
  hub.every(1, "metrics", async () => {
    if (!agent) return;
    const m = await agent.get<Metrics>("/metrics");
    record(db, { cpu: m.cpu.use, mem: 1 - (m.mem.available ?? m.mem.free) / m.mem.total, gpu: m.gpu ? m.gpu.use : null, cpuTemp: m.cpu.temp, gpuTemp: m.gpu?.temp ?? null });
    if (n++ % 15 === 0) closeDay(db, m.disks, await agent.get<Power>("/power").catch(() => null));
  });

  /* ── Are the apps answering ── */

  const uptime = new Uptime(db, bus, () => getState<Watched[]>(db, "portals", []));
  app.get("/api/server/uptime", async () => uptime.view());
  hub.every(3, "uptime", () => uptime.tick());

  /* ── What one noted on the server's pages: the same on the phone and on the computer ── */

  const marks = (): ServerMarks => ({ devices: {}, doors: null, readTo: null, hush: {}, ...getState<Partial<ServerMarks>>(db, "server.marks", {}) });
  app.get("/api/server/marks", async () => marks());
  app.put<{ Body: Partial<ServerMarks> }>(
    "/api/server/marks",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            devices: { type: "object", maxProperties: 200, additionalProperties: false, patternProperties: { "^[0-9a-fA-F.:]{2,45}$": { type: "string", minLength: 1, maxLength: 40 } } },
            doors: { type: "array", maxItems: 2000, items: { type: "string", pattern: "^(tcp|udp):[0-9]{1,5}$" } },
            readTo: { type: "integer", minimum: 0 },
            hush: { type: "object", maxProperties: 200, additionalProperties: { type: "number" }, propertyNames: { maxLength: 300 } },
          },
        },
      },
    },
    async (req) => {
      const next = { ...marks(), ...req.body };
      next.hush = Object.fromEntries(Object.entries(next.hush).filter(([, until]) => until > Date.now()));
      setState(db, "server.marks", next);
      return next;
    },
  );

  /* ── S3 ── */

  app.get("/api/server/storage", (_req, reply) => via(reply, (a) => a.get<Storage>("/s3")));
  app.post<{ Body: { name: string; maxGb?: number } }>(
    "/api/server/storage",
    {
      schema: {
        body: { type: "object", required: ["name"], additionalProperties: false, properties: { name: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$" }, maxGb: { type: "number", minimum: 0, maximum: 100_000 } } },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "bucket.add", req.body.name);
      return via(reply, (a) => a.post<NewBucket>("/s3/add", { name: req.body.name, maxBytes: req.body.maxGb ? Math.round(req.body.maxGb * 1e9) : undefined }));
    },
  );
  app.delete<{ Params: { id: string } }>("/api/server/storage/:id", { schema: { params: { type: "object", properties: { id: { type: "string", pattern: "^[0-9a-f]{64}$" } } } } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "bucket.remove", req.params.id.slice(0, 12));
    return via(reply, (a) => a.post("/s3/remove", { id: req.params.id }));
  });

  /* ── Backups: what they hold is private, everything but their state needs the admin mode ── */

  app.get("/api/server/backups", (_req, reply) =>
    via(reply, async (a): Promise<BackupsState> => {
      const s = await a.get<{ ready: boolean; items: BackupItem[]; restoreDir: string }>("/backup");
      const { job, last } = backups.state();
      return { ...s, settings: backups.settings(), running: job, last };
    }),
  );
  app.put<{ Body: BackupSettings }>(
    "/api/server/backups",
    {
      schema: {
        body: {
          type: "object",
          required: ["on", "at", "items", "keep"],
          additionalProperties: false,
          properties: {
            on: { type: "boolean" },
            at: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
            items: { type: "array", maxItems: 200, items: { type: "object", required: ["id", "pause"], additionalProperties: false, properties: { id: ITEM, pause: { type: "boolean" } } } },
            keep: {
              type: "object",
              required: ["daily", "weekly", "monthly"],
              additionalProperties: false,
              properties: { daily: { type: "integer", minimum: 1, maximum: 400 }, weekly: { type: "integer", minimum: 1, maximum: 400 }, monthly: { type: "integer", minimum: 1, maximum: 400 } },
            },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "backup.settings", `${req.body.on ? req.body.at : "off"}, ${req.body.items.length}`);
      backups.save(req.body);
      return backups.settings();
    },
  );
  app.post<{ Params: { what: "setup" | "run" | "check" } }>(
    "/api/server/backups/:what",
    { schema: { params: { type: "object", properties: { what: { type: "string", enum: ["setup", "run", "check"] } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      const { what } = req.params;
      audit(req.ip, `backup.${what}`);
      return via(reply, (a) => (what === "run" ? backups.run() : a.post<Job>(`/backup/${what}`, {})));
    },
  );
  app.get<{ Querystring: { fresh?: string } }>("/api/server/backups/snapshots", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, (a) => a.get<Snapshot[]>("/backup/snapshots", { fresh: req.query.fresh }));
  });
  app.get<{ Querystring: { id: string; path?: string } }>("/api/server/backups/files", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return via(reply, (a) => a.get<SnapshotFolder>("/backup/ls", { id: req.query.id, path: req.query.path }));
  });
  app.post<{ Body: { id: string; path?: string } }>(
    "/api/server/backups/restore",
    { schema: { body: { type: "object", required: ["id"], additionalProperties: false, properties: { id: { type: "string", pattern: "^[0-9a-f]{8,64}$" }, path: { type: "string", maxLength: 1000 } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "backup.restore", `${req.body.id} ${req.body.path ?? ""}`.trim());
      return via(reply, (a) => a.post<{ file: string; job: Job | null }>("/backup/restore", req.body));
    },
  );
  /** The password that opens the backups, to keep somewhere else: without it they are lost with the machine. */
  app.get("/api/server/backups/password", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "backup.password");
    return via(reply, (a) => a.get("/backup/password"));
  });
}
