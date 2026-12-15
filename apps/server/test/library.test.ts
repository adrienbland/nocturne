import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { buildIndex, fileKind } from "../src/services/library.js";

function fixture() {
  const base = mkdtempSync(join(tmpdir(), "nocturne-lib-"));
  const courses = join(base, "courses");
  const vault = join(base, "vault");
  mkdirSync(join(courses, "Bloc 2", "Prosit 7", "scripts"), { recursive: true });
  mkdirSync(join(courses, "Bloc 1", "Prosit_3"), { recursive: true });
  mkdirSync(join(courses, "Bloc 1", "Prosit_3", ".venv"), { recursive: true });
  mkdirSync(join(vault, "School", "Bloc 2", "Units"), { recursive: true });
  writeFileSync(join(courses, "Bloc 2", "Prosit 7", "Slides.pptx"), "x");
  writeFileSync(join(courses, "Bloc 2", "Prosit 7", "scripts", "run.ps1"), "Write-Host hi");
  writeFileSync(join(courses, "Bloc 2", "Prosit 7", "page.html"), "<script>alert(1)</script>");
  writeFileSync(join(courses, "Bloc 1", "Prosit_3", "Prosit3-retour.ipynb"), "{}");
  writeFileSync(join(courses, "Bloc 1", "Prosit_3", ".venv", "junk.py"), "");
  writeFileSync(join(vault, "School", "Bloc 2", "Units", "Prosit 7 - Automation.md"), '---\ntype: prosit\nbloc: "Bloc 2"\nstatut: done\n---\n# Hi');
  writeFileSync(join(vault, "School", "Bloc 2", "Index Bloc 2 - Networks.md"), "---\ntype: bloc\n---\n");
  writeFileSync(join(base, "secret.txt"), "top secret");
  symlinkSync(join(base, "secret.txt"), join(courses, "Bloc 2", "Prosit 7", "escape.txt"));
  return { base, courses, vault };
}

test("library links course files and notes by group and unit numbers", () => {
  const { courses, vault } = fixture();
  const idx = buildIndex({ courses, vault, vaultCoursesDir: "School" });
  const g2 = idx.overview.groups.find((g) => g.number === 2)!;
  assert.equal(g2.title, "Networks");
  const u = idx.units.get("b2-u7")!;
  assert.equal(u.title, "Automation");
  assert.equal(u.status, "done");
  assert.equal(u.notes.length, 1);
  assert.ok(u.files.some((f) => f.path === "Bloc 2/Prosit 7/scripts/run.ps1" && f.preview === "text"));
  const u3 = idx.units.get("b1-u3")!;
  assert.equal(u3.hasReturn, true);
  assert.equal(u3.files.length, 1, "hidden folders are skipped");
  assert.equal(fileKind("Prosit 1 aller.pdf", "pdf"), "aller");
  assert.equal(fileKind("PA.docx", "docx"), "aller");
  assert.equal(fileKind("PR.docx", "docx"), "return");
  assert.equal(fileKind("Parcours - Prosit 5 - Sécurité.html", "html"), "subject");
  assert.equal(fileKind("Prosit 3 – Partages NeoLink.pptx", "pptx"), "return");
  assert.equal(fileKind("Workshop Active Directory - Corrigé (IA).md", "md"), "workshop");
  assert.equal(fileKind("WS4_v2.ipynb", "ipynb"), "workshop");
  assert.equal(fileKind("r-administration-du-s-i-securite-du-s-i-cctl_Correction-1.pdf", "pdf"), "past_exam");
  assert.equal(fileKind("Prosit 3 correction.pdf", "pdf"), "return");
});

test("library file route stays inside its root and never serves active content", async () => {
  const { courses, vault } = fixture();
  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_DISABLED: "true",
    WEB_DIST: "/nonexistent",
    COURSES_PATH: courses,
    VAULT_PATH: vault,
    VAULT_COURSES_DIR: "School",
  });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const get = (root: string, path: string) => app.inject({ url: `/api/library/file?root=${root}&path=${encodeURIComponent(path)}` });

  assert.equal((await get("courses", "../secret.txt")).statusCode, 404);
  assert.equal((await get("courses", "Bloc 2/Prosit 7/escape.txt")).statusCode, 404, "symlink escaping the root");
  const html = await get("courses", "Bloc 2/Prosit 7/page.html");
  assert.equal(html.statusCode, 200);
  // Shown as a page, but never scripted: sandboxed, nothing loads but its own images and styles.
  assert.match(String(html.headers["content-type"]), /^text\/html/);
  assert.match(String(html.headers["content-security-policy"]), /sandbox;/);
  assert.match(String(html.headers["content-security-policy"]), /default-src 'none'/);
  assert.doesNotMatch(String(html.headers["content-security-policy"]), /allow-scripts|script-src/);
  const note = await get("vault", "School/Bloc 2/Units/Prosit 7 - Automation.md");
  assert.equal(note.statusCode, 200);
  assert.equal((await app.inject({ url: "/api/library/units/b2-u7" })).json().notes.length, 1);
  assert.equal((await app.inject({ url: "/api/library/search?q=automation%20ps1" })).json()[0].path, "Bloc 2/Prosit 7/scripts/run.ps1");
  assert.equal((await app.inject({ url: "/api/library/preview?root=courses&path=Bloc%202%2FProsit%207%2FSlides.pptx" })).statusCode, 501);
});

