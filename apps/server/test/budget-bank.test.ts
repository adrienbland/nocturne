import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { localDate, localDateMinus } from "../src/lib/time.js";
import { toRow } from "../src/services/budget-bank.js";

/** A stand-in for Enable Banking, following its documented paths and field names. */
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const APP = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const fake = { requests: [] as string[], auth: null as Record<string, any> | null, mode: "ok" as "ok" | "expired" | "limit" | "loop", app: { name: "test", active: true, environment: "PRODUCTION", redirect_urls: [] as string[] }, id: APP, key: publicKey.export({ type: "spki", format: "pem" }) as string, extra: [] as object[], sessions: 0 };
const tx = (ref: string | null, amount: string, side: "CRDT" | "DBIT", date: string, text: string, status = "BOOK") => ({
  entry_reference: ref,
  transaction_amount: { amount, currency: "EUR" },
  credit_debit_indicator: side,
  status,
  booking_date: status === "BOOK" ? date : null,
  value_date: date,
  remittance_information: [text],
  creditor: side === "DBIT" ? { name: "MARCHAND" } : null,
  debtor: null,
});
const body = async (req: IncomingMessage) => {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : null;
};
/** As long as the real ones, and with the signs an address must escape. */
const HASH = `${"a1B2".repeat(22)}.${"c3D4".repeat(10)}/+=`;
const server = createServer(async (req, res) => {
  const send = (code: number, o: object) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
  const [h, p, s] = (req.headers.authorization ?? "").replace("Bearer ", "").split(".");
  const head = JSON.parse(Buffer.from(h!, "base64url").toString());
  const claims = JSON.parse(Buffer.from(p!, "base64url").toString());
  const good = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey(fake.key), Buffer.from(s!, "base64url"));
  if (!good || head.kid !== fake.id || head.alg !== "RS256" || claims.iss !== "enablebanking.com" || claims.aud !== "api.enablebanking.com" || claims.exp - claims.iat > 86_400) return send(401, { code: 401, message: "Unauthorized", error: "UNAUTHORIZED" });
  const url = new URL(req.url!, "http://x");
  fake.requests.push(`${req.method} ${url.pathname}${url.search}`);
  if (url.pathname === "/application") return send(200, fake.app);
  if (url.pathname === "/aspsps") return send(200, { aspsps: [{ name: "Banque Exemple", country: "FR", psu_types: ["personal"], maximum_consent_validity: 90 * 86_400, beta: false }, { name: "Pro", country: "FR", psu_types: ["business"] }] });
  if (url.pathname === "/auth") return ((fake.auth = await body(req)), send(200, { url: "https://bank.example.com/ok", authorization_id: "x" }));
  if (url.pathname === "/sessions") {
    const b = await body(req);
    if (b.code !== "good") return send(422, { error: "WRONG_AUTHORIZATION_CODE", message: "no" });
    const n = ++fake.sessions;
    return send(200, { session_id: `session-${n}`, aspsp: { name: "Banque Exemple", country: "FR" }, access: { valid_until: fake.auth!.access.valid_until }, accounts: [{ uid: `uid-${n}`, identification_hash: HASH, product: "Compte de test", cash_account_type: "CACC", currency: "EUR", account_id: { iban: "FR0000000000000000000009876" } }] });
  }
  if (req.method === "DELETE") return send(200, { message: "OK" });
  if (fake.mode === "expired") return send(401, { code: 401, error: "EXPIRED_SESSION", message: "Session is expired" });
  if (fake.mode === "limit") return send(429, { code: 429, error: "ASPSP_RATE_LIMIT_EXCEEDED", message: "Too many" });
  if (url.pathname.endsWith("/balances")) return send(200, { balances: [{ balance_type: "XPCD", balance_amount: { amount: "1.00", currency: "EUR" } }, { balance_type: "CLBD", balance_amount: { amount: "1000.5", currency: "EUR" }, reference_date: localDate() }] });
  if (fake.mode === "loop") return send(200, { transactions: [], continuation_key: "same" });
  // The first page is empty and still has a next one, as the docs warn.
  const key = url.searchParams.get("continuation_key");
  if (!key) return send(200, { transactions: [], continuation_key: "p2" });
  if (key === "p2") return send(200, { transactions: [tx("r2", "4.5", "DBIT", localDateMinus(1), "CARTE CAFE"), tx(null, "4.50", "DBIT", localDateMinus(1), "CARTE CAFE")], continuation_key: "p3 +/" });
  return send(200, { transactions: [tx("r1", "1500.00", "CRDT", localDateMinus(3), "VIR SALAIRE"), tx("p1", "9.99", "DBIT", localDateMinus(0), "EN ATTENTE", "PDNG"), ...fake.extra], continuation_key: null });
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
process.env.ENABLE_BANKING_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const dir = mkdtempSync(join(tmpdir(), "nocturne-budget-"));
after(() => (server.close(), rmSync(dir, { recursive: true, force: true })));

async function setup(authDisabled = true) {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", DATA_DIR: dir, AUTH_DISABLED: String(authDisabled) });
  const db = openDatabase(":memory:");
  const app = await buildApp({ ...config, authDisabled }, db, { logger: false });
  let headers = {};
  if (!authDisabled) headers = { authorization: `Bearer ${(await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } })).json().token}` };
  const call = async (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url: `/api/budget${url}`, headers, ...(payload ? { payload } : {}) });
    return { status: r.statusCode, text: r.body, json: r.headers["content-type"]?.toString().includes("json") && r.body ? r.json() : null };
  };
  return { db, app, call };
}
const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();

