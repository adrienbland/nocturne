import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paperLabel, parsePaper, pickQuestions, readPaper, setAnswerOracle } from "../src/services/annales.js";

const EXPORT = `Module X : Réseaux et routage (CCTL) - I

Réseaux/Routage
 Question 1

Question à réponse unique

Quel protocole est de routage à état de liens ?
Réponse
attendue
A
■
RIP
B
☑
OSPF
C
■
BGP
 Commentaire de correction de la question
OSPF diffuse l'état des liens.
1/2
 Question 2

Question à réponses
multiples

Lesquels sont des protocoles de transport ?
Réponse
attendue
A
☑
TCP
B
☑
UDP
C
■
IP
 Commentaire de correction de la question
IP est la couche réseau.
 Question 3

Question d'association

Associer chaque élément.
Réponse
attendue

Élément à associer
port 22
SSH
 Question 4

Question à réponse unique

En répondant "oui", je confirme avoir composé sans tricher.
Réponse
attendue
A
☑
Oui
B
■
Non
`;

test("past papers: Moodle exports read as they are", () => {
  const { info, quiz } = parsePaper(EXPORT, "module-x-reseaux-cctl-i_20241212_142909.pdf");
  assert.equal(info.label, "Réseaux et routage");
  assert.equal(info.session, "initiale");
  assert.equal(info.date, "2024-12");
  assert.equal(info.usable, 2, "association and honour questions left out");
  assert.equal(quiz[0]!.type, "qcm");
  assert.equal(quiz[0]!.question, "Quel protocole est de routage à état de liens ?");
  assert.deepEqual(quiz[0]!.choices, ["RIP", "OSPF", "BGP"]);
  assert.equal(quiz[0]!.answer, "OSPF");
  assert.equal(quiz[0]!.explain, "OSPF diffuse l'état des liens.");
  assert.equal(quiz[1]!.type, "multi");
  assert.deepEqual(quiz[1]!.answers, ["TCP", "UDP"]);
  assert.equal(paperLabel("R- Module X : Scripting (CCTL) - R"), "Scripting");
});

test("past papers: without marks, the comment must name one choice", () => {
  const bare = EXPORT.replace(/^[☑■]$/gm, "");
  const { quiz } = parsePaper(bare, "r-module-x-reseaux-cctl-r_20250131_090858.pdf");
  assert.equal(quiz.length, 1, "the multiple-answer one is not guessed");
  assert.equal(quiz[0]!.answer, "OSPF");
  assert.equal(parsePaper(bare, "r-x-cctl-r_20250131_090858.pdf").info.session, "rattrapage");
  assert.equal(parsePaper(bare, "x.pdf").unresolved.length, 1, "left to the AI");
});

test("past papers: lost ticks worked out once by the AI, kept on disk, marked as inferred", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nct-an-"));
  const file = join(dir, "r-x-cctl-r_20250131_090858.txt");
  writeFileSync(file, EXPORT.replace(/^[☑■]$/gm, ""));
  let calls = 0;
  setAnswerOracle(async (msgs) => {
    calls++;
    const items = JSON.parse(msgs[1]!.content as string) as { id: number; choices: string[] }[];
    return { text: JSON.stringify({ answers: items.map((q) => ({ id: q.id, right: [0, 1], sure: true })) }), model: "fake" };
  }, dir);
  const first = await readPaper(file, "x.txt");
  assert.equal(first.quiz.length, 1, "the first read does not wait for the AI");
  await new Promise((r) => setTimeout(r, 20));
  const second = await readPaper(file, "x.txt");
  assert.equal(second.quiz.length, 2);
  const multi = second.quiz.find((q) => q.inferred)!;
  assert.deepEqual(multi.answers, ["TCP", "UDP"]);
  await readPaper(file, "x.txt");
  assert.equal(calls, 1);
  assert.ok(existsSync(join(dir, "annales-answers.json")));
});

test("past papers: a new quiz asks questions not asked last time first, no repeats", () => {
  const qs = ["a", "b", "c", "c"].map((q) => ({ type: "qcm" as const, question: q, answer: "x", explain: "" }));
  const out = pickQuestions(qs, 2, ["a"]);
  assert.equal(out.length, 2);
  assert.ok(!out.some((q) => q.question === "a"));
  assert.equal(pickQuestions(qs, 10, []).length, 3);
});

test("bosses: a step is ticked on the exam's boss only", async () => {
  const { openDatabase } = await import("../src/db/database.js");
  const { strikeBossSteps } = await import("../src/routes/bosses.js");
  const db = openDatabase(":memory:");
  const steps = JSON.stringify([{ id: "s1", title: "Réviser Prosit 5", damage: 30, done: false }]);
  for (const [id, title] of [
    ["a", "CCTL A"],
    ["b", "CCTL B"],
  ])
    db.prepare("INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, subtasks_json) VALUES (?, ?, 100, 100, 'arcana', ?)").run(id, title, steps);
  assert.equal(strikeBossSteps(db, "Réviser Prosit 5", ["CCTL A"]), 1);
  const done = (id: string) =>
    (JSON.parse((db.prepare("SELECT subtasks_json s FROM boss_fights WHERE id = ?").get(id) as { s: string }).s) as { done: boolean }[])[0]!.done;
  assert.equal(done("a"), true);
  assert.equal(done("b"), false);
});

test("past papers: a page break inside the choices leaves no header in them", () => {
  const broken = EXPORT.replace("C\n☑\nOSPF".replace("C", "B"), "B\n☑\nOSPF\n\n7/9\n\fRéponse\nattendue");
  const { quiz } = parsePaper(broken, "module-x-cctl-i_20241212_142909.pdf");
  assert.deepEqual(quiz[0]!.choices, ["RIP", "OSPF", "BGP"]);
});

test("past papers: the correction's numbered marks and icons leave the text, real numbers stay", () => {
  const q = (stem: string, choices: string[]) =>
    `T (CCTL) - I\n\uF059 Question 1\nQuestion à réponse unique\n${stem}\nRéponse\nattendue\n${choices.map((c, i) => `${"ABCD"[i]}\n${i ? "■" : "☑"}\n${c}`).join("\n")}\n`;
  const a = parsePaper(
    q("Le conteneur offre :", ["Une 1 portabilité et une 2 utilisation optimisée", "Une 3 isolation complète", "La nécessité de 4 noyaux"]),
    "x.pdf",
  ).quiz[0]!;
  assert.equal(a.question, "Le conteneur offre :");
  assert.deepEqual(a.choices, ["Une portabilité et une utilisation optimisée", "Une isolation complète", "La nécessité de noyaux"]);
  const b = parsePaper(q("Quand ?", ["Tous les 5 ans pour une 1 PME", "Au moins 1 fois par an, avec une 2 évaluation", "Lors des 3 changements"]), "x.pdf")
    .quiz[0]!;
  assert.deepEqual(b.choices, ["Tous les 5 ans pour une PME", "Au moins 1 fois par an, avec une évaluation", "Lors des changements"]);
  const c = parsePaper(
    q("La règle ?", ["3 copies sur 2 supports dont 1 hors du site", "3 supports, 2 copies dont 1 complète", "3 copies sur 2 supports dont 1 archivage"]),
    "x.pdf",
  ).quiz[0]!;
  assert.equal(c.choices[0], "3 copies sur 2 supports dont 1 hors du site", "real numbers kept");
});