test("import: upload goes to the inbox with a suggestion, filing moves it and keeps its links", async () => {
  const { courses, vault } = fixture();
  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_DISABLED: "true",
    WEB_DIST: "/nonexistent",
    COURSES_PATH: courses,
    VAULT_PATH: vault,
    VAULT_COURSES_DIR: "School",
  });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });

  const form = new FormData();
  form.append("files", new Blob(["# Sujet\n[Cours AD](https://moodle.example/mod/resource/view.php?id=42)"]), "Prosit 7 aller.md");
  form.append("files", new Blob(["x"]), "../../evil.txt");
  const up = await app.inject({ method: "POST", url: "/api/library/inbox", payload: form });
  assert.equal(up.statusCode, 200, up.body);
  const items = up.json().inbox;
  assert.equal(items.length, 2);
  const sujet = items.find((i: { name: string }) => i.name === "Prosit 7 aller.md");
  assert.deepEqual([sujet.suggestion.group, sujet.suggestion.unit, sujet.suggestion.kind], [2, 7, "aller"]);
  assert.equal(sujet.links[0].label, "Cours AD");
  assert.equal(items.find((i: { name: string }) => i.name !== sujet.name).name, "evil.txt");
  assert.equal((await app.inject({ url: "/api/library" })).json().inboxCount, 2);

  const filed = await app.inject({ method: "POST", url: `/api/library/inbox/${sujet.id}/file`, payload: { group: 2, unit: 7 } });
  assert.equal(filed.json().path, "Bloc 2/Prosit 7/Prosit 7 aller.md");
  const unit = (await app.inject({ url: "/api/library/units/b2-u7" })).json();
  assert.ok(unit.files.some((f: { name: string; kind: string }) => f.name === "Prosit 7 aller.md" && f.kind === "aller"));
  assert.equal(unit.links[0].url, "https://moodle.example/mod/resource/view.php?id=42");

  // Straight into a new unit: folder follows the library's convention.
  const direct = new FormData();
  direct.append("files", new Blob(["y"]), "notes.txt");
  const d = await app.inject({ method: "POST", url: "/api/library/inbox?unit=b2-u9", payload: direct });
  assert.equal(d.json().filed[0].path, "Bloc 2/Prosit 9/notes.txt");
  assert.equal((await app.inject({ url: "/api/library" })).json().inboxCount, 1);
});

