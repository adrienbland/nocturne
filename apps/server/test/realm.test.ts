import Database from "better-sqlite3";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { MIGRATIONS, migrate } from "../src/db/migrations.js";
import { REALM_SCHEMA } from "../src/db/modules/realm.js";
import { hashPassword } from "../src/lib/password.js";
import { localDateMinus } from "../src/lib/time.js";
import { channelFor } from "../src/services/discord-layout.js";
import { EventBus, type HubEvent } from "../src/services/events.js";
import { longestRun, phaseOf, RELICS, Relics, SECRETS, THEMES } from "../src/services/relics.js";

type Db = Database.Database;
function realm(now: () => Date = () => new Date()) {
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const said: HubEvent[] = [];
  bus.subscribe((e) => e.type.startsWith("relic.") && said.push(e));
  return { db, bus, said, relics: new Relics(db, bus, now) };
}
const essence = (db: Db, o: { day?: string; at?: string; source?: string; stat?: string; xp?: number }) =>
  db
    .prepare("INSERT INTO rpg_events (id, stat, delta_xp, source, label, ref, local_date, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?, ?)")
    .run(randomUUID(), o.stat ?? "forge", o.xp ?? 10, o.source ?? "t", randomUUID(), o.day ?? "2026-05-01", o.at ?? "2026-05-01 12:00:00");
const event = (db: Db, type: string, at: Date, data: object = {}) =>
  db.prepare("INSERT INTO hub_events (at, type, source, title, level, data_json) VALUES (?, ?, 't', 't', 'info', ?)").run(at.toISOString(), type, JSON.stringify(data));

test("every relic, secret and theme is well formed", () => {
  assert.ok(RELICS.length >= 45 && RELICS.length <= 60, String(RELICS.length));
  assert.equal(new Set(RELICS.map((r) => r.id)).size, RELICS.length);
  assert.equal(new Set(RELICS.map((r) => r.name)).size, RELICS.length);
  assert.equal(new Set(SECRETS).size, SECRETS.length);
  for (const s of SECRETS) assert.match(s, /^[a-z0-9.-]{1,60}$/);
  for (const t of THEMES) assert.ok(!t.relic || RELICS.some((r) => r.id === t.relic), t.id);
});

test("the migration runs on a database at 25, keeps what it holds, and once only", () => {
  const db = new Database(":memory:");
  for (const sql of MIGRATIONS.slice(0, 25)) db.exec(sql);
  db.pragma("user_version = 25");
  db.prepare("INSERT INTO rpg_profile (id, forge_xp) VALUES (1, 42)").run();
  assert.ok(MIGRATIONS.indexOf(REALM_SCHEMA) >= 25);
  migrate(db);
  assert.equal(db.pragma("user_version", { simple: true }), MIGRATIONS.length);
  assert.equal((db.prepare("SELECT forge_xp n FROM rpg_profile").get() as { n: number }).n, 42);
  migrate(db);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM realm_relics").get() as { n: number }).n, 0);
});

