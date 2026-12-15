import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { createExam } from "../src/routes/exams.js";
import { bestPart, examParts } from "../src/services/exam-parts.js";
import type { LibraryIndex } from "../src/services/library.js";

const SEC = "Administration du S.I. - Sécurité du S.I. (CCTL)";
const SYS = "Administration du S.I. - Administration du S.I. et interactions systèmes (CCTL)";
const file = (name: string) => ({ name, path: `Bloc 2/Moodle/Sujet CCTL/${name}`, preview: "pdf", kind: "past_exam" });
const index = {
  units: new Map([
    [
      "b2-general",
      {
        id: "b2-general",
        group: 2,
        files: [
          file("r-administration-du-s-i-securite-du-s-i-cctl_Correction-1.pdf"),
          file("administration-du-s-i-interactions-systemes-et-scripting-i-cctl_20241212.pdf"),
          file("administration-du-s-i-architecture-du-s-i-et-annuaires-cctl-i_20241212.pdf"),
          { ...file("cours.pdf"), kind: "document" },
        ],
      },
    ],
  ]),
} as unknown as LibraryIndex;

test("exam parts: a paper goes to the part whose own words it carries", () => {
  assert.equal(bestPart([SEC, SYS], "r-administration-du-s-i-securite-du-s-i-cctl.pdf"), 0);
  assert.equal(bestPart([SEC, SYS], "administration-du-s-i-interactions-systemes-et-scripting.pdf"), 1);
  assert.equal(bestPart([SEC, SYS], "administration-du-s-i-architecture-et-annuaires.pdf"), -1);
});

test("exam parts: from the report's CCTLs of the block, with grades and papers", () => {
  const db = openDatabase(":memory:");
  db.prepare("INSERT INTO grade_units (semester, code, title, group_num) VALUES (5, '5.2', 'SI', 2)").run();
  db.prepare(
    "INSERT INTO grades (semester, ue, pos, title, kind, grade, updated_at) VALUES (5, '5.2', 0, ?, 'CCTL', NULL, 'x'), (5, '5.2', 1, 'Maquette (Livrable)', 'Livrable', 'A', 'x'), (5, '5.2', 2, ?, 'CCTL', 'B', 'x')",
  ).run(SYS, SEC);
  const exam = createExam(db, { title: "CCTL bloc SI", kind: "cctl", startsAt: "2026-12-17T07:30:00Z", group: 2 });
  const { parts, otherPapers } = examParts(db, index, exam.id);
  assert.deepEqual(
    parts.map((p) => [p.title, p.grade, p.papers.length]),
    [
      [SYS, null, 1],
      [SEC, "B", 1],
    ],
  );
  assert.deepEqual(
    otherPapers.map((p) => p.name),
    ["administration-du-s-i-architecture-du-s-i-et-annuaires-cctl-i_20241212.pdf"],
  );
  // Asked again: the same parts, not new ones.
  assert.equal(examParts(db, index, exam.id).parts[0]!.id, parts[0]!.id);
});

test("exam parts: before any report, from the notice's list; one paper means no parts", () => {
  const db = openDatabase(":memory:");
  const two = createExam(db, {
    title: "CCTL",
    kind: "cctl",
    startsAt: "2027-02-25T07:30:00Z",
    group: 3,
    notes: "Épreuves :\n• Programmation système (CCTL)\n• Modélisation (CCTL)",
  });
  const one = createExam(db, { title: "Oral", kind: "oral", startsAt: "2027-02-26T07:30:00Z", group: 3, notes: "Épreuves :\n• Oral d'anglais" });
  assert.deepEqual(
    examParts(db, index, two.id).parts.map((p) => p.title),
    ["Programmation système (CCTL)", "Modélisation (CCTL)"],
  );
  assert.equal(examParts(db, index, one.id).parts.length, 0);
});
