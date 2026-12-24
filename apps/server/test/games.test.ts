import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createSocket } from "node:dgram";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { GamesState } from "@nocturne/shared";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { EventBus } from "../src/services/events.js";
import { readSettings, writeSettings } from "../src/services/game-files.js";
import { Games } from "../src/services/games.js";
import { cronDays, kindOf, type Ptero, readCron } from "../src/services/ptero.js";
import { pingSteam } from "../src/services/steam.js";
import { ARK, fakePanel, PALWORLD, PROPERTIES } from "./fake-panel.js";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 300 && !(await ok()); i++) await wait(10);
  assert.ok(await ok(), "waited in vain");
};

test("games: the kind of game, the panel's hours", () => {
  assert.equal(kindOf("java -Xms128M -jar server.jar", "ghcr.io/pterodactyl/yolks:java_21"), "minecraft");
  assert.equal(kindOf("./Pal/Binaries/Linux/PalServer-Linux-Shipping"), "palworld");
  assert.equal(kindOf("./something", "", "2430930"), "ark");
  assert.equal(kindOf(undefined, "ubuntu"), "other");
  const c = { minute: "5", hour: "4", day_of_month: "*", month: "*", day_of_week: "*" };
  assert.deepEqual(readCron(c), { at: "04:05", days: "1234567", cron: "5 4 * * *" });
  assert.equal(readCron({ ...c, hour: "*/2" }).at, null);
  assert.equal(readCron({ ...c, day_of_month: "1" }).at, null);
  assert.equal(cronDays("0,1,6"), "167");
});

test("games: settings files keep everything that was not touched", () => {
  const p = writeSettings("properties", PROPERTIES, [{ section: "", key: "max-players", value: "20" }, { section: "", key: "new-one", value: "a=b" }]);
  assert.equal(p, PROPERTIES.replace("max-players=10", "max-players=20").replace("level-seed=\n", "level-seed=\nnew-one=a=b\n"));
  assert.equal(readSettings("properties", p).find((e) => e.key === "new-one")!.value, "a=b");

  const m = writeSettings("properties", PROPERTIES, [{ section: "", key: "motd", value: "Été §a" }]);
  assert.match(m, /^motd=\\u00c9t\\u00e9 \\u00a7a$/m);
  assert.equal(readSettings("properties", m).find((e) => e.key === "motd")!.value, "Été §a");

  const pal = readSettings("palworld", PALWORLD);
  assert.deepEqual(pal.map((e) => e.key), ["Difficulty", "DayTimeSpeedRate", "ServerName", "AdminPassword", "ServerPassword", "ServerPlayerMaxNum", "CrossplayPlatforms", "RESTAPIEnabled", "RESTAPIPort"]);
  assert.equal(pal[2]!.value, "Chez nous, le soir");
  assert.equal(pal[6]!.value, "(Steam,Xbox)");
  const q = writeSettings("palworld", PALWORLD, [{ section: "", key: "ServerName", value: 'L\'île, "la vraie"' }, { section: "", key: "ServerPlayerMaxNum", value: "8" }]);
  assert.equal(q, PALWORLD.replace("Chez nous, le soir", "L'île, la vraie").replace("MaxNum=32", "MaxNum=8"));
  assert.throws(() => writeSettings("palworld", PALWORLD, [{ section: "", key: "ServerPlayerMaxNum", value: '8,AdminPassword="x"' }]), /refusée/);

  const a = writeSettings("ini", ARK, [{ section: "ServerSettings", key: "XPMultiplier", value: "3" }, { section: "ServerSettings", key: "TamingSpeedMultiplier", value: "5" }, { section: "/Script/Engine.GameSession", key: "MaxPlayers", value: "10" }]);
  assert.equal(a.split("\r\n")[4], "TamingSpeedMultiplier=5");
  assert.deepEqual(readSettings("ini", a).at(-1), { section: "/Script/Engine.GameSession", key: "MaxPlayers", value: "10" });
  assert.ok(a.includes("XPMultiplier=3\r\n"));
});

