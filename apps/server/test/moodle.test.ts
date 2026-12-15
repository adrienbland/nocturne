import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { buildIndex } from "../src/services/library.js";
import { buildPlan, parseToken, runSync, schoolYear } from "../src/services/moodle.js";

const COURSE = `Bloc 2 - SI et Sécurité ${schoolYear()[0]}`;

const TOKEN = "0123456789abcdef0123456789abcdef";
const BASE = "https://moodle.example.org";

test("parseToken: raw token, or the app hand-off URL", () => {
  assert.equal(parseToken(TOKEN.toUpperCase()), TOKEN);
  const handoff = `moodlemobile://token=${Buffer.from(`abcsig:::${TOKEN}:::private`).toString("base64")}`;
  assert.equal(parseToken(handoff), TOKEN);
  assert.equal(parseToken("hello"), null);
});

/** A small Moodle answering like the mobile web services. */
function fakeMoodle(calls: string[]) {
  const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
  const contents = [
    {
      id: 10,
      name: "Généralités",
      summary: "<p>Bienvenue dans le bloc, voici les règles de fonctionnement de l'année et le planning.</p>",
      modules: [
        {
          id: 100,
          name: "Planning",
          modname: "resource",
          contents: [
            {
              type: "file",
              filename: "planning.pdf",
              fileurl: `${BASE}/webservice/pluginfile.php/1/planning.pdf?forcedownload=1`,
              filesize: 4,
              timemodified: 1,
            },
          ],
        },
      ],
    },
    {
      id: 11,
      name: "Prosit 7 - Sécurité du SI",
      summary: "<p>Contexte : une entreprise subit une attaque. Problématique : comment sécuriser son système d'information ?</p>",
      modules: [
        {
          id: 110,
          name: "Sujet aller",
          modname: "resource",
          contents: [
            { type: "file", filename: "aller.pdf", fileurl: `${BASE}/webservice/pluginfile.php/2/aller.pdf?forcedownload=1`, filesize: 5, timemodified: 1 },
          ],
        },
        {
          id: 111,
          name: "Ressources",
          modname: "folder",
          contents: [
            {
              type: "file",
              filename: "cours.pptx",
              filepath: "/slides/",
              fileurl: `${BASE}/webservice/pluginfile.php/3/cours.pptx`,
              filesize: 6,
              timemodified: 1,
            },
          ],
        },
        { id: 112, name: "ANSSI guide", modname: "url", contents: [{ type: "url", filename: "ANSSI guide", fileurl: "https://www.example.org/guide" }] },
        {
          id: 113,
          name: "Fiche méthode",
          modname: "page",
          contents: [{ type: "file", filename: "index.html", fileurl: `${BASE}/webservice/pluginfile.php/4/index.html`, filesize: 30, timemodified: 1 }],
        },
        { id: 114, name: "Dépôt livrable", modname: "assign", url: `${BASE}/mod/assign/view.php?id=114` },
      ],
    },
    {
      id: 12,
      name: "Prosit 8 : Réseaux d'entreprise",
      summary: "",
      modules: [
        {
          id: 120,
          name: "Aller",
          modname: "resource",
          contents: [{ type: "file", filename: "aller.pdf", fileurl: `${BASE}/webservice/pluginfile.php/5/aller.pdf`, filesize: 5, timemodified: 1 }],
        },
      ],
    },
  ];
  return (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("/webservice/rest/server.php")) {
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get("wstoken"), TOKEN);
      const fn = body.get("wsfunction")!;
      calls.push(fn);
      if (fn === "core_webservice_get_site_info") return json({ sitename: "Moodle École", userid: 42, fullname: "Étudiant Test" });
      if (fn === "core_enrol_get_users_courses")
        return json([
          { id: 5, fullname: COURSE, shortname: "B2", visible: 1 },
          { id: 6, fullname: "Old course", shortname: "OLD", enddate: 1 },
        ]);
      if (fn === "mod_assign_get_assignments")
        return json({ courses: [{ id: 5, assignments: [{ id: 9, cmid: 114, name: "Dépôt livrable", duedate: 2_000_000_000 }] }] });
      if (fn === "core_course_get_contents") {
        assert.equal(body.get("courseid"), "5");
        return json(contents);
      }
      return json({ exception: "x", errorcode: "unknown", message: fn });
    }
    assert.match(u, /token=0123456789abcdef/);
    const name = u.split("?")[0]!.split("/").pop()!;
    return new Response(name === "index.html" ? "<h1>Méthode</h1>" : `data:${name}`, { headers: { "content-type": "application/octet-stream" } });
  }) as typeof fetch;
}

