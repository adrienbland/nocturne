import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer as http } from "node:http";
import { createServer as tcp, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { Automations, fill, matches, okPattern, type Actions } from "../src/services/automations.js";
import { captureNote } from "../src/services/capture.js";
import { Eco, inWindow } from "../src/services/eco.js";
import { EventBus } from "../src/services/events.js";
import { Games } from "../src/services/games.js";
import { pingMinecraft, readVarint, varint } from "../src/services/minecraft.js";
import type { Agent } from "../src/services/agent.js";
import type { Ptero } from "../src/services/ptero.js";
import { fromBase32, totp } from "../src/services/totp.js";

const TOKEN = "agent-token-for-tests-0123456789";

/** Containers in memory, answering like agent/docker.mjs and agent/host.mjs. */
function fakeHost() {
  const state: Record<string, string> = { web: "running", heavy: "running", app: "running" };
  const files: Record<string, string> = {};
  const calls: string[] = [];
  const list = () => Object.entries(state).map(([name, s]) => ({ name, image: `${name}:1`, state: s, health: null, exitCode: 0, owner: "compose", self: name === "app" }));
  const post = (path: string, b: Record<string, string>): unknown => {
    calls.push(`${path} ${b.name ?? b.path ?? b.do ?? ""} ${b.action ?? ""}`.trim());
    if (path === "/docker/action") {
      const next = { start: "running", stop: "exited", restart: "running", pause: "paused", unpause: "running" }[b.action!]!;
      if (b.action === "unpause" && state[b.name!] !== "paused") throw new Error("not paused");
      state[b.name!] = next;
      return list().find((c) => c.name === b.name);
    }
    if (path === "/fs/write") return ((files[b.path!] = b.text!), { saved: true });
    if (path === "/power") machine.profile = b.profile!;
    return { ok: true };
  };
  const busy = new Set<string>();
  const machine = { profile: "balanced" };
  const get = (path: string): unknown => {
    if (path.startsWith("/docker/containers")) return list();
    if (path.startsWith("/fs/list")) return { items: Object.keys(files).map((p) => ({ name: p.split("/").pop() })) };
    if (path.startsWith("/metrics")) return { cpu: { use: 0.1, temp: temp.now }, mem: { total: 100, free: 50, available: 60 }, gpu: null, disks: [{ label: "Root", size: 100, used: 40 }] };
    if (path.startsWith("/docker/stats")) return Object.fromEntries(Object.keys(state).map((n) => [n, { cpu: busy.has(n) ? 1.2 : 0.01 }]));
    if (path === "/power") return { battery: null, onMains: true, profile: machine.profile, profiles: ["performance", "balanced", "power-saver"] };
    if (path.startsWith("/search")) return [{ path: "Notes/Docker.md", title: "Docker", excerpt: "un conteneur" }];
    return {};
  };
  const temp = { now: 50 };
  const agent = { get: async (p: string) => get(p), post: async (p: string, b: Record<string, string>) => post(p, b) } as unknown as Agent;
  const srv = http((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return res.writeHead(401).end("{}");
      res.setHeader("content-type", "application/json");
      try {
        res.end(JSON.stringify(req.method === "POST" ? post(req.url!, JSON.parse(b)) : get(req.url!)));
      } catch (e) {
        res.writeHead(400).end(JSON.stringify({ error: (e as Error).message }));
      }
    });
  });
  return { state, files, calls, temp, busy, machine, agent, srv };
}

