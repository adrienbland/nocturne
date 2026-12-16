import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import type { AppConfig } from "../config.js";
import { agentClient } from "../services/agent.js";
import { audit, isAdmin } from "./auth.js";

/**
 * Remote desktop: the page draws the screen itself (guacamole-common-js) and talks
 * to a Guacamole server through this relay. Nocturne logs in to Guacamole with its own
 * credentials, so the page never holds them; the RDP login is asked for in the page.
 */
export function registerDesktopRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database) {
  const base = config.remoteDesktopUrl;
  const ready = Boolean(base && config.guacUser && config.guacPassword);
  const agent = agentClient(config);

  async function login(): Promise<{ token: string; source: string }> {
    const r = await fetch(`${base}/api/tokens`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: config.guacUser, password: config.guacPassword }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`Guacamole refuse la connexion (${r.status}).`);
    const d = (await r.json()) as { authToken: string; dataSource: string };
    return { token: d.authToken, source: d.dataSource };
  }
  const logout = (token: string) => fetch(`${base}/api/tokens/${encodeURIComponent(token)}`, { method: "DELETE" }).catch(() => undefined);

  /** The machines Guacamole offers. */
  app.get("/api/desktop", async (req) => {
    if (!ready) return { available: false, connections: [] };
    if (!isAdmin(db, config, req)) return { available: true, connections: [] };
    try {
      const { token, source } = await login();
      try {
        const r = await fetch(`${base}/api/session/data/${source}/connections?token=${token}`, { signal: AbortSignal.timeout(8000) });
        const list = (await r.json()) as Record<string, { identifier: string; name: string; protocol: string; activeConnections: number }>;
        return {
          available: true,
          connections: Object.values(list)
            .map((c) => ({ id: c.identifier, name: c.name, protocol: c.protocol, active: c.activeConnections }))
            .sort((a, b) => a.name.localeCompare(b.name, "fr")),
        };
      } finally {
        void logout(token);
      }
    } catch (e) {
      return { available: true, connections: [], error: (e as Error).message };
    }
  });

  /** The Guacamole tunnel, relayed as is; only the screen size and formats come from the page. */
  app.get<{ Querystring: Record<string, string | string[]> }>("/api/desktop/tunnel", { websocket: true }, async (socket, req) => {
    const origin = req.headers.origin;
    const sameOrigin = !origin || (req.headers.host && new URL(origin).host === req.headers.host) || origin === config.appOrigin;
    if (!ready || !sameOrigin || !isAdmin(db, config, req)) return socket.close(4403, "admin");
    const id = String(req.query.id ?? "");
    if (!id || id.length > 200) return socket.close(4400, "id");

    // Socket messages that arrive before Guacamole answers are kept, then sent in order.
    const early: string[] = [];
    let up: WebSocket | null = null;
    let token = "";
    socket.on("message", (m: Buffer) => (up?.readyState === WebSocket.OPEN ? up.send(m.toString()) : early.push(m.toString())));
    socket.on("close", () => {
      up?.close();
      if (token) void logout(token);
    });

    try {
      // A blanked screen makes GNOME refuse to share the session: the host agent wakes it first.
      const [s] = await Promise.all([login(), agent?.post("/desktop/wake", {}).catch(() => undefined)]);
      token = s.token;
      const q = new URLSearchParams({ token, GUAC_DATA_SOURCE: s.source, GUAC_ID: id, GUAC_TYPE: "c" });
      const pass = /^GUAC_(WIDTH|HEIGHT|DPI|TIMEZONE|AUDIO|VIDEO|IMAGE)$/;
      for (const [k, v] of Object.entries(req.query)) {
        if (!pass.test(k)) continue;
        for (const one of Array.isArray(v) ? v : [v]) q.append(k, String(one).slice(0, 80));
      }
      audit(db, req.ip, "desktop.open", id);
      up = new WebSocket(`${base.replace(/^http/, "ws")}/websocket-tunnel?${q}`, "guacamole");
      up.on("open", () => {
        for (const m of early.splice(0)) up!.send(m);
      });
      up.on("message", (m) => socket.readyState === WebSocket.OPEN && socket.send(m.toString()));
      up.on("close", (code) => socket.close(code >= 4000 && code < 5000 ? code : 1000));
      up.on("error", () => socket.close(1011, "guacamole"));
    } catch (e) {
      socket.close(1011, (e as Error).message.slice(0, 100));
    }
  });
}
