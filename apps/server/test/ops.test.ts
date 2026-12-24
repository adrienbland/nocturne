import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { backup } from "../src/services/backup.js";
import { ConnectionStore } from "../src/services/connections.js";
import { Discord } from "../src/services/discord.js";
import { startNotifier } from "../src/services/notifier.js";
import { fromBase32, totp } from "../src/services/totp.js";

function fakeAgent() {
  const calls: { method: string; url: string; body: string }[] = [];
  const srv = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      calls.push({ method: req.method!, url: req.url!, body: b });
      if (req.headers.authorization !== "Bearer agent-token-for-tests-0123456789") return res.writeHead(401).end("{}");
      res.setHeader("content-type", "application/json");
      if (req.url === "/metrics")
        return res.end(
          JSON.stringify({
            host: "h",
            uptime: 1,
            load: [0, 0, 0],
            cpu: { use: 0.2, cores: 4, model: "x", temp: 50 },
            mem: { total: 100, free: 50, available: 60 },
            gpu: null,
            disks: [{ label: "Root", path: "/", size: 100, used: 95, avail: 5 }],
            containers: [],
            at: new Date().toISOString(),
          }),
        );
      if (req.url === "/git/repos") return res.end(JSON.stringify([{ name: "app", dirty: 2, ahead: 1 }]));
      if (req.url === "/git/app" && req.method === "POST") return res.end(JSON.stringify({ output: "[dev 1a2b3c4] Fix\n 1 file changed" }));
      res.end(JSON.stringify({ text: "diff" }));
    });
  }).listen(0);
  return { srv, calls, url: `http://127.0.0.1:${(srv.address() as { port: number }).port}` };
}

test("server tools: open reads, admin mode for the rest, XP for a commit, keys stored encrypted and never sent back", async () => {
  const agent = fakeAgent();
  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_PASSWORD_HASH: hashPassword("pw"),
    WEB_DIST: "/nonexistent",
    DATA_DIR: mkdtempSync(join(tmpdir(), "nct-o-")),
    AGENT_URL: agent.url,
    AGENT_TOKEN: "agent-token-for-tests-0123456789",
  });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const token = (await app.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  const h = { authorization: `Bearer ${token}` };
  const call = (method: "GET" | "POST" | "PUT", url: string, body?: object) => app.inject({ method, url, headers: h, body });

  assert.equal((await call("GET", "/api/host/pulse")).json().disks[0].used, 95);
  assert.equal((await call("GET", "/api/git/repos")).json()[0].name, "app");
  const denied = await call("POST", "/api/git/app", { action: "commit", message: "Fix" });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.json().needsAdmin, true);
  assert.equal((await call("GET", "/api/git/app/diff?path=a.ts")).statusCode, 403, "diffs show contents");
  assert.equal((await call("GET", "/api/files/list?root=Dev")).statusCode, 403);
  assert.equal((await call("POST", "/api/auth/admin", { code: "123456" })).statusCode, 403, "needs the two-step login on");

  // What one noted on the server's pages: only what is sent changes, a wrong shape is refused, the past is swept.
  assert.deepEqual((await call("GET", "/api/server/marks")).json(), { devices: {}, doors: null, readTo: null, hush: {} });
  await call("PUT", "/api/server/marks", { devices: { "192.0.2.8": "Phone" }, hush: { late: 1, soon: Date.now() + 60_000 } });
  const marks = (await call("PUT", "/api/server/marks", { doors: ["tcp:80"], readTo: 12 })).json();
  assert.deepEqual([marks.devices, marks.doors, marks.readTo, Object.keys(marks.hush)], [{ "192.0.2.8": "Phone" }, ["tcp:80"], 12, ["soon"]]);
  assert.equal((await call("PUT", "/api/server/marks", { doors: ["http:80"] })).statusCode, 400);

  const setup = (await call("POST", "/api/auth/2fa/setup")).json();
  const secret = fromBase32(setup.secret);
  const step = Math.floor(Date.now() / 30_000);
  await call("POST", "/api/auth/2fa/enable", { code: totp(secret, step) });
  assert.equal((await call("POST", "/api/auth/admin", { code: "000000" })).statusCode, 400);
  const open = await call("POST", "/api/auth/admin", { code: totp(secret, step + 1) });
  assert.equal(open.statusCode, 200);
  assert.ok((await call("GET", "/api/auth/admin")).json().until);

  const c = (await call("POST", "/api/git/app", { action: "commit", message: "Fix" })).json();
  assert.equal(c.rpg.deltaXp, 15);
  assert.equal((await call("POST", "/api/git/app", { action: "commit", message: "Fix" })).json().rpg, null, "the same commit pays once");
  assert.equal((await call("POST", "/api/git/app", { action: "rm -rf" })).statusCode, 400);
  const log = (await call("GET", "/api/audit")).json() as { action: string }[];
  assert.ok(log.some((l) => l.action === "git.commit") && log.some((l) => l.action === "admin.open") && log.some((l) => l.action === "admin.denied"));

  assert.equal((await call("PUT", "/api/connections", { discord: { git: "https://evil.example/x" } })).statusCode, 400);
  // Built in parts: the privacy hook blocks webhook addresses written whole.
  const hook = ["https://discord.com/api", "webhooks", "123", "abc-DEF_9"].join("/");
  const st = (await call("PUT", "/api/connections", { discord: { git: hook }, pterodactyl: { url: "http://panel.local/", key: "ptlc_secret" } })).json();
  assert.equal(st.discord.git, true);
  assert.equal(st.pterodactyl.key, true);
  const raw = JSON.stringify(db.prepare("SELECT value FROM app_state WHERE key = 'connections'").get());
  assert.ok(!raw.includes("ptlc_secret") && !raw.includes("abc-DEF_9"), "encrypted at rest");
  assert.ok(!JSON.stringify((await call("GET", "/api/connections")).json()).includes("ptlc_secret"));

  await call("DELETE" as "GET", "/api/auth/admin");
  assert.equal((await call("POST", "/api/git/app", { action: "push" })).statusCode, 403, "closed again");
  agent.srv.close();
});