test("API keys, quick actions, capture, events and shares through the real app", async () => {
  const host = fakeHost();
  await new Promise<void>((r) => host.srv.listen(0, r));
  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_PASSWORD_HASH: hashPassword("pw"),
    WEB_DIST: "/nonexistent",
    DATA_DIR: mkdtempSync(join(tmpdir(), "nct-s-")),
    AGENT_URL: `http://127.0.0.1:${(host.srv.address() as AddressInfo).port}`,
    AGENT_TOKEN: TOKEN,
  });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const token = (await app.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  const as = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object, auth = token) =>
    app.inject({ method, url, ...(body ? { body } : {}), headers: { authorization: `Bearer ${auth}` } });

  // Closed admin mode: seeing works, changing and reading logs do not.
  assert.equal((await as("GET", "/api/server/containers")).json().length, 3);
  assert.equal((await as("POST", "/api/server/containers/web", { action: "stop" })).statusCode, 403);
  assert.equal((await as("GET", "/api/server/containers/web/logs")).statusCode, 403);
  assert.equal((await as("POST", "/api/server/keys", { name: "x", scopes: ["read"] })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/api/server/containers" })).statusCode, 401);

  const { secret } = (await as("POST", "/api/auth/2fa/setup")).json();
  const code = () => totp(fromBase32(secret), Math.floor(Date.now() / 30_000));
  assert.equal((await as("POST", "/api/auth/2fa/enable", { code: code() })).statusCode, 200);
  db.prepare("UPDATE sessions SET elevated_until = ?").run(new Date(Date.now() + 60_000).toISOString());

  assert.equal((await as("POST", "/api/server/containers/web", { action: "stop" })).json().state, "exited");
  assert.equal((await as("POST", "/api/server/containers/web", { action: "rm" })).statusCode, 400);
  assert.equal((await as("GET", "/api/server/events?type=container.")).json()[0].type, "container.stop");
  assert.equal((await as("GET", "/api/server/events?q=CONTAINER.st")).json()[0].type, "container.stop");
  assert.equal((await as("GET", "/api/server/events?q=nowhere")).json().length, 0);
  assert.equal((await as("GET", "/api/server/events?type=container.&day=2020-01-01")).json().length, 0);
  const days = (await as("GET", "/api/server/events/days?type=container.")).json();
  assert.equal(days.length, 30);
  assert.equal(days.at(-1).n, 1);
  assert.equal(db.prepare("SELECT detail FROM audit_log WHERE action = 'container.stop'").pluck().get(), "web");

  // A quick action, then two keys with different rights.
  const rule = { name: "Relancer le site", enabled: true, onType: "manual", contains: null, action: "container", params: { name: "web", do: "start" }, cooldownS: 0 };
  assert.equal((await as("POST", "/api/server/rules", { ...rule, params: { name: "web", do: "rm" } })).statusCode, 400);
  const saved = (await as("POST", "/api/server/rules", rule)).json();
  const phone = (await as("POST", "/api/server/keys", { name: "Téléphone", scopes: ["read", "actions", "capture"] })).json().token as string;
  const hook = (await as("POST", "/api/server/keys", { name: "Sonde", scopes: ["events"] })).json().token as string;
  assert.ok(!JSON.stringify((await as("GET", "/api/server/keys")).json()).includes(phone));
  assert.ok(!db.prepare("SELECT group_concat(token_hash) FROM api_keys").pluck().get()!.toString().includes(phone));

  assert.equal((await as("GET", "/api/v1/summary", undefined, "nope")).statusCode, 401);
  assert.equal((await as("GET", "/api/v1/summary")).statusCode, 401, "a session is not a key");
  assert.equal((await as("GET", "/api/server/containers", undefined, phone)).statusCode, 401, "a key is not a session");
  const sum = (await as("GET", "/api/v1/summary", undefined, phone)).json();
  assert.deepEqual(sum.actions, [{ id: saved.id, name: rule.name }]);
  assert.equal(sum.server.containers.running, 2);
  assert.equal((await as("GET", "/api/v1/summary", undefined, hook)).statusCode, 403);
  const pressed = await as("POST", `/api/v1/actions/${encodeURIComponent("relancer le site")}`, undefined, phone);
  assert.equal(pressed.json().ok, true);
  assert.equal(host.state.web, "running");
  assert.equal((await as("POST", "/api/v1/actions/other", undefined, phone)).statusCode, 404);

  const note = (await as("POST", "/api/v1/capture", { text: "Idée : un piège\nhttps://example.com/a" }, phone)).json();
  assert.match(note.path, /^Captures\/\d{4}-\d\d-\d\d \d\dh\d\d Idée un piège\.md$/);
  const again = (await as("POST", "/api/v1/capture", { text: "Idée : un piège" }, phone)).json();
  assert.match(again.path, / \(2\)\.md$/, "never over an existing note");

  assert.equal((await as("POST", "/api/v1/events", { type: "Bad Type", title: "x" }, hook)).statusCode, 400);
  assert.equal((await as("POST", "/api/v1/events", { type: "deploy.done", title: "Site en ligne", level: "success" }, hook)).statusCode, 200);
  assert.equal((await as("POST", "/api/v1/events", { type: "container.unhealthy", title: "x" }, hook)).statusCode, 400, "Nocturne's own words");
  assert.equal((await as("GET", "/api/server/events?type=deploy.")).json()[0].source, "key:Sonde");
  assert.equal((await as("DELETE", `/api/server/keys/${(await as("GET", "/api/server/keys")).json()[1].id}`)).json().deleted, true);
  assert.equal((await as("POST", "/api/v1/events", { type: "deploy.done", title: "x" }, hook)).statusCode, 401);

  // The wider rights: containers, money, search and sharing, each closed to the keys that lack it.
  const wide = (await as("POST", "/api/server/keys", { name: "Large", scopes: ["server", "budget", "search", "share"] })).json().token as string;
  for (const url of ["/api/v1/containers", "/api/v1/budget", "/api/v1/search?q=web"]) assert.equal((await as("GET", url, undefined, phone)).statusCode, 403, url);
  assert.equal((await as("POST", "/api/v1/expenses", { amount: "3", label: "Pain" }, phone)).statusCode, 403);
  assert.equal((await as("POST", "/api/v1/share", { text: "x" }, phone)).statusCode, 403);
  assert.equal((await as("GET", "/api/v1/summary", undefined, wide)).statusCode, 403);
  assert.equal((await as("GET", "/api/v1/containers", undefined, wide)).json().length, 3);
  assert.equal((await as("POST", "/api/v1/containers/web", { action: "pause" }, wide)).statusCode, 400);
  assert.equal((await as("POST", "/api/v1/containers/web", { action: "stop" }, wide)).json().ok, true);
  assert.equal(host.state.web, "exited");
  assert.equal(db.prepare("SELECT detail FROM audit_log WHERE action = 'container.stop' ORDER BY rowid DESC").pluck().get(), "web (Large)");

  assert.equal((await as("POST", "/api/v1/expenses", { amount: "3", label: "Pain" }, wide)).statusCode, 409, "no account yet");
  await as("POST", "/api/budget/accounts", { name: "Courant", kind: "current", openingCents: 10_000 });
  const spent = await as("POST", "/api/v1/expenses", { amount: "4,50 €", label: "Kebab" }, wide);
  assert.equal(spent.statusCode, 201);
  assert.match(spent.json().message, /^4,50 € noté, Kebab\./);
  assert.equal((await as("GET", "/api/v1/budget", undefined, wide)).json().accounts[0].cents, 9_550);
  assert.equal((await as("POST", "/api/v1/expenses", { amount: "beaucoup", label: "?" }, wide)).statusCode, 400);
  assert.equal((await as("POST", "/api/v1/expenses", { amount: 2, label: "Prime", income: true, account: "courant" }, wide)).statusCode, 201);
  assert.equal((await as("GET", "/api/v1/budget", undefined, wide)).json().accounts[0].cents, 9_750);
  assert.ok((await as("GET", "/api/v1/search?q=web", undefined, wide)).json().length);

  // What the phone shares can be opened by the page of the browser, and only with the key of the link.
  const sent = await app.inject({ method: "POST", url: "/api/v1/share?name=photo.jpg&max=1", body: Buffer.from([1, 2, 3]), headers: { authorization: `Bearer ${wide}`, "content-type": "image/jpeg" } });
  assert.equal(sent.statusCode, 201);
  const [, id, k] = /\/s\/([\w-]+)#([\w-]+)$/.exec(sent.json().link)!;
  const key = await crypto.subtle.importKey("raw", Buffer.from(k!, "base64url"), "AES-GCM", false, ["decrypt"]);
  const unbox = async (b: Buffer) => Buffer.from(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, key, b.subarray(12)));
  const about = (await app.inject({ method: "GET", url: `/api/public/shares/${id}` })).json();
  assert.deepEqual(JSON.parse((await unbox(Buffer.from(about.meta, "base64url"))).toString()), { name: "photo.jpg", type: "image/jpeg" });
  assert.deepEqual(await unbox((await app.inject({ method: "POST", url: `/api/public/shares/${id}` })).rawPayload), Buffer.from([1, 2, 3]));
  assert.equal((await as("POST", "/api/v1/share", { text: "Bonjour" }, wide)).statusCode, 201);
  assert.equal((await app.inject({ method: "POST", url: "/api/v1/share", body: Buffer.from([9]), headers: { authorization: `Bearer ${wide}`, "content-type": "application/octet-stream" } })).statusCode, 201);
  // The models: nothing is trained yet, so nothing answers, and only a key with the right may ask.
  const brain = (await as("POST", "/api/server/keys", { name: "Modèles", scopes: ["models"] })).json().token as string;
  assert.equal((await as("GET", "/api/v1/models", undefined, wide)).statusCode, 403);
  assert.equal((await as("GET", "/api/v1/models", undefined, brain)).json().jobs.length, 16);
  assert.deepEqual((await as("POST", "/api/v1/models/jobs/command", { text: "quels ports sont ouverts ?" }, brain)).json(), { suggestion: null });
  assert.equal((await as("POST", "/api/v1/models/jobs/rm", { text: "x" }, brain)).statusCode, 400);
  assert.equal((await as("POST", "/api/v1/models/suggestions/none", { verdict: "kept" }, brain)).statusCode, 404);
  assert.equal((await as("GET", "/api/v1/models/small/none", undefined, brain)).statusCode, 404);
  const doc = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json();
  assert.ok(doc.paths["/api/v1/expenses"].post);

  // A share read once, without any session, then gone.
  const bytes = Buffer.from([0, 1, 2, 250, 251]);
  const share = (
    await app.inject({
      method: "POST",
      url: "/api/shares?kind=file&label=Photo&meta=abc&hours=1&max=1",
      body: bytes,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
    })
  ).json();
  const open = (await app.inject({ method: "GET", url: `/api/public/shares/${share.id}` })).json();
  assert.deepEqual([open.meta, open.size, open.left, open.label], ["abc", 5, 1, undefined]);
  assert.deepEqual((await app.inject({ method: "POST", url: `/api/public/shares/${share.id}` })).rawPayload, bytes);
  assert.equal((await app.inject({ method: "POST", url: `/api/public/shares/${share.id}` })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: `/api/public/shares/${share.id}` })).statusCode, 404);

  const hits = (await as("GET", "/api/search?q=docker")).json();
  assert.equal(hits[0].kind, "note");
  assert.ok((await as("GET", "/api/search?q=web")).json().some((h: { kind: string }) => h.kind === "container"));

  await app.close();
  host.srv.close();
});

