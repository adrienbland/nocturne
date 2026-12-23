// What a model learns from the hub, its exam, its versions and its work, with an agent that only exists here.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LabHostState, LabLines, LabRun, LabSourcePreview } from "@nocturne/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { LAB_MORE_SCHEMA } from "../src/db/modules/lab.js";
import { hashPassword } from "../src/lib/password.js";
import type { Hub } from "../src/routes/module.js";
import type { Agent } from "../src/services/agent.js";
import { judge, suggest } from "../src/services/lab-jobs.js";
import { Loop, quiet } from "../src/services/lab-loop.js";
import { challengeOf } from "../src/services/lab-records.js";
import { mark, metricOf, nearest, paper } from "../src/services/lab-score.js";
import { Sets } from "../src/services/lab-sets.js";
import { diffSummary, headTags, noteAnswer, readNoteAnswer } from "../src/services/lab-sources.js";

type Body = Record<string, any>;
const EMPTY = { phase: "done", steps: 20, step: 20, lr: 2e-4, rank: 8, loss: [], evalLoss: [], eta: null, gpuTemp: 50, error: null, startedAt: "", endedAt: null, installing: null, installError: null, size: 0, heat: [], paused: null, exam: false, examDone: 0, examTotal: 0, seen: 0, speed: null, arch: null, change: null, reading: null, kept: null, system: "" };