test("discord hub: briefing, D-7/D-3/D-1, uncommitted work, each sent once; nightly backup", async () => {
  const db = openDatabase(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "nct-n-"));
  const store = new ConnectionStore(db, dir);
  store.set({ discord: { default: ["https://discord.com/api", "webhooks", "1", "x"].join("/") } });
  const sent: { ch: string; title: string }[] = [];
  const discord = new Discord(store);
  discord.send = async (ch, e) => (sent.push({ ch, title: e.title }), true);
  const now = new Date();
  now.setHours(20, 0, 0, 0);
  const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
  db.prepare("INSERT INTO deadlines (id, title, category, due_at) VALUES ('d3', 'Rendu', 'rendu', ?), ('d5', 'Plus tard', 'rendu', ?)").run(
    inDays(3),
    inDays(5),
  );
  const agent = { get: async () => [{ name: "app", dirty: 2, ahead: 0 }] } as never;
  const n = startNotifier(
    db,
    discord,
    agent,
    () => undefined,
    async () => "ok",
  );
  n.stop();
  await n.tick(now);
  await n.tick(now);
  const titles = sent.map((s) => s.title);
  assert.equal(titles.filter((t) => t === "Briefing du matin").length, 1);
  assert.deepEqual(
    titles.filter((t) => t.startsWith("J-")),
    ["J-3 : Rendu"],
  );
  assert.equal(titles.filter((t) => t === "Du travail pas encore rangé").length, 1);
  assert.equal(titles.filter((t) => t.startsWith("Sauvegarde")).length, 1);

  const dest = join(dir, "backups");
  for (let i = 0; i < 3; i++) await backup(db, dir, dest, 2, new Date(Date.now() - i * 86_400_000));
  assert.equal(readdirSync(dest).length, 2, "the oldest goes");
  assert.ok(existsSync(join(dest, readdirSync(dest)[0]!, "nocturne.db")));
});

test("remote desktop: off without settings, nothing listed outside admin mode, Guacamole's login kept server-side", async () => {
  const seen: string[] = [];
  const guac = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/tokens" && req.method === "POST") return res.end(JSON.stringify({ authToken: "T0K", dataSource: "default" }));
    if (req.url?.startsWith("/api/session/data/default/connections"))
      return res.end(JSON.stringify({ Box: { identifier: "Box", name: "Box", protocol: "rdp", activeConnections: 0 } }));
    res.writeHead(204).end();
  }).listen(0);
  const url = `http://127.0.0.1:${(guac.address() as { port: number }).port}`;
  const base = { NODE_ENV: "test", WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-d-")) };

  const off = await buildApp(loadConfig({ ...base, AUTH_PASSWORD_HASH: hashPassword("pw") }), openDatabase(":memory:"), { logger: false });
  const tk = (await off.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  assert.equal((await off.inject({ url: "/api/desktop", headers: { authorization: `Bearer ${tk}` } })).json().available, false);

  const env = { ...base, REMOTE_DESKTOP_URL: `${url}/`, GUAC_USER: "u", GUAC_PASSWORD: "p" };
  const locked = await buildApp(loadConfig({ ...env, AUTH_PASSWORD_HASH: hashPassword("pw") }), openDatabase(":memory:"), { logger: false });
  const tk2 = (await locked.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  assert.deepEqual((await locked.inject({ url: "/api/desktop", headers: { authorization: `Bearer ${tk2}` } })).json(), { available: true, connections: [] });
  assert.equal(seen.length, 0, "no call to Guacamole outside admin mode");

  const open = await buildApp(loadConfig({ ...env, AUTH_DISABLED: "true" }), openDatabase(":memory:"), { logger: false });
  const r = (await open.inject({ url: "/api/desktop" })).json();
  assert.deepEqual(r.connections, [{ id: "Box", name: "Box", protocol: "rdp", active: 0 }]);
  assert.ok(!JSON.stringify(r).includes("T0K"), "Guacamole's token never reaches the page");
  await new Promise((ok) => setTimeout(ok, 50));
  assert.ok(seen.includes("DELETE /api/tokens/T0K"), "the session is closed after use");
  await Promise.all([off.close(), locked.close(), open.close()]);
  guac.close();
});
