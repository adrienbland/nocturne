import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import type { Agent } from "../src/services/agent.js";
import { type Actions, Automations, RULE_ACTIONS } from "../src/services/automations.js";
import { Backups } from "../src/services/backups.js";
import { EventBus } from "../src/services/events.js";
import { Games } from "../src/services/games.js";
import { closeDay, fullIn, history, record } from "../src/services/metrics.js";
import { Ptero } from "../src/services/ptero.js";
import { Uptime } from "../src/services/uptime.js";

const setup = () => {
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const heard: string[] = [];
  bus.subscribe((e) => void heard.push(e.type));
  return { db, bus, heard };
};

test("the machine over time: averages per slot, a line a day, old minutes forgotten", () => {
  const { db } = setup();
  const now = new Date("2026-03-10T12:00:00");
  for (let i = 0; i < 120; i++) record(db, { cpu: i < 60 ? 0.2 : 0.6, mem: 0.5, gpu: null, cpuTemp: 50 + (i % 10), gpuTemp: null }, new Date(now.getTime() - i * 60_000));
  record(db, { cpu: 1, mem: 1, gpu: 1, cpuTemp: 99, gpuTemp: 99 }, new Date(now.getTime() - 8 * 86_400_000));
  closeDay(db, [{ label: "Main", size: 100, used: 40 }], null, now);
  const h = history(db, "3h", now);
  assert.equal(h.points.length, 120);
  assert.equal(h.points[0]!.cpu, 0.6);
  assert.equal(h.points.at(-1)!.at, now.toISOString());
  assert.ok(history(db, "24h", now).points.length <= 16);
  const d = history(db, "90d", now);
  assert.ok(Math.abs(d.points[0]!.cpu! - 0.4) < 0.001);
  assert.equal(d.points[0]!.cpuTemp, 59);
  assert.deepEqual(d.disks[0]!.days, [{ date: "2026-03-10", use: 0.4 }]);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM host_minutes").get() as { n: number }).n, 120);
});

test("a disk that fills up says when it will be full, one that does not says nothing", () => {
  const days = (step: number) => Array.from({ length: 10 }, (_, i) => ({ date: `2026-03-${String(i + 1).padStart(2, "0")}`, size: 1000, used: 500 + i * step }));
  assert.equal(fullIn(days(10)), 41);
  assert.equal(fullIn(days(0)), null);
  assert.equal(fullIn(days(-5)), null);
  assert.equal(fullIn(days(10).slice(0, 3)), null);
});

test("an app is down after two misses in a row, and up again with the time it took", async () => {
  const { db, bus, heard } = setup();
  let ok = true;
  const u = new Uptime(db, bus, () => [{ id: "a", name: "Wiki", url: "http://wiki.test" }, { id: "b", name: "Desk", url: "vnc://desk.test" }], async (p) => ({ online: p.id === "b" ? null : ok, ms: ok ? 20 : null }));
  const at = (m: number) => new Date(Date.parse("2026-03-10T12:00:00Z") + m * 60_000);
  await u.tick(at(0));
  ok = false;
  await u.tick(at(3));
  assert.deepEqual(heard, []);
  await u.tick(at(6));
  await u.tick(at(9));
  ok = true;
  await u.tick(at(12));
  assert.deepEqual(heard, ["app.down", "app.up"]);
  const [a, b] = u.view(at(12));
  assert.equal(a!.share, 0.4);
  assert.equal(a!.median, 20);
  assert.equal(a!.days.length, 30);
  assert.equal(b!.share, null);
});

