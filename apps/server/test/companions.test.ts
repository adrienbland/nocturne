import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import type { Chat } from "../src/services/ai.js";
import { completeUnit, missingCompanions, presented, workshopOf } from "../src/services/companions.js";
import { buildIndex } from "../src/services/library.js";
import { makeQuiz, reviseUnit, unitSources } from "../src/services/revision.js";

const LONG = "Une GPO applique des paramètres aux objets d'une OU. ".repeat(20);

test("workshopOf: the workshop's part of the parcours page", () => {
  const w = workshopOf(`<h1>Prosit AD</h1><p>sujet</p><h1>Workshop Active Directory V1</h1><p>Crée une OU.</p><h1>Corbeille</h1>`);
  assert.equal(w?.title, "Workshop Active Directory");
  assert.equal(w?.text, "Crée une OU.");
  assert.equal(workshopOf("<h1>Prosit</h1>"), null);
});

test("missingCompanions: the student's own files count, generated ones too", () => {
  const f = (name: string, kind = "other", ext = name.split(".").pop()!) => ({ name, kind, ext });
  assert.deepEqual(missingCompanions([f("Parcours - Prosit 2.html")], true), ["aller", "retour", "workshop"]);
  assert.deepEqual(missingCompanions([f("Rapport.docx"), f("Retour.pptx", "return"), f("workshop 1.ipynb")], true), []);
  assert.deepEqual(missingCompanions([f("Prosit_5.ipynb")], false), ["retour"]);
  assert.deepEqual(missingCompanions([f("Prosit 2 - Aller (IA).md", "subject"), f("Prosit 2 - Retour (IA).md", "return")], false), []);
});

test("completeUnit: only once presented, writes what is missing, the revision reads it after", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-comp-"));
  const dir = join(courses, "Bloc 2", "Prosit 2");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "Parcours - Prosit 2 - AD.html"), `<h1>Prosit AD</h1><p>${LONG}</p><h1>Workshop AD</h1><p>Crée une OU Ventes.</p>`);
  const db = openDatabase(":memory:");
  const index = () => buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const unit = [...index().units.values()].find((u) => u.number === 2)!;
  db.prepare("INSERT INTO unit_dates (unit_id, starts_on, ends_on) VALUES (?, ?, ?)").run(unit.id, "2026-11-18", "2026-11-21");
  const asked: string[] = [];
  const chat: Chat = async (m) => {
    asked.push(m.at(-1)!.content);
    return { text: `## Contenu\n${LONG}`, model: "fake" };
  };
  const roots = { courses, vault: "" };
  assert.equal(presented(db, unit.id, new Date("2026-11-21T12:00:00")), false);
  assert.deepEqual(await completeUnit(db, chat, index(), unit.id, roots, { today: new Date("2026-11-21T12:00:00") }), []);
  const w = await completeUnit(db, chat, index(), unit.id, roots, { today: new Date("2026-11-22T08:00:00") });
  assert.deepEqual(w, ["Prosit 2 - Aller (IA).md", "Prosit 2 - Retour (IA).md", "Workshop AD - Corrigé (IA).md"]);
  assert.match(asked[1]!, /Aller \(rédigé juste avant\)/); // the retour sees the aller
  assert.match(asked[2]!, /Crée une OU Ventes/);
  assert.match(readFileSync(join(dir, "Prosit 2 - Retour (IA).md"), "utf8"), /^---\nmarp: true/);
  // Nothing left to write; the sources now carry them, labelled as written by the model.
  assert.deepEqual(await completeUnit(db, chat, index(), unit.id, roots, { today: new Date("2026-11-23") }), []);
  const labels = (await unitSources(index(), unit.id, roots)).map((s) => s.label);
  assert.ok(labels.some((l) => /Retour \(IA\)\.md \(rédigé par l'IA/.test(l)));
  assert.ok(readdirSync(dir).length >= 4);
});

test("reviseUnit: tops cards up to 25 and passes the student's instructions", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-cards-"));
  const dir = join(courses, "Bloc 2", "Prosit 4");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "Parcours - Prosit 4 - PRA.html"), `<p>${LONG}</p>`);
  const db = openDatabase(":memory:");
  const index = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const unit = [...index.units.values()].find((u) => u.number === 4)!;
  const prompts: string[] = [];
  const chat: Chat = async (m) => {
    const last = m.at(-1)!.content;
    prompts.push(last);
    if (last.includes("fiche de révision")) return { text: "## Objectifs", model: "fake" };
    const n = Number(/(\d+) cartes/.exec(last)?.[1] ?? 0);
    return {
      text: JSON.stringify({ quiz: [], exercises: [], cards: Array.from({ length: n }, (_, i) => ({ front: `c${prompts.length}-${i}`, back: "b" })) }),
      model: "fake",
    };
  };
  await reviseUnit(db, chat, index, unit.id, { courses, vault: "" });
  const count = () => (db.prepare("SELECT COUNT(*) n FROM flashcards WHERE source_note = ?").get(unit.id) as { n: number }).n;
  assert.equal(count(), 25);
  assert.equal(await reviseUnit(db, chat, index, unit.id, { courses, vault: "" }), "unchanged");
  // New instructions are a change: made again, the instructions in both prompts, no card past 25.
  assert.equal(await reviseUnit(db, chat, index, unit.id, { courses, vault: "" }, { instructions: "Plus de RTO/RPO" }), "made");
  assert.match(prompts.at(-1)!, /Consignes de l'étudiant.*RTO\/RPO/);
  assert.match(prompts.at(-1)!, /0 cartes/);
  assert.equal(count(), 25);
});

test("makeQuiz: past-paper mode asks for the papers' own questions, vf answers normalised", async () => {
  let prompt = "";
  const chat: Chat = async (m) => {
    prompt = m.at(-1)!.content;
    return {
      text: JSON.stringify({ quiz: [{ type: "vf", question: "Le RPO mesure la perte de données.", answer: "vrai", explain: "", from: "CCTL 2024" }] }),
      model: "fake",
    };
  };
  const q = await makeQuiz(chat, "le Prosit 4", [{ label: "fiche", text: LONG }], [{ name: "CCTL 2024", text: "Q1. Définir le RPO." }], {
    difficulty: 2,
    breadth: 0,
    count: 10,
    source: "annales",
  });
  assert.match(prompt, /=== ANNALE : CCTL 2024 ===/);
  assert.match(prompt, /uniquement les questions des annales/);
  assert.deepEqual(q, [{ type: "vf", question: "Le RPO mesure la perte de données.", answer: "Vrai", explain: "", from: "CCTL 2024" }]);
});

test("makeQuiz: with no paper, a source the model makes up is dropped", async () => {
  const chat: Chat = async () => ({
    text: JSON.stringify({ quiz: [{ type: "open", question: "Incrémentielle ou différentielle ?", answer: "…", explain: "", from: "prosit" }] }),
    model: "fake",
  });
  const q = await makeQuiz(chat, "le Prosit 4", [{ label: "fiche", text: LONG }], [], { difficulty: 2, breadth: 0, count: 10, source: "prosit" });
  assert.equal(q[0]!.from, undefined);
});
