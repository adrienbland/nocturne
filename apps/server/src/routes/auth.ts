import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import type { AppConfig } from "../config.js";
import { isInner } from "../lib/inner.js";
import { verifyPassword } from "../lib/password.js";
import { Passkeys } from "../services/passkeys.js";
import { TwoFactor } from "../services/totp.js";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

/**
 * Single-user auth. Login with the password whose hash is in AUTH_PASSWORD_HASH;
 * the server returns an opaque session token (stored hashed), sent back either as an
 * HttpOnly SameSite=Strict cookie (web/PWA) or an `Authorization: Bearer` header (desktop app).
 * Every /api route requires it, except the ones listed in PUBLIC_ROUTES.
 */
export const SESSION_COOKIE = "nocturne_session";
/** How long a code keeps the admin mode open, in hours; chosen in the app. Each use starts the time again. */
export const ADMIN_HOURS = [1, 12, 24, 168] as const;
const adminMs = (db: Database.Database) => {
  const h = Number(db.prepare("SELECT value FROM app_state WHERE key = 'admin_hours'").pluck().get());
  return ((ADMIN_HOURS as readonly number[]).includes(h) ? h : 12) * 3_600_000;
};

/** One line per sensitive action, kept a year. */
export function audit(db: Database.Database, ip: string | null, action: string, detail?: string) {
  db.prepare("INSERT INTO audit_log (at, ip, action, detail) VALUES (?, ?, ?, ?)").run(new Date().toISOString(), ip, action, detail?.slice(0, 500) ?? null);
}

/** For routes that need the admin mode: replies 403 and returns false when it is closed. */
export function isAdmin(db: Database.Database, config: AppConfig, req: FastifyRequest): boolean {
  if (config.authDisabled) return true;
  const token = readToken(req);
  if (!token) return false;
  const row = db.prepare("SELECT elevated_until FROM sessions WHERE token_hash = ? AND expires_at > ?").get(sha256(token), new Date().toISOString()) as
    { elevated_until: string | null } | undefined;
  const now = Date.now();
  if (!row?.elevated_until || Date.parse(row.elevated_until) <= now) return false;
  // Still at work: the time starts again. Written at most once a minute.
  const until = now + adminMs(db);
  if (until - Date.parse(row.elevated_until) > 60_000) db.prepare("UPDATE sessions SET elevated_until = ? WHERE token_hash = ?").run(new Date(until).toISOString(), sha256(token));
  return true;
}
const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const PUBLIC_ROUTES = new Set(["/api/health", "/api/auth/login", "/api/auth/passkey/options", "/api/auth/passkey/login"]);
/** /api/v1 checks its own keys (routes/v1.ts); /api/public holds what is shared by a secret link. */
const OWN_AUTH = ["/api/v1/", "/api/public/"];

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * What the router will really answer: the route it matched, never the raw address, which may be
 * written in another way ("/%61pi/…" is "/api/…"). Without a route, the decoded address.
 */
