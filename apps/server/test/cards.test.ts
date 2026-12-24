import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";

async function start() {
  const db = openDatabase(":memory:");
  const app = await buildApp(loadConfig({ AUTH_DISABLED: "true", DATA_DIR: mkdtempSync(join(tmpdir(), "nocturne-cards-")) }), db);
  const call = async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url, ...(payload ? { payload } : {}) });
    return { status: r.statusCode, body: r.body ? r.json() : null };
  };
  return { db, call, end: () => app.close() };
}

test("cards: written by hand, put to sleep, corrected, thrown away", async () => {
  const { call, end } = await start();
  const c = (await call("POST", "/api/cards", { unitId: "b2-u3", front: " Pile ", back: "Dernier entré, premier sorti" })).body;
  assert.equal(c.front, "Pile");
  assert.equal(c.box, "fresh");
  let due = (await call("GET", "/api/cards/due")).body;
  assert.equal(due.totalDue, 1);
  assert.deepEqual(due.cards[0].returns, [0, 1, 1, 1], "a new card comes back tomorrow, or in this session");
  assert.equal((await call("PATCH", `/api/cards/${c.id}`, { asleep: true })).body.box, "asleep");
  assert.equal((await call("GET", "/api/cards/due")).body.totalDue, 0, "asleep: never asked");
  const back = (await call("PATCH", `/api/cards/${c.id}`, { asleep: false, back: "LIFO" })).body;
  assert.equal(back.back, "LIFO");
  assert.equal((await call("GET", "/api/cards/due")).body.totalDue, 1);
  assert.equal((await call("POST", "/api/cards", { unitId: "../x", front: "a", back: "b" })).status, 400);
  assert.equal((await call("POST", "/api/cards", { unitId: "b2-u3", front: "  ", back: "b" })).status, 400);
  assert.equal((await call("DELETE", `/api/cards/${c.id}`)).status, 204);
  assert.equal((await call("GET", "/api/cards?unit=b2-u3")).body.cards.length, 0);
  await end();
});

test("cards: the last answer is taken back, once, with its XP", async () => {
  const { db, call, end } = await start();
  const xp = () => (db.prepare("SELECT arcana_xp n FROM rpg_profile WHERE id = 1").get() as { n: number } | undefined)?.n ?? 0;
  const c = (await call("POST", "/api/cards", { unitId: "b2-u3", front: "File", back: "Premier entré, premier sorti" })).body;
  const start0 = xp();
  await call("POST", `/api/cards/${c.id}/review`, { grade: 4 });
  assert.ok(xp() > start0);
  assert.equal((await call("GET", "/api/study")).body.today.cards, 1);
  const ahead = (await call("GET", "/api/study/ahead")).body;
  assert.equal(ahead.boxes.learning, 1);
  assert.equal(ahead.days[1].due, 1, "tomorrow");
  const u = await call("POST", `/api/cards/${c.id}/undo`);
  assert.equal(u.body.card.repetitions, 0);
  assert.equal(xp(), start0);
  assert.equal((await call("GET", "/api/study")).body.today.cards, 0);
  assert.equal((await call("GET", "/api/cards/due")).body.totalDue, 1);
  assert.equal((await call("POST", `/api/cards/${c.id}/undo`)).status, 409);
  await end();
});

test("notebook of mistakes: a missed question stays until it is right twice in a row", async () => {
  const { call, end } = await start();
  const question = { type: "vf", question: "TCP est orienté connexion.", answer: "Vrai", explain: "Trois temps." };
  const send = (ok: boolean) => call("POST", "/api/quiz/misses", { results: [{ unitId: "b2-u3", question, ok }] });
  assert.equal((await send(true)).body.left, 0, "right at once: nothing to keep");
  await send(false);
  await send(false);
  const [m] = (await call("GET", "/api/quiz/misses?unit=b2-u3")).body.items;
  assert.equal(m.misses, 2);
  assert.equal(m.question.explain, "Trois temps.");
  await send(true);
  await send(false);
  await send(true);
  assert.equal((await call("GET", "/api/quiz/misses")).body.items.length, 1, "a miss in between starts again");
  assert.equal((await send(true)).body.learnt, 1);
  assert.equal((await call("GET", "/api/quiz/misses")).body.items.length, 0);
  await end();
});