test("games: Steam's question, with its challenge", async () => {
  const s = createSocket("udp4");
  const H = Buffer.from([255, 255, 255, 255]);
  const z = (t: string) => Buffer.from(`${t}\0`);
  s.on("message", (m, from) => {
    const back = (b: Buffer) => s.send(Buffer.concat([H, b]), from.port, from.address);
    if (m[4] === 0x54) return back(m.length > 25 ? Buffer.concat([Buffer.from([0x49, 17]), z("Ile"), z("map"), z("ark"), z("ARK"), Buffer.from([0, 0, 2, 70, 0])]) : Buffer.from([0x41, 1, 2, 3, 4]));
    if (m.subarray(5).equals(H)) return back(Buffer.from([0x41, 1, 2, 3, 4]));
    back(Buffer.concat([Buffer.from([0x44, 2, 0]), z("Ann"), Buffer.alloc(8), Buffer.from([1]), z("Bob"), Buffer.alloc(8)]));
  });
  await new Promise<void>((r) => s.bind(0, "127.0.0.1", r));
  assert.deepEqual(await pingSteam("127.0.0.1", s.address().port), { online: 2, max: 70, names: ["Ann", "Bob"] });
  s.close();
});

test("games: what happened, time played, Palworld's own count", async () => {
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const heard: string[] = [];
  bus.subscribe((e) => void heard.push(e.type));
  const web = createServer((req, res) => {
    const ok = req.headers.authorization === `Basic ${Buffer.from("admin:secret").toString("base64")}`;
    res.writeHead(ok ? 200 : 401).end(JSON.stringify(req.url!.endsWith("players") ? { players: [{ name: "Ann" }, { name: "Bob" }] } : { maxplayernum: 32 }));
  }).listen(0);
  let state = "offline";
  const text = PALWORLD.replace("RESTAPIEnabled=False", "RESTAPIEnabled=True").replace("8212", String((web.address() as AddressInfo).port));
  const ptero = {
    configured: () => true,
    servers: async () => [{ id: "bbbbbbbb", name: "Pal", kind: "palworld", ports: [1], limits: { memory: 0 }, address: { ip: "127.0.0.1", port: 1 } }],
    state: async () => ({ state, uptime: 1, cpu: 50, memory: 4 * 2 ** 30, disk: 1 }),
    read: async () => text,
    power: async () => undefined,
  } as unknown as Ptero;
  const no = async () => Promise.reject(new Error("no"));
  const g = new Games(db, bus, ptero, no, async () => undefined, no);
  const at = (m: number) => new Date(2026, 0, 5, 20, m);
  await g.tick(at(0));
  state = "running";
  await g.tick(at(1));
  await g.tick(at(2));
  assert.deepEqual(g.seen.get("bbbbbbbb"), { players: 2, max: 32, names: ["Ann", "Bob"], emptySince: null });
  state = "offline";
  await g.tick(at(3));
  assert.deepEqual(heard, ["game.started", "game.crashed"], "nobody asked for that stop");
  state = "running";
  await g.tick(at(4));
  await g.power("bbbbbbbb", "stop");
  state = "offline";
  await g.tick(new Date());
  assert.deepEqual(heard.slice(2), ["game.started"]);
  const h = g.history("bbbbbbbb", 24, at(30));
  assert.deepEqual(h.people.map((p) => [p.name, p.minutes]), [["Ann", 3], ["Bob", 3]]);
  assert.equal(h.days.at(-1)!.minutes, 3);
  assert.equal(h.days.length, 30);
  assert.equal(h.record!.players, 2);
  assert.ok(h.week[0]![20]! > 0, "Monday, eight in the evening");
  assert.equal(g.needs({ id: "bbbbbbbb", limits: { memory: 0, disk: 0, cpu: 0 } }), 4 * 2 ** 30, "no limit: the most it took");
  assert.equal(g.refusal({ id: "bbbbbbbb", limits: { memory: 2048, disk: 0, cpu: 0 } }, 2 ** 30), "memory");
  web.close();
});

