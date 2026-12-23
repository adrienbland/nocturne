import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { base32, fromBase32, matchStep, totp } from "../src/services/totp.js";

test("totp: RFC 6238 reference values, base32 both ways", () => {
  const secret = Buffer.from("12345678901234567890");
  assert.equal(totp(secret, Math.floor(59 / 30)), "287082");
  assert.equal(totp(secret, Math.floor(1111111109 / 30)), "081804");
  assert.deepEqual(fromBase32(base32(secret)), secret);
  assert.equal(matchStep(secret, "287082", 59_000), 1);
  assert.equal(matchStep(secret, "287082", 59_000 + 120_000), null, "too old");
});

test("login: password, then the code; codes used once; recovery codes; off only with a code", async () => {
  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_PASSWORD_HASH: hashPassword("pw"),
    WEB_DIST: "/nonexistent",
    DATA_DIR: mkdtempSync(join(tmpdir(), "nct-")),
  });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const login = (body: object, ip = "1.1.1.1") => app.inject({ method: "POST", url: "/api/auth/login", body, remoteAddress: ip });
  const token = (await login({ password: "pw" })).json().token as string;
  const auth = { authorization: `Bearer ${token}` };

  const setup = (await app.inject({ method: "POST", url: "/api/auth/2fa/setup", headers: auth })).json();
  assert.match(setup.qr, /<svg/);
  const secret = fromBase32(setup.secret);
  const now = () => totp(secret, Math.floor(Date.now() / 30_000));
  assert.equal((await app.inject({ method: "POST", url: "/api/auth/2fa/enable", headers: auth, body: { code: "000000" } })).statusCode, 400);
  const on = (await app.inject({ method: "POST", url: "/api/auth/2fa/enable", headers: auth, body: { code: now() } })).json();
  assert.equal(on.recovery.length, 10);

  const noCode = await login({ password: "pw" });
  assert.equal(noCode.statusCode, 401);
  assert.equal(noCode.json().twoFactor, true);
  assert.equal((await login({ password: "pw", code: "123456" })).statusCode, 401);
  // The next step's code (clock drift): never the one used to turn it on, even across a 30 s boundary.
  const next = totp(secret, Math.floor(Date.now() / 30_000) + 1);
  const inside = await login({ password: "pw", code: next }, "2.2.2.2");
  assert.equal(inside.statusCode, 200, "a code one step ahead works once");
  // Logging in with a code opens the admin mode at once, for the chosen time; each use starts it again.
  const mine = { authorization: `Bearer ${inside.json().token}` };
  const admin = async () => (await app.inject({ method: "GET", url: "/api/auth/admin", headers: mine })).json() as { hours: number; until: string | null };
  const hoursLeft = async () => Math.round((Date.parse((await admin()).until!) - Date.now()) / 3_600_000);
  assert.equal(await hoursLeft(), 12);
  const set = (hours: number) => app.inject({ method: "PUT", url: "/api/auth/admin", body: { hours }, headers: mine });
  assert.equal((await set(48)).statusCode, 400);
  assert.equal((await set(24)).statusCode, 200);
  db.prepare("UPDATE sessions SET elevated_until = ? WHERE elevated_until IS NOT NULL").run(new Date(Date.now() + 60_000).toISOString());
  await set(24);
  assert.equal(await hoursLeft(), 24);
  await app.inject({ method: "DELETE", url: "/api/auth/admin", headers: mine });
  assert.equal((await admin()).until, null);
  assert.equal((await set(168)).statusCode, 403, "closed: not from outside");
  assert.equal((await login({ password: "pw", code: next }, "2.2.2.2")).statusCode, 401, "never twice");
  assert.equal((await login({ password: "pw", code: on.recovery[0] }, "3.3.3.3")).statusCode, 200);
  assert.equal((await login({ password: "pw", code: on.recovery[0] }, "3.3.3.3")).statusCode, 401, "a recovery code is gone once used");
  assert.equal((await app.inject({ url: "/api/auth/2fa", headers: auth })).json().recoveryLeft, 9);

  assert.equal((await app.inject({ method: "POST", url: "/api/auth/2fa/disable", headers: auth, body: { code: "999999" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/api/auth/2fa/disable", headers: auth, body: { code: on.recovery[1] } })).json().enabled, false);
  assert.equal((await login({ password: "pw" }, "4.4.4.4")).statusCode, 200);
});
