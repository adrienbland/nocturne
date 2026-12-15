import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { LibraryIndex } from "../services/library.js";
import { moodleSession } from "../services/moodle-session.js";
import { loadAccount, saveAccount, SsoError } from "../services/sso.js";
import { buildPlan, moodleClient, MoodleError, moodleState, parseToken, runSync } from "../services/moodle.js";

/**
 * /api/moodle: connect with a token (pasted in Settings), preview what a sync would take,
 * sync now, and a daily sync once connected.
 */
export function registerMoodleRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, index: (fresh?: boolean) => LibraryIndex) {
  const base = config.moodleUrl;
  const deps = { index, coursesDir: config.coursesPath };
  const token = () => moodleState.get(db, "moodle.token");
  let running: Promise<unknown> | null = null;
  const fail = (e: unknown) => {
    if (e instanceof SsoError)
      return { statusCode: e.code === "login" ? 401 : 502, error: e.code === "login" ? "Identifiant ou mot de passe de l'ENT refusé." : e.message, code: e.code };
    const code = e instanceof MoodleError ? e.code : "network";
    if (code === "token") moodleState.set(db, "moodle.lasterror", "token");
    return {
      statusCode: code === "token" ? 401 : 502,
      error: code === "token" ? "Moodle refused the token (expired or revoked): connect again." : e instanceof Error ? e.message : String(e),
      code,
    };
  };

  app.get("/api/moodle/status", async () => {
    const last = moodleState.get(db, "moodle.lastresult");
    return {
      configured: Boolean(base && config.coursesPath),
      url: base || null,
      connected: Boolean(token() || loadAccount(db, config.dataDir)),
      user: moodleState.get(db, "moodle.user"),
      site: moodleState.get(db, "moodle.site"),
      lastRun: moodleState.get(db, "moodle.lastrun"),
      lastResult: last ? JSON.parse(last) : null,
      lastError: moodleState.get(db, "moodle.lasterror"),
      schoolAccount: loadAccount(db, config.dataDir)?.username ?? null,
      // Where the user gets a token: the login page hands it to the "app" (see Settings).
      launchUrl: base
        ? `${base}/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${Math.floor(Math.random() * 1e9)}&urlscheme=moodlemobile`
        : null,
      keysUrl: base ? `${base}/user/managetoken.php` : null,
    };
  });

  /**
   * A key pasted by hand, or the Moodle login (username + password of a Moodle account, not the
   * ENT): exchanged once for a key through login/token.php. The password is never stored.
   */
  app.post<{ Body: { token?: string; username?: string; password?: string } }>(
    "/api/moodle/token",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            token: { type: "string", minLength: 10, maxLength: 4000 },
            username: { type: "string", minLength: 1, maxLength: 200 },
            password: { type: "string", minLength: 1, maxLength: 500 },
          },
        },
      },
    },
    async (req, reply) => {
      if (!base) return reply.code(501).send({ error: "MOODLE_URL is not configured." });
      let raw = req.body.token ?? "";
      if (!raw && req.body.username && req.body.password) {
        try {
          const r = await fetch(`${base}/login/token.php`, {
            method: "POST",
            body: new URLSearchParams({
              username: req.body.username,
              password: req.body.password,
              service: "moodle_mobile_app",
            }),
            signal: AbortSignal.timeout(30_000),
          });
          const data = (await r.json()) as {
            token?: string;
            error?: string;
            errorcode?: string;
          };
          // No Moodle password of its own (accounts signed in through the school portal): try the school login.
          if (!data.token && data.errorcode === "invalidlogin") {
            const account = { username: req.body.username, password: req.body.password };
            try {
              const done = await viaSchool(account);
              saveAccount(db, config.dataDir, account);
              return done;
            } catch (e) {
              if (e instanceof SsoError && e.code !== "login") return reply.code(502).send({ error: e.message, code: e.code });
              if (!(e instanceof SsoError)) throw e;
            }
            return reply.code(401).send({ error: "Identifiant ou mot de passe refusé par Moodle et par la connexion de l'école.", code: "login" });
          }
          if (!data.token)
            return reply.code(401).send({
              error: data.errorcode === "invalidlogin" ? "Identifiant ou mot de passe refusé par Moodle." : (data.error ?? "Moodle refused the login."),
              code: data.errorcode ?? "login",
            });
          raw = data.token;
        } catch (e) {
          return reply.code(502).send({
            error: e instanceof Error ? e.message : String(e),
            code: "network",
          });
        }
      }
      const tok = parseToken(raw);
      if (!tok) return reply.code(400).send({ error: "This does not look like a Moodle token." });
      try {
        const info = await moodleClient(base, tok).call<{
          sitename: string;
          fullname: string;
        }>("core_webservice_get_site_info");
        moodleState.set(db, "moodle.token", tok);
        moodleState.set(db, "moodle.user", info.fullname);
        moodleState.set(db, "moodle.site", info.sitename);
        moodleState.set(db, "moodle.lasterror", null);
        return { connected: true, user: info.fullname, site: info.sitename };
      } catch (e) {
        const f = fail(e);
        return reply.code(f.statusCode).send({ error: f.error, code: f.code });
      }
    },
  );

  /**
   * The school (ENT) login, kept encrypted on the server: each sync signs in again and uses the
   * Moodle session like the site's own pages do (works when the mobile-app web services are off).
   */
  const session = (account: { username: string; password: string }) =>
    moodleSession(base, account, fetch, (trace) => app.log.warn({ trace }, "school login did not reach Moodle"));
  const viaSchool = async (account: { username: string; password: string }) => {
    const conn = await session(account);
    moodleState.set(db, "moodle.token", null);
    moodleState.set(db, "moodle.user", conn.user);
    moodleState.set(db, "moodle.site", conn.site);
    moodleState.set(db, "moodle.lasterror", null);
    return { connected: true, user: conn.user, site: conn.site };
  };
  /** The token if there is one, else a fresh session with the school login. */
  const connection = async () => {
    const tok = token();
    if (tok) return tok;
    const account = loadAccount(db, config.dataDir);
    return account ? session(account) : null;
  };
  app.post<{ Body: { username: string; password: string } }>(
    "/api/moodle/school",
    {
      schema: {
        body: {
          type: "object",
          required: ["username", "password"],
          additionalProperties: false,
          properties: { username: { type: "string", minLength: 3, maxLength: 200 }, password: { type: "string", minLength: 1, maxLength: 500 } },
        },
      },
    },
    async (req, reply) => {
      if (!base) return reply.code(501).send({ error: "MOODLE_URL is not configured." });
      try {
        const r = await viaSchool(req.body);
        saveAccount(db, config.dataDir, req.body);
        return r;
      } catch (e) {
        if (e instanceof SsoError)
          return reply
            .code(e.code === "login" ? 401 : 502)
            .send({ error: e.code === "login" ? "Identifiant ou mot de passe de l'ENT refusé." : e.message, code: e.code });
        const f = fail(e);
        return reply.code(f.statusCode).send({ error: f.error, code: f.code });
      }
    },
  );

  app.delete("/api/moodle/token", async () => {
    saveAccount(db, config.dataDir, null);
    for (const k of ["moodle.token", "moodle.user", "moodle.site", "moodle.lasterror"]) moodleState.set(db, k, null);
    return { connected: false };
  });

  app.get("/api/moodle/preview", async (_req, reply) => {
    if (!base) return reply.code(400).send({ error: "Connect Moodle first." });
    try {
      const conn = await connection();
      if (!conn) return reply.code(400).send({ error: "Connect Moodle first." });
      const plan = await buildPlan(db, deps, base, conn);
      // The preview stays light: no page HTML.
      return {
        ...plan,
        sections: plan.sections.map((s) => ({
          ...s,
          items: s.items.map(({ html: _h, ...i }) => i),
        })),
      };
    } catch (e) {
      const f = fail(e);
      return reply.code(f.statusCode).send({ error: f.error, code: f.code });
    }
  });

  const sync = async () => {
    if (!base || !config.coursesPath) throw new MoodleError("Connect Moodle first.", "setup");
    if (running) return running;
    running = (async () => {
      const conn = await connection();
      if (!conn) throw new MoodleError("Connect Moodle first.", "setup");
      return runSync(db, deps, base, conn);
    })().finally(() => (running = null));
    return running;
  };

  app.post("/api/moodle/sync", async (_req, reply) => {
    try {
      return await sync();
    } catch (e) {
      const f = fail(e);
      return reply.code(f.statusCode).send({ error: f.error, code: f.code });
    }
  });

  // Daily, at the first check after 7:00 (checked every hour).
  if (config.nodeEnv !== "test") {
    const timer = setInterval(() => {
      const last = moodleState.get(db, "moodle.lastrun");
      const today = new Date().toLocaleDateString("sv-SE");
      if (!(token() || loadAccount(db, config.dataDir)) || new Date().getHours() < 7 || (last && new Date(last).toLocaleDateString("sv-SE") === today)) return;
      sync().catch((e) => app.log.warn({ err: e instanceof Error ? e.message : e }, "moodle sync failed"));
    }, 3600_000);
    app.addHook("onClose", async () => clearInterval(timer));
  }
}
