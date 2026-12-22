import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import type { AppConfig } from "../config.js";
import { isInner } from "../lib/inner.js";
import { verifyPassword } from "../lib/password.js";
import { TwoFactor } from "../services/totp.js";

/**
 * Single-user auth. Login with the password whose hash is in AUTH_PASSWORD_HASH;
 * the server returns an opaque session token (stored hashed), sent back either as an
 * HttpOnly SameSite=Strict cookie (web/PWA) or an `Authorization: Bearer` header (desktop app).
 * Every /api route requires it, except the ones listed in PUBLIC_ROUTES.
 */
export const SESSION_COOKIE = "nocturne_session";
/** How long a code keeps the admin mode open. */
export const ADMIN_MS = 30 * 60_000;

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
  return !!row?.elevated_until && row.elevated_until > new Date().toISOString();
}
const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const PUBLIC_ROUTES = new Set(["/api/health", "/api/auth/login"]);
/** /api/v1 checks its own keys (routes/v1.ts); /api/public holds what is shared by a secret link. */
const OWN_AUTH = ["/api/v1/", "/api/public/"];

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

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
  const fail = (ip: string, now: number) => {
    const f = failures.get(ip);
    const fresh = !f || now - f.since >= FAILURE_WINDOW_MS;
    failures.set(ip, { count: fresh ? 1 : f.count + 1, since: fresh ? now : f.since });
  };

  const cookieAttrs = (maxAge: number) => `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.cookieSecure ? "; Secure" : ""}`;

  const isValidSession = (token: string | undefined): boolean => {
    if (!token) return false;
    const row = db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").get(sha256(token)) as { expires_at: string } | undefined;
    return Boolean(row && row.expires_at > new Date().toISOString());
  };

  app.addHook("onRequest", async (req, reply) => {
    const path = req.url.split("?")[0];
    if (!path.startsWith("/api/") || PUBLIC_ROUTES.has(path) || OWN_AUTH.some((p) => path.startsWith(p)) || config.authDisabled || isInner(req)) return;
    if (!isValidSession(readToken(req))) return reply.code(401).send({ error: "Authentication required." });
  });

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
      const f = failures.get(req.ip);
      if (f && now - f.since < FAILURE_WINDOW_MS && f.count >= MAX_FAILURES) {
        return reply.code(429).send({ error: "Too many attempts. Try again later." });
      }

      if (!config.passwordHash || !verifyPassword(req.body.password, config.passwordHash)) {
        fail(req.ip, now);
        req.log.warn({ ip: req.ip }, "failed login");
        return reply.code(401).send({ error: "Invalid password." });
      }
      // Second step: the code from the authenticator app (or a recovery code).
      if (twoFactor.enabled()) {
        if (!req.body.code) return reply.code(401).send({ error: "Code required.", twoFactor: true });
        const how = twoFactor.check(req.body.code);
        if (!how) {
          fail(req.ip, now);
          req.log.warn({ ip: req.ip }, "failed login code");
          return reply.code(401).send({ error: "Invalid code.", twoFactor: true });
        }
        if (how === "recovery") req.log.warn({ ip: req.ip, left: twoFactor.recoveryLeft() }, "login with a recovery code");
      }
      failures.delete(req.ip);

      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now + SESSION_DAYS * 86_400_000).toISOString();
      db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date(now).toISOString());
      db.prepare("INSERT INTO sessions (token_hash, expires_at, user_agent) VALUES (?, ?, ?)").run(
        sha256(token),
        expiresAt,
        (req.headers["user-agent"] ?? "").slice(0, 200),
      );

      reply.header("Set-Cookie", `${SESSION_COOKIE}=${token}; ${cookieAttrs(SESSION_DAYS * 86_400)}`);
      return { token, expiresAt };
    },
  );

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
    if (config.authDisabled) return { available: true, until: new Date(Date.now() + ADMIN_MS).toISOString() };
    const token = readToken(req);
    const row = token
      ? (db.prepare("SELECT elevated_until FROM sessions WHERE token_hash = ?").get(sha256(token)) as { elevated_until: string | null } | undefined)
      : undefined;
    const until = row?.elevated_until && row.elevated_until > new Date().toISOString() ? row.elevated_until : null;
    return { available: twoFactor.enabled(), until };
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
      const until = new Date(now + ADMIN_MS).toISOString();
      db.prepare("UPDATE sessions SET elevated_until = ? WHERE token_hash = ?").run(until, sha256(readToken(req) ?? ""));
      audit(db, req.ip, "admin.open");
      return { until };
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
    const codes = twoFactor.enable(req.body.code);
    if (!codes) return reply.code(400).send({ error: "Invalid code." });
    // Sessions opened with the password alone end here; this one goes on.
    const mine = readToken(req);
    db.prepare("DELETE FROM sessions WHERE token_hash != ?").run(mine ? sha256(mine) : "");
    return { enabled: true, recovery: codes };
  });

  /** Off only with a valid code: a stolen session alone can't remove it. */
  app.post<{ Body: { code: string } }>("/api/auth/2fa/disable", { schema: { body: CODE } }, async (req, reply) => {
    if (!twoFactor.enabled()) return { enabled: false };
    if (!twoFactor.check(req.body.code)) return reply.code(400).send({ error: "Invalid code." });
    twoFactor.disable();
    return { enabled: false };
  });
}
