import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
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
  assert.match(html, /Sujet <small>débloqué le 16\/11\/2026/);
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
  assert.match(readFileSync(file, "utf8"), /Objectifs <small>débloqué le 19\/11\/2026/);
  assert.equal((db.prepare("SELECT ends_on FROM unit_dates").get() as { ends_on: string }).ends_on, "2026-11-19");
  const kinds = listActivity(db).map((a) => [a.kind, a.title]);
  assert.deepEqual(kinds[0], ["prosit-tab", "Prosit 1 - SI : Objectifs"]);
  assert.ok(kinds.some(([k, t]) => k === "prosit" && t === "Prosit 1 - SI disponible"));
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
