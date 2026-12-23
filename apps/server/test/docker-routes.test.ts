import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";

const TOKEN = "agent-token-for-tests-0123456789";
const SECRET = "hunter2-hunter2";

test("Docker routes: a session to see, admin mode to change, everything written down, no value of .env", async (t) => {
  const calls: string[] = [];
  const answers: Record<string, unknown> = {
    "/docker/container": { name: "web", env: [{ key: "A", value: SECRET }], command: ["run", SECRET], entrypoint: [SECRET], healthcheck: SECRET, healthLog: SECRET },
    "/docker/containers": [
      { name: "web", image: "a:1", imageId: "sha256:1", owner: "compose", stack: null, self: false, state: "running" },
      { name: "game", image: "g:1", imageId: "sha256:2", owner: "game", stack: null, self: false, state: "running" },
    ],
    "/docker/links": { web: [{ name: "db", how: "compose" }] },
    "/docker/action": { name: "web", state: "exited" },
    "/docker/update-check": { image: "a:1", imageId: "sha256:1", state: "new", newer: "2", error: null },
    "/docker/storage-remove": { removed: ["data"], failed: [] },
    "/docker/service-env": { text: `DB_PASSWORD=${SECRET}\n` },
    "/docker/service-save": { name: "blog", commit: "abcdef1", job: null },
  };
  const refuse = new Set<string>();
  const srv = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const path = req.url!.split("?")[0]!;
      calls.push(`${req.method} ${path}`);
      res.setHeader("content-type", "application/json");
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return res.writeHead(401).end("{}");
      if (refuse.has(path)) return res.writeHead(409).end('{"error":"no room"}');
      res.end(JSON.stringify(answers[path] ?? { ok: true }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const db = openDatabase(":memory:");
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw"), WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-d-")), AGENT_URL: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, AGENT_TOKEN: TOKEN });
  const app = await buildApp(config, db, { logger: false });
  const token = (await app.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  t.after(() => (srv.close(), srv.closeAllConnections(), app.close()));
  type Method = "GET" | "POST" | "PUT" | "DELETE";
  const as = (method: Method, url: string, body?: object) => app.inject({ method, url: `/api/server/docker${url}`, ...(body ? { body } : {}), headers: { authorization: `Bearer ${token}` } });

  const compose = "name: blog\nservices: {}\n";
  const closed: [Method, string, object?][] = [
    ["GET", "/containers/web/logs"],
    ["GET", "/containers/web/logs.txt"],
    ["POST", "/containers/web/limits", { cpus: 1 }],
    ["POST", "/containers/web/update"],
    ["DELETE", "/containers/web"],
    ["POST", "/bulk", { action: "stop", names: ["web"] }],
    ["POST", "/updates", {}],
    ["POST", "/storage/remove", { what: "volume", ids: ["data"], confirm: "data" }],
    ["GET", "/services/blog"],
    ["GET", "/services/blog/env"],
    ["GET", "/services/blog/history"],
    ["GET", "/services/blog/history/abcdef1"],
    ["POST", "/services/blog/check", { compose }],
    ["POST", "/services/blog", { compose }],
    ["PUT", "/services/blog", { compose }],
    ["DELETE", "/services/blog", { confirm: "blog" }],
  ];
  for (const [m, url, body] of closed) {
    assert.equal((await app.inject({ method: m, url: `/api/server/docker${url}`, ...(body ? { body } : {}) })).statusCode, 401, `${m} ${url} without a session`);
    assert.equal((await as(m, url, body)).statusCode, 403, `${m} ${url} without admin mode`);
  }
  for (const url of ["/containers/web", "/containers/web/usage", "/links", "/bulk", "/updates", "/storage", "/templates", "/free-port"]) assert.equal((await app.inject({ method: "GET", url: `/api/server/docker${url}` })).statusCode, 401, url);
  assert.deepEqual(calls.filter((c) => c.includes(" /docker/") && c !== "GET /docker/usage"), [], "nothing reached the machine");

  const seen = await as("GET", "/containers/web");
  assert.equal(seen.statusCode, 200);
  assert.ok(!seen.body.includes(SECRET), "settings stay hidden while admin mode is closed");

  db.prepare("UPDATE sessions SET elevated_until = ?").run(new Date(Date.now() + 600_000).toISOString());
  assert.ok((await as("GET", "/containers/web")).body.includes(SECRET));

  // Names and values that are not what they should be stop at the door.
  const bad: [Method, string, object?][] = [
    ["GET", "/containers/--all"],
    ["DELETE", "/containers/a%2Fb"],
    ["GET", "/services/..%2Fetc"],
    ["GET", "/services/.git"],
    ["GET", "/services/blog/history/HEAD"],
    ["POST", "/containers/web/limits", { policy: "sometimes" }],
    ["POST", "/containers/web/limits", {}],
    ["POST", "/bulk", { action: "rm", names: ["web"] }],
    ["POST", "/bulk", { action: "stop", names: ["--all"] }],
    ["POST", "/storage/remove", { what: "container", ids: ["web"] }],
    ["POST", "/storage/remove", { what: "image", ids: ["--force"] }],
  ];
  for (const [m, url, body] of bad) assert.equal((await as(m, url, body)).statusCode, 400, `${m} ${url} ${JSON.stringify(body)}`);

  // A volume goes alone, by its name.
  for (const body of [{ what: "volume", ids: ["data", "other"], confirm: "data" }, { what: "volume", ids: ["data"] }, { what: "volume", ids: ["data"], confirm: "dat" }]) assert.equal((await as("POST", "/storage/remove", body)).statusCode, 409);
  assert.ok(!calls.includes("POST /docker/storage-remove"));
  assert.equal((await as("POST", "/storage/remove", { what: "volume", ids: ["data"], confirm: "data" })).statusCode, 200);

  // .env is read and written without leaving its values anywhere.
  const env = await as("GET", "/services/blog/env");
  assert.ok(env.body.includes(SECRET));
  assert.equal(env.headers["cache-control"], "no-store");
  assert.equal((await as("PUT", "/services/blog", { compose, env: `DB_PASSWORD=${SECRET}\n` })).statusCode, 200);
  const audit = db.prepare("SELECT action, detail FROM audit_log").all() as { action: string; detail: string | null }[];
  for (const a of ["service.env.read", "service.edit", "docker.volume.remove"]) assert.ok(audit.some((x) => x.action === a), a);
  assert.equal(audit.find((x) => x.action === "service.edit")!.detail, "blog (compose.yaml, .env)");
  assert.ok(!JSON.stringify([audit, (await app.inject({ method: "GET", url: "/api/server/events", headers: { authorization: `Bearer ${token}` } })).json()]).includes(SECRET));

  // Created and launched by one request; a refused launch does not hide that the files are saved.
  answers["/docker/stack"] = { id: "1", title: "Lancer blog", state: "waiting" };
  assert.equal((await as("POST", "/services/blog", { compose })).json().job, null);
  assert.ok(!calls.includes("POST /docker/stack"));
  assert.equal((await as("POST", "/services/blog", { compose, apply: true })).json().job.title, "Lancer blog");
  refuse.add("/docker/stack");
  const kept = (await as("POST", "/services/blog", { compose, apply: true })).json();
  assert.equal(kept.commit, "abcdef1");
  assert.match(kept.launchError, /no room/);

  // A group goes through the ordinary route, one container at a time.
  assert.equal((await as("POST", "/bulk", { action: "stop", names: ["web"] })).statusCode, 200);
  const until = async (ok: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await ok()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.fail("too long");
  };
  await until(async () => !!(await as("GET", "/bulk")).json().endedAt);
  assert.equal((await as("GET", "/bulk")).json().items[0].state, "done");
  assert.ok(calls.includes("POST /docker/action"));

  // Registries are asked once an hour, and never for a game server.
  const checks = () => calls.filter((c) => c === "POST /docker/update-check").length;
  await as("POST", "/updates", {});
  await until(async () => (await as("GET", "/updates")).json().checking === null);
  await as("POST", "/updates", {});
  assert.equal(checks(), 1);
  const items = (await as("GET", "/updates")).json().items;
  assert.deepEqual(items.map((i: { container: string; newer: string }) => [i.container, i.newer]), [["web", "2"]]);
});