test("bank: credentials, consent, first sync, renewal, limits", async () => {
  const { db, call } = await setup();
  assert.equal((await call("GET", "/bank/institutions")).status, 409);
  assert.equal((await call("PUT", "/bank/credentials", { appId: APP, key: "x".repeat(200) })).status, 400);
  const wrong = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  assert.equal((await call("PUT", "/bank/credentials", { appId: APP, key: wrong })).status, 400);
  const saved = await call("PUT", "/bank/credentials", { appId: APP, key: pem });
  assert.equal(saved.status, 200);
  // Encrypted at rest, and never sent back.
  assert.doesNotMatch(saved.text, /PRIVATE/);
  const stored = (db.prepare("SELECT value FROM app_state WHERE key = 'budget.bank'").get() as { value: string }).value;
  assert.doesNotMatch(stored + Buffer.from(stored.split(".")[2]!, "base64").toString("latin1"), /PRIVATE|aaaaaaaa/);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'budget.bank.credentials'").get() as { n: number }).n, 1);

  assert.deepEqual((await call("GET", "/bank/institutions")).json.map((b: { name: string }) => b.name), ["Banque Exemple"]);
  const redirectUrl = "https://hub.example.com/budget/callback";
  assert.equal((await call("POST", "/bank/connect", { bank: "Banque Exemple", country: "FR", redirectUrl: "https://hub.example.com/other" })).status, 400);
  assert.equal((await call("POST", "/bank/connect", { bank: "Banque Exemple", country: "FR", redirectUrl })).json.url, "https://bank.example.com/ok");
  assert.equal(fake.auth!.redirect_url, redirectUrl);
  assert.ok(Date.parse(fake.auth!.access.valid_until) <= Date.now() + 90 * 86_400_000);
  assert.equal((await call("POST", "/bank/callback", { code: "good", state: "forged" })).status, 409);
  const back = await call("POST", "/bank/callback", { code: "good", state: fake.auth!.state });
  assert.equal(back.status, 200);
  assert.equal((await call("POST", "/bank/callback", { code: "good", state: fake.auth!.state })).status, 409); // once
  assert.equal(back.json.state.sessions[0].accounts[0].ibanEnd, "9876");

  await call("PUT", `/bank/accounts/${encodeURIComponent(HASH)}`, { accountId: "new" });
  const r = await call("POST", "/bank/sync");
  assert.deepEqual([r.json.added, r.json.errors], [3, []]); // two coffees, the salary, not the pending one
  assert.ok(fake.requests.some((x) => x.includes("strategy=longest") && x.includes("continuation_key=p3%20%2B%2F")));
  const [account] = (await call("GET", "/accounts")).json;
  assert.deepEqual([account.balance, account.kind, account.bankBalance.computed], [100_050, "current", 100_050]);
  assert.equal((await call("POST", "/bank/sync")).json.added, 0);
  assert.equal((await call("GET", "/imports")).json.length, 1);
  assert.ok(fake.requests.at(-2)!.includes(`date_from=${localDateMinus(10)}`));

  // The same payment from a file is recognised too.
  const csv = Buffer.from(`Date;Libelle;Montant\n${localDateMinus(3).split("-").reverse().join("/")};VIR SALAIRE;1500,00\n`).toString("base64");
  assert.equal((await call("POST", "/import", { accountId: account.id, filename: "a.csv", content: csv })).json.import.added, 0);

  // Asked by hand from the house, without the headers that say so: it counts as one of the four of the day.
  const again4 = () => db.prepare("UPDATE budget_bank_sessions SET retry_after = NULL, last_error = NULL, reads = 0").run();
  assert.equal((await call("GET", "/bank")).json.sessions[0].readsLeft, 2);
  fake.mode = "limit";
  assert.match((await call("POST", "/bank/sync")).json.errors[0], /limite/);
  const before = fake.requests.length;
  assert.match((await call("POST", "/bank/sync")).json.errors[0], /attendre/); // the bank said "too many": left alone
  assert.equal(fake.requests.length, before);
  again4();
  db.prepare("UPDATE budget_bank_sessions SET reads = 4").run();
  assert.match((await call("POST", "/bank/sync")).json.errors[0], /quatre lectures/);
  again4();
  fake.mode = "loop";
  assert.equal((await call("POST", "/bank/sync")).json.errors.length, 1);
  fake.mode = "expired";
  assert.equal((await call("POST", "/bank/sync")).json.state.sessions[0].status, "expired");
  assert.ok((await call("GET", "/summary")).json.attention.some((a: { kind: string }) => a.kind === "bank_error"));
  fake.mode = "ok";
  // A new consent finds the same account again, with its new address.
  fake.extra = [tx("r9", "20", "DBIT", localDate(), "LIBRAIRIE")];
  await call("POST", "/bank/connect", { bank: "Banque Exemple", country: "FR", redirectUrl });
  const again = await call("POST", "/bank/callback", { code: "good", state: fake.auth!.state });
  assert.equal(again.json.added, 1);
  assert.deepEqual(again.json.state.sessions.map((s: { id: string }) => s.id), ["session-2"]);

  again4();
  // Ten days before the end: one event, one line in what needs attention.
  db.prepare("UPDATE budget_bank_sessions SET valid_until = ?").run(new Date(Date.now() + 9 * 86_400_000).toISOString());
  await call("POST", "/bank/sync");
  await call("POST", "/bank/sync");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM hub_events WHERE type = 'budget.bank_expiring' AND title LIKE '%dans 9 jours%'").get() as { n: number }).n, 1);
  assert.deepEqual((await call("DELETE", "/bank/sessions/session-2")).json.sessions, []);
  assert.equal((await call("GET", "/operations")).json.total, 4);
});

