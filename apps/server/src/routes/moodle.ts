import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { LibraryIndex } from "../services/library.js";
import { moodleSession } from "../services/moodle-session.js";
import { listGrades, syncGrades } from "../services/grades.js";
import { listActivity } from "../services/activity.js";
import { listTimetable, schoolYearStart, seanceUnits, syncTimetable, unitDatesFromTimetable } from "../services/timetable.js";
import { loadAccount, saveAccount, SsoError } from "../services/sso.js";
import { courseChoices, buildPlan, moodleClient, MoodleError, moodleState, parseToken, runSync } from "../services/moodle.js";

/**
 * /api/moodle: connect with a token (pasted in Settings), preview what a sync would take,
 * sync now, and a daily sync once connected.
 */
export function registerMoodleRoutes(
  app: FastifyInstance,
  config: AppConfig,
  db: Database.Database,
  index: (fresh?: boolean) => LibraryIndex,
  prepareRevision?: () => Promise<void>,
) {
  const base = config.moodleUrl;
  const deps = { index, coursesDir: config.coursesPath };
  const token = () => moodleState.get(db, "moodle.token");
  let running: Promise<unknown> | null = null;
  const fail = (e: unknown) => {
    if (e instanceof SsoError)
      return {
        statusCode: e.code === "login" ? 401 : 502,
        error: e.code === "login" ? "Identifiant ou mot de passe de l'ENT refusé." : e.message,
        code: e.code,
      };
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
        // First fill right away, in the background.
        setTimeout(() => {
          sync().catch((e) => app.log.warn({ err: e instanceof Error ? e.message : e }, "moodle sync failed"));
          if (config.portalUrl) syncGr().catch((e) => app.log.warn({ err: e instanceof Error ? e.message : e }, "grades sync failed"));
          if (config.portalUrl) syncTt().catch((e) => app.log.warn({ err: e instanceof Error ? e.message : e }, "timetable sync failed"));
        }, 100);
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

  /* ── Timetable (school portal) ── */
  let ttRunning: Promise<unknown> | null = null;
  const syncTt = async () => {
    const account = loadAccount(db, config.dataDir);
    if (!config.portalUrl || !account) throw new MoodleError("Timetable: school login or SCHOOL_PORTAL_URL missing.", "setup");
    if (ttRunning) return ttRunning;
    // Once, the whole school year so far: past sessions date the prosits already done.
    const backfill = !moodleState.get(db, "timetable.backfilled");
    ttRunning = syncTimetable(db, config.portalUrl, account, fetch, new Date(), backfill ? schoolYearStart() : undefined)
      .then((r) => {
        if (backfill) moodleState.set(db, "timetable.backfilled", new Date().toISOString());
        unitDatesFromTimetable(db);
        moodleState.set(db, "timetable.lastrun", new Date().toISOString());
        moodleState.set(db, "timetable.lasterror", null);
        return r;
      })
      .catch((e) => {
        moodleState.set(db, "timetable.lasterror", e instanceof Error ? e.message : String(e));
        throw e;
      })
      .finally(() => (ttRunning = null));
    return ttRunning;
  };
  app.get<{ Querystring: { from?: string; to?: string } }>("/api/timetable", async (req) => {
    const from = req.query.from ?? new Date(Date.now() - 7 * 86400_000).toISOString();
    const to = req.query.to ?? new Date(Date.now() + 60 * 86400_000).toISOString();
    const unitOf = seanceUnits(db);
    return {
      seances: listTimetable(db, from, to).map((s) => ({ ...s, unitId: unitOf(s)?.unitId ?? null })),
      lastRun: moodleState.get(db, "timetable.lastrun"),
      lastError: moodleState.get(db, "timetable.lasterror"),
      available: Boolean(config.portalUrl),
    };
  });
  app.post("/api/timetable/sync", async (_req, reply) => {
    try {
      return await syncTt();
    } catch (e) {
      const f = fail(e);
      return reply.code(f.statusCode).send({ error: f.error, code: f.code });
    }
  });

  /* ── Grades (semester reports on the school portal) ── */
  let gradesRunning: Promise<unknown> | null = null;
  const syncGr = async () => {
    const account = loadAccount(db, config.dataDir);
    if (!config.portalUrl || !account) throw new MoodleError("Grades: school login or SCHOOL_PORTAL_URL missing.", "setup");
    if (gradesRunning) return gradesRunning;
    gradesRunning = syncGrades(db, config.portalUrl, account, config.coursesPath)
      .then((r) => {
        moodleState.set(db, "grades.lastrun", new Date().toISOString());
        moodleState.set(db, "grades.lasterror", null);
        return r;
      })
      .catch((e) => {
        moodleState.set(db, "grades.lasterror", e instanceof Error ? e.message : String(e));
        throw e;
      })
      .finally(() => (gradesRunning = null));
    return gradesRunning;
  };
  app.get("/api/grades", async () => ({
    units: listGrades(db),
    lastRun: moodleState.get(db, "grades.lastrun"),
    lastError: moodleState.get(db, "grades.lasterror"),
    available: Boolean(config.portalUrl),
  }));
  app.post("/api/grades/sync", async (_req, reply) => {
    try {
      return await syncGr();
    } catch (e) {
      const f = fail(e);
      return reply.code(f.statusCode).send({ error: f.error, code: f.code });
    }
  });

  /* ── Notifications space ── */
  app.get("/api/activity", async () => listActivity(db));
  app.post("/api/activity/read", async () => {
    db.prepare("UPDATE activity SET read = 1 WHERE read = 0").run();
    return { ok: true };
  });

  /** Course choices from Settings: a block number, or left out / added. */
  app.post<{ Body: { id: number; group?: number | null; skip?: boolean; include?: boolean } }>(
    "/api/moodle/courses",
    {
      schema: {
        body: {
          type: "object",
          required: ["id"],
          additionalProperties: false,
          properties: {
            id: { type: "integer" },
            group: { type: ["integer", "null"], minimum: 1, maximum: 20 },
            skip: { type: "boolean" },
            include: { type: "boolean" },
          },
        },
      },
    },
    async (req) => {
      const all = courseChoices(db);
      const { id, ...choice } = req.body;
      all[id] = { ...all[id], ...choice };
      moodleState.set(db, "moodle.courses", JSON.stringify(all));
      return all;
    },
  );

  // Every 2 hours from 6:00 to 23:00 (checked every 10 minutes): Moodle, then the timetable.
  const due = (key: string, hours: number) => {
    const last = moodleState.get(db, key);
    return !last || Date.now() - new Date(last).getTime() > hours * 3600_000;
  };
  const tick = () => {
    const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }));
    if (h < 6 || h >= 23 || !(token() || loadAccount(db, config.dataDir))) return;
    if (due("moodle.lastrun", 2))
      sync().catch((e) => {
        app.log.warn({ err: e instanceof Error ? e.message : e }, "moodle sync failed");
        moodleState.set(db, "moodle.lastrun", new Date().toISOString());
      });
    if (config.portalUrl && loadAccount(db, config.dataDir) && due("grades.lastrun", 6))
      syncGr().catch((e) => {
        app.log.warn({ err: e instanceof Error ? e.message : e }, "grades sync failed");
        moodleState.set(db, "grades.lastrun", new Date().toISOString());
      });
    if (config.portalUrl && loadAccount(db, config.dataDir) && due("timetable.lastrun", 2))
      syncTt().catch((e) => {
        app.log.warn({ err: e instanceof Error ? e.message : e }, "timetable sync failed");
        moodleState.set(db, "timetable.lastrun", new Date().toISOString());
      });
    // Revision material for the coming exams, every 3 hours.
    if (prepareRevision && due("revision.lastrun", 3)) {
      moodleState.set(db, "revision.lastrun", new Date().toISOString());
      prepareRevision().catch((e) => app.log.warn({ err: e instanceof Error ? e.message : e }, "revision prep failed"));
    }
  };
  if (config.nodeEnv !== "test") {
    const timer = setInterval(tick, 10 * 60_000);
    const first = setTimeout(tick, 60_000);
    app.addHook("onClose", async () => (clearInterval(timer), clearTimeout(first)));
  }
}
