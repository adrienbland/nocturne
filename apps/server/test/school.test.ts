import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { listActivity } from "../src/services/activity.js";
import { buildIndex } from "../src/services/library.js";
import { importParcours } from "../src/services/scenari.js";
import { listTimetable, parseSeances, storeTimetable } from "../src/services/timetable.js";

const DEPOT = "https://pub.example.org/scenari/bloc2/";

function parcours(session: unknown) {
  return {
    depot: DEPOT,
    get: async (url: string) => {
      if (url === `${DEPOT}session.txt`) return new Response(JSON.stringify(session), { headers: { "content-type": "text/plain" } });
      if (url === `${DEPOT}res/schema.png`) return new Response("PNG");
      return new Response("no", { status: 404 });
    },
  };
}

test("parcours: prosits with their workshop and resources, tab dates, images, new tabs noticed", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-parcours-"));
  const db = openDatabase(":memory:");
  const index = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const session: Record<string, Record<string, unknown>> = {
    "index.html": { intro: { text: "<p>Le bloc</p>", date: "2026-11-14" }, "": "" },
    "Assemblage_SI.html": { phase_1: { url: "1_-_Prosit_SI.html", date: "2026-11-16" }, phase_2: { url: "Corbeille_Securite_25-26.html", date: "2026-11-16" } },
    "1_-_Prosit_SI.html": { topic: { text: '<p>Sujet</p><img src="res/schema.png"/>', date: "2026-11-16" }, "": "" },
    "Corbeille_Securite_25-26.html": { topic: { text: "<p>Liens</p>", date: "2026-11-16" } },
    "1_-_Workshop_Active_Directory.html": { pre: { text: "<p>Prérequis</p>", date: "2026-11-17" } },
  };
  const o = { coursesDir: courses, index, group: 2, groupFolder: "Bloc 2 - SI", courseId: 9 };
  const r = await importParcours(db, o, parcours(session));
  assert.deepEqual(r, { prosits: 1, pages: 2, images: 1 });
  const file = join(courses, "Bloc 2 - SI", "Prosit 1 - SI", "Parcours - Prosit 1 - SI.html");
  const html = readFileSync(file, "utf8");
  assert.match(html, /Sujet <small>à partir du 16\/11\/2026/);
  assert.match(html, /Corbeille Securite/); // resources page goes with prosit 1
  assert.match(html, /Workshop Active Directory/);
  assert.match(html, /src="\.\.\/Parcours\/res\/schema\.png"/);
  assert.ok(existsSync(join(courses, "Bloc 2 - SI", "Parcours", "res", "schema.png")));
  assert.ok(existsSync(join(courses, "Bloc 2 - SI", "Parcours", "Présentation du bloc.html")));
  assert.deepEqual(db.prepare("SELECT unit_id, starts_on, ends_on FROM unit_dates").get(), { unit_id: "b2-u1", starts_on: "2026-11-16", ends_on: null });

  // Nothing new: nothing written. Then the objectives unlock.
  assert.deepEqual(await importParcours(db, o, parcours(session)), { prosits: 0, pages: 0, images: 0 });
  session["1_-_Prosit_SI.html"]!.obj = { text: "<p>Objectifs</p>", date: "2026-11-19" };
  const r2 = await importParcours(db, o, parcours(session));
  assert.equal(r2.pages, 1);
  assert.match(readFileSync(file, "utf8"), /Objectifs <small>à partir du 19\/11\/2026/);
  assert.equal((db.prepare("SELECT ends_on FROM unit_dates").get() as { ends_on: string }).ends_on, "2026-11-19");
  const kinds = listActivity(db).map((a) => [a.kind, a.title]);
  assert.deepEqual(kinds[0], ["prosit-tab", "Prosit 1 - SI : Objectifs"]);
  assert.ok(kinds.some(([k, t]) => k === "prosit" && t === "Prosit 1 - SI disponible"));
});

