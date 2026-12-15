import assert from "node:assert/strict";
import { test } from "node:test";
import { paperLabel, parsePaper, pickQuestions } from "../src/services/annales.js";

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
});

test("past papers: a new quiz asks questions not asked last time first, no repeats", () => {
  const qs = ["a", "b", "c", "c"].map((q) => ({ type: "qcm" as const, question: q, answer: "x", explain: "" }));
  const out = pickQuestions(qs, 2, ["a"]);
  assert.equal(out.length, 2);
  assert.ok(!out.some((q) => q.question === "a"));
  assert.equal(pickQuestions(qs, 10, []).length, 3);
});