test("Moodle sync: unit folders by name, files, folders, pages, links, assignments; idempotent", async () => {
  const root = mkdtempSync(join(tmpdir(), "nocturne-moodle-"));
  const courses = join(root, "courses");
  mkdirSync(join(courses, "Bloc 2 - SI et Sécurité", "Prosit 7"), { recursive: true });
  writeFileSync(join(courses, "Bloc 2 - SI et Sécurité", "Prosit 7", "notes.md"), "# mine");
  const db = openDatabase(":memory:");
  let idx = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  const calls: string[] = [];
  const deps = {
    index: (fresh?: boolean) => (fresh ? (idx = buildIndex({ courses, vault: "", vaultCoursesDir: "" })) : idx),
    coursesDir: courses,
    fetch: fakeMoodle(calls),
  };

  const plan = await buildPlan(db, deps, BASE, TOKEN);
  assert.deepEqual(
    plan.courses.map((c) => [c.name, c.group]),
    [[COURSE, 2]],
  ); // the old course is left out
  const [gen, p7, p8] = plan.sections;
  assert.equal(gen!.folder, "Bloc 2 - SI et Sécurité/Moodle"); // other tabs: the block's Moodle folder
  assert.equal(p7!.unitId, "b2-u7");
  assert.equal(p7!.folder, "Bloc 2 - SI et Sécurité/Prosit 7"); // existing folder kept
  assert.equal(p8!.folder, "Bloc 2 - SI et Sécurité/Prosit 8 - Réseaux d'entreprise"); // new one, titled
  assert.deepEqual(plan.totals, { files: 4, bytes: 20, pages: 3, links: 1, assignments: 1, newFolders: 2, skippedSections: 0, parcours: 0 });

  const r = await runSync(db, deps, BASE, TOKEN);
  assert.deepEqual(r, { files: 4, pages: 3, links: 1, deadlines: 1, folders: 2, skipped: 0, errors: [], exams: 0 });
  const p7dir = join(courses, "Bloc 2 - SI et Sécurité", "Prosit 7");
  assert.equal(readFileSync(join(p7dir, "aller.pdf"), "utf8"), "data:aller.pdf");
  assert.equal(readFileSync(join(p7dir, "Ressources", "slides", "cours.pptx"), "utf8"), "data:cours.pptx");
  assert.match(readFileSync(join(p7dir, "Fiche méthode.html"), "utf8"), /Méthode/);
  assert.ok(existsSync(join(p7dir, "Moodle - Prosit 7 - Sécurité du SI.html")));
  assert.equal(readFileSync(join(p7dir, "notes.md"), "utf8"), "# mine"); // untouched
  assert.ok(existsSync(join(courses, "Bloc 2 - SI et Sécurité", "Prosit 8 - Réseaux d'entreprise", "aller.pdf")));
  assert.ok(existsSync(join(courses, "Bloc 2 - SI et Sécurité", "Moodle", "planning.pdf")));
  const dl = db.prepare("SELECT title, unit_id, due_at FROM deadlines").all();
  assert.deepEqual(dl, [{ title: "Dépôt livrable", unit_id: "b2-u7", due_at: new Date(2_000_000_000_000).toISOString() }]);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM library_links WHERE unit_id = 'b2-u7'").get() as { n: number }).n, 1);
  // The new folder is a unit with its title.
  assert.equal(idx.units.get("b2-u8")?.title, "Réseaux d'entreprise");

  const again = await runSync(db, deps, BASE, TOKEN);
  assert.deepEqual(again, { files: 0, pages: 0, links: 0, deadlines: 0, folders: 0, skipped: 0, errors: [], exams: 0 });
});