test("parcours: unnumbered pages numbered in course order, into the existing prosit folder", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-parcours-"));
  mkdirSync(join(courses, "Bloc 1", "Prosit_2"), { recursive: true });
  writeFileSync(join(courses, "Bloc 1", "Prosit_2", "notes.md"), "# Prosit 2"); // a folder counts once it holds a file
  const db = openDatabase(":memory:");
  const index = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const t = (text: string, date = "2026-10-10") => ({ text, date });
  const session = {
    "index.html": { intro: t("<p>Bloc</p>") },
    "Sequence_de_preparation.html": { topic: t("<p>Prépa</p>"), phase_1: { url: "Corbeille_Installation_Git.html", date: "2026-10-10" } },
    "Corbeille_Installation_Git.html": { topic: t("<p>Git</p>") },
    "Assemblage_Theorie_des_jeux_V1.html": { phase_1: { url: "Mini_prosit_Theorie_des_jeux_V1.html" }, phase_2: { url: "Corbeille_Nash_V1.html" } },
    "Mini_prosit_Theorie_des_jeux_V1.html": { topic: t("<p>La th&eacute;orie des jeux, des choix, là où la décision</p>"), obj: t("<p>Obj</p>", "2026-10-13") },
    "Corbeille_Nash_V1.html": { topic: t("<p>Nash</p>") },
    "Assemblages_Statistiques_V1.html": { phase_1: { url: "Mini_prosit_Statistiques_V1.html" } },
    "Mini_prosit_Statistiques_V1.html": { topic: t("<p>Stats</p>", "2026-10-11") },
  };
  const r = await importParcours(db, { coursesDir: courses, index, group: 1, groupFolder: "Bloc 1", courseId: 7 }, parcours(session));
  assert.deepEqual(r, { prosits: 2, pages: 4, images: 0 });
  // Accents put back from the course's own words ("théorie" in the text).
  assert.match(readFileSync(join(courses, "Bloc 1", "Prosit 1 - Théorie des jeux", "Parcours - Prosit 1 - Théorie des jeux.html"), "utf8"), /Nash/);
  assert.ok(existsSync(join(courses, "Bloc 1", "Prosit_2", "Parcours - Prosit 2 - Statistiques.html")));
  assert.match(readFileSync(join(courses, "Bloc 1", "Parcours", "Sequence de preparation.html"), "utf8"), /Git/);
  assert.deepEqual(db.prepare("SELECT unit_id, starts_on, ends_on FROM unit_dates ORDER BY unit_id").all(), [
    { unit_id: "b1-u1", starts_on: "2026-10-10", ends_on: "2026-10-13" },
    { unit_id: "b1-u2", starts_on: "2026-10-11", ends_on: null },
  ]);
});

test("parcours: tabs that open later are put in at once, with their date", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-parcours-"));
  const db = openDatabase(":memory:");
  const index = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const session = {
    "1_-_Prosit_API.html": { topic: { text: "<p>Le sujet</p>", date: "2027-06-01" }, obj: { text: "<p>Les objectifs</p>", date: "2027-06-04" } },
  };
  await importParcours(db, { coursesDir: courses, index, group: 5, groupFolder: "Bloc 5", courseId: 3 }, parcours(session));
  const html = readFileSync(join(courses, "Bloc 5", "Prosit 1 - API", "Parcours - Prosit 1 - API.html"), "utf8");
  assert.match(html, /Le sujet/);
  assert.match(html, /Objectifs <small>à partir du 04\/06\/2027/);
  assert.deepEqual(db.prepare("SELECT starts_on, ends_on FROM unit_dates").get(), { starts_on: "2027-06-01", ends_on: "2027-06-04" });
});

