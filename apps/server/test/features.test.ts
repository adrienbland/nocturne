import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { localDate, localDateMinus } from "../src/lib/time.js";

async function setup() {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent" });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } });
  const headers = { authorization: `Bearer ${login.json().token}` };
  const call = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  const stats = async () => (await call("GET", "/api/rpg")).json().stats as Record<string, number>;
  return { db, call, stats };
}

test("contracts roll over with ageDays, completed ones leave the list after their day", async () => {
  const { db, call } = await setup();
  const ins = db.prepare(
    `INSERT INTO daily_contracts (id, priority, title, stat, completed, created_local_date, completed_local_date, completed_at)
     VALUES (?, ?, ?, 'arcana', ?, ?, ?, ?)`
  );
  ins.run("old-open", 2, "Old open", 0, localDateMinus(3), null, null);
  ins.run("old-done", 1, "Done yesterday", 1, localDateMinus(2), localDateMinus(1), "2000-01-01 10:00:00");
  ins.run("done-today", 3, "Done today", 1, localDateMinus(1), localDate(), "2000-01-02 10:00:00");
  const fresh = (await call("POST", "/api/contracts", { title: "Fresh", priority: 1 })).json();
  assert.equal(fresh.ageDays, 0);

  const list = (await call("GET", "/api/contracts")).json();
  assert.deepEqual(
    list.map((c: { id: string }) => c.id),
    [fresh.id, "old-open", "done-today"]
  );
  assert.equal(list[1].ageDays, 3);

  const hist = (await call("GET", "/api/contracts/history?limit=10")).json();
  assert.deepEqual(hist.map((c: { id: string }) => c.id), ["done-today", "old-done"]);

  const patched = await call("PATCH", "/api/contracts/old-open", { title: "Renamed", priority: 5 });
  assert.equal(patched.statusCode, 200);
  assert.equal(patched.json().title, "Renamed");
  assert.equal(patched.json().priority, 5);
  assert.equal((await call("PATCH", "/api/contracts/old-open", {})).statusCode, 400);
  assert.equal((await call("PATCH", "/api/contracts/nope", { title: "x" })).statusCode, 404);
});

test("deadline XP is paid once and revoked on un-complete", async () => {
  const { call, stats } = await setup();
  const d = (await call("POST", "/api/deadlines", { title: "Renew", category: "renewal", dueAt: "2030-01-01" })).json();
  const r = await call("POST", `/api/deadlines/${d.id}/toggle`);
  assert.equal(r.json().completed, true);
  assert.equal(r.json().rpg.deltaXp, 40);
  assert.equal((await stats()).dominion, 40);
  await call("POST", `/api/deadlines/${d.id}/toggle`);
  assert.equal((await stats()).dominion, 0);
  await call("POST", `/api/deadlines/${d.id}/toggle`);
  assert.equal((await stats()).dominion, 40);

  const p = await call("PATCH", `/api/deadlines/${d.id}`, { title: "Renew passport", url: "" });
  assert.equal(p.json().title, "Renew passport");
  assert.equal((await call("PATCH", `/api/deadlines/${d.id}`, { dueAt: "soon" })).statusCode, 400);
});

