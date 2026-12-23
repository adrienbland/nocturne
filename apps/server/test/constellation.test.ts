import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { Constellation, detail, naming, parseNote, stateOf } from "../src/services/constellation.js";
import { settle } from "../../web/src/components/realm/constellation/layout.ts";
import { build, connect } from "../../web/src/components/realm/constellation/model.ts";

/** An invented vault. `files`: path → text, or [text, date of change]. */
function vaultOf(files: Record<string, string | [string, string]>) {
  const base = mkdtempSync(join(tmpdir(), "nocturne-sky-"));
  const vault = join(base, "vault");
  for (const [rel, v] of Object.entries(files)) {
    const abs = join(vault, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, typeof v === "string" ? v : v[0]);
    if (typeof v !== "string") utimesSync(abs, new Date(v[1]), new Date(v[1]));
  }
  return { base, vault };
}

const FILES: Record<string, string | [string, string]> = {
  "Index Astronomie.md": ["---\ntype: index\n---\n[[Comètes]] [[Éclipses|les éclipses]] [[Marées#Coefficients]] [[Introuvable]]", "2024-01-01T10:00:00Z"],
  "Ciel/Comètes.md": ['---\nstatut: à réviser\ntags: [astronomie, "corps célestes"]\naliases:\n  - Astres chevelus\ndate_creation: 2023-05-04\n---\n# Comètes\nUne **comète** est un corps [[Éclipses|glacé]]. #orbite\n```sh\n[[ -f x ]] && echo "#pasuntag"\n```\n', "2025-06-01T10:00:00Z"],
  "Ciel/Éclipses.md": ["---\nstatut: maîtrisé\n---\nVoir les [[Astres chevelus]] et ![[schema.png]].", "2025-06-02T10:00:00Z"],
  "Mer/Marées.md": ["---\nstatut: en cours\n---\n[la lune](../Ciel/%C3%89clipses.md) et [ailleurs](https://example.com/x.md). Le service phare-node les affiche.", "2025-06-03T10:00:00Z"],
  "Mer/Seule.md": "Rien ne mène ici.",
  "Mer/schema.png": "x",
};