test("days in a row, phases of the moon", () => {
  assert.equal(longestRun([]), null);
  assert.deepEqual(longestRun(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-03", "2026-03-01"]), { days: 3, from: "2026-02-27", to: "2026-03-01" });
  assert.equal(phaseOf(Date.UTC(2000, 0, 6, 18, 14)), 0);
  assert.equal(phaseOf(Date.UTC(2000, 0, 21, 13, 0)), 4);
  // The full moon of 24 December 2026, and the new one of 9 December.
  assert.equal(phaseOf(Date.UTC(2026, 11, 24, 1, 28)), 4);
  assert.equal(phaseOf(Date.UTC(2026, 11, 9, 0, 52)), 0);
  assert.equal(phaseOf(Date.UTC(1990, 0, 1)) >= 0, true);
});

test("an empty house gets nothing, and says nothing", () => {
  const { relics, said } = realm();
  assert.deepEqual(relics.pass(), []);
  assert.equal(said.length, 0);
  assert.equal(relics.view().relics.every((r) => r.foundAt === null), true);
});

test("the past counts: everything already deserved comes in one message, and never twice", () => {
  const { db, relics, said } = realm();
  for (let i = 0; i < 8; i++) essence(db, { day: `2026-05-0${i + 1}`, at: `2026-05-0${i + 1} 12:00:00`, source: "contract" });
  db.prepare("INSERT INTO boss_fights (id, title, stat, defeated) VALUES ('b', 'B', 'forge', 1)").run();
  event(db, "git.commit", new Date());
  event(db, "honeypot.visit", new Date());
  const got = relics.pass();
  for (const id of ["seal", "chalice", "broken-crown", "hammer", "honey-pot"]) assert.ok(got.includes(id), id);
  assert.equal(said.length, 1);
  assert.deepEqual(said[0]!.data.ids, got);
  assert.deepEqual(relics.pass(), []);
  assert.equal(said.length, 1);
  assert.equal(relics.view().relics.find((r) => r.id === "chalice")!.how, "history");
  // Later finds are told by their name.
  event(db, "chaos.recovered", new Date());
  assert.deepEqual(relics.pass(), ["storm-vial"]);
  assert.equal(said.length, 2);
  assert.match(said[1]!.title, /Fiole d'orage/);
  assert.equal(relics.view().relics.find((r) => r.id === "storm-vial")!.how, "deed");
  // One message each: an error would be doubled in the alerts of Discord, this is not one.
  assert.notEqual(said[1]!.level, "error");
  assert.equal(typeof channelFor("relic.found"), "string");
});

test("what was given stays given, even when its reason goes away", () => {
  const { db, relics } = realm();
  relics.pass();
  essence(db, { source: "contract" });
  assert.deepEqual(relics.pass(), ["seal"]);
  db.prepare("DELETE FROM rpg_events").run();
  assert.deepEqual(relics.pass(), []);
  assert.ok(relics.view().relics.find((r) => r.id === "seal")!.foundAt);
});

test("counts survive the purge of the event log, and no event is counted twice", () => {
  const { db, relics } = realm();
  for (let i = 0; i < 30; i++) event(db, "git.push", new Date());
  relics.pass();
  relics.pass();
  db.prepare("DELETE FROM hub_events").run();
  assert.deepEqual(relics.view().relics.find((r) => r.id === "crossbow")!.progress, { at: 30, of: 50 });
  for (let i = 0; i < 20; i++) event(db, "git.push", new Date());
  assert.deepEqual(relics.pass(), ["crossbow"]);
});

test("broken then repaired: the same workflow, in that order", () => {
  const { db, relics } = realm();
  const d = { repo: "atlas", workflow: "ci" };
  event(db, "build.done", new Date(), d);
  event(db, "build.failed", new Date(), d);
  event(db, "build.done", new Date(), { ...d, workflow: "docs" });
  relics.pass();
  assert.equal(relics.view().relics.find((r) => r.id === "horseshoe")!.foundAt, null);
  event(db, "build.done", new Date(), d);
  assert.deepEqual(relics.pass(), ["horseshoe"]);
});

test("a night in quiet mode: three hours at least, begun late, and not for the heat", () => {
  const night = (from: number, hours: number, why: string) => {
    const { db, relics } = realm();
    const a = new Date(2026, 4, 3, from);
    event(db, "eco.sleep", a, { why });
    event(db, "eco.wake", new Date(a.getTime() + hours * 3_600_000));
    return relics.pass().includes("hand-of-glory");
  };
  assert.equal(night(1, 6, "night"), true);
  assert.equal(night(23, 8, "manual"), true);
  assert.equal(night(1, 1, "night"), false);
  assert.equal(night(14, 5, "manual"), false);
  assert.equal(night(1, 6, "heat"), false);
});

test("a month is kept when it is over and no envelope is exceeded", () => {
  const { db, relics } = realm(() => new Date(2026, 5, 12, 12));
  relics.view(); // the budget's own categories come with its first use
  db.prepare("INSERT INTO budget_accounts (id, name, kind, opening_date, created_at) VALUES ('a', 'A', 'current', '2026-01-01', '2026-01-01')").run();
  db.prepare("INSERT OR IGNORE INTO budget_categories (id, grp, name, kind) VALUES ('food-t', 'Vie', 'Courses', 'expense')").run();
  const env = db.prepare("INSERT INTO budget_envelope_amounts (category_id, month, amount_cents) VALUES ('food-t', ?, 10000)");
  const op = db.prepare("INSERT INTO budget_ops (id, account_id, date, amount_cents, label, category_id, created_at) VALUES (?, 'a', ?, ?, 'x', 'food-t', 'x')");
  env.run("2026-04");
  op.run("1", "2026-04-10", -12000);
  op.run("2", "2026-06-02", -2000);
  const later = new Relics(db, new EventBus(db), () => new Date(2026, 5, 13, 12));
  assert.equal(later.pass().includes("pierced-coin"), false); // April exceeded, June not over
  op.run("3", "2026-05-10", -9000);
  const after = new Relics(db, new EventBus(db), () => new Date(2026, 5, 14, 12));
  assert.ok(after.pass().includes("pierced-coin"));
});

test("speed asks for accuracy, balance for four real stats, habits for days in a row", () => {
  const { db, relics } = realm();
  const run = db.prepare("INSERT INTO typing_runs (id, at, local_date, mode, goal, wpm, raw, accuracy, consistency, duration_ms) VALUES (?, 'x', '2026-05-01', 'words', 't', ?, 90, ?, 80, ?)");
  run.run("a", 95, 80, 60_000);
  run.run("b", 95, 99, 5000);
  db.prepare("UPDATE rpg_profile SET arcana_xp = 600, forge_xp = 600, dominion_xp = 600, vitality_xp = 100").run();
  db.prepare("INSERT INTO habits (id, name) VALUES ('h', 'H')").run();
  for (let i = 0; i < 6; i++) db.prepare("INSERT INTO habit_logs (habit_id, log_date) VALUES ('h', ?)").run(localDateMinus(i));
  const before = relics.pass();
  for (const id of ["dagger", "scales", "chain"]) assert.ok(!before.includes(id), id);
  run.run("c", 72, 96, 30_000);
  db.prepare("UPDATE rpg_profile SET vitality_xp = 500").run();
  db.prepare("INSERT INTO habit_logs (habit_id, log_date) VALUES ('h', ?)").run(localDateMinus(6));
  const after = relics.pass();
  for (const id of ["dagger", "scales", "chain"]) assert.ok(after.includes(id), id);
});

test("secrets: known ones only, their relics, and the theme one of them opens", () => {
  const { relics, said } = realm();
  relics.pass();
  assert.equal(relics.tell("cmd.nothing"), null);
  assert.deepEqual(relics.tell("cmd.bloodmoon"), { first: true, times: 1 });
  assert.deepEqual(relics.tell("cmd.bloodmoon"), { first: false, times: 2 });
  assert.equal(said.length, 1);
  const v = relics.view();
  assert.deepEqual(v.secrets, { found: ["cmd.bloodmoon"], total: SECRETS.length });
  assert.equal(v.relics.find((r) => r.id === "moonstone")!.how, "secret");
  assert.equal(v.themes.find((t) => t.id === "bloodmoon")!.open, true);
  assert.equal(v.themes.find((t) => t.id === "eclipse")!.open, false);
  relics.tell("word.moon");
  relics.tell("word.rose");
  assert.equal(relics.view().relics.find((r) => r.id === "planchette")!.foundAt, null);
  relics.tell("word.memento");
  assert.ok(relics.view().relics.find((r) => r.id === "planchette")!.foundAt);
});

test("the night's page counts from the essence log", () => {
  const { db, relics } = realm();
  const at = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
  essence(db, { day: "2026-05-01", at: at(new Date(2026, 4, 1, 23, 10)), xp: 30 });
  essence(db, { day: "2026-05-02", at: at(new Date(2026, 4, 2, 1, 10)), xp: 20 });
  essence(db, { day: "2026-05-02", at: at(new Date(2026, 4, 2, 15, 0)), xp: 5 });
  const n = relics.night();
  assert.equal(n.nights, 1); // 23:10 and 01:10 are the same night
  assert.equal(n.afterMidnight, 1);
  assert.equal(n.hours[23], 30);
  assert.equal(n.total, 55);
  assert.equal(n.phases.reduce((a, b) => a + b, 0), 55);
  assert.deepEqual(n.bestStreak, { days: 2, from: "2026-05-01", to: "2026-05-02" });
  assert.deepEqual(n.bestDay, { date: "2026-05-01", essence: 30 });
});

test("the API: behind the login, seen once, three worn at most and only what was found", async () => {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent" });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  assert.equal((await app.inject({ method: "GET", url: "/api/realm" })).statusCode, 401);
  const token = (await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } })).json().token as string;
  const call = (method: "GET" | "POST" | "PUT", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload ? { payload } : {}) });
  assert.equal((await call("POST", "/api/realm/secrets", { id: "cmd.what" })).statusCode, 404);
  assert.equal((await call("POST", "/api/realm/secrets", { id: "<b>" })).statusCode, 400);
  assert.equal((await call("POST", "/api/realm/secrets", { id: "konami" })).json().first, true);
  const fresh = (await call("GET", "/api/realm/unseen")).json() as { id: string }[];
  assert.ok(fresh.some((r) => r.id === "dice"));
  await call("POST", "/api/realm/seen", { ids: fresh.map((r) => r.id) });
  assert.deepEqual((await call("GET", "/api/realm/unseen")).json(), []);
  assert.equal((await call("PUT", "/api/realm/worn", { ids: ["dice", "crown", "a", "b"] })).statusCode, 400);
  const worn = (await call("PUT", "/api/realm/worn", { ids: ["crown", "dice"] })).json().relics as { id: string; worn: number | null }[];
  assert.deepEqual(worn.filter((r) => r.worn).map((r) => r.id), ["dice"]);
  assert.equal((await call("GET", "/api/realm/night")).json().total, 0);
  await app.close();
});