test("rules: families of events, words, rest time, and no answer to their own echo", async () => {
  assert.ok(matches("container.*", "container.stopped") && matches("*", "a.b") && !matches("container.*", "containers.x") && !matches("a.b", "a.c"));
  assert.ok(okPattern("budget.*") && okPattern("manual") && !okPattern("Budget *") && !okPattern("a"));
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const ran: string[] = [];
  const act = async (p: Record<string, string>, e: { title: string }) => {
    ran.push(`${p.text ?? ""}${e.title}`);
    if (p.fail) throw new Error("cassé");
  };
  const actions = Object.fromEntries(["notify", "container", "stack", "game", "eco", "webhook", "capture"].map((k) => [k, act])) as unknown as Actions;
  const rules = new Automations(db, bus, actions);
  const base = { enabled: true, contains: null, action: "notify" as const, params: {}, cooldownS: 0 };
  rules.save(null, { ...base, name: "tout", onType: "*" });
  rules.save(null, { ...base, name: "web", onType: "container.*", contains: "web", params: { text: "W:" }, cooldownS: 3600 });
  const broken = rules.save(null, { ...base, name: "raté", onType: "x.y", params: { fail: "1" } });
  bus.publish({ type: "container.stopped", title: "web down" });
  await new Promise((r) => setTimeout(r, 20));
  bus.publish({ type: "container.stopped", title: "web again" });
  bus.publish({ type: "x.y", title: "z" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(ran.sort(), ["W:web down", "web again", "web down", "z", "z"]);
  assert.match(rules.get(broken.id)!.lastResult!, /^Échec : cassé/);
  assert.equal(fill("{title} / {data.name} / {data.nope}", { title: "T", type: "a.b", data: { name: "n" } } as never), "T / n / ");
});

test("quiet mode: sleeps at night, wakes what it froze and only that, respects a manual wake", async () => {
  const at = (h: number, m = 0) => new Date(2026, 0, 10, h, m);
  assert.ok(inWindow(at(23), "22:00", "06:00") && inWindow(at(5, 59), "22:00", "06:00") && !inWindow(at(6), "22:00", "06:00") && !inWindow(at(12), "12:00", "12:00"));
  const db = openDatabase(":memory:");
  const h = fakeHost();
  h.state.web = "paused"; // paused by the user: not ours
  const eco = new Eco(db, new EventBus(db), h.agent);
  eco.save({ night: { on: true, from: "01:00", to: "07:00" }, heat: { on: true, above: 85 }, containers: ["heavy", "web", "app", "gone"] });
  await eco.tick(at(0, 59));
  assert.equal(h.state.heavy, "running");
  await eco.tick(at(1));
  assert.deepEqual([h.state.heavy, h.state.app, eco.state().paused], ["paused", "running", ["heavy"]]);
  assert.equal(h.machine.profile, "power-saver", "the machine rests too");
  await eco.wake(true, at(3));
  await eco.tick(at(3, 1));
  assert.equal(h.state.heavy, "running", "left alone after a manual wake");
  assert.equal(h.machine.profile, "balanced", "and gets its profile back");
  await eco.tick(at(8));
  await eco.tick(at(1));
  assert.equal(h.state.heavy, "paused", "the next night counts again");
  await eco.tick(at(7));
  assert.deepEqual([h.state.heavy, h.state.web], ["running", "paused"]);

  // At work when the night begins: it finishes first, then sleeps like the others.
  h.busy.add("heavy");
  await eco.tick(at(2));
  assert.deepEqual([h.state.heavy, eco.state().waiting, eco.state().why], ["running", ["heavy"], "night"]);
  await eco.tick(at(2, 1));
  h.busy.clear();
  h.machine.profile = "performance"; // changed by hand during the night: kept in the morning
  await eco.tick(at(2, 2));
  assert.deepEqual([h.state.heavy, eco.state().waiting], ["paused", []]);
  await eco.tick(at(8));
  assert.deepEqual([h.state.heavy, h.machine.profile, eco.state().why], ["running", "performance", null]);

  // Too hot in the middle of the night: what is still at work is frozen too.
  h.busy.add("heavy");
  await eco.tick(at(2));
  h.temp.now = 90;
  await eco.tick(at(2, 1));
  assert.deepEqual([h.state.heavy, eco.state().waiting, eco.state().why], ["paused", [], "night"]);
  h.temp.now = 60;
  h.busy.clear();
  await eco.tick(at(8));
  assert.equal(h.state.heavy, "running");

  h.temp.now = 90;
  await eco.tick(at(12));
  assert.deepEqual([h.state.heavy, eco.state().why], ["paused", "heat"]);
  h.temp.now = 60;
  await eco.tick(at(12, 1));
  await eco.tick(at(12, 5));
  assert.equal(h.state.heavy, "paused");
  await eco.tick(at(12, 12));
  assert.equal(h.state.heavy, "running");
});

test("game servers: players counted by the real protocol, stopped only when surely empty", async () => {
  for (const n of [0, 127, 128, 25565, 2_097_151]) assert.equal(readVarint(varint(n))!.value, n);
  const srv = tcp((s) => {
    s.on("error", () => undefined);
    s.once("data", () => {
      const json = Buffer.from(JSON.stringify({ players: { online: 2, max: 20, sample: [{ name: "Ann" }] } }));
      const body = Buffer.concat([varint(0), varint(json.length), json]);
      const all = Buffer.concat([varint(body.length), body]);
      s.write(all.subarray(0, 7));
      setTimeout(() => s.write(all.subarray(7)), 10);
    });
  });
  await new Promise<void>((r) => srv.listen(0, r));
  assert.deepEqual(await pingMinecraft("127.0.0.1", (srv.address() as AddressInfo).port), { online: 2, max: 20, names: ["Ann"] });
  srv.close();

  const db = openDatabase(":memory:");
  const done: string[] = [];
  const ptero = {
    configured: () => true,
    servers: async () => [{ id: "aaaaaaaa", name: "Survie", address: { ip: "0.0.0.0", port: 1 } }],
    state: async () => ({ state: "running", uptime: 1 }),
    command: async (_i: string, c: string) => void done.push(c),
    power: async (_i: string, s: string) => void done.push(s),
  } as unknown as Ptero;
  let online: number | null = 0;
  const games = new Games(db, new EventBus(db), ptero, async () => (online === null ? Promise.reject(new Error("x")) : { online, max: 5, names: [] }), async () => undefined, async () => Promise.reject(new Error("x")));
  const at = (m: number) => new Date(2026, 0, 1, 12, m);
  await games.tick(at(0));
  await games.tick(at(59));
  assert.deepEqual(done, [], "no rule, never stopped");
  games.setRule("aaaaaaaa", { autoStop: 15 });
  online = 1;
  await games.tick(at(0));
  online = 0;
  await games.tick(at(1));
  online = null; // cannot tell: the wait starts again
  await games.tick(at(10));
  online = 0;
  await games.tick(at(17));
  await games.tick(at(31));
  assert.deepEqual(done, []);
  await games.tick(at(32));
  assert.deepEqual(done, ["save-all", "stop"]);
});

test("a captured note has a readable name and keeps its link", async () => {
  const n = captureNote('Regarder "Rust": https://www.example.com/x?a=1', new Date(2026, 1, 3, 9, 5), "Téléphone");
  assert.equal(n.file, "2026-02-03 09h05 Regarder Rust example.com x a=1.md");
  assert.match(n.text, /url: "https:\/\/www\.example\.com\/x\?a=1"/);
  assert.match(captureNote("???", new Date(2026, 1, 3), "x").file, /Capture\.md$/);
});