test("a note is read: frontmatter, tags, links, excerpt; code is not text", () => {
  const n = parseNote("Ciel/Comètes.md", (FILES["Ciel/Comètes.md"] as string[])[0]!, 1_700_000_000, 1_750_000_000);
  assert.deepEqual(n.tags, ["astronomie", "corps célestes", "orbite"]);
  assert.deepEqual(n.aliases, ["Astres chevelus"]);
  assert.deepEqual(n.targets, ["Éclipses"]);
  assert.equal(n.state, 1);
  assert.equal(n.born, Date.parse("2023-05-04") / 1000);
  assert.equal(n.excerpt, "Une comète est un corps glacé. orbite".replace("orbite", "#orbite"));
  assert.deepEqual(n.headings, ["Comètes"]);
  assert.deepEqual([stateOf("Terminé"), stateOf("non maîtrisé"), stateOf("en cours"), stateOf("À revoir"), stateOf(null)], [3, 1, 2, 1, 0]);
  // Text that never ends its marks must not hold the server.
  const t = performance.now();
  parseNote("x.md", `---\n${"[[".repeat(60_000)}${"```\n".repeat(20_001)}${"](".repeat(40_000)}`, 0, 0);
  assert.ok(performance.now() - t < 1500, "linear on hostile text");
});

test("the graph: links by name, alias, path and Markdown, what is broken, orphans, hubs left behind", async () => {
  const { base, vault } = vaultOf(FILES);
  const sky = (await new Constellation(vault, "Carnet").now())!;
  const at = (p: string) => sky.index.get(p)!;
  assert.equal(sky.graph.vaultName, "Carnet");
  assert.equal(sky.graph.stars.length, 5);
  assert.deepEqual(new Set(sky.out[at("Index Astronomie.md")]), new Set([at("Ciel/Comètes.md"), at("Ciel/Éclipses.md"), at("Mer/Marées.md")]));
  assert.deepEqual(sky.out[at("Ciel/Éclipses.md")], [at("Ciel/Comètes.md")], "by its alias, the picture is no broken link");
  assert.deepEqual(sky.out[at("Mer/Marées.md")], [at("Ciel/Éclipses.md")]);
  assert.deepEqual(sky.graph.broken, [["Introuvable", [at("Index Astronomie.md")]]]);
  assert.deepEqual([sky.out[at("Mer/Seule.md")]!.length, sky.in[at("Mer/Seule.md")]!.length], [0, 0]);
  assert.equal(sky.graph.stars[at("Index Astronomie.md")]![4], 1);
  assert.deepEqual(sky.graph.stale, [[at("Index Astronomie.md"), 3]]);

  const d = detail(sky, "Ciel/Comètes.md", 1)!;
  assert.deepEqual(d.in.map((x) => x.title).sort(), ["Index Astronomie", "Éclipses"]);
  assert.equal(d.near.notes.length, 3);
  assert.equal(detail(sky, "Ciel/Comètes.md", 2)!.near.notes.length, 4);
  assert.equal(detail(sky, "Ciel/Comètes.md", 3, 2)!.near.notes.length, 2, "never more than the limit");
  assert.equal(detail(sky, "nope.md", 1), null);

  assert.deepEqual(naming(sky.notes, "phare-node"), ["Mer/Marées.md"]);
  assert.deepEqual(naming(sky.notes, "Contrôle sur les marées"), ["Mer/Marées.md"], "a title held in the name");
  assert.deepEqual(naming(sky.notes, "api"), [], "too common to mean anything");
  rmSync(base, { recursive: true });
});

test("refreshed by the times of the files: only what changed is read again", async () => {
  const { base, vault } = vaultOf(FILES);
  const c = new Constellation(vault, "", 0);
  const one = (await c.now())!.graph;
  assert.equal(one.read, 5);
  assert.equal((await c.now())!.graph.version, one.version, "nothing changed: the same sky");
  writeFileSync(join(vault, "Mer/Seule.md"), "Enfin un lien : [[Marées]]");
  const two = (await c.now())!;
  assert.equal(two.graph.read, 1);
  assert.notEqual(two.graph.version, one.version);
  assert.equal(two.out[two.index.get("Mer/Seule.md")!]!.length, 1);
  rmSync(join(vault, "Ciel/Éclipses.md"));
  const three = (await c.now())!;
  assert.equal(three.graph.stars.length, 4);
  assert.ok(three.graph.broken.some(([t]) => t === "Éclipses"));
  rmSync(base, { recursive: true });
});

test("nothing leaves the vault: symbolic links are not followed, links upwards lead nowhere", async () => {
  const { base, vault } = vaultOf({
    "A.md": "[[../secret]] [x](../secret.md) [[../../../../etc/passwd]] [[Dossier/../B]] [[/B]]",
    "B.md": "b",
    "Dossier/C.md": "[b](../B.md) [out](../../secret.md)",
  });
  writeFileSync(join(base, "secret.md"), "top secret");
  mkdirSync(join(base, "outside"));
  writeFileSync(join(base, "outside", "Dehors.md"), "top secret too");
  symlinkSync(join(base, "secret.md"), join(vault, "secret.md"));
  symlinkSync(join(base, "outside"), join(vault, "Lien"));
  symlinkSync(vault, join(vault, "Dossier", "boucle"));
  const sky = (await new Constellation(vault).now())!;
  assert.deepEqual(sky.notes.map((n) => n.path), ["A.md", "B.md", "Dossier/C.md"]);
  assert.deepEqual(sky.out[0], [1], "a path that comes back inside is fine");
  assert.deepEqual(sky.out[2], [1]);
  assert.deepEqual(sky.broken[0], ["../secret", "../../../../etc/passwd"]);
  assert.ok(!JSON.stringify([sky.graph, sky.notes]).includes("top secret"));
  rmSync(base, { recursive: true });
});

test("routes: behind the login, the graph once, a note, the layers", async () => {
  const { base, vault } = vaultOf({ ...FILES, "Bloc 2/Prosit 7 - Orbites.md": "---\ntype: prosit\nbloc: Bloc 2\n---\n[[Comètes]]" });
  writeFileSync(join(base, "secret.md"), "top secret");
  const db = openDatabase(":memory:");
  const app = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", VAULT_PATH: vault, VAULT_NAME: "Carnet" }), db, { logger: false });
  for (const url of ["/api/constellation", "/api/constellation/note?path=A.md", "/api/constellation/layers"]) assert.equal((await app.inject(url)).statusCode, 401, url);
  const { token } = (await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } })).json();
  const get = (url: string, more = {}) => app.inject({ url, headers: { authorization: `Bearer ${token}`, ...more } });

  const g = await get("/api/constellation");
  assert.equal(g.json().stars.length, 6);
  assert.equal((await get("/api/constellation", { "if-none-match": g.headers.etag })).statusCode, 304);

  const note = (p: string, d = 1) => get(`/api/constellation/note?depth=${d}&path=${encodeURIComponent(p)}`);
  const n = (await note("Bloc 2/Prosit 7 - Orbites.md")).json();
  assert.deepEqual(n.unit, { id: "b2-u7", label: "Prosit 7", title: "Orbites" });
  assert.equal(n.out[0].title, "Comètes");
  for (const p of ["../secret.md", "Mer/../../secret.md", join(base, "secret.md")]) assert.equal((await note(p)).statusCode, 404, p);
  assert.equal((await note("A.md", 9)).statusCode, 400);

  db.prepare("INSERT INTO forge_projects (name, title, goal) VALUES ('phare-node', 'Phare', 'Afficher les marées')").run();
  db.prepare("INSERT INTO deadlines (id, title, category, due_at, linked_note) VALUES ('d', 'Exposé', 'academic', '2030-01-01T10:00:00Z', '[[Éclipses]]')").run();
  db.prepare("INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, subtasks_json) VALUES ('b', 'Exposé sur les comètes', 4, 1, 'arcana', '[]')").run();
  const l = (await get("/api/constellation/layers")).json();
  assert.equal(l.noAgent, true);
  assert.deepEqual(
    l.items.map((i: { kind: string; notes: string[] }) => [i.kind, i.notes[0]]),
    [
      ["repo", "Mer/Marées.md"],
      ["boss", "Ciel/Comètes.md"],
      ["deadline", "Ciel/Éclipses.md"],
    ],
  );
  assert.equal(l.items[1].hp, 0.25);
  const none = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent" }), openDatabase(":memory:"), { logger: false });
  assert.equal((await none.inject("/api/constellation")).json().configured, false);
  rmSync(base, { recursive: true });
});

