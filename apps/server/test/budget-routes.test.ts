import Database from "better-sqlite3";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { migrate, MIGRATIONS } from "../src/db/migrations.js";
import { hashPassword } from "../src/lib/password.js";
import { Budget } from "../src/services/budget.js";

const dir = mkdtempSync(join(tmpdir(), "nocturne-budget-routes-"));
after(() => rmSync(dir, { recursive: true, force: true }));
async function setup() {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", DATA_DIR: dir, AUTH_DISABLED: "true" });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const call = async (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url: `/api/budget${url}`, ...(payload ? { payload } : {}) });
    return { status: r.statusCode, headers: r.headers, body: r.body, raw: r.rawPayload, json: r.headers["content-type"]?.toString().includes("json") ? r.json() : null };
  };
  const account = (await call("POST", "/accounts", { name: "Courant", kind: "current", openingCents: 50_000, openingDate: "2026-01-01" })).json.id as string;
  const op = async (b: object) => (await call("POST", "/operations", { accountId: account, date: "2026-02-03", cents: -4_000, label: "Bistrot", ...b })).json;
  return { app, call, account, op };
}

test("filters are checked, and drive the list, the ids and the export alike", async () => {
  const { call, op } = await setup();
  await op({ tags: ["voyage"] });
  await op({ label: "Marché", cents: -1_200, date: "2026-03-01" });
  for (const [q, n] of [["", 2], ["?tag=voyage", 1], ["?min=2000&way=out", 1], ["?from=2026-03-01&to=2026-03-31", 1], ["?way=in", 0]] as const) {
    assert.equal((await call("GET", `/operations${q}`)).json.total, n, q);
    assert.equal((await call("GET", `/operations/ids${q}`)).json.ids.length, n, q);
    assert.equal((await call("GET", `/export.csv${q}`)).body.trim().split("\r\n").length, n + 1, q);
  }
  for (const bad of ["?min=-1", "?min=x", "?way=up", "?month=2026-13"]) assert.equal((await call("GET", `/operations${bad}`)).status, 400, bad);
});

test("receipts: what comes back is an image or a PDF, never a page", async () => {
  const { call, op } = await setup();
  const o = await op({});
  const send = (name: string, data: Buffer) => call("POST", `/operations/${o.id}/receipts`, { name, content: data.toString("base64") });
  const pdf = Buffer.from("%PDF-1.4 essai");
  const [r] = (await send("reçu d'été\r\nx: y.pdf", pdf)).json;
  const got = await call("GET", `/receipts/${r.id}`);
  assert.deepEqual([got.headers["content-type"], got.headers["x-content-type-options"], got.headers["x"]], ["application/pdf", "nosniff", undefined]);
  assert.ok(got.raw.equals(pdf));
  assert.equal((await send("a.pdf", Buffer.from("<html><script>alert(1)</script>"))).status, 400);
  assert.equal((await send("a.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status, 400);
  assert.equal((await call("DELETE", `/receipts/${r.id}`)).status, 200);
  assert.equal((await call("GET", `/receipts/${r.id}`)).status, 404);
});

test("reports, what-if, sharing, envelopes, calendar and settings through the API", async () => {
  const { call, op } = await setup();
  const o = await op({ categoryId: "restaurants" });
  assert.equal((await call("GET", "/reports?from=2026-02&to=2026-02")).json.spent, 4_000);
  assert.equal((await call("GET", "/reports?from=2026-03&to=2026-02")).status, 400);
  assert.equal((await call("GET", "/reports?from=2016-01&to=2026-02")).status, 400);

  assert.equal((await call("POST", "/simulate", { months: 3, changes: [] })).json.base.months.length, 3);
  assert.equal((await call("GET", "/ahead")).json.length, 12);
  assert.equal((await call("POST", "/simulate", { months: 3, changes: [{ kind: "once", date: "2026-02-31", cents: 1, label: "x" }] })).status, 400);
  assert.equal((await call("POST", "/simulate", { months: 3, changes: [{ kind: "once", date: "2026-02-20" }] })).status, 400);

  const ana = (await call("POST", "/shared/people", { name: "Ana" })).json.id;
  const s = await call("POST", "/shared", { kind: "expense", date: "2026-02-03", label: "Bistrot", total: 4_000, payer: "me", between: ["me", ana], operationId: o.id });
  assert.equal(s.status, 201);
  assert.equal((await call("GET", "/reports?from=2026-02&to=2026-02")).json.spent, 2_000);
  assert.equal((await call("GET", "/shared")).json.owedToMe, 2_000);
  assert.equal((await call("DELETE", `/shared/people/${ana}`)).status, 409);
  await call("DELETE", `/shared/${s.json.id}`);
  assert.equal((await call("GET", "/reports?from=2026-02&to=2026-02")).json.spent, 4_000);

  const plan = await call("PUT", "/envelopes", { month: "2026-02", amounts: [{ categoryId: "restaurants", amount: 3_000 }, { categoryId: "leisure", amount: 5_000 }] });
  assert.deepEqual(plan.json.items.map((e: { left: number }) => e.left).sort((a: number, b: number) => a - b), [-1_000, 5_000]);
  const moved = await call("POST", "/envelopes/move", { month: "2026-02", from: "leisure", to: "restaurants", cents: 1_000 });
  assert.equal(moved.json.moves.length, 1);
  assert.equal((await call("POST", "/envelopes/move", { month: "2026-02", from: "leisure", to: "restaurants", cents: 1e6 })).status, 400);
  assert.equal((await call("DELETE", `/envelopes/moves/${moved.json.moves[0].id}`)).status, 200);

  assert.equal((await call("GET", "/calendar?month=2026-02")).status, 200);
  const set = await call("PUT", "/settings", { alertRise: false, staleDays: null, renewalDays: 14 });
  assert.deepEqual([set.json.alertRise, set.json.staleDays, set.json.renewalDays, set.json.weekend], [false, null, 14, "before"]);
  assert.equal((await call("PUT", "/settings", { renewalDays: 500 })).status, 400);
});

test("a budget already in use gets the new tables and loses nothing", () => {
  const at = MIGRATIONS.findIndex((m) => m.includes("budget_op_tags"));
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const m of MIGRATIONS.slice(0, at)) db.exec(m);
  db.pragma(`user_version = ${at}`);
  db.exec(`INSERT INTO budget_accounts (id, name, kind, opening_cents, opening_date, created_at) VALUES ('a', 'Courant', 'current', 1000, '2026-01-01', '2026-01-01');
    INSERT INTO budget_categories (id, grp, name, kind, sort) VALUES ('saving', 'Mouvements', 'Épargne et virements internes', 'transfer', 31);
    INSERT INTO app_state (key, value) VALUES ('budget.seeded', '1');
    INSERT INTO budget_goals (id, name, target_cents, created_at) VALUES ('g', 'Voyage', 5000, '2026-01-01');`);
  migrate(db);
  const b = new Budget(db, null, () => new Date("2026-02-10T12:00:00"));
  assert.deepEqual(b.categories().map((c) => [c.id, c.name, c.kind]).sort(), [["moves", "Virements internes", "transfer"], ["saving", "Épargne", "transfer"]]);
  assert.deepEqual([b.account("a").balance, b.goals()[0]!.name, b.goals()[0]!.monthly], [1_000, "Voyage", null]);
  assert.deepEqual(b.operation(b.createOperation({ accountId: "a", date: "2026-02-01", cents: -100, label: "x", tags: ["t"] }).id).tags, ["t"]);
});