test("focus: one running session, no early completion, pays once, cancel", async () => {
  const { db, call, stats } = await setup();
  assert.equal((await call("POST", "/api/focus/start", { minutes: 25 })).statusCode, 400); // no stat
  assert.equal((await call("POST", "/api/focus/start", { minutes: 25, contractId: "nope" })).statusCode, 404);
  assert.equal((await call("POST", "/api/focus/start", { minutes: 3, stat: "forge" })).statusCode, 400);

  const c = (await call("POST", "/api/contracts", { title: "Prosit", stat: "arcana" })).json();
  const start = await call("POST", "/api/focus/start", { minutes: 25, contractId: c.id });
  assert.equal(start.statusCode, 201);
  const s = start.json();
  assert.equal(s.stat, "arcana");
  assert.equal(s.status, "running");

  const second = await call("POST", "/api/focus/start", { minutes: 10, stat: "forge" });
  assert.equal(second.statusCode, 409);
  assert.equal(second.json().session.id, s.id);
  assert.equal((await call("GET", "/api/focus/active")).json().id, s.id);

  assert.equal((await call("POST", `/api/focus/${s.id}/complete`)).statusCode, 409); // too early

  db.prepare("UPDATE focus_sessions SET ends_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), s.id);
  const done = await call("POST", `/api/focus/${s.id}/complete`);
  assert.equal(done.statusCode, 200);
  assert.equal(done.json().session.status, "completed");
  assert.equal(done.json().rpg.deltaXp, 25);
  assert.equal((await stats()).arcana, 25);
  assert.equal((await call("POST", `/api/focus/${s.id}/complete`)).statusCode, 409);
  assert.equal((await stats()).arcana, 25);

  const today = (await call("GET", "/api/focus/today")).json();
  assert.equal(today.minutesToday, 25);
  assert.equal(today.sessionsToday, 1);

  const s2 = (await call("POST", "/api/focus/start", { minutes: 10, stat: "forge" })).json();
  const cancel = await call("POST", `/api/focus/${s2.id}/cancel`);
  assert.equal(cancel.json().status, "cancelled");
  assert.equal((await stats()).forge, 0);
  assert.equal((await call("GET", "/api/focus/active")).json(), null);

  // A session forgotten > 12 h past its end is abandoned.
  const s3 = (await call("POST", "/api/focus/start", { minutes: 10, stat: "forge" })).json();
  db.prepare("UPDATE focus_sessions SET ends_at = ? WHERE id = ?").run(new Date(Date.now() - 13 * 3_600_000).toISOString(), s3.id);
  assert.equal((await call("GET", "/api/focus/active")).json(), null);
});

test("day blocks: weekly + one-off filtering and validation", async () => {
  const { call } = await setup();
  // A Monday that is never "today" (the undated block below lands on today).
  const MON = "2020-01-06";
  await call("POST", "/api/day/blocks", { start: "09:00", end: "12:00", title: "Cours", kind: "school", weekday: 1 });
  await call("POST", "/api/day/blocks", { start: "08:00", end: "08:30", title: "RDV", kind: "personal", date: MON });
  await call("POST", "/api/day/blocks", { start: "14:00", end: "18:00", title: "Taf", kind: "work", weekday: 2 });
  const today = await call("POST", "/api/day/blocks", { start: "20:00", end: "21:00", title: "Focus", kind: "focus" });
  assert.equal(today.json().date, localDate());

  const monday = (await call("GET", `/api/day?date=${MON}`)).json();
  assert.deepEqual(monday.map((b: { title: string }) => b.title), ["RDV", "Cours"]);
  assert.equal((await call("GET", "/api/day?date=2020-01-13")).json().length, 1); // next Monday: weekly only

  const bad = [
    { start: "10:00", end: "10:00", title: "x", kind: "work" },
    { start: "10:00", end: "09:00", title: "x", kind: "work" },
    { start: "10:00", end: "11:00", title: "x", kind: "work", weekday: 1, date: MON },
    { start: "25:00", end: "26:00", title: "x", kind: "work" },
    { start: "10:00", end: "11:00", title: "x", kind: "nap" },
  ];
  for (const b of bad) assert.equal((await call("POST", "/api/day/blocks", b)).statusCode, 400, JSON.stringify(b));

  const id = today.json().id;
  const p = await call("PATCH", `/api/day/blocks/${id}`, { weekday: 3 });
  assert.equal(p.json().weekday, 3);
  assert.equal(p.json().date, undefined);
  assert.equal((await call("PATCH", `/api/day/blocks/${id}`, { end: "19:00" })).statusCode, 400);
  assert.equal((await call("DELETE", `/api/day/blocks/${id}`)).statusCode, 200);
  assert.equal((await call("DELETE", `/api/day/blocks/${id}`)).statusCode, 404);
});

test("scratchpad round-trip", async () => {
  const { call } = await setup();
  assert.deepEqual((await call("GET", "/api/scratchpad")).json(), { content: "", updatedAt: null });
  const put = await call("PUT", "/api/scratchpad", { content: "idée: rituels" });
  assert.equal(put.json().content, "idée: rituels");
  const got = (await call("GET", "/api/scratchpad")).json();
  assert.equal(got.content, "idée: rituels");
  assert.ok(got.updatedAt);
  assert.equal((await call("PUT", "/api/scratchpad", { content: "x".repeat(100_001) })).statusCode, 400);
});

test("habit streak, patch and archive", async () => {
  const { call } = await setup();
  const h = (await call("POST", "/api/habits", { name: "Sport" })).json();
  for (const d of [localDateMinus(1), localDateMinus(2), localDateMinus(4)]) {
    await call("POST", `/api/habits/${h.id}/log`, { date: d });
  }
  let habit = (await call("GET", "/api/habits")).json()[0];
  assert.equal(habit.streak, 2); // today not logged yet → counts from yesterday
  await call("POST", `/api/habits/${h.id}/log`);
  habit = (await call("GET", "/api/habits")).json()[0];
  assert.equal(habit.streak, 3);
  assert.equal(habit.completedDates.length, 4);

  assert.equal((await call("PATCH", `/api/habits/${h.id}`, { stat: "forge" })).json().stat, "forge");
  assert.equal((await call("DELETE", `/api/habits/${h.id}`)).statusCode, 200);
  assert.equal((await call("GET", "/api/habits")).json().length, 0);
  assert.equal((await call("DELETE", `/api/habits/${h.id}`)).statusCode, 404);
});

test("boss: adding a subtask revives a defeated boss and revokes the bonus; enraged flag", async () => {
  const { call, stats } = await setup();
  const soon = new Date(Date.now() + 86_400_000).toISOString();
  const b = (await call("POST", "/api/bosses", { title: "CCTL", dueAt: soon, subtasks: [{ title: "a", damage: 10 }] })).json();
  assert.equal(b.enraged, true);
  await call("POST", `/api/bosses/${b.id}/subtasks/${b.subtasks[0].id}/toggle`);
  assert.equal((await stats()).forge, 180);

  const r = await call("POST", `/api/bosses/${b.id}/subtasks`, { title: "b", damage: 40 });
  assert.equal(r.statusCode, 201);
  const boss = r.json();
  assert.equal(boss.defeated, false);
  assert.equal(boss.maxHp, 50);
  assert.equal(boss.currentHp, 40);
  assert.equal(boss.subtasks.length, 2);
  assert.equal((await stats()).forge, 30); // hit stays, defeat bonus revoked

  await call("POST", `/api/bosses/${b.id}/subtasks/${boss.subtasks[1].id}/toggle`);
  assert.equal((await stats()).forge, 210); // two hits + bonus once

  const far = (await call("POST", "/api/bosses", { title: "Far", dueAt: "2099-01-01" })).json();
  assert.equal(far.enraged, false);
  assert.equal((await call("DELETE", `/api/bosses/${far.id}`)).statusCode, 200);
  assert.equal((await call("GET", "/api/bosses")).json().length, 1);
});

test("/api/today returns the full summary and rpg events are camelCase", async () => {
  const { call } = await setup();
  const c = (await call("POST", "/api/contracts", { title: "Prosit" })).json();
  await call("POST", `/api/contracts/${c.id}/toggle`);
  await call("POST", "/api/deadlines", { title: "D", category: "project", dueAt: "2030-01-01" });
  await call("POST", "/api/habits", { name: "Read" });
  await call("POST", "/api/day/blocks", { start: "09:00", end: "10:00", title: "Plan", kind: "focus" });

  const t = (await call("GET", "/api/today")).json();
  assert.equal(t.date, localDate());
  assert.deepEqual(Object.keys(t).sort(), ["bosses", "contracts", "date", "dayBlocks", "deadlines", "focus", "habits", "profile"]);
  assert.equal(t.contracts.length, 1);
  assert.equal(t.contracts[0].completed, true);
  assert.equal(t.deadlines.length, 1);
  assert.equal(t.habits[0].streak, 0);
  assert.equal(t.dayBlocks.length, 1);
  assert.deepEqual(t.focus, { active: null, minutesToday: 0, sessionsToday: 0 });
  assert.equal(t.profile.stats.arcana, 25);

  const ev = (await call("GET", "/api/rpg/events")).json()[0];
  assert.deepEqual(Object.keys(ev).sort(), ["createdAt", "deltaXp", "id", "label", "localDate", "source", "stat"]);
  assert.equal(ev.localDate, localDate());
});