test("bank: the assistant, from the key made here to a usable application, one plain answer per step", async () => {
  const { db, call } = await setup();
  const redirectUrl = "https://hub.example.com/budget/callback";
  const id = "11111111-2222-3333-4444-555555555555";
  const check = (appId?: string) => call("POST", "/bank/setup/check", { ...(appId ? { appId } : {}), redirectUrl });
  assert.equal((await check(id)).status, 409); // no key yet
  const made = await call("POST", "/bank/setup/key", {});
  const cert = made.json.setup.certificate as string;
  assert.match(cert, /BEGIN CERTIFICATE/);
  assert.doesNotMatch(made.text, /PRIVATE/);
  assert.doesNotMatch((db.prepare("SELECT value FROM app_state WHERE key LIKE 'budget.bank%'").get() as { value: string }).value, /PRIVATE/);
  assert.equal((await call("POST", "/bank/setup/key", {})).json.setup.certificate, cert); // where one stopped
  assert.match((await check(id)).json.error, /ne reconnaît pas/);
  const old = [fake.id, fake.key, fake.app] as const;
  fake.id = id;
  fake.key = createPublicKey(cert).export({ type: "spki", format: "pem" }) as string;
  try {
    fake.app = { name: "Nocturne", active: false, environment: "PRODUCTION", redirect_urls: ["https://other.example.com/"] };
    const one = (await check(id)).json;
    assert.deepEqual([one.configured, one.setup.appId, one.setup.app.redirectOk, one.setup.app.active], [false, id, false, false]);
    fake.app = { ...fake.app, redirect_urls: [redirectUrl] };
    assert.deepEqual([(await check()).json.configured, (await call("GET", "/bank")).json.setup.app.redirectOk], [false, true]);
    fake.app = { ...fake.app, active: true };
    assert.equal((await check()).json.configured, true);
    assert.equal((await call("GET", "/bank/institutions")).json.length, 1);
  } finally {
    [fake.id, fake.key, fake.app] = old;
  }
});