test("games: the whole page against a fake panel", async (t) => {
  const panel = await fakePanel(0, 1);
  t.after(panel.close);
  const db = openDatabase(":memory:");
  const app = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-g-")) }), db, { logger: false });
  t.after(() => app.close());
  await app.listen({ port: 0, host: "127.0.0.1" });
  const call = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => (await app.inject({ method, url, body })).json();
  await call("PUT", "/api/connections", { pterodactyl: { url: panel.url, key: "key" } });
  const mc = "/api/server/games/aaaaaaaa";
  const st = (await call("GET", "/api/server/games")) as GamesState;
  assert.deepEqual(st.servers.map((s) => [s.kind, s.state, s.address]), [["minecraft", "running", "127.0.0.1"], ["palworld", "offline", "127.0.0.1:8211"], ["ark", "offline", "127.0.0.1:7777"]]);
  assert.equal(st.servers[0]!.needs, 10 * 2 ** 30);
  await call("PUT", "/api/server/games", { publicHost: "jeux.example.com" });
  assert.equal(((await call("GET", "/api/server/games")) as GamesState).servers[1]!.address, "jeux.example.com:8211");

  // Passwords never leave; the old file is kept beside the new one.
  const files = await call("GET", `${mc}/settings`);
  assert.deepEqual(files.files[0].settings.find((s: { key: string }) => s.key === "rcon.password"), { section: "", key: "rcon.password", value: null, filled: true });
  assert.ok(!JSON.stringify(files).includes("hunter2"));
  await call("PUT", `${mc}/settings`, { path: "/server.properties", changes: [{ section: "", key: "difficulty", value: "hard" }] });
  assert.match(panel.list[0]!.files["/server.properties"]!, /difficulty=hard/);
  assert.equal(panel.list[0]!.files["/server.properties.nocturne"], PROPERTIES);
  assert.equal((await app.inject({ method: "PUT", url: `${mc}/settings`, body: { path: "/ops.json", changes: [{ section: "", key: "a", value: "b" }] } })).statusCode, 404);

  assert.deepEqual(await call("GET", `${mc}/players`), { ops: ["Ann"], whitelist: ["Ann"], banned: [], whitelistOn: true });
  await call("POST", `${mc}/players`, { do: "allow", name: "Bob_1" });
  assert.equal(panel.calls.at(-1), 'POST aaaaaaaa/command {"command":"whitelist add Bob_1"}');
  assert.equal((await app.inject({ method: "POST", url: `${mc}/players`, body: { do: "op", name: "a b" } })).statusCode, 400);

  // Copies: made, locked, never restored over a running game.
  await call("POST", `${mc}/backups`, { name: "Avant la mise à jour" });
  await until(async () => (await call("GET", `${mc}/backups`)).items[0]?.ok);
  const copy = (await call("GET", `${mc}/backups`)).items[0];
  await call("POST", `${mc}/backups/${copy.id}/lock`);
  assert.equal((await call("GET", `${mc}/backups`)).items[0].locked, true);
  assert.match((await call("POST", `${mc}/backups/${copy.id}/link`)).url, /^https:/);
  assert.equal((await app.inject({ method: "POST", url: `${mc}/backups/${copy.id}/restore` })).statusCode, 409);

  await call("POST", `${mc}/schedules`, { name: "La nuit", at: "05:30", days: "17", task: "restart", copy: true });
  const [hour] = await call("GET", `${mc}/schedules`);
  assert.deepEqual([hour.at, hour.days, hour.tasks.map((t: { action: string }) => t.action), hour.active], ["05:30", "17", ["backup", "power"], true]);
  await call("PUT", `${mc}/schedules/${hour.id}`, { active: false });
  const [after] = await call("GET", `${mc}/schedules`);
  assert.deepEqual([after.active, after.at, after.days], [false, "05:30", "17"]);
  await call("DELETE", `${mc}/schedules/${hour.id}`);
  assert.deepEqual(await call("GET", `${mc}/schedules`), []);

  // The link for friends: starts one server, nothing else, and dies when it is taken back.
  const { link } = await call("PUT", "/api/server/games/cccccccc/link", { on: true });
  const pub = `/api/public/play/${link}`;
  assert.deepEqual(await call("GET", pub), { name: "ARK The Island", kind: "ark", state: "offline", players: null, max: null, address: "jeux.example.com:7777", no: null });
  assert.equal((await call("POST", pub)).state, "starting");
  assert.equal(panel.calls.at(-1), 'POST cccccccc/power {"signal":"start"}');
  await until(() => panel.list[2]!.state === "running");
  await call("POST", pub);
  assert.equal(panel.calls.filter((c) => c.includes("cccccccc/power")).length, 1);
  assert.equal((await app.inject({ method: "GET", url: `/api/public/play/${link.slice(0, -1)}${link.endsWith("A") ? "B" : "A"}` })).statusCode, 404);
  await call("PUT", "/api/server/games/cccccccc/link", { on: false });
  assert.equal((await app.inject({ method: "GET", url: pub })).statusCode, 404);
  for (let i = 0; i < 60; i++) await app.inject({ method: "GET", url: pub });
  assert.equal((await app.inject({ method: "GET", url: pub })).statusCode, 429);

  const ws = new WebSocket(`ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/ptero/aaaaaaaa/console`);
  const got: { line?: string; stats?: object; state?: string }[] = [];
  ws.on("message", (m) => got.push(JSON.parse(String(m))));
  await until(() => got.some((m) => m.line?.includes("Ann joined")) && got.some((m) => m.stats) && got.some((m) => m.state === "running"));
  ws.close();
});
