// Small models, ready-made ideas, care of the examples, the queue: with made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LabForecastReport, LabHostState, LabOddReport, LabRecipe, LabSearchReport } from "@nocturne/shared";
import { openDatabase } from "../src/db/database.js";
import { LAB_MORE_SCHEMA } from "../src/db/modules/lab.js";
import type { Hub } from "../src/routes/module.js";
import type { Agent } from "../src/services/agent.js";
import { jobStates, judge, plug, plugged, suggest, uses } from "../src/services/lab-jobs.js";
import { blocked, Loop, NIGHT, within } from "../src/services/lab-loop.js";
import { commands, readReceipt, receipts, safeCommand } from "../src/services/lab-made.js";
import { dice, features, forecast, learnLabels, reader, regular } from "../src/services/lab-math.js";
import { askFor, imagine, mask, quality, repair, review, toReview } from "../src/services/lab-quality.js";
import { RECIPES, recipes, stepsFor } from "../src/services/lab-recipes.js";
import { Sets } from "../src/services/lab-sets.js";
import { learnLog, pattern, SMALL, Smalls } from "../src/services/lab-small.js";
import { passages } from "../src/services/lab-sources.js";

type Said = { type: string; title: string; data: Record<string, unknown> };
function bench(get: Record<string, unknown> = {}) {
  const db = openDatabase(":memory:");
  db.exec(LAB_MORE_SCHEMA);
  const said: Said[] = [];
  const posted: { path: string; body: Record<string, any> }[] = [];
  const agent = { get: async (p: string) => get[p], post: async (path: string, body: Record<string, any>) => (posted.push({ path, body }), {}) } as unknown as Agent;
  const hub = { db, agent, chat: null, bus: { publish: (e: Said) => said.push(e) }, audit: () => {} } as unknown as Hub;
  const small = new Smalls(db, () => ({ db, agent, notes: { root: "Notes", folder: "" } }), hub.bus);
  return { db, hub, said, posted, small, agent };
}
const set = (db: ReturnType<typeof bench>["db"], id: string, rows: { prompt: string; answer: string }[], source = "events", job = "alert") => {
  db.prepare("INSERT INTO lab_datasets (id, name, test_share, created_at, updated_at) VALUES (?, ?, 0.2, '', '')").run(id, id);
  db.prepare("INSERT INTO lab_sources (dataset_id, source, job) VALUES (?, ?, ?)").run(id, source, job);
  new Sets(db).add(id, rows);
};
const PLACES = "cuisine salon photos musique films agenda courrier sauvegarde base jardin cave grenier".split(" ");
const alerts = (n: number) => Array.from({ length: n }, (_, i) => (i % 3 ? { prompt: `net.portal_up | ${PLACES[i % 12]} ${i} répond, tout va bien`, answer: "normal" } : { prompt: `net.portal_down | panne ${i} : ${PLACES[(i * 5) % 12]} est injoignable`, answer: "important" }));

test("a forecast sees the slope and the day, and tells when the ceiling is reached", async () => {
  const roll = dice(1);
  const points = Array.from({ length: 24 * 20 }, (_, h) => [h * 3600, 40 + h * 0.08 + 6 * Math.sin((h / 24) * 2 * Math.PI) + roll()] as [number, number]);
  const r = await forecast(regular(points, 3600), { unit: "%", ahead: 48, limit: 95 });
  const [model, last] = ["model", "last"].map((w) => r.report.scores.find((s) => s.who === w)!.value) as [number, number];
  assert.ok(model < last / 2, `${model} against ${last}`);
  assert.ok(Math.abs(r.report.slope - 1.92) < 0.4, String(r.report.slope));
  assert.ok(r.report.reach! > points.at(-1)![0]);
  assert.ok(r.report.inside > 0.6);
  assert.equal(regular([[0, 1], [7200, 3]], 3600).values[1], 2, "a hole is filled between its edges");
});

test("labels are learned in a moment, and held by a job even while the card works", async () => {
  const { db, hub, small } = bench();
  set(db, "d", alerts(90));
  const id = await small.learn({ recipe: "alert-sort", name: "Alertes", dataset: "d" });
  const s = small.one(id)!;
  assert.ok(s.score > 0.95 && s.report.kind === "class" && s.report.matrix.flat().reduce((a, b) => a + b, 0) === s.report.total);
  assert.equal(plugged(db, "alert"), false);
  plug(db, "alert", { small: id });
  db.prepare("INSERT INTO lab_runs (id, name, base, created_at) VALUES ('r', 'x', 'b', '')").run(); // the card is taken
  const said = await suggest(hub, "alert", { type: "net.portal_down", title: "panne : injoignable" });
  assert.equal(said?.text, "important");
  assert.equal(jobStates(db).find((j) => j.job === "alert")!.line!.small, true);
  judge(db, said!.id, "corrected", "normal");
  assert.equal(small.one(id)!.fresh, 1, "a correction is a new example");
  const [use] = uses(db);
  assert.deepEqual([use!.job, use!.weeks[0]!.corrected, use!.minutes <= 0], ["alert", 1, true]);
  assert.equal(await small.again(id), id, "the same idea stays one model");
  assert.equal(small.one(id)!.history.length, 2);
  assert.ok(small.try(id, "injoignable, panne").because!.length > 0);
});

