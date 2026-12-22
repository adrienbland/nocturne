import assert from "node:assert/strict";
import { test } from "node:test";
import type { LearnSummary } from "@nocturne/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";

async function setup() {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent" });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } });
  const headers = { authorization: `Bearer ${login.json().token}` };
  const call = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  return { app, db, call };
}
const run = { mode: "text", lang: "fr", goal: "15s", typed: 60, correct: 58, chars: 55, durationMs: 15_000, curve: [40, 42], keys: [{ key: "e", hits: 5, misses: 1, ms: 900, timed: 4 }], pairs: [] };

test("API typing: validation, result, summary, record event", async () => {
  const { app, db, call } = await setup();
  assert.equal((await app.inject({ method: "GET", url: "/api/learn/typing" })).statusCode, 401);
  for (const bad of [{ mode: "race" }, { typed: 3 }, { durationMs: 10 }, { goal: "../x" }, { curve: "x" }, { keys: [{ key: "" }] }, { correct: 61 }, { mode: "course" }])
    assert.equal((await call("POST", "/api/learn/typing/runs", { ...run, ...bad })).statusCode, 400, JSON.stringify(bad));
  const a = await call("POST", "/api/learn/typing/runs", run);
  assert.equal(a.statusCode, 201);
  assert.equal(a.json().run.wpm, 44);
  assert.equal(a.json().rpg.deltaXp, 20);
  await call("POST", "/api/learn/typing/runs", { ...run, chars: 58 });
  const ev = db.prepare("SELECT type, title FROM hub_events").all() as { type: string; title: string }[];
  assert.deepEqual(ev.map((e) => e.type), ["learn.typing_record"]);
  assert.match(ev[0]!.title, /46 mots par minute/);
  assert.equal((await call("PATCH", `/api/learn/typing/runs/${a.json().run.id}`, { fingers: 2 })).json().fingers, 2);
  assert.equal((await call("PATCH", `/api/learn/typing/runs/${a.json().run.id}`, { fingers: 5 })).statusCode, 400);
  assert.equal((await call("PATCH", "/api/learn/typing/runs/nope", { fingers: 1 })).statusCode, 404);
  const s = (await call("GET", "/api/learn/summary")).json() as LearnSummary;
  assert.deepEqual(s, { languages: [], typing: { bestWpm: 46.4, avgWpm7d: 45.2, runsToday: 2 } });
});

test("API languages: set up, words, import, session, no chat model", async () => {
  const { db, call } = await setup();
  const base = { code: "en", name: "Anglais", level: "B1", minutes: 5, newPerDay: 2 };
  for (const bad of [{ level: "B3" }, { minutes: 90 }, { code: "EN!" }, { name: " " }, { newPerDay: -1 }])
    assert.equal((await call("POST", "/api/learn/languages", { ...base, ...bad })).statusCode, 400, JSON.stringify(bad));
  const l = (await call("POST", "/api/learn/languages", base)).json();
  assert.ok(l.words >= 250);
  assert.equal((await call("POST", "/api/learn/languages", base)).statusCode, 409);
  assert.equal((await call("PATCH", `/api/learn/languages/${l.id}`, { minutes: 10 })).json().minutes, 10);
  assert.equal((await call("PATCH", `/api/learn/languages/${l.id}`, {})).statusCode, 400);

  const p = (await call("POST", `/api/learn/languages/${l.id}/import`, { text: "to achieve\tatteindre\nto frobnicate\tbidouiller\nseul\t" })).json();
  assert.deepEqual([p.words.length, p.duplicates, p.skipped], [2, 1, 1]);
  assert.deepEqual((await call("POST", `/api/learn/languages/${l.id}/words`, { words: p.words, source: "import" })).json(), { added: 1, duplicates: 1 });
  assert.equal((await call("POST", `/api/learn/languages/${l.id}/words`, { words: [{ term: "x" }] })).statusCode, 400);
  assert.equal((await call("GET", `/api/learn/languages/${l.id}/words?q=frob`)).json().total, 1);
  assert.equal((await call("GET", "/api/learn/languages/nope/words")).statusCode, 404);

  let s = (await call("POST", `/api/learn/languages/${l.id}/session`, {})).json();
  assert.equal(s.step.word.term, "to frobnicate", "one's own words come first");
  assert.equal((await call("POST", `/api/learn/sessions/${s.id}/answer`, { position: 0, grade: 9 })).statusCode, 400);
  assert.equal((await call("POST", `/api/learn/sessions/${s.id}/answer`, { position: 3, grade: 3 })).statusCode, 409);
  assert.equal((await call("POST", `/api/learn/sessions/${s.id}/check`, { position: 0, answer: "frobnicate" })).json().verdict, "exact");
  let last;
  while (s.step) {
    last = (await call("POST", `/api/learn/sessions/${s.id}/answer`, { position: s.position, grade: 3 })).json();
    s = last.session;
  }
  assert.equal(last.rpg.deltaXp, 30);
  assert.deepEqual((db.prepare("SELECT type FROM hub_events").all() as { type: string }[]).map((e) => e.type), ["learn.session_done"]);
  const sum = (await call("GET", "/api/learn/summary")).json() as LearnSummary;
  assert.deepEqual(sum.languages, [{ id: l.id, name: "Anglais", due: 0, doneToday: true }]);
  assert.equal((await call("GET", `/api/learn/languages/${l.id}/progress`)).json().practised, 1);

  assert.equal((await call("GET", "/api/learn/languages")).json().chat, false);
  const no = await call("POST", `/api/learn/languages/${l.id}/talk`, { situation: "un café", messages: [] });
  assert.equal(no.statusCode, 503);
  assert.match(no.json().error, /modèle/);
  assert.equal((await call("POST", `/api/learn/languages/${l.id}/extract`, { text: "A text that is long enough to be read." })).statusCode, 503);
  assert.equal((await call("DELETE", `/api/learn/languages/${l.id}`)).statusCode, 200);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM learn_words").get() as { n: number }).n, 0);
});
