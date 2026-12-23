import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Readable } from "node:stream";
import WebSocket from "ws";
import type { AppConfig } from "../config.js";
import { agentClient, AgentError } from "../services/agent.js";
import type { Discord } from "../services/discord.js";
import { COLORS } from "../services/discord.js";
import { awardXp } from "../services/rpg.service.js";
import { audit, isAdmin } from "./auth.js";

/**
 * The server, from Nocturne: its pulse (read-only), Git and GitHub, files and a terminal, all
 * through the host agent. Reading the state is open to the session; anything that shows file
 * contents or changes something needs the admin mode, and is written to the audit log.
 */

interface Metrics {
  cpu: { use: number | null; cores: number; model: string; temp: number | null };
  mem: { total: number; free: number; available: number | null };
  gpu: { name: string; temp: number; use: number; memUsed: number; memTotal: number; power: number } | null;
  disks: { label: string; path: string; size: number; used: number; avail: number }[];
  containers: { name: string; image: string; state: string; status: string; ports: string }[] | null;
  load: number[];
  uptime: number;
  host: string;
  at: string;
}

const HISTORY = 240; // 2 h at one point every 30 s
const ALERT_EVERY_MS = 60 * 60_000;

export function registerHostRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, discord: Discord) {
  const agent = agentClient(config);
  const history: { at: string; cpu: number | null; mem: number; gpu: number | null; gpuTemp: number | null; cpuTemp: number | null }[] = [];
  let last: Metrics | null = null;
  const alerted = new Map<string, number>();

  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof AgentError) return reply.code(e.status >= 500 ? 502 : e.status).send({ error: e.message });
    return reply.code(502).send({ error: "The server agent is not answering." });
  };
  const needAgent = (reply: FastifyReply) => (agent ? false : (reply.code(503).send({ error: "No server agent configured.", noAgent: true }), true));
  const needAdmin = (req: FastifyRequest, reply: FastifyReply) => {
    if (isAdmin(db, config, req)) return false;
    reply.code(403).send({ error: "Open the admin mode first.", needsAdmin: true });
    return true;
  };

  /* ── Pulse: sampled every 30 s, with alerts ── */

  const alert = (kind: string, title: string, description: string) => {
    const at = alerted.get(kind) ?? 0;
    if (Date.now() - at < ALERT_EVERY_MS) return;
    alerted.set(kind, Date.now());
    discord.send("homelab", { title, description, color: COLORS.ember }).catch((e) => app.log.warn({ err: String(e) }, "discord alert"));
  };
  const sample = async () => {
    if (!agent) return;
    try {
      const m = await agent.get<Metrics>("/metrics");
      last = m;
      history.push({
        at: m.at,
        cpu: m.cpu.use,
        mem: 1 - (m.mem.available ?? m.mem.free) / m.mem.total,
        gpu: m.gpu?.use ?? null,
        gpuTemp: m.gpu?.temp ?? null,
        cpuTemp: m.cpu.temp,
      });
      if (history.length > HISTORY) history.shift();
      if (m.gpu && m.gpu.temp >= 85) alert("gpu", "GPU brûlant", `${m.gpu.name} à ${m.gpu.temp} °C.`);
      if (m.cpu.temp !== null && m.cpu.temp >= 92) alert("cpu", "Processeur brûlant", `${m.cpu.temp} °C.`);
      for (const d of m.disks)
        if (d.size && d.used / d.size >= 0.92)
          alert(`disk:${d.label}`, `Disque ${d.label} presque plein`, `${Math.round((d.used / d.size) * 100)} % utilisés.`);
    } catch (e) {
      app.log.debug({ err: String(e) }, "pulse");
    }
  };
  if (agent && process.env.NODE_ENV !== "test") {
    void sample();
    const t = setInterval(() => void sample(), 30_000);
    t.unref();
    app.addHook("onClose", async () => clearInterval(t));
  }

  app.get("/api/host/pulse", async (_req, reply) => {
    if (needAgent(reply)) return;
    if (!last || Date.now() - Date.parse(last.at) > 25_000) await sample();
    if (!last) return reply.code(502).send({ error: "The server agent is not answering." });
    return { ...last, history };
  });

  /* ── Git ── */

  app.get("/api/git/repos", async (_req, reply) => {
    if (needAgent(reply)) return;
    try {
      return await agent!.get("/git/repos");
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get("/api/git/heatmap", async (_req, reply) => {
    if (needAgent(reply)) return;
    try {
      return await agent!.get("/git/heatmap");
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<{ Params: { repo: string; what: string }; Querystring: Record<string, string> }>("/api/git/:repo/:what", async (req, reply) => {
    if (needAgent(reply)) return;
    const { repo, what } = req.params;
    if (!["status", "log", "branches", "diff"].includes(what)) return reply.code(404).send({ error: "Not found." });
    // A diff shows file contents: admin mode.
    if (what === "diff" && needAdmin(req, reply)) return;
    try {
      return await agent!.get(`/git/${encodeURIComponent(repo)}/${what}`, {
        n: req.query.n,
        path: req.query.path,
        staged: req.query.staged,
        commit: req.query.commit,
      });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post<{ Params: { repo: string }; Body: { action: string; files?: string[]; message?: string; ref?: string; setUpstream?: boolean } }>(
    "/api/git/:repo",
    {
      schema: {
        body: {
          type: "object",
          required: ["action"],
          additionalProperties: false,
          properties: {
            action: {
              type: "string",
              enum: ["stage", "unstage", "discard", "commit", "checkout", "branch", "merge", "fetch", "pull", "push", "stash", "stash-pop"],
            },
            files: { type: "array", maxItems: 500, items: { type: "string", maxLength: 1000 } },
            message: { type: "string", maxLength: 5000 },
            ref: { type: "string", maxLength: 200 },
            setUpstream: { type: "boolean" },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAgent(reply) || needAdmin(req, reply)) return;
      const { repo } = req.params;
      audit(db, req.ip, `git.${req.body.action}`, `${repo} ${req.body.ref ?? ""} ${(req.body.message ?? "").split("\n")[0]}`.trim());
      try {
        const out = await agent!.post<{ output: string }>(`/git/${encodeURIComponent(repo)}`, req.body);
        let rpg = null;
        if (req.body.action === "commit") {
          const hash = /\[[^\]]* ([0-9a-f]{7,40})\]/.exec(out.output)?.[1] ?? `${Date.now()}`;
          rpg = awardXp(db, { stat: "forge", deltaXp: 15, source: "git", label: `Commit dans ${repo}`, ref: `commit:${repo}:${hash}` });
        }
        if (req.body.action === "push" && !discord.bot)
          discord
            .send("git", {
              title: `Push sur ${repo}`,
              description:
                out.output
                  .split("\n")
                  .filter((l) => /->|\.\./.test(l))
                  .join("\n")
                  .slice(0, 1000) || "Poussé.",
              color: COLORS.sage,
            })
            .catch(() => undefined);
        return { ...out, rpg };
      } catch (e) {
        return fail(reply, e);
      }
    },
  );

  /* ── GitHub (through gh on the server) ── */

  app.get<{ Params: { what: string }; Querystring: { repo?: string; n?: string } }>("/api/github/:what", async (req, reply) => {
    if (needAgent(reply)) return;
    if (!["user", "repos", "pulls", "issues", "runs", "releases", "graph"].includes(req.params.what)) return reply.code(404).send({ error: "Not found." });
    try {
      return await agent!.get(`/github/${req.params.what}`, { repo: req.query.repo, n: req.query.n });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.post<{ Body: Record<string, unknown> & { action: string } }>(
    "/api/github",
    {
      bodyLimit: 3_000_000,
      schema: {
        body: {
          type: "object",
          required: ["action"],
          properties: {
            action: { type: "string", enum: ["fork-clone", "clone", "pr-create", "publish"] },
            repo: { type: "string", maxLength: 200 },
            local: { type: "string", maxLength: 100 },
            head: { type: "string", maxLength: 200 },
            base: { type: "string", maxLength: 200 },
            title: { type: "string", maxLength: 250 },
            body: { type: "string", maxLength: 20000 },
            name: { type: "string", maxLength: 100 },
            message: { type: "string", maxLength: 500 },
            private: { type: "boolean" },
            files: { type: "object", additionalProperties: { type: "string" } },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAgent(reply) || needAdmin(req, reply)) return;
      audit(db, req.ip, `github.${req.body.action}`, String(req.body.repo ?? req.body.name ?? req.body.local ?? ""));
      try {
        return await agent!.post("/github", req.body);
      } catch (e) {
        return fail(reply, e);
      }
    },
  );

  /* ── Files (admin mode for everything: contents of the server) ── */

  app.get("/api/files/roots", async (_req, reply) => {
    if (needAgent(reply)) return;
    try {
      return await agent!.get("/fs/roots");
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<{ Querystring: { root: string; path?: string } }>("/api/files/list", async (req, reply) => {
    if (needAgent(reply) || needAdmin(req, reply)) return;
    try {
      return await agent!.get("/fs/list", { root: req.query.root, path: req.query.path });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<{ Querystring: { root: string; path: string } }>("/api/files/read", async (req, reply) => {
    if (needAgent(reply) || needAdmin(req, reply)) return;
    try {
      return await agent!.get("/fs/read", { root: req.query.root, path: req.query.path });
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<{ Querystring: { root: string; path: string } }>("/api/files/download", async (req, reply) => {
    if (needAgent(reply) || needAdmin(req, reply)) return;
    audit(db, req.ip, "files.download", `${req.query.root}:${req.query.path}`);
    const r = await agent!.raw("/fs/download", { root: req.query.root, path: req.query.path }).catch(() => null);
    if (!r?.ok || !r.body) return reply.code(r?.status ?? 502).send({ error: "Download failed." });
    reply.header("content-type", "application/octet-stream");
    reply.header("content-disposition", r.headers.get("content-disposition") ?? "attachment");
    const len = r.headers.get("content-length");
    if (len) reply.header("content-length", len);
    return reply.send(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream));
  });
  // Uploads are streamed through, never held in memory.
  app.addContentTypeParser("application/octet-stream", (_req, payload, done) => done(null, payload));
  app.put<{ Querystring: { root: string; path: string; overwrite?: string } }>("/api/files/upload", { bodyLimit: 20 * 1024 ** 3 }, async (req, reply) => {
    if (needAgent(reply) || needAdmin(req, reply)) return;
    audit(db, req.ip, "files.upload", `${req.query.root}:${req.query.path}`);
    const r = await agent!
      .raw(
        "/fs/upload",
        { root: req.query.root, path: req.query.path, overwrite: req.query.overwrite },
        {
          method: "PUT",
          body: Readable.toWeb(req.body as Readable) as unknown as BodyInit,
          duplex: "half",
          headers: { "content-type": "application/octet-stream" },
        },
      )
      .catch(() => null);
    if (!r) return reply.code(502).send({ error: "Upload failed." });
    return reply.code(r.status).send(await r.json().catch(() => ({})));
  });
  app.post<{ Body: { op: "write" | "mkdir" | "rename" | "delete"; root: string; path: string; to?: string; text?: string } }>(
    "/api/files",
    {
      bodyLimit: 3_000_000,
      schema: {
        body: {
          type: "object",
          required: ["op", "root", "path"],
          additionalProperties: false,
          properties: {
            op: { type: "string", enum: ["write", "mkdir", "rename", "delete"] },
            root: { type: "string", maxLength: 100 },
            path: { type: "string", maxLength: 2000 },
            to: { type: "string", maxLength: 2000 },
            text: { type: "string" },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAgent(reply) || needAdmin(req, reply)) return;
      const { op, ...b } = req.body;
      audit(db, req.ip, `files.${op}`, `${b.root}:${b.path}${b.to ? ` -> ${b.to}` : ""}`);
      try {
        return await agent!.post(`/fs/${op}`, b);
      } catch (e) {
        return fail(reply, e);
      }
    },
  );

  /* ── Terminal: the browser's WebSocket piped to a pseudo-terminal on the server ── */

  app.get<{ Querystring: { cols?: string; rows?: string } }>("/api/term", { websocket: true }, (socket, req) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    // Only from Nocturne's own pages (a cross-site page can't open it with the cookie).
    const sameOrigin = !origin || (host && new URL(origin).host === host) || origin === config.appOrigin;
    if (!agent || !sameOrigin || !isAdmin(db, config, req)) {
      socket.send("\r\n\x1b[31mOuvre le mode admin pour utiliser le terminal.\x1b[0m\r\n");
      return socket.close(4403, "admin");
    }
    audit(db, req.ip, "term.open");
    const started = Date.now();
    const upstream = new WebSocket(agent.wsUrl("/term", { cols: Number(req.query.cols) || 100, rows: Number(req.query.rows) || 30 }), {
      headers: { authorization: `Bearer ${agent.token}` },
    });
    const pending: (string | Buffer)[] = [];
    upstream.on("open", () => pending.splice(0).forEach((m) => upstream.send(m)));
    upstream.on("message", (m) => socket.readyState === 1 && socket.send(m.toString()));
    upstream.on("close", () => socket.close());
    upstream.on("error", () => (socket.send("\r\n\x1b[31mAgent injoignable.\x1b[0m\r\n"), socket.close()));
    // The admin mode ends: so does the terminal.
    const watch = setInterval(() => {
      if (!isAdmin(db, config, req)) {
        socket.send("\r\n\x1b[33mMode admin expiré : terminal fermé.\x1b[0m\r\n");
        socket.close();
      }
    }, 15_000);
    socket.on("message", (m: Buffer) => (upstream.readyState === 1 ? upstream.send(m.toString()) : pending.push(m.toString())));
    socket.on("close", () => {
      clearInterval(watch);
      upstream.close();
      audit(db, req.ip, "term.close", `${Math.round((Date.now() - started) / 1000)} s`);
    });
  });

  /* ── The audit log ── */

  app.get("/api/audit", async () => {
    db.prepare("DELETE FROM audit_log WHERE at < ?").run(new Date(Date.now() - 365 * 86_400_000).toISOString());
    return db.prepare("SELECT at, ip, action, detail FROM audit_log ORDER BY id DESC LIMIT 200").all();
  });

  return { agent };
}