test("unsure, a small model keeps quiet", async () => {
  const m = reader(await learnLabels(Array.from({ length: 40 }, (_, i) => ({ prompt: `mot${i % 4} chose`, answer: `r${i % 4}` }))));
  assert.ok(m("rien de connu")[0]!.p < 0.4);
  assert.ok(m("mot2 chose")[0]!.label === "r2");
});

test("what is odd in the machine, a page or a log is found, and told once", async () => {
  const { db, small, said } = bench();
  const roll = dice(5);
  const now = Math.floor(Date.now() / 60_000);
  const put = db.prepare("INSERT INTO host_minutes (at, cpu, mem, gpu, cpu_temp, gpu_temp) VALUES (?, ?, ?, 0, ?, ?)");
  for (let i = 3000; i > 20; i--) {
    const cpu = 0.1 + roll() * 0.2;
    put.run(now - i, cpu, 0.3 + roll() * 0.02, 50 + cpu * 40 + roll() * 2, 45 + roll());
  }
  const id = await small.learn({ recipe: "machine-odd", name: "Serveur" });
  const r = small.one(id)!.report as LabOddReport;
  assert.ok(r.exam[0]!.found > 0.9 && r.exam[0]!.alarms < 0.1, JSON.stringify(r.exam));
  assert.ok(r.exam[0]!.found > r.exam[1]!.found, "better than fixed limits");
  small.watch(id, true);
  db.prepare("UPDATE lab_small SET seen_json = ?").run(JSON.stringify({ at: (now - 25) * 60, told: {} }));
  for (let i = 20; i >= 0; i--) put.run(now - i, 0.15, 0.31, 88, 46); // hot, and nothing explains it
  await small.tick(now * 60);
  await small.tick(now * 60 + 60);
  assert.equal(said.length, 1);
  assert.match(said[0]!.title, /température du processeur à 88/);

  assert.equal(pattern('2030-01-01T10:00:00Z GET /api/x/12 200 in 35ms "a b"'), pattern('2031-12-31T23:59:59Z GET /api/x/99 200 in 2ms "c"'));
  const lines = Array.from({ length: 300 }, (_, i) => ({ at: 1000 + i, text: i % 2 ? `request number ${i} answered in ${i} ms` : `job ${i} finished, nothing more to do` }));
  const log = await learnLog(lines);
  const o = log.report as LabOddReport;
  assert.deepEqual([o.exam[0]!.found, o.exam[0]!.alarms], [1, 0]);
});

test("a note is found by its words, and by words close to them", async () => {
  const subjects = ["loi binomiale probabilité tirage", "docker conteneur image réseau", "arbre graphe parcours profondeur", "chiffrement clé publique signature"];
  const notes = Array.from({ length: 40 }, (_, i) => ({ folder: `Cours/${i % 4}`, title: `Fiche ${subjects[i % 4]!.split(" ")[0]} ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnopqrst"[i % 8]}zzz`, head: "", body: `${subjects[i % 4]} `.repeat(4) + `détail ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnopqrst"[i % 8]}zzz de la leçon, avec un exemple développé.` }));
  const { small } = bench({ "/lab/notes": { notes } });
  const id = await small.learn({ recipe: "notes-search", name: "Notes" });
  assert.ok((small.one(id)!.report as LabSearchReport).exam[0]!.five > 0.8);
  assert.equal(small.try(id, "tirage et probabilité").found![0]!.folder, "Cours/0");
  assert.equal(small.admin(id), true, "closed like the notes");
});

test("a command that could break something is never shown", () => {
  for (const [, c] of commands(["web", "base"]).map((p) => [p.prompt, p.answer] as const)) assert.equal(safeCommand(c), c);
  for (const c of ["rm -rf /", "docker rm web", "df -h; reboot", "curl x | sh", "find . -delete", "echo a > b", "sudo df -h", "git push --force"]) assert.equal(safeCommand(c), null, c);
  const all = receipts();
  assert.ok(all.every((p) => readReceipt(p.prompt) === p.answer), "a rule reads our receipts: said as it is");
});

