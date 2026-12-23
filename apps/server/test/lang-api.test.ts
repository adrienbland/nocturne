import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";

test("API: texts, lessons, exercises, guided session, goal, mistakes", async () => {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent" });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } });
  const headers = { authorization: `Bearer ${login.json().token}` };
  const call = async (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
    return { status: r.statusCode, body: r.json() };
  };
  assert.equal((await app.inject({ method: "GET", url: "/api/lang/x/overview" })).statusCode, 401);
  const l = (await call("POST", "/api/learn/languages", { code: "es", name: "Espagnol", level: "A2", minutes: 10, newPerDay: 5 })).body;
  const at = `/api/lang/${l.id}`;
  for (const path of ["overview", "texts", "lessons", "verbs", "packs", "dialogues", "mistakes", "progress"]) {
    assert.equal((await call("GET", `${at}/${path}`)).status, 200, path);
    assert.equal((await call("GET", `/api/lang/nope/${path}`)).status, 404, path);
  }
  const [text] = (await call("GET", `${at}/texts`)).body;
  assert.ok((await call("GET", `${at}/texts/${text.id}`)).body.paragraphs.length);
  assert.equal((await call("GET", `${at}/texts/nope`)).status, 404);
  assert.equal((await call("POST", `${at}/texts`, { text: "court" })).status, 400);
  const own = await call("POST", `${at}/texts`, { title: "Mío", text: "Hoy hace mucho calor en la ciudad." });
  assert.equal(own.status, 201);
  assert.equal((await call("DELETE", `${at}/texts/${own.body.id}`)).status, 200);
  assert.equal((await call("DELETE", `${at}/texts/${text.id}`)).status, 404, "a built-in text stays");

  assert.equal((await call("POST", `${at}/runs`, { kind: "talk" })).status, 400);
  assert.equal((await call("POST", `${at}/runs`, { kind: "grammar", ref: "nope" })).status, 404);
  let r = (await call("POST", `${at}/runs`, { kind: "verbs", count: 2, tenses: ["presente"] })).body;
  assert.equal((await call("POST", `/api/lang/runs/${r.id}/right`, {})).status, 409);
  let last;
  while (!r.finished) {
    last = (await call("POST", `/api/lang/runs/${r.id}/answer`, { position: r.position, answer: "zzz" })).body;
    r = last.run;
  }
  assert.equal(last.rpg.deltaXp, 30);
  assert.equal((await call("GET", `/api/lang/runs/${r.id}`)).body.missed.length, 2);
  assert.deepEqual((db.prepare("SELECT type, title FROM hub_events").all() as { type: string }[]).map((e) => ({ ...e })), [{ type: "learn.practice_done", title: "Conjugaison travaillée : Espagnol, 0 sur 2." }]);
  const m = (await call("GET", `${at}/mistakes`)).body.mistakes;
  assert.equal(m.length, 2);
  assert.equal((await call("DELETE", `/api/lang/mistakes/${m[0].id}`)).status, 200);
  assert.equal((await call("DELETE", `/api/lang/mistakes/${m[0].id}`)).status, 404);

  assert.equal((await call("PUT", `${at}/goal`, { days: 8, minutes: 60 })).status, 400);
  assert.equal((await call("PUT", `${at}/goal`, { days: 4, minutes: 60 })).status, 200);
  assert.equal((await call("POST", `${at}/day`, { minutes: 7 })).status, 400);
  const d = (await call("POST", `${at}/day`, { minutes: 10 })).body;
  assert.ok((await call("POST", `/api/lang/days/${d.id}/blocks/0`, {})).body.session.step);
  assert.equal((await call("POST", `/api/lang/days/${d.id}/blocks/1`, { skip: true })).body.day.blocks[1].state, "skipped");
  assert.equal((await call("GET", `/api/lang/days/${d.id}/summary`)).status, 200);
  assert.equal((await call("GET", `${at}/overview`)).body.day.id, d.id);
  assert.equal((await call("POST", `${at}/translate`, { sentence: "Hola." })).status, 503);
  assert.equal((await call("POST", `${at}/talk-done`, { title: "x", turns: 1, clean: 1, seconds: 5 })).status, 409);
  assert.equal((await call("DELETE", `/api/learn/languages/${l.id}`)).status, 200);
  for (const t of ["lang_runs", "lang_days", "lang_mistakes", "lang_goals"]) assert.equal((db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n, 0, t);
  await app.close();
});
