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
  writeFileSync(join(vault, "School", "Bloc 2", "Units", "Prosit 7 - Automation.md"), "---\ntype: prosit\nbloc: \"Bloc 2\"\nstatut: done\n---\n# Hi");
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
  assert.equal(fileKind("Prosit 1 aller.pdf", "pdf"), "subject");
  assert.equal(fileKind("WS4_v2.ipynb", "ipynb"), "workshop");
});

test("library file route stays inside its root and never serves active content", async () => {
  const { courses, vault } = fixture();
  const config = loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", COURSES_PATH: courses, VAULT_PATH: vault, VAULT_COURSES_DIR: "School" });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const get = (root: string, path: string) => app.inject({ url: `/api/library/file?root=${root}&path=${encodeURIComponent(path)}` });

  assert.equal((await get("courses", "../secret.txt")).statusCode, 404);
  assert.equal((await get("courses", "Bloc 2/Prosit 7/escape.txt")).statusCode, 404, "symlink escaping the root");
  const html = await get("courses", "Bloc 2/Prosit 7/page.html");
  assert.equal(html.statusCode, 200);
  assert.match(String(html.headers["content-type"]), /^text\/plain/);
  assert.match(String(html.headers["content-security-policy"]), /sandbox/);
  const note = await get("vault", "School/Bloc 2/Units/Prosit 7 - Automation.md");
  assert.equal(note.statusCode, 200);
  assert.equal((await app.inject({ url: "/api/library/units/b2-u7" })).json().notes.length, 1);
  assert.equal((await app.inject({ url: "/api/library/search?q=automation%20ps1" })).json()[0].path, "Bloc 2/Prosit 7/scripts/run.ps1");
  assert.equal((await app.inject({ url: "/api/library/preview?root=courses&path=Bloc%202%2FProsit%207%2FSlides.pptx" })).statusCode, 501);
});

test("import: upload goes to the inbox with a suggestion, filing moves it and keeps its links", async () => {
  const { courses, vault } = fixture();
  const config = loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", COURSES_PATH: courses, VAULT_PATH: vault, VAULT_COURSES_DIR: "School" });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });

  const form = new FormData();
  form.append("files", new Blob(["# Sujet\n[Cours AD](https://moodle.example/mod/resource/view.php?id=42)"]), "Prosit 7 aller.md");
  form.append("files", new Blob(["x"]), "../../evil.txt");
  const up = await app.inject({ method: "POST", url: "/api/library/inbox", payload: form });
  assert.equal(up.statusCode, 200, up.body);
  const items = up.json().inbox;
  assert.equal(items.length, 2);
  const sujet = items.find((i: { name: string }) => i.name === "Prosit 7 aller.md");
  assert.deepEqual([sujet.suggestion.group, sujet.suggestion.unit, sujet.suggestion.kind], [2, 7, "subject"]);
  assert.equal(sujet.links[0].label, "Cours AD");
  assert.equal(items.find((i: { name: string }) => i.name !== sujet.name).name, "evil.txt");
  assert.equal((await app.inject({ url: "/api/library" })).json().inboxCount, 2);

  const filed = await app.inject({ method: "POST", url: `/api/library/inbox/${sujet.id}/file`, payload: { group: 2, unit: 7 } });
  assert.equal(filed.json().path, "Bloc 2/Prosit 7/Prosit 7 aller.md");
  const unit = (await app.inject({ url: "/api/library/units/b2-u7" })).json();
  assert.ok(unit.files.some((f: { name: string; kind: string }) => f.name === "Prosit 7 aller.md" && f.kind === "subject"));
  assert.equal(unit.links[0].url, "https://moodle.example/mod/resource/view.php?id=42");

  // Straight into a new unit: folder follows the library's convention.
  const direct = new FormData();
  direct.append("files", new Blob(["y"]), "notes.txt");
  const d = await app.inject({ method: "POST", url: "/api/library/inbox?unit=b2-u9", payload: direct });
  assert.equal(d.json().filed[0].path, "Bloc 2/Prosit 9/notes.txt");
  assert.equal((await app.inject({ url: "/api/library" })).json().inboxCount, 1);
});