test("timetable: stored, then changes in the next two weeks noticed", () => {
  const db = openDatabase(":memory:");
  const now = new Date("2026-12-15T07:00:00Z");
  const raw = [
    { code: 1, title: "Projet", start: "2026-12-16T08:30:00+01", end: "2026-12-16T12:30:00+01", matiere: "Travail de groupe", salles: [{ nomSalle: "A 205" }] },
    { code: 2, title: "CCTL", start: "2026-12-17T08:30:00+01", end: "2026-12-17T10:30:00+01", salles: [] },
  ];
  const from = new Date("2026-12-08T00:00:00Z");
  const to = new Date("2027-04-14T00:00:00Z");
  storeTimetable(db, parseSeances(raw), from, to, now);
  const t = listTimetable(db, "2026-12-16T00:00:00Z", "2026-12-18T00:00:00Z");
  assert.deepEqual(
    t.map((x) => [x.title, x.startsAt, x.room]),
    [
      ["Projet", "2026-12-16T07:30:00.000Z", "A 205"],
      ["CCTL", "2026-12-17T07:30:00.000Z", null],
    ],
  );
  assert.deepEqual(
    listActivity(db).map((a) => a.title),
    ["Emploi du temps importé"],
  );

  raw[0]!.salles = [{ nomSalle: "B 101" }];
  const c = storeTimetable(db, parseSeances([raw[0]!]), from, to, now);
  assert.deepEqual(c, { added: 0, removed: 1, changed: 1, total: 1 });
  const titles = listActivity(db).map((a) => `${a.title} | ${a.detail}`);
  assert.ok(titles.includes("Projet modifié | Salle : A 205 → B 101"));
  assert.ok(titles.some((x) => x.startsWith("CCTL annulé")));
});

test("unitDatesFromTimetable: prosit sessions date their units, in the block of the next exam; hand-set dates stay", async () => {
  const { unitDatesFromTimetable } = await import("../src/services/timetable.js");
  const { createExam } = await import("../src/routes/exams.js");
  const db = openDatabase(":memory:");
  createExam(db, { title: "CCTL SI", kind: "exam", startsAt: "2026-12-17T08:30:00+01:00", group: 2 } as never);
  createExam(db, { title: "CCTL GL", kind: "exam", startsAt: "2027-02-25T08:30:00+01:00", group: 3 } as never);
  const s = (code: string, start: string, title: string) => ({ code, title, start, end: start, matiere: "Prosit" });
  const from = new Date("2026-09-01");
  const to = new Date("2027-06-01");
  storeTimetable(
    db,
    parseSeances([
      s("1", "2026-12-02T08:30:00+01", "Prosit 7 Aller"),
      s("2", "2026-12-09T08:30:00+01", "Prosit 7 Retour"),
      s("3", "2026-12-09T09:30:00+01", "Prosit 8 Aller"),
      s("4", "2027-01-27T08:30:00+01", "Prosit 1 Aller"),
      s("5", "2026-12-11T08:30:00+01", "Prosit 2 Retour"),
    ]),
    from,
    to,
  );
  db.prepare("INSERT INTO unit_dates (unit_id, starts_on, ends_on, origin) VALUES ('b2-u7', '2026-12-02', '2026-12-05', 'parcours')").run();
  db.prepare("INSERT INTO unit_dates (unit_id, starts_on, ends_on, origin) VALUES ('b2-u2', '2026-11-18', '2026-11-21', 'user')").run();
  unitDatesFromTimetable(db);
  const rows = Object.fromEntries(
    (db.prepare("SELECT unit_id, starts_on, ends_on, origin FROM unit_dates").all() as { unit_id: string }[]).map((r) => [r.unit_id, r]),
  );
  assert.deepEqual(rows["b2-u7"], { unit_id: "b2-u7", starts_on: "2026-12-02", ends_on: "2026-12-09", origin: "ent" });
  assert.deepEqual(rows["b2-u8"], { unit_id: "b2-u8", starts_on: "2026-12-09", ends_on: null, origin: "ent" });
  assert.equal(rows["b3-u1"].starts_on, "2027-01-27");
  assert.equal(rows["b2-u2"].ends_on, "2026-11-21"); // set by hand
});
