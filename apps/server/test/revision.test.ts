import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { createExam } from "../src/routes/exams.js";
import { sm2 } from "../src/routes/revision.js";
import type { Chat } from "../src/services/ai.js";
import { parseJson } from "../src/services/ai.js";
import { buildIndex } from "../src/services/library.js";
import { getRevision, reviseUnit, unitSources } from "../src/services/revision.js";

const LONG = "Le pare-feu filtre les paquets selon des règles. ".repeat(20);

function course() {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-rev-"));
  const dir = join(courses, "Bloc 2", "Prosit 3");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "Parcours - Prosit 3 - Filtrage.html"), `<h1>Objectifs</h1><p>${LONG}</p>`);
  writeFileSync(join(dir, "notes.md"), `# Mes notes\n${LONG}`);
  return courses;
}

const fakeChat = (): Chat & { calls: number } => {
  const f = (async (messages) => {
    f.calls++;
    const last = messages.at(-1)!.content;
    if (last.includes("fiche de révision")) return { text: "## Objectifs\n- Filtrer\n## À vérifier\nRien à signaler.", model: "fake" };
    return {
      text: JSON.stringify({
        quiz: [
          { type: "qcm", question: "Un pare-feu ?", choices: ["filtre", "chiffre"], answer: "filtre", explain: "Il filtre." },
          { type: "qcm", question: "Sans choix", answer: "x", explain: "" },
        ],
        exercises: [{ title: "Règles", statement: "Écris une règle.", solution: "iptables -A …" }],
        cards: [{ front: "Pare-feu", back: "Filtre les paquets" }],
      }),
      model: "fake",
    };
  }) as Chat & { calls: number };
  f.calls = 0;
  return f;
};

test("sm2: right answers space the card out, a miss starts it over", () => {
  let c = { ease: 2.5, intervalDays: 0, repetitions: 0 };
  c = sm2(c, 4);
  assert.equal(c.intervalDays, 1);
  c = sm2(c, 4);
  assert.equal(c.intervalDays, 6);
  c = sm2(c, 5);
  assert.equal(c.intervalDays, 15); // 6 × 2.5, the ease rises after
  const miss = sm2(c, 1);
  assert.equal(miss.repetitions, 0);
  assert.ok(miss.ease < c.ease && miss.ease >= 1.3);
});

test("parseJson: tolerates fences and words around", () => {
  assert.deepEqual(parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('Voici : {"a":2} !'), { a: 2 });
});

test("revision: made from the unit's own files, kept until they change, sheet written next to them", async () => {
  const courses = course();
  const db = openDatabase(":memory:");
  const index = () => buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const unit = [...index().units.values()].find((u) => u.number === 3)!;
  const sources = await unitSources(index(), unit.id, { courses, vault: "" });
  assert.deepEqual(
    sources.map((s) => s.label.replace(/ \(.*/, "")),
    ["Parcours - Prosit 3 - Filtrage.html", "notes.md"],
  );
  const chat = fakeChat();
  assert.equal(await reviseUnit(db, chat, index(), unit.id, { courses, vault: "" }), "made");
  const r = getRevision(db, unit.id)!;
  assert.match(r.fiche, /^## Objectifs/);
  assert.equal(r.quiz.length, 1); // the QCM without choices is dropped
  assert.equal(r.exercises.length, 1);
  assert.equal(r.cards, 1);
  const sheet = readdirSync(join(courses, "Bloc 2", "Prosit 3")).find((f) => f.startsWith("Révision - "))!;
  assert.match(readFileSync(join(courses, "Bloc 2", "Prosit 3", sheet), "utf8"), /^---\ntype: fiche-revision/);
  // The sheet it wrote is not one of its own sources: nothing changed.
  assert.equal(await reviseUnit(db, chat, index(), unit.id, { courses, vault: "" }), "unchanged");
  assert.equal(chat.calls, 2);
  writeFileSync(join(courses, "Bloc 2", "Prosit 3", "notes.md"), `# Mes notes\n${LONG}\nNAT et DMZ.`);
  assert.equal(await reviseUnit(db, chat, index(), unit.id, { courses, vault: "" }), "made");
  assert.equal(getRevision(db, unit.id)!.cards, 1); // the same card is not added twice
});

test("revision API: a quiz at 80 % strikes the boss step, cards are reviewed", async () => {
  const courses = course();
  const config = loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", COURSES_PATH: courses });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  const idx = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const unit = [...idx.units.values()].find((u) => u.number === 3)!;
  await reviseUnit(db, fakeChat(), idx, unit.id, { courses, vault: "" });
  createExam(db, {
    title: "CCTL",
    kind: "cctl",
    startsAt: new Date(Date.now() + 9 * 86_400_000).toISOString(),
    group: 2,
    unitIds: [unit.id],
    bossSteps: [`Réviser ${unit.label}`, "Faire une annale"],
  });

  const low = await app.inject({ method: "POST", url: `/api/revision/${unit.id}/quiz`, payload: { score: 5, total: 10 } });
  assert.equal(low.json().struck, 0);
  const high = (await app.inject({ method: "POST", url: `/api/revision/${unit.id}/quiz`, payload: { score: 9, total: 10 } })).json();
  assert.equal(high.struck, 1);
  assert.equal(high.mastery.bestScore, 0.9);
  const boss = (await app.inject({ url: "/api/bosses" })).json()[0];
  assert.equal(boss.subtasks.find((s: { title: string }) => s.title === `Réviser ${unit.label}`).done, true);

  const due = (await app.inject({ url: "/api/cards/due" })).json();
  assert.equal(due.totalDue, 1);
  const rev = (await app.inject({ method: "POST", url: `/api/cards/${due.cards[0].id}/review`, payload: { grade: 4 } })).json();
  assert.equal(rev.card.repetitions, 1);
  assert.equal((await app.inject({ url: "/api/cards/due" })).json().totalDue, 0);
});

test("aiClient: a rate limit is waited out; a big prompt does not fall back to the local model", async () => {
  const { aiClient } = await import("../src/services/ai.js");
  const calls: string[] = [];
  let limited = 1;
  const f = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("gateway") && limited-- > 0)
      return new Response(JSON.stringify({ error: { message: "cooling down", reset_seconds: 40 } }), { status: 429 });
    if (String(url).includes("gateway") && limited < -1) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
  }) as unknown as typeof fetch;
  const waits: number[] = [];
  const chat = aiClient({ gatewayUrl: "http://gateway/v1", gatewayKey: "k", model: "m", ollamaUrl: "http://local", ollamaModel: "q" }, f, {
    wait: async (ms) => void waits.push(ms),
  })!;
  assert.deepEqual(await chat([{ role: "user", content: "hi" }]), { text: "ok", model: "m" });
  assert.deepEqual(waits, [45_000]); // the time the gateway gave, and a margin
  // Gateway down: a short prompt goes local, a long one fails.
  limited = -5;
  assert.equal((await chat([{ role: "user", content: "hi" }])).model, "q");
  await assert.rejects(chat([{ role: "user", content: "x".repeat(20_000) }]));
});
