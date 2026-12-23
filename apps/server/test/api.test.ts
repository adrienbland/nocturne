import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";

async function setup() {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("correct horse battery"), WEB_DIST: "/nonexistent" });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "correct horse battery" } });
  const auth = { authorization: `Bearer ${login.json().token}` };
  return { app, auth, login };
}

test("API requires a session, health stays public", async () => {
  const { app, login } = await setup();
  assert.equal((await app.inject({ url: "/api/health" })).statusCode, 200);
  assert.equal((await app.inject({ url: "/api/rpg" })).statusCode, 401);
  assert.match(String(login.headers["set-cookie"]), /HttpOnly; SameSite=Strict/);
  const cookie = String(login.headers["set-cookie"]).split(";")[0];
  assert.equal((await app.inject({ url: "/api/rpg", headers: { cookie } })).statusCode, 200);
});

test("login is rate-limited", async () => {
  const { app } = await setup();
  for (let i = 0; i < 5; i++) await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "nope" } });
  const r = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "correct horse battery" } });
  assert.equal(r.statusCode, 429);
});

test("toggling a contract cannot farm XP", async () => {
  const { app, auth } = await setup();
  const c = (await app.inject({ method: "POST", url: "/api/contracts", headers: auth, payload: { title: "Prosit", stat: "arcana" } })).json();
  for (let i = 0; i < 5; i++) await app.inject({ method: "POST", url: `/api/contracts/${c.id}/toggle`, headers: auth });
  // 5 toggles → completed, paid once
  assert.equal((await app.inject({ url: "/api/rpg", headers: auth })).json().stats.arcana, 25);
  await app.inject({ method: "POST", url: `/api/contracts/${c.id}/toggle`, headers: auth });
  assert.equal((await app.inject({ url: "/api/rpg", headers: auth })).json().stats.arcana, 0);
});

test("boss defeat bonus is paid once and revoked on revive", async () => {
  const { app, auth } = await setup();
  const b = (
    await app.inject({ method: "POST", url: "/api/bosses", headers: auth, payload: { title: "CCTL", subtasks: [{ title: "a", damage: 10 }] } })
  ).json();
  const url = `/api/bosses/${b.id}/subtasks/${b.subtasks[0].id}/toggle`;
  await app.inject({ method: "POST", url, headers: auth });
  assert.equal((await app.inject({ url: "/api/rpg", headers: auth })).json().stats.forge, 180);
  await app.inject({ method: "POST", url, headers: auth });
  await app.inject({ method: "POST", url, headers: auth });
  assert.equal((await app.inject({ url: "/api/rpg", headers: auth })).json().stats.forge, 180);
});

test("habit log toggles without a body, rejects bad input", async () => {
  const { app, auth } = await setup();
  const h = (await app.inject({ method: "POST", url: "/api/habits", headers: auth, payload: { name: "Sport" } })).json();
  const r = await app.inject({ method: "POST", url: `/api/habits/${h.id}/log`, headers: auth });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().completed, true);
  const bad = await app.inject({ method: "POST", url: "/api/contracts", headers: auth, payload: { title: "x", stat: "hacking" } });
  assert.equal(bad.statusCode, 400);
  const badDate = await app.inject({ method: "POST", url: "/api/deadlines", headers: auth, payload: { title: "x", category: "academic", dueAt: "demain" } });
  assert.equal(badDate.statusCode, 400);
});

test("an address written another way does not go around the login", async () => {
  const { app } = await setup();
  for (const url of ["/api/contracts", "/%61pi/contracts", "/%61%70%69/contracts", "/ap%69/budget/export.json", "/%61pi/server/overview", "/%61pi/nothing", "//api/contracts", "/API/contracts"]) {
    const r = await app.inject({ method: "GET", url });
    assert.ok([401, 404].includes(r.statusCode), `${url} → ${r.statusCode}`);
    assert.ok(!r.body.startsWith("["), url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/%61pi/contracts" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/%E0%A4%A" })).statusCode, 400);
  assert.equal((await app.inject({ method: "GET", url: "/api/health" })).statusCode, 200);
  await app.close();
});