test("zip import, dropped folders, move / rename / trash / restore", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { execFileSync } = await import("node:child_process");
  const { buildApp } = await import("../src/app.js");
  const { loadConfig } = await import("../src/config.js");
  const { openDatabase } = await import("../src/db/database.js");

  const root = mkdtempSync(join(tmpdir(), "nocturne-zip-"));
  const courses = join(root, "courses");
  mkdirSync(join(courses, "Bloc 2", "Prosit 7"), { recursive: true });
  writeFileSync(join(courses, "Bloc 2", "Prosit 7", "notes.md"), "# Prosit 7");
  // A OneDrive-like zip: folders, Mac junk, and a path trying to escape.
  const src = join(root, "zipsrc");
  mkdirSync(join(src, "Prosit 8"), { recursive: true });
  mkdirSync(join(src, "__MACOSX"), { recursive: true });
  writeFileSync(join(src, "Prosit 8", "sujet.md"), "Prosit 8 aller : problématique");
  writeFileSync(join(src, "__MACOSX", "._sujet.md"), "junk");
  writeFileSync(join(src, "Workshop 3.txt"), "workshop");
  const zip = join(root, "OneDrive_1_Bloc 2.zip");
  execFileSync("python3", [
    "-c",
    `import zipfile,sys
z=zipfile.ZipFile(sys.argv[1],"w")
z.write(sys.argv[2]+"/Prosit 8/sujet.md","Prosit 8/sujet.md")
z.write(sys.argv[2]+"/__MACOSX/._sujet.md","__MACOSX/._sujet.md")
z.write(sys.argv[2]+"/Workshop 3.txt","Workshop 3.txt")
z.writestr("../../evil.txt","x")
z.close()`,
    zip,
    src,
  ]);

  const config = loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", COURSES_PATH: courses, DATA_DIR: join(root, "data") });
  mkdirSync(join(root, "data"), { recursive: true });
  const app = await buildApp(config, openDatabase(join(root, "data")), { logger: false });
  const { readFileSync } = await import("node:fs");
  const boundary = "----nocturne";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="OneDrive_1_Bloc 2.zip"\r\nContent-Type: application/zip\r\n\r\n`),
    readFileSync(zip),
    Buffer.from(
      `\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="Prosit 7/retour.txt"\r\nContent-Type: text/plain\r\n\r\nretour\r\n--${boundary}--\r\n`,
    ),
  ]);
  const up = await app.inject({
    method: "POST",
    url: "/api/library/inbox",
    payload: body,
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  });
  assert.equal(up.statusCode, 200, up.body);
  const items = up.json().inbox as { id: string; name: string; suggestion: { group: number | null; unit: number | null } }[];
  assert.deepEqual(items.map((i) => i.name).sort(), ["Workshop 3.txt", "evil.txt", "retour.txt", "sujet.md"]); // junk dropped, path flattened
  const sujet = items.find((i) => i.name === "sujet.md")!;
  assert.deepEqual([sujet.suggestion.group, sujet.suggestion.unit], [2, 8]); // from "Bloc 2" (zip name) + "Prosit 8" (folder)
  assert.deepEqual([items.find((i) => i.name === "retour.txt")!.suggestion.unit], [7]); // from the dropped folder name

  // Move, rename, trash, restore.
  const mv = await app.inject({ method: "POST", url: "/api/library/files/move", payload: { path: "Bloc 2/Prosit 7/notes.md", unitId: "b2-u8" } });
  assert.equal(mv.json().path, "Bloc 2/Prosit 8/notes.md");
  const rn = await app.inject({ method: "POST", url: "/api/library/files/rename", payload: { path: "Bloc 2/Prosit 8/notes.md", name: "synthese" } });
  assert.equal(rn.json().path, "Bloc 2/Prosit 8/synthese.md");
  const tr = (await app.inject({ method: "POST", url: "/api/library/files/trash", payload: { path: "Bloc 2/Prosit 8/synthese.md" } })).json();
  assert.equal(existsSync(join(courses, "Bloc 2", "Prosit 8", "synthese.md")), false);
  assert.match(tr.trashPath, /^\.corbeille\/\d{4}-\d{2}-\d{2}\/Bloc 2\/Prosit 8\/synthese\.md$/);
  const rs = await app.inject({ method: "POST", url: "/api/library/files/restore", payload: tr });
  assert.equal(rs.json().path, "Bloc 2/Prosit 8/synthese.md");
  assert.equal((await app.inject({ method: "POST", url: "/api/library/files/move", payload: { path: "../../etc/passwd", unitId: "b2-u8" } })).statusCode, 404);
  assert.equal(
    (await app.inject({ method: "POST", url: "/api/library/files/restore", payload: { trashPath: "Bloc 2/Prosit 8/synthese.md", originalPath: "x" } }))
      .statusCode,
    400,
  );
});

test("library: a prosit folder without a title takes it from its parcours page", () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-lib-"));
  mkdirSync(join(courses, "Bloc 1", "Prosit_2"), { recursive: true });
  writeFileSync(join(courses, "Bloc 1", "Prosit_2", "Parcours - Prosit 2 - Statistique descriptive.html"), "<p></p>");
  mkdirSync(join(courses, "Divers", "Notes"), { recursive: true });
  writeFileSync(join(courses, "Divers", "Notes", "Dossier de synthèse S6.pdf"), "%PDF");
  const idx = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  assert.equal(idx.units.get("b1-u2")?.title, "Statistique descriptive");
  assert.equal(idx.units.has("b6-general"), false);
});

test("library: everything in a past-papers folder is a past paper", () => {
  const courses = mkdtempSync(join(tmpdir(), "nocturne-lib-"));
  mkdirSync(join(courses, "Bloc 2", "Moodle", "Sujet CCTL"), { recursive: true });
  writeFileSync(join(courses, "Bloc 2", "Moodle", "Sujet CCTL", "r-securite-et-filtrage-etude-de-cas-r_2025.pdf"), "%PDF");
  const idx = buildIndex({ courses, vault: "", vaultCoursesDir: "" });
  assert.equal(idx.units.get("b2-general")?.files[0]?.kind, "past_exam");
});