test("the sky of the web app: the same every time, stars apart, old ones stay when one is added, paths found", async () => {
  const files: Record<string, string> = {};
  for (let i = 0; i < 300; i++) files[`D${i % 5}/N${i}.md`] = i % 11 ? `[[N${Math.floor(i / 3)}]] [[N${(i * 7) % 300}]]` : "seule";
  files["D0/Perdue.md"] = "rien";
  const { base, vault } = vaultOf(files);
  const c = new Constellation(vault, "", 0);
  const m = build((await c.now())!.graph);
  const a = settle(m.layoutInput(new Map()));
  const b = settle(m.layoutInput(new Map()));
  assert.deepEqual([...a.x], [...b.x]);
  let near = Infinity;
  for (let i = 0; i < m.n; i++) {
    assert.ok(Math.hypot(a.x[i]!, a.y[i]!) <= 1000, "inside the plate");
    for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(a.x[i]! - a.x[j]!, a.y[i]! - a.y[j]!));
  }
  assert.ok(near > 8, `two stars never touch (${near.toFixed(1)})`);

  writeFileSync(join(vault, "D1/Nouvelle.md"), "[[N1]]");
  const m2 = build((await c.now())!.graph);
  const kept = new Map(m.ids.map((id, i) => [id, [a.x[i]!, a.y[i]!] as [number, number]]));
  const again = settle(m2.layoutInput(kept));
  let moved = 0;
  m2.ids.forEach((id, i) => kept.has(id) && (moved = Math.max(moved, Math.hypot(again.x[i]! - kept.get(id)![0], again.y[i]! - kept.get(id)![1]))));
  assert.ok(moved < 1e-3, `the others keep their place (${moved.toFixed(1)})`);

  const path = connect(m, m.find("D2/N2.md")!, m.find("D4/N299.md")!)!;
  assert.ok(path.length > 1);
  for (let i = 1; i < path.length; i++) assert.ok(m.near[path[i - 1]!]!.includes(path[i]!));
  assert.equal(connect(m, m.find("D1/N1.md")!, m.find("D0/Perdue.md")!), null);
  rmSync(base, { recursive: true });
});