/** An agent whose trainings end when `finish` says so, and whose models answer with `says`. */
function fakeAgent() {
  const runs: LabRun[] = [];
  const f = {
    runs,
    asked: [] as { path: string; body: Body }[],
    says: (_model: string, _prompt: string): string => "",
    get: {} as Record<string, unknown>,
    delay: 0,
    sent: new Map<string, Body>(),
    state: (): LabHostState => ({ env: { ready: true, installing: false, progress: 1, line: "", error: null, size: 0, download: 0, disk: 0 }, gpu: { name: "Carte", temp: 45, used: 0, total: 8e9, busy: 0, by: [] }, load: 0.1, eco: false, diskFree: 1e11, ollama: { up: true, loaded: [] }, bases: [], job: null, runs }),
    /** The training of `id` ends; its answers after are what `after` gives. */
    finish(id: string, after: (prompt: string, expected: string) => string) {
      const r = runs.find((x) => x.id === id)!;
      r.status = "done";
      r.answers = f.sent.get(id)!.test.slice(0, 40).map((t: Body) => ({ prompt: t.prompt, expected: t.answer, before: "?", after: after(t.prompt, t.answer) }));
    },
  };
  const agent = {
    token: "",
    get: async (path: string) => (path === "/lab/state" ? structuredClone(f.state()) : f.get[path]),
    post: async (path: string, body: Body) => {
      f.asked.push({ path, body });
      if (path === "/lab/train") {
        f.sent.set(body.id, body);
        runs.unshift({ ...EMPTY, id: body.id, name: body.name, base: body.base, status: "running", rows: { train: body.train.length, test: body.test.length }, answers: [], installed: null } as LabRun);
      }
      const m = /^\/lab\/runs\/(.+)\/(install|uninstall)$/.exec(path);
      if (m) runs.find((r) => r.id === m[1])!.installed = m[2] === "install" ? `nocturne-${runs.find((r) => r.id === m[1])!.name}` : null;
      if (path === "/lab/chat") {
        if (f.delay) await new Promise((r) => setTimeout(r, f.delay));
        return { answer: f.says(body.model, body.prompt), ms: 12 };
      }
      return {};
    },
  } as unknown as Agent;
  return { ...f, f, agent };
}
function bench() {
  const db = openDatabase(":memory:");
  db.exec(LAB_MORE_SCHEMA);
  const events: { type: string }[] = [];
  const a = fakeAgent();
  return { db, events, ...a, hub: { db, agent: a.agent, bus: { publish: (e: { type: string }) => events.push(e) }, audit: () => {} } as unknown as Hub };
}
async function api(agentUrl = "http://127.0.0.1:9") {
  const db = openDatabase(":memory:");
  const env = { NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", AGENT_URL: agentUrl, AGENT_TOKEN: "agent-token-for-tests-0123456789" };
  const app = await buildApp(loadConfig(env), db, { logger: false });
  const headers = { authorization: `Bearer ${(await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } })).json().token}` };
  const call = (method: "GET" | "POST" | "PUT" | "PATCH", url: string, payload?: object) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  const admin = () => db.prepare("UPDATE sessions SET elevated_until = ?").run(new Date(Date.now() + 60_000).toISOString());
  return { app, db, call, admin };
}
/** Words of a shop decide its category: something a nearest example can learn, and a frequent answer cannot. */
const shops = [["BOULANGERIE", "Courses"], ["EPICERIE", "Courses"], ["METRO", "Transport"], ["TRAIN", "Transport"], ["CINEMA", "Loisirs"]] as const;
const spend = (n: number) => Array.from({ length: n }, (_, i) => ({ prompt: `CB ${shops[i % 5]![0]} ${i} | -${i},00 €`, answer: shops[i % 5]![1] }));

test("the exam: labels are right or wrong, sentences share words, simple rivals are honest", () => {
  const rows = spend(60);
  assert.equal(metricOf(rows), "exact");
  assert.equal(metricOf(rows.map((r, i) => ({ ...r, answer: `une phrase ${i}` }))), "close");
  assert.equal(mark("exact", " courses. ", "Courses"), 1);
  assert.equal(mark("exact", "Transport", "Courses"), 0);
  assert.equal(mark("close", "corrige le menu", "corrige le bouton"), 0.667);
  assert.equal(nearest(rows)("CB CINEMA 999 | -3,00 €"), "Loisirs");
  const p = paper(rows.slice(0, 50), rows.slice(50));
  assert.equal(p.rows.length, 10);
  assert.ok(p.rows.every((r) => r.said.nearest === r.answer));
  assert.ok(new Set(p.rows.map((r) => r.said.frequent)).size === 1);
});

test("a commit in a few lines, a note there and back", () => {
  const patch = ["diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml", "@@ -1 +1 @@", ...Array(50).fill("+  lock line"), "diff --git a/src/menu.ts b/src/menu.ts", "new file mode 100644", "--- /dev/null", "+++ b/src/menu.ts", "@@ -0,0 +1 @@", "+export const menu = [];"].join("\n");
  const s = diffSummary(patch).split("\n");
  assert.equal(s[0], "src/menu.ts (nouveau) +1 -0", "generated files come last");
  assert.ok(s.includes("+ export const menu = [];"));
  assert.ok(!s.some((l) => l.includes("lock line")));
  assert.ok(diffSummary(Array.from({ length: 400 }, (_, i) => `diff --git a/f${i} b/f${i}\n@@ @@\n+${"mot ".repeat(30)}`).join("\n")).length <= 1100);
  const n = { title: "Suites", folder: "Cours/Maths", tags: ["maths", "algèbre"] };
  assert.deepEqual(readNoteAnswer(noteAnswer(n)), n);
  assert.deepEqual(readNoteAnswer("Titre : Seul\nDossier : /\nTags : aucun"), { title: "Seul", folder: "", tags: [] });
  assert.equal(readNoteAnswer("Voici une réponse"), null);
  assert.deepEqual(headTags("type: note\ntags:\n  - un\n  - 'deux'\nautre: x"), ["un", "deux"]);
});

test("examples from the hub: previewed, corrected, completed later without what was refused", async () => {
  const { db, call } = await api();
  const add = db.prepare("INSERT INTO hub_events (at, type, title, level, source) VALUES (?, ?, ?, ?, 'test')");
  for (let i = 0; i < 70; i++) add.run(new Date(2030, 0, 1, 0, i).toISOString(), "docker.stopped", `Le service ${i} s'est arrêté.`, i % 3 ? "info" : "warn");
  const src = (await call("GET", "/api/lab/sources")).json() as { id: string; count: number | null }[];
  assert.equal(src.find((s) => s.id === "events")!.count, 70);
  assert.equal(src.find((s) => s.id === "notes")!.count, null);
  const p = (await call("POST", "/api/lab/sources/events/preview", {})).json() as LabSourcePreview;
  assert.deepEqual([p.rows.length, p.fresh, p.answers, p.top!.answer, p.enough], [70, 70, 2, "normal", true]);
  const [no, wrong] = [p.rows[0]!.key, p.rows[1]!.key];
  const made = await call("POST", "/api/lab/sources/events", { name: "Alertes", drop: [no], fix: { [wrong]: "important" } });
  assert.equal(made.statusCode, 201, made.body);
  const { id, added } = made.json();
  assert.equal(added, 69);
  const rows = db.prepare("SELECT prompt, answer, split FROM lab_rows WHERE dataset_id = ?").all(id) as Body[];
  assert.equal(rows.find((r) => r.prompt === p.rows[1]!.prompt)!.answer, "important");
  assert.ok(!rows.some((r) => r.prompt === p.rows[0]!.prompt));
  assert.ok(rows.filter((r) => r.split === "test").length >= 10);
  add.run(new Date(2030, 0, 2).toISOString(), "docker.stopped", "Un nouveau.", "info");
  assert.equal((await call("POST", "/api/lab/sources/events/preview", {})).json().fresh, 1);
  assert.equal((await call("POST", "/api/lab/sources/events", { name: "x", into: id })).json().added, 1);
  assert.equal((await call("GET", `/api/lab/datasets/${id}`)).json().source, "events");
  assert.equal((await call("POST", "/api/lab/sources/ailleurs/preview", {})).statusCode, 400);
});

test("from training to work: scored, plugged in, corrected, trained again, kept only if better", async () => {
  const { db, hub, f, events } = bench();
  const loop = new Loop(hub);
  const sets = new Sets(db);
  db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES ('d', 'Dépenses', 'Range.', 0.2, '', '')").run();
  db.prepare("INSERT INTO budget_categories (id, grp, name, kind) VALUES ('c1', 'Vie', 'Courses', 'expense'), ('c2', 'Vie', 'Transport', 'expense')").run();
  sets.add("d", spend(60));
  assert.equal(sets.changes("d"), 60);
  assert.equal(await suggest(hub, "category", { label: "CB METRO", cents: -200 }), null, "nothing plugged");

  const one = await loop.train({ datasetId: "d", base: "qwen2.5-0.5b", name: "depenses", steps: 60, lr: 2e-4, rank: 8 });
  await assert.rejects(loop.train({ datasetId: "d", base: "qwen2.5-0.5b", name: "depenses", steps: 60, lr: 2e-4, rank: 8 }), /déjà un modèle/);
  f.finish(one.id, (_, right) => (right === "Loisirs" ? "Courses" : right));
  await loop.state();
  let [line] = loop.lines();
  const score = (who: string, v = 0) => line!.versions[v]!.scores.find((s) => s.who === who)?.score;
  assert.equal(score("base"), 0);
  assert.ok(score("lora")! > 0.4 && score("lora")! < 1);
  assert.equal(score("nearest"), 1);
  assert.ok(score("frequent")! < 0.6);
  assert.equal(line!.fresh, 0);
  assert.equal(line!.active, null, "a first version waits for the person");

  await hub.agent!.post(`/lab/runs/${one.id}/install`, {});
  await loop.state();
  assert.equal(loop.lines()[0]!.active, one.id);
  db.prepare("INSERT INTO lab_plugs (job, line_id, at) VALUES ('category', ?, '')").run(one.line);
  f.says = () => "Transport";
  const s = (await suggest(hub, "category", { label: "CB  METRO", cents: -200 }))!;
  assert.deepEqual([s.text, s.model], ["Transport", "nocturne-depenses-v1"]);
  assert.equal(f.asked.at(-1)!.body.prompt, "CB METRO | -2,00 €");
  f.says = () => "Une catégorie inventée";
  assert.equal(await suggest(hub, "category", { label: "x", cents: 1 }), null, "an unknown category is not a suggestion");
  f.delay = 200;
  const t = Date.now();
  assert.equal(await suggest(hub, "category", { label: "x", cents: 1 }, { timeoutMs: 40 }), null);
  assert.ok(Date.now() - t < 150, "never blocks its caller");
  f.delay = 0;
  assert.equal(judge(db, s.id, "corrected", "Courses"), true);
  assert.equal(judge(db, "absent", "kept"), false);
  assert.deepEqual(sets.rows("d").at(-1)!.answer, "Courses");
  [line] = loop.lines();
  assert.equal(line!.fresh, 1);

  // A second version that does worse is not used.
  const worse = await loop.again(one.line);
  f.finish(worse.id, () => "Loisirs");
  f.says = (_, prompt) => (/METRO|TRAIN/.test(prompt) ? "Transport" : "Courses");
  const settle = async () => {
    for (let i = 0; i < 12; i++) await loop.move(await loop.state());
  };
  await settle();
  [line] = loop.lines();
  assert.equal(line!.active, one.id);
  assert.ok(score("previous")! > score("lora")!);
  assert.equal(events.at(-1)!.type, "lab.version_refused");

  // A better one is installed and takes over; the way back stays.
  const better = await loop.again(one.line);
  f.finish(better.id, (_, right) => right);
  await settle();
  [line] = loop.lines();
  assert.equal(line!.active, better.id);
  assert.equal(line!.versions.length, 3);
  assert.equal(line!.versions[2]!.installed, "nocturne-depenses-v1");
  assert.equal(events.at(-1)!.type, "lab.version_active");
  loop.use(one.id);
  assert.equal(loop.lines()[0]!.active, one.id);
  const p = loop.paper(better.id)!;
  assert.ok(p.rows.every((r) => r.said.lora!.score === 1));
});

test("at night: only when there is something new, once, and when the machine rests", async () => {
  const { db, hub, f } = bench();
  const loop = new Loop(hub);
  db.prepare("INSERT INTO lab_datasets (id, name, test_share, created_at, updated_at) VALUES ('d', 'x', 0.2, '', '')").run();
  new Sets(db).add("d", spend(30));
  const one = await loop.train({ datasetId: "d", base: "b", name: "nuit", steps: 30, lr: 2e-4, rank: 8 });
  f.finish(one.id, (_, r) => r);
  const night = new Date(2030, 0, 5, 3);
  db.prepare("UPDATE lab_lines SET nightly = 1, min_new = 10").run();
  assert.equal(await loop.night(await loop.state(), night), null, "nothing new");
  new Sets(db).add("d", spend(60).slice(30));
  assert.equal(await loop.night(await loop.state(), new Date(2030, 0, 5, 14)), null, "not in the day");
  const id = await loop.night(await loop.state(), night);
  assert.ok(id);
  assert.equal(f.sent.get(id)!.gentle, true);
  assert.equal(f.sent.get(id)!.steps, 60, "twice the examples, twice the steps");
  f.finish(id, (_, r) => r);
  assert.equal(await loop.night(await loop.state(), night), null, "once a night");
  const s = f.state();
  assert.equal(quiet(s, 3), null);
  assert.ok(quiet({ ...s, gpu: { ...s.gpu!, temp: 80 } }, 3));
  assert.ok(quiet({ ...s, gpu: { ...s.gpu!, busy: 0.6 } }, 3));
  assert.ok(quiet({ ...s, gpu: { ...s.gpu!, by: [{ kind: "other", name: "jeu", used: 3e9 }] } }, 3));
  assert.ok(quiet({ ...s, load: 0.8 }, 3));
  assert.ok(quiet({ ...s, gpu: null }, 3));
});

test("records pay once a day in each world, and the challenge is the same all day", async () => {
  const { db, call } = await api();
  const c = challengeOf("2030-01-05");
  assert.deepEqual(c, challengeOf("2030-01-05"));
  assert.notEqual(c.seed, challengeOf("2030-01-06").seed);
  const r = { world: "circuit", score: 2, generation: 12, seed: 5 };
  assert.deepEqual((await call("POST", "/api/lab/records", r)).json(), { best: true, previous: null, xp: 10 });
  assert.deepEqual((await call("POST", "/api/lab/records", { ...r, score: 1 })).json(), { best: false, previous: 2, xp: 0 });
  assert.deepEqual((await call("POST", "/api/lab/records", { ...r, score: 3 })).json(), { best: true, previous: 2, xp: 0 });
  assert.equal((await call("POST", "/api/lab/records", { ...r, challenge: true, seed: 1 })).statusCode, 409);
  const all = (await call("GET", "/api/lab/records")).json();
  assert.equal(all.best[0].score, 3);
  assert.equal((await call("POST", "/api/lab/records", { world: all.challenge.world, seed: all.challenge.seed, score: 4, generation: 9, challenge: true })).statusCode, 200);
  assert.equal((await call("GET", "/api/lab/records")).json().challenge.best.score, 4);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM lab_records").get() as { n: number }).n, 2);
});

test("over HTTP: what acts on the server needs the admin mode; an answer comes word by word", async () => {
  const real = globalThis.fetch;
  let part = 0;
  globalThis.fetch = (async (url: string) => {
    const { pathname } = new URL(url);
    if (pathname === "/lab/play") return new Response('{"id":"p1"}');
    if (pathname === "/lab/play/p1") return new Response(JSON.stringify(part++ ? { words: [{ t: "jour" }], done: true, error: null, stats: { tokens: 2 } } : { words: [{ t: "Bon", p: 0.9 }], done: false }));
    return new Response("{}");
  }) as typeof fetch;
  try {
    const { db, call, admin } = await api();
    db.exec("INSERT INTO lab_lines (id, name, base, steps, lr, rank, created_at) VALUES ('l', 'x', 'b', 10, 0.0002, 8, '')");
    for (const [m, u, b] of [["POST", "/api/lab/unload", {}], ["POST", "/api/lab/lines/l/train", {}], ["PATCH", "/api/lab/lines/l", { nightly: true }], ["POST", "/api/lab/runs/x/exam", { model: "qwen2.5:7b" }]] as const) assert.equal((await call(m, u, b)).statusCode, 403, u);
    admin();
    assert.equal((await call("PATCH", "/api/lab/lines/l", { nightly: true })).statusCode, 200);
    assert.equal((await call("POST", "/api/lab/runs/x/exam", { model: "qwen2.5:7b" })).statusCode, 404);
    assert.equal(((await call("GET", "/api/lab/lines")).json() as LabLines).lines[0]!.nightly, true);
    assert.equal((await call("PUT", "/api/lab/jobs/ask", { line: "absent" })).statusCode, 404);
    assert.equal((await call("PUT", "/api/lab/jobs/ask", { line: "l" })).json().line.name, "x");
    assert.deepEqual((await call("POST", "/api/lab/jobs/ask/suggest", { prompt: "Salut" })).json(), { suggestion: null });
    assert.equal((await call("POST", "/api/lab/jobs/ask/suggest", { label: "Salut" })).statusCode, 400);
    assert.equal((await call("PUT", "/api/lab/jobs/ask", { line: null })).json().line, null);
    const r = await call("POST", "/api/lab/play", { model: "qwen2.5:7b", prompt: "Salut" });
    assert.deepEqual(r.body.trim().split("\n").map((l) => JSON.parse(l)), [{ words: [{ t: "Bon", p: 0.9 }] }, { words: [{ t: "jour" }] }, { error: null, stats: { tokens: 2 } }]);
  } finally {
    globalThis.fetch = real;
  }
});