test("a timed rule runs once, on its days, up to ten minutes late", async () => {
  const { db, bus } = setup();
  let ran = 0;
  const actions = Object.fromEntries(RULE_ACTIONS.map((a) => [a, async () => void ran++])) as unknown as Actions;
  const rules = new Automations(db, bus, actions);
  // The run is stamped with the real time: the clock given here is today's.
  const day = new Date();
  day.setHours(12, 0, 0, 0);
  const today = String(((day.getDay() + 6) % 7) + 1);
  const base = { name: "Night", enabled: true, onType: "schedule", contains: null, action: "notify" as const, params: {}, cooldownS: 0 };
  rules.save(null, { ...base, at: "12:00", days: today });
  rules.save(null, { ...base, name: "Other day", at: "12:00", days: "1234567".replace(today, "") });
  const at = (m: number) => new Date(day.getTime() + m * 60_000);
  await rules.tick(at(-1));
  await rules.tick(at(11));
  assert.equal(ran, 0);
  await rules.tick(at(4));
  assert.equal(ran, 1);
  // A quick action or an event never sets it off.
  bus.publish({ type: "schedule.other", title: "x" });
  assert.equal(ran, 1);
  assert.equal(rules.list()[0]!.at, "12:00");
});

test("backups: once a night, and the end of the job is told", async () => {
  const { db, bus, heard } = setup();
  const sent: unknown[] = [];
  let job = { id: "j1", title: "", state: "running", log: "", startedAt: "", endedAt: null as string | null };
  const agent = { get: async () => job, post: async (_p: string, b: unknown) => (sent.push(b), job) } as unknown as Agent;
  const b = new Backups(db, bus, agent);
  await b.tick(new Date("2026-03-10T05:00:00"));
  assert.equal(sent.length, 0, "off by default");
  b.save({ on: true, at: "04:15", items: [{ id: "vol:x", pause: false }], keep: { daily: 7, weekly: 4, monthly: 6 } });
  await b.tick(new Date("2026-03-10T04:14:00"));
  assert.equal(sent.length, 0);
  await b.tick(new Date("2026-03-10T09:00:00"));
  assert.equal(sent.length, 1, "even late");
  await assert.rejects(b.run(), /déjà en cours/);
  await b.tick(new Date("2026-03-10T09:01:00"));
  job = { ...job, state: "failed", log: "no space", endedAt: "2026-03-10T08:02:00.000Z" };
  await b.tick(new Date("2026-03-10T09:02:00"));
  await b.tick(new Date("2026-03-10T09:03:00"));
  assert.equal(sent.length, 1);
  assert.deepEqual(heard, ["backup.failed"]);
  assert.equal(b.state().last!.log, "no space");
});

test("game servers: a copy of the world, the oldest unlocked one makes room", async () => {
  const calls: string[] = [];
  const store = { get: () => ({ pterodactyl: { url: "http://panel.test", key: "k" } }) } as never;
  const bk = (uuid: string, at: string, locked = false, good = true) => ({ attributes: { uuid, name: uuid, bytes: 1, is_locked: locked, is_successful: good, created_at: at, completed_at: at } });
  let limit = 2;
  const more: ReturnType<typeof bk>[] = [];
  const f = (async (u: string, i: RequestInit = {}) => {
    calls.push(`${i.method ?? "GET"} ${u.replace("http://panel.test/api/client/servers/", "")}`);
    const body = u.endsWith("/backups") ? { data: [bk("new", "2026-02-02"), bk("kept", "2026-01-01", true), bk("old", "2026-01-02"), ...more] } : { attributes: { feature_limits: { backups: limit } } };
    return new Response(JSON.stringify(body));
  }) as unknown as typeof fetch;
  const p = new Ptero(store, f);
  await p.backup("abc");
  assert.deepEqual(calls.slice(-2), ["DELETE abc/backups/old", "POST abc/backups"]);
  more.push(bk("broken", "2026-03-03", false, false));
  await p.backup("abc");
  assert.equal(calls.at(-2), "DELETE abc/backups/broken", "a failed copy goes before a good one");
  limit = 0;
  await assert.rejects(p.backup("abc"), /Backup Limit/);
  // A refused copy is told; the server stops all the same.
  const { db, bus, heard } = setup();
  const did: string[] = [];
  const g = new Games(db, bus, { backup: async () => { throw new Error("full"); }, command: async (_: string, c: string) => did.push(c), power: async (_: string, s: string) => did.push(s) } as never, undefined, async () => 0);
  await g.stop({ id: "abc", name: "Island" }, true);
  assert.deepEqual(did, ["save-all", "stop"]);
  assert.deepEqual(heard, ["game.backup_failed"]);
});
