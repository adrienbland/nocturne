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

function parcours(session: unknown, html: Record<string, string> = {}) {
  return {
    depot: DEPOT,
    get: async (url: string) => {
      if (url === `${DEPOT}session.txt`) return new Response(JSON.stringify(session), { headers: { "content-type": "text/plain" } });
      if (url === `${DEPOT}res/schema.png`) return new Response("PNG");
      const page = html[url.slice(DEPOT.length)];
      if (page) return new Response(page);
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
    "Mini_prosit_Theorie_des_jeux_V1.html": { topic: t("<p>Jeux</p>"), obj: t("<p>Obj</p>", "2026-10-13") },
    "Corbeille_Nash_V1.html": { topic: t("<p>Nash</p>") },
    "Assemblages_Statistiques_V1.html": { phase_1: { url: "Mini_prosit_Statistiques_V1.html" } },
    "Mini_prosit_Statistiques_V1.html": { topic: t("<p>Stats</p>", "2026-10-11") },
  };
  const page = '<main><section class="part obj"><h1 class="part_ti"><span>Théorie de jeux &amp; décision</span></h1></section></main>';
  const r = await importParcours(
    db,
    { coursesDir: courses, index, group: 1, groupFolder: "Bloc 1", courseId: 7 },
    parcours(session, { "Mini_prosit_Theorie_des_jeux_V1.html": page }),
  );
  assert.deepEqual(r, { prosits: 2, pages: 4, images: 0 });
  // The page's own title, accents included; the file name when the page has none.
  assert.match(
    readFileSync(join(courses, "Bloc 1", "Prosit 1 - Théorie de jeux & décision", "Parcours - Prosit 1 - Théorie de jeux & décision.html"), "utf8"),
    /Nash/,
  );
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
