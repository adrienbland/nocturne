import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { listActivity } from "../src/services/activity.js";
import { currentSemesters, listGrades, parseDossier, storeGrades, type PdfItem } from "../src/services/grades.js";

// The report's layout: labels on the left (long ones wrapped), then grade, letter, weight, unit grade, credits.
const at = (x: number, y: number, str: string, page = 1): PdfItem => ({ page, x, y, str });
const REPORT: PdfItem[] = [
  at(249, 790, "Dossier de synthèse semestre"),
  at(100, 628, "AXE / U.E. / E.E."),
  at(264, 628, "Notes"),
  at(316, 628, "Evaluation"),
  at(389, 628, "Coeff."),
  at(442, 628, "Evaluation"),
  at(446, 618, "des U.E."),
  at(512, 628, "Crédits"),
  at(514, 618, "ECTS"),
  at(38, 603, "Sciences de base"),
  at(64, 588, "UE 5.1 Sciences fondamentales (S5)"),
  at(461, 588, "A"),
  at(525, 588, "3"),
  at(44, 575, "Sciences fondamentales - Mathématiques (CCTL)"),
  at(336, 575, "A"),
  at(400, 575, "1"),
  at(88, 562, "Sciences fondamentales - Sciences du"),
  at(169, 553, "numérique (CCTL)"),
  at(270, 562, "14,5"),
  at(336, 562, "B"),
  at(400, 562, "1"),
  at(64, 538, "UE 5.3 Génie logiciel"),
  at(54, 525, "Génie logiciel - Programmation système"),
  at(214, 516, "(CCTL)"),
  at(400, 525, "2"),
  at(0, 200, "Evaluation de E.E."),
  at(300, 190, "A : Acquis"),
  at(100, 628, "AXE / U.E. / E.E.", 2),
  at(264, 628, "Notes", 2),
  at(316, 628, "Evaluation", 2),
  at(389, 628, "Coeff.", 2),
  at(442, 628, "Evaluation", 2),
  at(512, 628, "Crédits", 2),
  at(64, 588, "UE 5.6 Entreprise (S5)", 2),
  at(60, 575, "Entreprise - Semestre 5 : Rapport d'étonnement", 2),
  at(400, 575, "1", 2),
];

test("grades: report read by column, wrapped labels joined, page two too", () => {
  const units = parseDossier(REPORT);
  assert.deepEqual(
    units.map((u) => [u.code, u.title, u.grade, u.ects, u.items.length]),
    [
      ["5.1", "Sciences fondamentales (S5)", "A", 3, 2],
      ["5.3", "Génie logiciel", null, null, 1],
      ["5.6", "Entreprise (S5)", null, null, 1],
    ],
  );
  assert.deepEqual(units[0]!.items[1], { title: "Sciences fondamentales - Sciences du numérique (CCTL)", kind: "CCTL", grade: "B", note: 14.5, coeff: 1 });
  assert.deepEqual(units[1]!.items[0], { title: "Génie logiciel - Programmation système (CCTL)", kind: "CCTL", grade: null, note: null, coeff: 2 });
});

test("grades: stored by block, new grades noticed after the first import", () => {
  const db = openDatabase(":memory:");
  db.prepare("INSERT INTO app_state (key, value) VALUES ('moodle.blocks', ?)").run(JSON.stringify({ "FISA A3 Génie logiciel 2026-2027": 3 }));
  storeGrades(db, 5, parseDossier(REPORT));
  assert.equal(listActivity(db)[0]!.title, "Notes importées");
  const report = REPORT.map((i) => ({ ...i }));
  report.push(at(336, 525, "A"));
  storeGrades(db, 5, parseDossier(report));
  assert.equal(listActivity(db)[0]!.title, "Note : Génie logiciel - Programmation système (CCTL)");
  const gl = listGrades(db).find((u) => u.code === "5.3")!;
  assert.equal(gl.group, 3);
  assert.equal(gl.items[0]!.grade, "A");
});

test("grades: this school year's semesters", () => {
  const sem = (n: number) => ({ numeroSemestre: String(n), urlDossier: `/d?s=${n}` });
  const sessions = [
    { codeSession: "1", libelleSession: "CPI A2 25-26", semestres: [sem(3), sem(4)] },
    { codeSession: "2", libelleSession: "FISA 26-29", semestres: [sem(5), sem(6), sem(7), sem(8), sem(9), sem(10)] },
  ];
  assert.deepEqual(
    currentSemesters(sessions, new Date("2026-12-15")).map((s) => s.numeroSemestre),
    ["5", "6"],
  );
  assert.deepEqual(
    currentSemesters(sessions, new Date("2027-10-01")).map((s) => s.numeroSemestre),
    ["7", "8"],
  );
});