test("bank: changing the key needs the admin mode; everything needs the session", async () => {
  const { app, call } = await setup(false);
  assert.equal((await app.inject({ method: "GET", url: "/api/budget/summary" })).statusCode, 401);
  assert.equal((await call("GET", "/summary")).status, 200);
  assert.equal((await call("PUT", "/bank/credentials", { appId: APP, key: pem })).status, 403);
  assert.equal((await call("DELETE", "/bank/credentials")).status, 403);
  assert.equal((await call("POST", "/bank/setup/key", {})).status, 403);
});

test("bank rows: sign from the indicator, other currencies and pending payments left out", () => {
  assert.deepEqual(toRow(tx("a", "0.1", "DBIT", "2026-12-01", "X") as never), { date: "2026-12-01", cents: -10, raw: "MARCHAND X", bankId: "a" });
  assert.equal(toRow({ ...tx("a", "5", "DBIT", "2026-12-01", "X"), transaction_amount: { amount: "5", currency: "USD" } } as never), null);
  assert.equal(toRow(tx("a", "5", "DBIT", "2026-12-01", "X", "PDNG") as never), null);
});

test("routes: preview keeps nothing, the mapping is corrected then remembered, bad input is refused", async () => {
  const { call } = await setup();
  assert.equal((await call("GET", "/summary")).json, null);
  const acc = (await call("POST", "/accounts", { name: "Principal", kind: "current" })).json;
  const content = Buffer.from("Date;Libellé;Montant;Mémo\n01/12/2026;AAA;-10,00;LIBRAIRIE\n02/12/2026;BBB;5,00;REMISE\n").toString("base64");
  const file = { accountId: acc.id, filename: "x.csv", content };
  const p = (await call("POST", "/import/preview", file)).json;
  assert.deepEqual([p.counts, p.first, p.columns], [{ new: 2, known: 0, manual: 0 }, true, ["Date", "Libellé", "Montant", "Mémo"]]);
  assert.equal((await call("GET", "/operations")).json.total, 0);
  const done = await call("POST", "/import", { ...file, mapping: { ...p.mapping, labels: [3] }, balance: { cents: 10_000, date: "2026-12-02" } });
  assert.equal(done.status, 201);
  assert.deepEqual((await call("POST", "/import/preview", file)).json.mapping.labels, [3]);
  assert.equal((await call("GET", "/accounts")).json[0].balance, 10_000);
  assert.deepEqual((await call("GET", "/operations?q=librairie")).json.items.map((o: { cents: number }) => o.cents), [-1000]);
  assert.equal((await call("GET", "/operations?month=2026-13")).status, 400);
  assert.equal((await call("POST", "/operations", { accountId: acc.id, date: "2026-02-30", cents: -5, label: "x" })).status, 400);
  assert.equal((await call("POST", "/operations", { accountId: acc.id, date: "2026-02-20", cents: 1.5, label: "x" })).status, 400);
  assert.equal((await call("POST", "/operations", { accountId: "nope", date: "2026-02-20", cents: 1, label: "x" })).status, 404);
  assert.equal((await call("DELETE", `/accounts/${acc.id}`)).status, 409);
  assert.equal((await call("DELETE", `/imports/${done.json.import.id}`)).json.removed, 2);
  assert.match((await call("GET", "/export.csv")).text, /^\ufeffDate;/);
});