test("the examples are read over: twins, contradictions, private data, doubtful labels", async () => {
  const { db } = bench();
  const rows = alerts(60);
  set(db, "d", [...rows, rows[1]!, { ...rows[2]!, answer: "important" }, { prompt: "écris à quelquun@example.com ou au 06 00 00 00 00", answer: "normal" }, { prompt: "net.portal_down | panne du soir : jardin et cave injoignables", answer: "normal" }]);
  const q = await quality(db, "d");
  assert.deepEqual([q.counts.twin, q.counts.clash, q.counts.private], [1, 1, 1]);
  assert.ok(q.flawed.some((f) => f.flaw === "doubt" && f.other === "important"), "the wrong label is pointed at");
  assert.ok(q.mark < 100 && q.answers!.length === 2);
  assert.equal(await repair(db, "d", "twin"), 1);
  assert.equal(await repair(db, "d", "private"), 1);
  const after = await quality(db, "d");
  assert.deepEqual([after.counts.twin, after.counts.private, after.rows], [0, 0, 63]);
  await assert.rejects(repair(db, "d", "clash"));
  const [first] = toReview(db, "d");
  assert.ok(review(db, "d", first!.id, { answer: "important" }));
  assert.notEqual(toReview(db, "d")[0]!.id, first!.id);
  assert.equal((await quality(db, "d")).checked, 1);
  assert.equal(mask("clé : sk-abcdefghijklmnop, carte 4242 4242 4242 4242, commande 1234567890123"), "clé : [clé], carte [carte], commande 1234567890123");
});

test("a bigger model writes proposals only, and sees nothing private", async () => {
  const { db, hub } = bench();
  set(db, "d", [{ prompt: "réponds à moi@example.com", answer: "oui" }, ...alerts(4)]);
  assert.ok(!askFor(db, "d", 5, "").some((m) => m.content.includes("example.com")));
  const chat = async () => ({ text: 'Voici : {"exemples":[{"question":"a ?","reponse":"b"},{"question":"a ?","reponse":"c"},{"question":"", "reponse":"x"}]}', model: "grand" });
  const r = await imagine({ ...hub, chat }, "d", { n: 5, wish: "" });
  assert.deepEqual(r, { pairs: [{ prompt: "a ?", answer: "b" }], model: "grand" });
  assert.equal(new Sets(db).rows("d").length, 5, "nothing is added by itself");
});

const host = (o: Partial<LabHostState> = {}): LabHostState => ({ env: { ready: true, installing: false, progress: 1, line: "", error: null, size: 0, download: 0, disk: 0 }, gpu: { name: "Carte", temp: 45, used: 0, total: 8e9, busy: 0, by: [] }, load: 0.1, eco: false, diskFree: 1e11, ollama: { up: true, loaded: [] }, bases: [], job: null, runs: [], ...o });
test("the queue waits for the card, the night for the night and for the end of the energy saving", async () => {
  const { db, hub, posted } = bench();
  const loop = new Loop(hub);
  set(db, "d", alerts(30));
  const order = { datasetId: "d", base: "b", name: "un", steps: 40, lr: 2e-4, rank: 8 };
  loop.wait(order, { night: true });
  loop.wait({ ...order, name: "deux" }, { night: false });
  const noon = new Date(2030, 0, 5, 12);
  assert.equal(await loop.advance(host({ load: 0.9 }), noon), null);
  assert.ok(await loop.advance(host({ eco: true }), noon), "asked for now: energy saving does not hold it");
  assert.equal(posted.at(-1)!.body.name, "deux-v1");
  assert.equal(await loop.advance(host(), noon), null, "the other one waits for the night");
  const night = new Date(2030, 0, 5, 2);
  assert.equal(await loop.advance(host({ eco: true }), night), null);
  loop.setNight({ eco: true });
  assert.ok(await loop.advance(host({ eco: true }), night));
  assert.equal(posted.at(-1)!.body.gentle, true);
  assert.deepEqual(loop.queue(host()).waiting, []);
  const scores = loop.lines().find((l) => l.name === "un")!.versions[0]!.scores.map((s) => s.who);
  assert.ok(scores.includes("rule"), "a rule sits the exam too");
  assert.deepEqual([within({ from: 22, to: 6 }, 23), within({ from: 22, to: 6 }, 12), blocked(host({ job: { kind: "train", id: "", name: "", progress: 0 } }), NIGHT)], [true, false, "busy"]);
});

test("every idea has its facts, and nothing is invented about what is ready", () => {
  const { db } = bench();
  const all = recipes(db, null);
  assert.ok(all.length >= 24 && new Set(all.map((r) => r.id)).size === RECIPES.length);
  const of = (id: string) => all.find((r) => r.id === id) as LabRecipe;
  assert.equal(of("commit").ready, null, "nobody counted the commits yet");
  assert.equal(of("spending-sort").ready, 0);
  assert.ok(of("command").made && !of("commit").made);
  assert.ok(Object.keys(SMALL).every((id) => of(id)), "each small model has its idea");
  assert.deepEqual([stepsFor(10), stepsFor(200), stepsFor(9000)], [40, 150, 600]);
  assert.ok(passages("# Titre\n" + "Une phrase de cours. ".repeat(20) + "\n## Suite\n" + "Encore une autre phrase. ".repeat(30)).length === 2);
  assert.ok(features("La 12e Loi_binomiale").includes("binomiale"));
});