export function askedPath(req: FastifyRequest): string | null {
  const route = req.routeOptions.url;
  if (route?.startsWith("/api")) return route;
  try {
    return decodeURIComponent(req.url.split(/[?#;]/)[0]!).replace(/^\/+/, "/").toLowerCase();
  } catch {
    return null;
  }
}

export function readToken(req: FastifyRequest): string | undefined {
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookie = req.headers.cookie ?? "";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function registerAuth(app: FastifyInstance, config: AppConfig, db: Database.Database) {
  const failures = new Map<string, { count: number; since: number }>();
  const twoFactor = new TwoFactor(db, config.dataDir);
  const passkeys = new Passkeys(db);
  const fail = (ip: string, now: number) => {
    const f = failures.get(ip);
    const fresh = !f || now - f.since >= FAILURE_WINDOW_MS;
    if (failures.size > 2000) for (const [k, v] of failures) if (now - v.since >= FAILURE_WINDOW_MS) failures.delete(k);
    failures.set(ip, { count: fresh ? 1 : f.count + 1, since: fresh ? now : f.since });
  };

  /** Five wrong tries in the window, whatever the door: nothing more is even looked at. */
  const locked = (ip: string, now: number) => {
    const f = failures.get(ip);
    return !!f && now - f.since < FAILURE_WINDOW_MS && f.count >= MAX_FAILURES;
  };
  const LOCKED = { error: "Too many attempts. Try again later." };

  const cookieAttrs = (maxAge: number) => `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.cookieSecure ? "; Secure" : ""}`;

  const isValidSession = (token: string | undefined): boolean => {
    if (!token) return false;
    const row = db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").get(sha256(token)) as { expires_at: string } | undefined;
    return Boolean(row && row.expires_at > new Date().toISOString());
  };

  app.addHook("onRequest", async (req, reply) => {
    const path = askedPath(req);
    if (path === null) return reply.code(400).send({ error: "Bad address." });
    if (!path.startsWith("/api") || PUBLIC_ROUTES.has(path) || OWN_AUTH.some((p) => path.startsWith(p)) || config.authDisabled || isInner(req)) return;
    if (!isValidSession(readToken(req))) return reply.code(401).send({ error: "Authentication required." });
  });

  /** A new session: its cookie, and its token for the apps. `elevated`: until when the admin mode is open; `passkey`: the key it came from. */
  const openSession = (req: FastifyRequest, reply: FastifyReply, elevated: string | null, passkey: string | null = null) => {
    const now = Date.now();
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now + SESSION_DAYS * 86_400_000).toISOString();
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date(now).toISOString());
    db.prepare("INSERT INTO sessions (token_hash, expires_at, user_agent, elevated_until, passkey_id) VALUES (?, ?, ?, ?, ?)").run(
      sha256(token),
      expiresAt,
      (req.headers["user-agent"] ?? "").slice(0, 200),
      elevated,
      passkey,
    );
    reply.header("Set-Cookie", `${SESSION_COOKIE}=${token}; ${cookieAttrs(SESSION_DAYS * 86_400)}`);
    return { token, expiresAt };
  };

  app.post<{ Body: { password: string; code?: string } }>(
    "/api/auth/login",
    {
      schema: {
        body: {
          type: "object",
          required: ["password"],
          additionalProperties: false,
          properties: { password: { type: "string", minLength: 1, maxLength: 256 }, code: { type: "string", maxLength: 32 } },
        },
      },
    },
    async (req, reply) => {
      const now = Date.now();
      if (locked(req.ip, now)) return reply.code(429).send(LOCKED);

      if (!config.passwordHash || !verifyPassword(req.body.password, config.passwordHash)) {
        fail(req.ip, now);
        req.log.warn({ ip: req.ip }, "failed login");
        return reply.code(401).send({ error: "Invalid password." });
      }
      // Second step: the code from the authenticator app (or a recovery code). It also opens the admin mode.
      let elevated: string | null = null;
      if (twoFactor.enabled()) {
        if (!req.body.code) return reply.code(401).send({ error: "Code required.", twoFactor: true });
        const how = twoFactor.check(req.body.code);
        if (!how) {
          fail(req.ip, now);
          req.log.warn({ ip: req.ip }, "failed login code");
          return reply.code(401).send({ error: "Invalid code.", twoFactor: true });
        }
        if (how === "recovery") req.log.warn({ ip: req.ip, left: twoFactor.recoveryLeft() }, "login with a recovery code");
        elevated = new Date(now + adminMs(db)).toISOString();
        audit(db, req.ip, "admin.open", "login");
      }
      failures.delete(req.ip);
      return openSession(req, reply, elevated);
    },
  );

  /* ── Passkeys: the device recognises its owner, so one gesture stands for the password and the code ── */

  const PASSKEY = {
    body: { type: "object", required: ["response"], properties: { response: { type: "object", required: ["id"], properties: { id: { type: "string", maxLength: 500 } } }, name: { type: "string", maxLength: 60 } } },
  } as const;
  const who = (req: FastifyRequest) => sha256(readToken(req) ?? "none");
  /** Checks what the device answered. Misses are counted apart: they never close the door of the password. */
  const recognised = async (req: FastifyRequest<{ Body: { response: AuthenticationResponseJSON } }>, reply: FastifyReply, session?: string) => {
    const now = Date.now();
    const door = `passkey ${req.ip}`;
    if (locked(door, now)) return (reply.code(429).send(LOCKED), null);
    const key = await passkeys.check(req.body.response, session);
    if (!key) {
      fail(door, now);
      req.log.warn({ ip: req.ip }, "failed passkey");
      // Not a 401: the app would take it for a session that ended.
      reply.code(400).send({ error: "Passkey refused." });
      return null;
    }
    failures.delete(door);
    return { ...key, until: new Date(now + adminMs(db)).toISOString() };
  };

  app.post("/api/auth/passkey/options", async (req) => ({ options: await passkeys.start(req.hostname, { ip: req.ip }) }));
  app.post("/api/auth/passkey/admin/options", async (req) => ({ options: await passkeys.start(req.hostname, { session: who(req) }) }));

  app.post<{ Body: { response: AuthenticationResponseJSON } }>("/api/auth/passkey/login", { schema: PASSKEY }, async (req, reply) => {
    const ok = await recognised(req, reply);
    if (!ok) return reply;
    audit(db, req.ip, "admin.open", `passkey: ${ok.name}`);
    return openSession(req, reply, ok.until, ok.id);
  });

  app.post<{ Body: { response: AuthenticationResponseJSON } }>("/api/auth/passkey/admin", { schema: PASSKEY }, async (req, reply) => {
    const ok = await recognised(req, reply, who(req));
    if (!ok) return reply;
    db.prepare("UPDATE sessions SET elevated_until = ?, passkey_id = ? WHERE token_hash = ?").run(ok.until, ok.id, who(req));
    audit(db, req.ip, "admin.open", `passkey: ${ok.name}`);
    return { until: ok.until };
  });

  app.get("/api/auth/passkeys", async (req) => ({ possible: Passkeys.possible(req.hostname), host: req.hostname, keys: passkeys.list() }));

  /** A new key opens everything: only from inside the admin mode, on the page's own address. */
  const mayAdd = (req: FastifyRequest, reply: FastifyReply): string | null => {
    if (!isAdmin(db, config, req)) return (reply.code(403).send({ error: "Admin mode is closed.", needsAdmin: true }), null);
    const origin = req.headers.origin ?? "";
    const url = URL.canParse(origin) ? new URL(origin) : null;
    if (!url || url.hostname !== req.hostname || !Passkeys.possible(url.hostname) || (url.protocol !== "https:" && url.hostname !== "localhost"))
      return (reply.code(400).send({ error: "Passkeys need the https address." }), null);
    return url.origin;
  };

  app.post("/api/auth/passkeys/options", async (req, reply) => {
    const origin = mayAdd(req, reply);
    if (!origin) return reply;
    return passkeys.startAdding(new URL(origin).hostname, who(req));
  });

  app.post<{ Body: { response: RegistrationResponseJSON; name?: string } }>("/api/auth/passkeys", { schema: PASSKEY }, async (req, reply) => {
    const origin = mayAdd(req, reply);
    if (!origin) return reply;
    const name = req.body.name?.trim() || "Passkey";
    if (!(await passkeys.add(req.body.response, origin, who(req), name))) return reply.code(400).send({ error: "Passkey refused." });
    audit(db, req.ip, "passkey.add", name);
    return reply.code(201).send({ keys: passkeys.list() });
  });

  app.delete<{ Params: { id: string } }>("/api/auth/passkeys/:id", async (req, reply) => {
    if (!isAdmin(db, config, req)) return reply.code(403).send({ error: "Admin mode is closed.", needsAdmin: true });
    if (!passkeys.remove(req.params.id, who(req))) return reply.code(404).send({ error: "Not found." });
    audit(db, req.ip, "passkey.remove");
    return { keys: passkeys.list() };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const token = readToken(req);
    if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
    reply.header("Set-Cookie", `${SESSION_COOKIE}=; ${cookieAttrs(0)}`);
    return { loggedOut: true };
  });

  /** Revokes every session (lost device). */
  app.post("/api/auth/logout-all", async () => {
    const res = db.prepare("DELETE FROM sessions").run();
    return { revoked: res.changes };
  });

  app.get("/api/auth/me", async () => ({ authenticated: true }));

  /* ── Two-step login ── */

  /* ── Admin mode: a fresh code opens the sensitive tools (terminal, files, Git writes) ── */

  app.get("/api/auth/admin", async (req) => {
    const hours = adminMs(db) / 3_600_000;
    if (config.authDisabled) return { available: true, hours, until: new Date(Date.now() + adminMs(db)).toISOString() };
    const token = readToken(req);
    const row = token
      ? (db.prepare("SELECT elevated_until FROM sessions WHERE token_hash = ?").get(sha256(token)) as { elevated_until: string | null } | undefined)
      : undefined;
    const until = row?.elevated_until && row.elevated_until > new Date().toISOString() ? row.elevated_until : null;
    return { available: twoFactor.enabled(), hours, until };
  });

  app.post<{ Body: { code: string } }>(
    "/api/auth/admin",
    {
      schema: {
        body: { type: "object", required: ["code"], additionalProperties: false, properties: { code: { type: "string", minLength: 6, maxLength: 32 } } },
      },
    },
    async (req, reply) => {
      if (!twoFactor.enabled()) return reply.code(403).send({ error: "Turn on the two-step login first.", needs2fa: true });
      const now = Date.now();
      const f = failures.get(req.ip);
      if (f && now - f.since < FAILURE_WINDOW_MS && f.count >= MAX_FAILURES) return reply.code(429).send({ error: "Too many attempts. Try again later." });
      if (!twoFactor.check(req.body.code)) {
        fail(req.ip, now);
        audit(db, req.ip, "admin.denied");
        return reply.code(400).send({ error: "Invalid code." });
      }
      const until = new Date(now + adminMs(db)).toISOString();
      db.prepare("UPDATE sessions SET elevated_until = ? WHERE token_hash = ?").run(until, sha256(readToken(req) ?? ""));
      audit(db, req.ip, "admin.open");
      return { until };
    },
  );

  /** How long it stays open; only from inside it. */
  app.put<{ Body: { hours: number } }>(
    "/api/auth/admin",
    { schema: { body: { type: "object", required: ["hours"], additionalProperties: false, properties: { hours: { type: "integer", enum: [...ADMIN_HOURS] } } } } },
    async (req, reply) => {
      if (!isAdmin(db, config, req)) return reply.code(403).send({ error: "Admin mode is closed.", needsAdmin: true });
      db.prepare("INSERT INTO app_state (key, value) VALUES ('admin_hours', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(String(req.body.hours));
      const until = new Date(Date.now() + adminMs(db)).toISOString();
      db.prepare("UPDATE sessions SET elevated_until = ? WHERE token_hash = ?").run(until, sha256(readToken(req) ?? ""));
      audit(db, req.ip, "admin.hours", String(req.body.hours));
      return { hours: req.body.hours, until };
    },
  );

  app.delete("/api/auth/admin", async (req) => {
    db.prepare("UPDATE sessions SET elevated_until = NULL WHERE token_hash = ?").run(sha256(readToken(req) ?? ""));
    return { until: null };
  });

  app.get("/api/auth/2fa", async () => ({ enabled: twoFactor.enabled(), recoveryLeft: twoFactor.recoveryLeft() }));

  app.post("/api/auth/2fa/setup", async (_req, reply) => {
    if (twoFactor.enabled()) return reply.code(409).send({ error: "Already on: turn it off first." });
    return twoFactor.setup();
  });

  const CODE = {
    type: "object",
    required: ["code"],
    additionalProperties: false,
    properties: { code: { type: "string", minLength: 6, maxLength: 32 } },
  } as const;

  app.post<{ Body: { code: string } }>("/api/auth/2fa/enable", { schema: { body: CODE } }, async (req, reply) => {
    if (locked(req.ip, Date.now())) return reply.code(429).send(LOCKED);
    const codes = twoFactor.enable(req.body.code);
    if (!codes) return (fail(req.ip, Date.now()), reply.code(400).send({ error: "Invalid code." }));
    audit(db, req.ip, "2fa.enable");
    // Sessions opened with the password alone end here; this one goes on.
    const mine = readToken(req);
    db.prepare("DELETE FROM sessions WHERE token_hash != ?").run(mine ? sha256(mine) : "");
    return { enabled: true, recovery: codes };
  });

  /** Off only with a valid code: a stolen session alone can't remove it. */
  app.post<{ Body: { code: string } }>("/api/auth/2fa/disable", { schema: { body: CODE } }, async (req, reply) => {
    if (!twoFactor.enabled()) return { enabled: false };
    if (locked(req.ip, Date.now())) return reply.code(429).send(LOCKED);
    if (!twoFactor.check(req.body.code)) {
      fail(req.ip, Date.now());
      audit(db, req.ip, "2fa.denied");
      return reply.code(400).send({ error: "Invalid code." });
    }
    twoFactor.disable();
    // Both stand on the codes: without them, no key and no admin mode are left behind.
    db.prepare("DELETE FROM passkeys").run();
    db.prepare("UPDATE sessions SET elevated_until = NULL, passkey_id = NULL").run();
    audit(db, req.ip, "2fa.disable");
    return { enabled: false };
  });
}
