import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { localDateMinus } from "../src/lib/time.js";

async function setup() {
  const db = openDatabase(":memory:");
  const app = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("correct horse battery"), WEB_DIST: "/nonexistent" }), db, { logger: false });
  const { token } = (await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "correct horse battery" } })).json();
  const call = async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, payload });
    return { status: r.statusCode, body: r.json() };
  };
  return { db, call };
}

test("the chronicle adds up days, keeps the best one and the longest chain", async () => {
  const { db, call } = await setup();
  const put = db.prepare("INSERT INTO rpg_events (id, stat, delta_xp, source, label, ref, local_date) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const rows: [string, number, string, string, number][] = [
    ["forge", 25, "contract", "Écrire", 9],
    ["forge", 25, "contract", "Écrire", 8],
    ["arcana", 60, "boss_hit", "Prosit", 8],
    ["vitality", 10, "habit", "Marcher", 7],
    ["arcana", 5, "focus", "a", 1],
    ["arcana", 7, "focus", "b", 0],
  ];
  rows.forEach(([stat, xp, source, label, ago], i) => put.run(String(i), stat, xp, source, label, `r${i}`, localDateMinus(ago)));
  const { body } = await call("GET", "/api/rpg/chronicle");
  assert.equal(body.days.length, 5);
  assert.deepEqual(body.days[1], { date: localDateMinus(8), stats: { arcana: 60, forge: 25 } });
  assert.deepEqual(body.best, { date: localDateMinus(8), total: 85 });
  assert.deepEqual([body.longest, body.streak, body.since], [3, 2, localDateMinus(9)]);
  assert.deepEqual(body.sources.find((s: { source: string }) => s.source === "contract"), { stat: "forge", source: "contract", label: "Écrire", n: 2, total: 50 });
  // Two sessions of focus are one source, whatever they were called.
  assert.equal(body.sources.find((s: { source: string }) => s.source === "focus").total, 12);
  const day = await call("GET", `/api/rpg/events?date=${localDateMinus(8)}`);
  assert.deepEqual(day.body.map((e: { label: string }) => e.label).sort(), ["Prosit", "Écrire"]);
  assert.equal((await call("GET", "/api/rpg/events?date=hier")).status, 400);
});

test("a boss is renamed, moved, reordered; its life follows its steps", async () => {
  const { call } = await setup();
  const b = (await call("POST", "/api/bosses", { title: "CCTL", dueAt: "2027-01-05T08:00:00Z", subtasks: [{ title: "a", damage: 10 }, { title: "b", damage: 20 }, { title: "c", damage: 30 }] })).body;
  const [a, bb, c] = b.subtasks.map((s: { id: string }) => s.id);
  const moved = (await call("PATCH", `/api/bosses/${b.id}`, { title: "CCTL réseaux", dueAt: null, order: [c, a, bb] })).body;
  assert.deepEqual([moved.title, moved.dueAt, moved.subtasks.map((s: { title: string }) => s.title).join("")], ["CCTL réseaux", undefined, "cab"]);
  assert.equal((await call("PATCH", `/api/bosses/${b.id}`, { dueAt: "demain" })).status, 400);
  assert.equal((await call("PATCH", "/api/bosses/none", { title: "x" })).status, 404);

  await call("POST", `/api/bosses/${b.id}/subtasks/${a}/toggle`);
  const heavy = (await call("PATCH", `/api/bosses/${b.id}/subtasks/${bb}`, { title: "b2", damage: 50 })).body;
  assert.deepEqual([heavy.maxHp, heavy.currentHp], [90, 80]);
  // What is done has been paid: it stays as it was.
  assert.equal((await call("PATCH", `/api/bosses/${b.id}/subtasks/${a}`, { damage: 99 })).status, 409);
  const less = (await call("DELETE", `/api/bosses/${b.id}/subtasks/${bb}`)).body;
  assert.deepEqual([less.maxHp, less.currentHp, less.defeated], [40, 30, false]);
  // The last one standing cannot be taken away: nobody would have won.
  assert.equal((await call("DELETE", `/api/bosses/${b.id}/subtasks/${c}`)).status, 409);
});
