import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { listExams } from "../src/routes/exams.js";
import { frenchDate, importExamDates, parseExamDates, PLANNED } from "../src/services/exam-dates.js";
import { buildIndex } from "../src/services/library.js";

const PAGE = `<table><tbody>
<tr><th>Bloc</th><th>Session initiale</th><th>Rattrapage</th><th>Épreuves</th></tr>
<tr><td>Sciences fondamentales</td><td>jeu. 19 nov. 2026</td><td>jeu. 10 déc. 2026</td><td>2 CCTL</td></tr>
<tr><td>Génie logiciel</td><td>jeu. 25 févr. 2027</td><td>jeu. 22 avr. 2027</td><td>2 CCTL + étude de cas</td></tr>
<tr><td>Anglais : TOEIC blancs</td><td>5 oct. 2026, 22 févr. et 7 juin 2027</td><td>-</td><td>Global Exam</td></tr>
</tbody></table>`;

test("exam dates: the school's table read, French dates", () => {
  assert.equal(frenchDate("ven. 9 juil. 2027"), "2027-07-09");
  assert.equal(frenchDate("jeu. 25 févr. 2027"), "2027-02-25");
  const rows = parseExamDates(PAGE);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], { block: "Génie logiciel", first: "2027-02-25", resit: "2027-04-22", what: "2 CCTL + étude de cas" });
});

test("exam dates: one exam per known block, once; not brought back once deleted", () => {
  const db = openDatabase(":memory:");
  db.prepare("INSERT INTO app_state (key, value) VALUES ('moodle.blocks', ?)").run(
    JSON.stringify({ "FISA A3 Génie logiciel 2026-2027": 3, "FISA A3 Sciences fondamentales de l'ingénieur": 1 }),
  );
  const index = buildIndex({ courses: "", vault: "", vaultCoursesDir: "" });
  const now = new Date("2026-12-15T10:00:00Z");
  assert.equal(importExamDates(db, parseExamDates(PAGE), index, "Les examens", now), 2);
  const exams = listExams(db);
  const gl = exams.find((e) => e.group === 3)!;
  assert.equal(gl.title, "CCTL Génie logiciel");
  assert.equal(gl.startsAt, "2027-02-25T07:30:00.000Z"); // 8:30 in Paris (winter)
  assert.match(gl.notes!, /Rattrapage : jeudi 22 avril 2027/);
  assert.ok(gl.notes!.includes(PLANNED));
  assert.ok(gl.boss);
  assert.equal(exams.find((e) => e.group === 1)!.boss, null); // already sat: no revision boss
  assert.equal(importExamDates(db, parseExamDates(PAGE), index, "Les examens", now), 0);
  db.prepare("DELETE FROM exams WHERE id = ?").run(gl.id);
  assert.equal(importExamDates(db, parseExamDates(PAGE), index, "Les examens", now), 0);
});
