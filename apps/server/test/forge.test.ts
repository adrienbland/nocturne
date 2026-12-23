import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { localDate, localDateMinus } from "../src/lib/time.js";
import { AgentError, type Agent } from "../src/services/agent.js";
import type { Chat } from "../src/services/ai.js";
import { EventBus } from "../src/services/events.js";
import { Forgejo } from "../src/services/forge-forgejo.js";
import { branchMatches, health, minutesFromCommits } from "../src/services/forge-health.js";
import { Forge, type AgentHeads } from "../src/services/forge.js";
import { EditedNote, Journal, type AgentCommit } from "../src/services/forge-journal.js";
import { buildNote, plain, userNotes, weekDays, weekOf } from "../src/services/forge-note.js";
import { ForgeStore } from "../src/services/forge-store.js";

const at = (day: string, time = "10:00:00") => new Date(`${day}T${time}`).toISOString();
let n = 0;
const commit = (repo: string, date: string, subject: string, over: Partial<AgentCommit> = {}): AgentCommit => ({
  repo,
  hash: (++n).toString(16).padStart(40, "0"),
  branch: "main",
  date,
  subject,
  body: "",
  files: ["src/a.ts"],
  ...over,
});

/** The agent as an object: commits, heads, previews and notes in memory. */
function agentStub() {
  const s = {
    commits: [] as AgentCommit[],
    heads: [] as AgentHeads[],
    previews: [] as object[],
    notes: new Map<string, string>(),
    foreign: new Set<string>(),
    posts: [] as [string, Record<string, unknown>][],
    down: false,
    refuse: null as AgentError | null,
  };
  const agent = {
    token: "",
    get: async (path: string, q: Record<string, string> = {}) => {
      if (s.down) throw new Error("ECONNREFUSED");
      if (path === "/forge/commits") return s.commits.filter((c) => Date.parse(c.date) >= Date.parse(q.since!));
      if (path === "/forge/heads") return s.heads;
      if (path === "/forge/previews") return { host: null, max: 6, items: s.previews };
      if (path === "/forge/note") {
        const text = s.notes.get(q.name!) ?? null;
        return { text, sha: text && String(text.length), foreign: s.foreign.has(q.name!) };
      }
      throw new AgentError("not found", 404);
    },
    post: async (path: string, b: Record<string, unknown>) => {
      if (s.refuse) throw s.refuse;
      s.posts.push([path, b]);
      if (path === "/forge/note") s.notes.set(b.name as string, b.text as string);
      return { id: "x", state: "queued" };
    },
  } as unknown as Agent;
  return { s, agent };
}
function setup(chat: Chat | null = null) {
  const db = openDatabase(":memory:");
  const store = new ForgeStore(db);
  const bus = new EventBus(db);
  const { s, agent } = agentStub();
  const journal = new Journal({ db, store, bus, agent, chat, log: () => undefined });
  const types = () => bus.list({ limit: 200 }).map((e) => e.type);
  return { db, store, bus, s, agent, journal, forge: new Forge(store, bus, agent), types };
}

test("note: frontmatter, 3 to 5 links, plain commit text, and what is under Notes survives a rewrite", () => {
  const project = (title: string) => ({
    name: title,
    title,
    summary: null,
    commits: [{ hash: "abcdef0123", branch: "main", subject: "Corrige [[x]] et <b> #tag #12", date: "" }],
  });
  const one = buildNote({ date: "2030-01-02", projects: [{ ...project("App"), summary: "Un tri." }] });
  assert.match(one, /^---\ntype: journal-dev\nprojet:\n {2}- "App"\nstatut: auto\ndate: 2030-01-02\ntags:\n/);
  assert.match(one, /aliases:\n {2}- "Journal dev du 2 janvier 2030"\n---\n/);
  assert.match(one, /## App\n\nUn tri\.\n\n- `abcdef0` Corrige \\\[\\\[x\\\]\\\] et \\<b> \\#tag #12 \(main\)/);
  const links = (t: string) => t.match(/\[\[[^\]]+\]\]/g) ?? [];
  assert.deepEqual(links(one), ["[[Index Logs Dev]]", "[[Tableau de bord]]", "[[App]]"]);
  assert.equal(links(buildNote({ date: "2030-01-02", projects: ["A", "B", "C", "D", "E"].map(project) })).length, 5);

  const mine = `${one}À revoir demain.\r\n\n## Idées\n- une piste\n`;
  const again = buildNote({ date: "2030-01-02", projects: [project("Autre")], previous: mine });
  assert.ok(again.endsWith("## Notes\nÀ revoir demain.\r\n\n## Idées\n- une piste\n"));
  assert.equal(buildNote({ date: "2030-01-02", projects: [project("Autre")], previous: again }), again, "stable");
  assert.equal(userNotes("rien"), null);

  const trap = buildNote({ date: "2030-01-02", projects: [{ ...project("Notes"), summary: "x\n## Notes\ny" }], previous: "## Notes\nà moi" });
  assert.equal(trap.match(/^## Notes$/gm)?.length, 1, "neither a title nor a summary can pass for the user's part");
  assert.equal(userNotes(trap), "à moi");
  assert.equal(plain("a  b\nc"), "a b c");
});

test("journal: one day only, excluded and rebased commits left out, summaries reused, note kept when the model fails", async () => {
  let asked = 0;
  let broken = false;
  const chat: Chat = async (m) => {
    asked++;
    if (broken) throw new Error("away");
    assert.ok(!m[1]!.content.includes("Hier"));
    return { text: "## **Titre**\n- Le tri marche.", model: "m" };
  };
  const { journal, s, store, types } = setup(chat);
  store.ensure(["app", "secret"]);
  store.update("app", { title: "Mon app" });
  journal.setSettings({ ...journal.settings(), excluded: ["secret"] });
  const day = "2030-01-02";
  const c = commit("app", at(day), "Ajoute le tri");
  s.commits = [c, { ...c, hash: "f".repeat(40), branch: "rebased" }, commit("app", at("2030-01-01", "23:59:00"), "Hier"), commit("secret", at(day), "Chut")];
  const e = (await journal.write(day))!;
  assert.deepEqual([e.commits, e.path, e.projects.map((p) => p.title)], [1, "Logs_Dev/Journal/2030-01-02_Journal.md", ["Mon app"]]);
  const text = s.notes.get("2030-01-02_Journal.md")!;
  assert.ok(text.includes("Titre Le tri marche.") && !text.includes("Chut"));
  await journal.write(day);
  assert.equal(asked, 1, "same commits: the model is not asked again");

  s.commits.push(commit("app", at(day, "11:00:00"), "Encore"));
  broken = true;
  s.notes.set("2030-01-02_Journal.md", `${text}gardé`);
  assert.equal((await journal.write(day))!.projects[0]!.summary, null);
  assert.ok(s.notes.get("2030-01-02_Journal.md")!.endsWith("## Notes\ngardé"));
  assert.equal(await journal.write("2030-01-05"), null, "no commit, no note");
  s.foreign.add("2030-01-02_Journal.md");
  await assert.rejects(journal.write(day), /pas été créée par Nocturne/);
  assert.equal(types().filter((t) => t === "journal.written").length, 3);
});

test("journal schedule: at the set time, once; missed days caught up, 7 at most; late commits added; a failure is retried", async () => {
  const { journal, s, store } = setup();
  const days = () => journal.entries().map((e) => e.date).sort();
  for (let d = 1; d <= 28; d++) s.commits.push(commit("app", at(`2030-01-${String(d).padStart(2, "0")}`), `Jour ${d}`));
  const tick = (day: string, time: string) => journal.tick(new Date(`${day}T${time}`));
  await tick("2030-01-03", "12:00:00");
  assert.deepEqual(days(), [], "the past is not written at the first start");
  await tick("2030-01-03", "23:30:00");
  await tick("2030-01-03", "23:31:00");
  assert.deepEqual(days(), ["2030-01-03"]);
  assert.equal(s.posts.length, 1);

  s.commits.push(commit("app", at("2030-01-03", "23:50:00"), "Tard"));
  await tick("2030-01-04", "00:01:00");
  assert.equal(journal.entries()[0]!.commits, 2, "between the note and midnight");
  await tick("2030-01-04", "00:02:00");
  assert.equal(s.posts.length, 2);

  await tick("2030-01-20", "09:00:00");
  assert.deepEqual(days().slice(1), [13, 14, 15, 16, 17, 18, 19].map((d) => `2030-01-${d}`));

  s.down = true;
  await assert.rejects(tick("2030-01-20", "23:30:00"));
  assert.match(journal.lastError()!, /ECONNREFUSED/);
  s.down = false;
  await tick("2030-01-20", "23:31:00");
  assert.ok(!days().includes("2030-01-20"), "waits 10 minutes");
  await tick("2030-01-20", "23:41:00");
  assert.ok(days().includes("2030-01-20"));
  assert.equal(journal.lastError(), null);

  journal.setSettings({ ...journal.settings(), enabled: false });
  await tick("2030-01-22", "23:41:00");
  assert.ok(!days().includes("2030-01-22"));
  assert.equal(store.state("journal.last"), "2030-01-20");
});

test("journal: a note changed by hand is never rewritten by itself, and the user can still decide", async () => {
  const { journal, s, db } = setup();
  const day = "2030-01-02";
  const name = `${day}_Journal.md`;
  s.commits = [commit("app", at(day), "Un")];
  await journal.write(day);
  const wrote = s.notes.get(name)!;

  // Under "Notes", or only line ends: still ours.
  s.notes.set(name, `${wrote.replaceAll("\n", "\r\n")}à moi`);
  assert.equal((await journal.draft(day)).state, "auto");
  s.commits.push(commit("app", at(day, "11:00:00"), "Deux"));
  assert.equal((await journal.write(day))!.edited, false);
  assert.match(s.notes.get(name)!, /Deux[\s\S]*## Notes\nà moi$/);

  // A word changed above, or the heading taken away: left alone, by the button and by the clock.
  for (const change of [(t: string) => t.replace("- `", "- fait : `"), (t: string) => t.replace("## Notes", "## Mes idées")]) {
    db.prepare("UPDATE forge_journal SET edited = 0").run();
    const mine = change(s.notes.get(name)!);
    s.notes.set(name, mine);
    s.commits.push(commit("app", at(day, "12:00:00"), "Trois"));
    await assert.rejects(journal.write(day), EditedNote);
    assert.equal(s.notes.get(name), mine);
    assert.equal(journal.entries()[0]!.edited, true);
    const d = await journal.draft(day);
    assert.deepEqual([d.state, d.current], ["edited", mine]);
    // Read, then replaced on purpose.
    await journal.writeText(day, { text: d.text, sha: d.sha });
    assert.deepEqual([journal.entries()[0]!.edited, s.notes.get(name)], [false, d.text]);
  }
  await assert.rejects(journal.writeText(day, { text: wrote, sha: "old" }), /a changé dans le coffre/);
  await assert.rejects(journal.writeText(day, { text: "# rien", sha: String(s.notes.get(name)!.length) }), /en-tête/);

  // The user's own words count as theirs from then on.
  const d = await journal.draft(day);
  await journal.writeText(day, { text: d.text.replace("Un", "Le premier pas"), sha: d.sha });
  s.commits.push(commit("app", at(day, "13:00:00"), "Quatre"));
  await assert.rejects(journal.write(day), EditedNote);

  // Written before this protection existed: compared with what was written then. Unknown: the user's.
  db.prepare("UPDATE forge_journal SET body_sha = NULL, edited = 0, projects_json = ?").run(JSON.stringify([{ name: "app", title: "app", summary: null, commits: [{ hash: "1234567", branch: "main", subject: "x", date: "" }] }]));
  s.notes.set(name, buildNote({ date: day, projects: [{ name: "app", title: "app", summary: null, commits: [{ hash: "1234567", branch: "main", subject: "x", date: "" }] }] }));
  assert.equal((await journal.draft(day)).state, "auto");
  db.prepare("DELETE FROM forge_journal").run();
  assert.equal((await journal.draft(day)).state, "edited");
});

test("journal: tasks and focus are told, projects chosen, summaries asked once then again on demand; weeks and search", async () => {
  let asked = 0;
  const { journal, s, store, db } = setup(async () => ({ text: `Résumé ${++asked}.`, model: "m" }));
  store.ensure(["app", "doc"]);
  const day = "2030-01-02";
  s.commits = [commit("app", at(day), "Écran d'accueil")];
  const t = store.addTask("doc", "Relire le plan", 2);
  store.moveTask(t.id, "done");
  db.prepare("UPDATE forge_tasks SET done_at = ?").run(at(day, "15:00:00"));
  db.prepare("INSERT INTO focus_sessions (id, stat, started_at, ends_at, minutes, status, local_date) VALUES ('f', 'forge', ?, ?, 50, 'completed', ?)").run(at(day), at(day), day);
  assert.equal(store.tieFocus("nope", "app"), false);
  assert.equal(store.tieFocus("f", "app"), true);

  const d = await journal.draft(day);
  assert.deepEqual(d.projects.map((p) => [p.name, p.commits, p.tasks, p.focus, p.summary]), [["app", 1, 0, 50, false], ["doc", 0, 1, 0, false]]);
  assert.match(d.text, /^1 commit, 1 tâche finie et 50 min de concentration sur 2 projets\./m);
  assert.match(d.text, /- Tâche finie : Relire le plan/);
  assert.equal(asked, 0, "a draft asks nothing");
  assert.ok(!(await journal.draft(day, ["app"])).text.includes("Relire"));
  assert.ok((await journal.summaries(day, undefined, false)).text.includes("Résumé 1."));
  await journal.summaries(day, undefined, false);
  assert.equal(asked, 1);
  assert.ok((await journal.summaries(day, undefined, true)).text.includes("Résumé 2."));

  const only = await journal.draft(day, ["app"]);
  await journal.writeText(day, { text: only.text, sha: only.sha, only: ["app"] });
  assert.deepEqual([journal.entries()[0]!.edited, journal.entries()[0]!.projects.length], [true, 1]);

  assert.equal(journal.search("ACCUEIL ecran").length, 1);
  assert.equal(journal.search("resume 2").length, 1);
  assert.equal(journal.search("accueil absent").length, 0);

  assert.deepEqual([weekOf("2030-01-02"), weekOf("2029-12-31"), weekOf("2027-01-01"), weekDays("2030-W01")![6], weekDays("2030-W60")], ["2030-W01", "2030-W01", "2026-W53", "2030-01-06", null]);
  const w = (await journal.writeWeek("2030-W01"))!;
  assert.deepEqual([w.from, w.to, w.path, w.summary], ["2029-12-31", "2030-01-06", "Logs_Dev/Journal/2030-W01_Journal.md", "Résumé 3."]);
  const text = s.notes.get("2030-W01_Journal.md")!;
  assert.match(text, /# Semaine 1, du 31 décembre au 6 janvier 2030/);
  assert.match(text, /\[\[2030-01-02_Journal\|/);
  s.notes.set("2030-W01_Journal.md", text.replace("Résumé 3", "Ma semaine"));
  await assert.rejects(journal.writeWeek("2030-W01"), EditedNote);
});

test("journal of the week: on Sunday at the set time, once, only when asked for", async () => {
  const { journal, s, store } = setup();
  s.commits = [commit("app", at("2030-01-08"), "Mardi")];
  const tick = (d: string, t: string) => journal.tick(new Date(`${d}T${t}`));
  const weeks = () => journal.weeks().map((w) => w.week);
  await tick("2030-01-13", "23:40:00");
  assert.deepEqual(weeks(), []);
  journal.setSettings({ ...journal.settings(), weekly: true });
  store.setState("journal.week.last", "2030-W01");
  await tick("2030-01-13", "23:00:00");
  assert.deepEqual(weeks(), []);
  await tick("2030-01-13", "23:41:00");
  await tick("2030-01-14", "08:00:00");
  assert.deepEqual(weeks(), ["2030-W02"]);
  assert.equal(store.state("journal.week.last"), "2030-W02");
});

test("health, time from commits, and branch patterns", () => {
  const now = Date.parse("2030-03-01T12:00:00Z");
  const repo = { name: "app", branch: "feat/x", main: "main", dirty: 3, ahead: 0, behind: 0, hasRemote: false, slug: null, last: { hash: "1", subject: "", date: "2030-02-01", branch: "main" }, activity: {} };
  const branch = (name: string, date: string, ahead: number) => ({ branch: name, hash: "1", date, subject: "", main: name === "main", ahead, behind: 0, unpushed: 0 });
  const base = { repo, branches: [branch("main", "2029-01-01", 0), branch("feat/x", "2030-02-28", 1), branch("old", "2030-01-01", 2), branch("fini", "2030-02-20", 0)], containers: [], tasks: [], insight: null, outdated: null };
  assert.deepEqual(health(base, "2030-03-01", now).map((h) => [h.id, h.n, h.names[0]]), [["dirty", 3, undefined], ["noRemote", 1, undefined], ["stale", 1, "old"], ["merged", 1, "fini"]]);
  assert.deepEqual(health({ ...base, repo: null }, "2030-03-01", now).map((h) => h.id), ["gone"]);

  const c = (t: string) => ({ date: `2030-01-02T${t}Z` });
  assert.equal(minutesFromCommits([c("10:00:00"), c("10:40:00"), c("15:00:00")], 0), 25 + 40 + 25);
  assert.equal(minutesFromCommits([c("10:00:00")], Date.parse("2030-01-03")), 0);

  const m = (p: string | undefined, b: string) => branchMatches(p, b, "main");
  assert.deepEqual([m(undefined, "main"), m("", "feat/a"), m("feat/*", "feat/a"), m("feat/*", "fix/a"), m("feat/*, !feat/draft-*", "feat/draft-1"), m("!wip", "feat/a"), m("main", "main"), m("a.c", "abc")], [false, true, true, false, false, true, true, false]);
});

test("Forgejo: tried before it is kept, encrypted, never sent back nor to another address", async () => {
  const db = openDatabase(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "nct-fj-"));
  const sent: Record<string, unknown>[] = [];
  let refuse = false;
  const agent = {
    post: async (_p: string, b: Record<string, unknown>) => {
      sent.push(b);
      if (refuse) throw new AgentError("Forgejo refuse ce jeton.", 400);
      return b.op === "test" ? { login: "ada" } : [];
    },
  } as unknown as Agent;
  const f = new Forgejo(db, dir, agent);
  assert.throws(() => f.ask("repos"), /pas encore connecté/);
  await assert.rejects(f.connect("http://forge.example.com"), /jeton/);
  refuse = true;
  await assert.rejects(f.connect("http://forge.example.com", "sesame-1234"), /refuse/);
  assert.equal(f.status().token, false);
  refuse = false;
  assert.deepEqual(await f.connect("http://forge.example.com/", " sesame-1234 "), { url: "http://forge.example.com", token: true, login: "ada" });
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM app_state").all()).includes("sesame"));
  await f.ask("push", { url: "http://evil.example.com", token: "x", op: "test", repo: "app" });
  assert.deepEqual(sent.at(-1), { url: "http://forge.example.com", token: "sesame-1234", op: "push", repo: "app" });
  await assert.rejects(f.connect("http://evil.example.com"), /jeton/, "the token in place does not follow to another address");
  f.forget();
  assert.deepEqual(new Forgejo(db, dir, agent).status(), { url: null, token: false, login: null });
});

test("new commits: silent the first time, announced once, not again after a rebase", async () => {
  const { forge, s, bus } = setup();
  const now = Date.parse("2030-01-05T12:00:00Z");
  s.commits = [commit("app", "2030-01-05T09:00:00Z", "Ancien")];
  await forge.watchCommits(["app"], now);
  assert.equal(bus.list({ type: "git.commit" }).length, 0);
  const c = commit("app", "2030-01-05T11:00:00Z", "Neuf", { branch: "feat/x" });
  s.commits.push(c, commit("cloned", "2030-01-05T08:00:00Z", "Histoire"));
  await forge.watchCommits(["app", "cloned"], now);
  s.commits[1] = { ...c, hash: "a".repeat(40) };
  await forge.watchCommits(["app", "cloned"], now);
  const events = bus.list({ type: "git.commit" });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0]!.data, { repo: "app", branch: "feat/x", hash: c.hash, subject: "Neuf" });
});

test("pushes, builds and releases: silent the first time, then told once in full sentences", async () => {
  const { db, store, bus } = setup();
  store.ensure(["app"]);
  const now = Date.now();
  const iso = (ago: number) => new Date(now - ago).toISOString();
  let pushes: object[] = [];
  let runs: object[] = [];
  let releases: object[] = [];
  const asked: string[] = [];
  const agent = {
    get: async (path: string) => {
      asked.push(path);
      if (path === "/forge/overview") return { repos: [{ name: "app", slug: "ada/app" }], containers: [] };
      if (path === "/forge/pushes") return pushes;
      if (path === "/forge/gh-runs") return { runs };
      if (path === "/forge/gh-releases") return releases;
      throw new AgentError("not found", 404);
    },
  } as unknown as Agent;
  const told: string[] = [];
  const forge = new Forge(store, bus, agent, (t) => told.push(t));
  const run = (id: number, conclusion: string | null, over = {}) => ({ id, attempt: 1, workflow: "Tests", branch: "main", url: `https://github.com/ada/app/actions/runs/${id}`, status: conclusion ? "completed" : "in_progress", conclusion, createdAt: iso(60_000), updatedAt: iso(1000), ...over });
  const titles = () => bus.list({ limit: 50 }).map((e) => `${e.type} ${e.title}`).reverse();

  pushes = [{ repo: "app", remote: "origin", branch: "main", hash: "a", at: iso(5000), count: 2, url: "https://github.com/ada/app.git" }];
  runs = [run(1, "failure")];
  releases = [{ id: 1, tag: "v0.9", at: iso(1000), url: "u", draft: false }];
  await forge.watchPushes(now);
  await forge.watchGithub(now);
  assert.deepEqual(titles(), []);

  await forge.watchPushes(now);
  assert.deepEqual(titles(), ["git.push app : 2 commits poussés sur main."]);
  assert.deepEqual(bus.list({ type: "git.push" })[0]!.data, { repo: "app", branch: "main", count: 2, url: "https://github.com/ada/app/commits/main", remote: "origin" });
  assert.deepEqual(told, ["Push sur app"]);
  pushes = [];

  // The push makes GitHub looked at again without waiting.
  runs = [run(5, "success", { updatedAt: iso(24 * 3_600_000) }), run(4, "cancelled"), run(3, "failure"), run(2, "success"), run(1, "failure")];
  releases = [{ id: 3, tag: "v2", at: iso(0), url: "u", draft: true }, { id: 2, tag: "v1.0", at: iso(1000), url: "https://github.com/ada/app/releases/tag/v1.0", draft: false }, ...releases];
  await forge.watchGithub(now + 1000);
  await forge.watchGithub(now + 2000);
  assert.deepEqual(titles().slice(1), ["build.done app : « Tests » a réussi sur main.", "build.failed app : « Tests » a échoué sur main.", "release.published app : la version v1.0 est publiée."]);
  assert.deepEqual(bus.list({ type: "build.failed" })[0]!.data, { repo: "app", branch: "main", url: "https://github.com/ada/app/actions/runs/3", workflow: "Tests", run: 3 });
  // Run again, it is a new result.
  runs = [run(3, "success", { attempt: 2 }), ...runs.slice(3)];
  await forge.watchGithub(now + 3000);
  assert.equal(titles().length, 5);

  // Quiet: every ten minutes only.
  const n = asked.filter((p) => p === "/forge/gh-runs").length;
  await forge.watchGithub(now + 11 * 60_000);
  await forge.watchGithub(now + 13 * 60_000);
  assert.equal(asked.filter((p) => p === "/forge/gh-runs").length, n + 1);
  db.close();
});

test("automatic previews: recent non-main branches of the projects that asked, once per commit; the end is announced once", async () => {
  const { forge, store, s, bus } = setup();
  store.ensure(["app", "quiet"]);
  const config = { dockerfile: "Dockerfile", context: ".", port: 80, memory: 512, buildArgs: {}, env: {}, auto: true };
  store.setPreview("app", config);
  store.setPreview("quiet", { ...config, auto: false });
  const now = Date.now();
  const head = (branch: string, hash: string, hours: number) => ({ branch, hash, date: new Date(now - hours * 3_600_000).toISOString(), subject: "" });
  const heads = [
    { repo: "app", main: "main", heads: [head("main", "m1", 1), head("feat/new", "n1", 2), head("feat/old", "o1", 30), head("feat/live", "l2", 40)] },
    { repo: "quiet", main: "main", heads: [head("feat/q", "q1", 1)] },
  ];
  const p = (id: string, branch: string, commitId: string, state: string, live = true) => ({
    id,
    repo: "app",
    branch,
    commit: commitId,
    subject: "",
    state,
    error: null,
    queuedAt: "",
    startedAt: "",
    finishedAt: state === "building" ? null : new Date().toISOString(),
    live: live ? { commit: commitId, port: 4300, startedAt: "", expiresAt: "" } : null,
  });
  s.previews = [p("a", "feat/live", "l1", "running")];
  s.refuse = new AgentError("full", 409);
  await forge.autoPreviews(heads, now);
  s.refuse = null;
  await forge.autoPreviews(heads, now);
  await forge.autoPreviews(heads, now);
  const built = s.posts.map(([, b]) => b);
  assert.deepEqual(built.map((b) => b.branch), ["feat/new", "feat/live"]);
  assert.ok(!("auto" in (built[0]!.config as object)));

  s.previews = [p("a", "feat/live", "l2", "building")];
  await forge.previews();
  s.previews = [p("a", "feat/live", "l2", "failed", false)];
  await forge.previews();
  await forge.previews();
  assert.deepEqual(bus.list({ type: "preview." }).map((e) => e.type), ["preview.failed", "preview.ready"]);
});

test("project summary: only the facts are sent, one paragraph is kept with its date", async () => {
  const { forge, store, s } = setup();
  store.ensure(["app"]);
  store.update("app", { goal: "Trier vite" });
  store.addTask("app", "Écrire la doc", 1);
  s.down = true;
  let sent = "";
  const r = await forge.summarize("app", async (m) => ((sent = m[1]!.content), { text: "Un.\n\nDeux. Trois.", model: "m" }));
  assert.ok(sent.includes("Trier vite") && sent.includes("Écrire la doc (prioritaire)") && sent.includes("Tâches finies :\naucune"));
  assert.equal(r.text, "Un. Deux. Trois.");
  assert.deepEqual([store.project("app")!.summary, store.project("app")!.summaryAt], [r.text, r.at]);
});

function httpAgent() {
  const calls: { method: string; url: string; body: string }[] = [];
  const repo = (name: string, date: string, slug: string | null) => ({
    name,
    branch: "main",
    main: "main",
    dirty: 2,
    ahead: 1,
    behind: 0,
    hasRemote: Boolean(slug),
    slug,
    last: { hash: "1", subject: `Dernier de ${name}`, date, branch: "main" },
    activity: {},
  });
  const srv = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      calls.push({ method: req.method!, url: req.url!, body: b });
      res.setHeader("content-type", "application/json");
      const out = (x: unknown) => void res.end(JSON.stringify(x));
      const path = req.url!.split("?")[0];
      if (path === "/forge/overview")
        return out({ repos: [repo("old", "2030-01-01T10:00:00Z", null), repo("app", "2030-01-02T10:00:00+01:00", "ada/app")], containers: [{ name: "app-db", image: "db", state: "running", status: "Up", repo: "app" }] });
      if (path === "/forge/repo") return out({ branches: [], branchCount: 0, commits: [{ hash: "1", branch: "main", date: "2030-01-02", author: "Ada", subject: "Ajoute le tri" }], dockerfiles: ["Dockerfile"] });
      if (path === "/forge/previews") return out({ host: null, max: 6, items: [] });
      if (path === "/forge/workspaces") return out({ host: null, items: [] });
      if (path === "/forge/workspace" && req.method === "GET") return out({ host: null, state: "running", port: 4350, password: "pw" });
      if (path === "/forge/roots") return out(["Obsidian"]);
      if (path === "/github/runs") return out([{ displayTitle: "CI", status: "completed", conclusion: "failure", workflowName: "ci", headBranch: "main", createdAt: "2030-01-02", url: "https://example.com" }]);
      out({ id: "x", state: "queued" });
    });
  }).listen(0);
  return { srv, calls, url: `http://127.0.0.1:${(srv.address() as { port: number }).port}` };
}
async function api(env: Record<string, string>) {
  const agent = httpAgent();
  const config = loadConfig({ NODE_ENV: "test", WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-f-")), AGENT_URL: agent.url, AGENT_TOKEN: "t".repeat(32), ...env });
  const db = openDatabase(":memory:");
  const app = await buildApp(config, db, { logger: false });
  let headers = {};
  if (env.AUTH_PASSWORD_HASH) headers = { authorization: `Bearer ${(await app.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token}` };
  const call = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: object) => app.inject({ method, url, headers, body });
  return { agent, app, call, db };
}
const CONFIG = { dockerfile: "docker/Dockerfile", context: ".", port: 80, memory: 512, buildArgs: {}, env: { A: "1" }, auto: false };

test("projects: sorted by last commit, edited, tasks ordered and paid once, light summary, cached CI", async () => {
  const { agent, app, call } = await api({ AUTH_DISABLED: "true" });
  const list = (await call("GET", "/api/forge/projects")).json();
  assert.deepEqual(list.projects.map((p: { name: string }) => p.name), ["app", "old"]);
  assert.equal(list.projects[0].containers[0].name, "app-db");

  assert.equal((await call("PATCH", "/api/forge/projects/app", { title: "Mon app", goal: "Trier", status: "paused", links: [{ label: "Site", url: "https://example.com" }] })).statusCode, 200);
  assert.equal((await call("PATCH", "/api/forge/projects/app", { links: [{ label: "x", url: "javascript:alert(1)" }] })).statusCode, 400);
  assert.equal((await call("PATCH", "/api/forge/projects/nope", { title: "x" })).statusCode, 404);

  const add = async (title: string) => (await call("POST", "/api/forge/projects/app/tasks", { title })).json().id as string;
  const [a, b, c] = [await add("A"), await add("B"), await add("C")];
  const order = (await call("PUT", "/api/forge/projects/app/tasks/order", { ids: [c, a, "other"] })).json();
  assert.deepEqual(order.map((t: { title: string }) => t.title), ["C", "A", "B"]);
  await call("PATCH", `/api/forge/tasks/${b}`, { priority: 1 });
  const forgeXp = async () => (await call("GET", "/api/rpg")).json().stats.forge;
  assert.equal((await call("POST", `/api/forge/tasks/${b}/toggle`)).json().rpg.deltaXp, 20);
  assert.equal(await forgeXp(), 20);
  assert.equal((await call("POST", `/api/forge/tasks/${b}/toggle`)).json().rpg.deltaXp, -20);
  assert.equal(await forgeXp(), 0);
  await call("POST", `/api/forge/tasks/${b}/toggle`);
  assert.equal(await forgeXp(), 20);
  assert.equal((await call("POST", "/api/forge/tasks/nope/toggle")).statusCode, 404);

  const d = (await call("GET", "/api/forge/projects/app")).json();
  assert.deepEqual(
    [d.project.title, d.project.goal, d.project.status, d.project.openTasks, d.dockerfiles],
    ["Mon app", "Trier", "paused", 2, ["Dockerfile"]],
  );
  assert.deepEqual(d.tasks.map((t: { title: string; done: boolean; priority: number }) => [t.title, t.done, t.priority]), [["C", false, 2], ["A", false, 2], ["B", true, 1]]);
  assert.equal((await call("GET", "/api/forge/projects/nope")).statusCode, 404);

  // The board: columns, dates and milestones.
  const m = (await call("POST", "/api/forge/projects/app/milestones", { title: "Version 1", due: "2030-02-01" })).json();
  assert.equal((await call("PATCH", `/api/forge/tasks/${a}`, { milestone: m.id, due: "2020-01-31", notes: "voir le plan" })).json().milestone, m.id);
  assert.equal((await call("PATCH", `/api/forge/tasks/${a}`, { milestone: "nope" })).statusCode, 404);
  assert.equal((await call("PATCH", `/api/forge/tasks/${a}`, { due: "demain" })).statusCode, 400);
  const moved = (await call("POST", `/api/forge/tasks/${a}/move`, { state: "doing", ids: [a] })).json();
  assert.deepEqual([moved.task.state, moved.rpg], ["doing", null]);
  let board = (await call("GET", "/api/forge/projects/app")).json();
  assert.deepEqual(board.tasks.map((t: { title: string; state: string }) => [t.title, t.state]), [["A", "doing"], ["C", "todo"], ["B", "done"]]);
  assert.deepEqual([board.milestones[0].tasks, board.milestones[0].tasksDone], [1, 0]);
  assert.ok(board.health.some((h: { id: string; names: string[] }) => h.id === "late" && h.names[0] === "A"));
  assert.equal(board.insight, null, "an old agent says nothing about it");
  assert.equal((await call("POST", `/api/forge/tasks/${a}/move`, { state: "done" })).json().rpg.deltaXp, 20);
  assert.equal((await call("POST", `/api/forge/tasks/${a}/move`, { state: "done" })).json().rpg, null, "paid once");
  await call("POST", `/api/forge/tasks/${a}/move`, { state: "todo" });
  assert.equal((await call("PATCH", `/api/forge/milestones/${m.id}`, { done: true })).json().doneAt !== null, true);
  await call("DELETE", `/api/forge/milestones/${m.id}`);
  board = (await call("GET", "/api/forge/projects/app")).json();
  assert.deepEqual([board.milestones.length, board.tasks.find((t: { id: string }) => t.id === a).milestone], [0, null]);

  await call("PATCH", "/api/forge/projects/old", { hidden: true });
  const sum = (await call("GET", "/api/forge/summary")).json();
  assert.deepEqual(sum, {
    projects: [{ name: "app", title: "Mon app", lastCommitAt: "2030-01-02T10:00:00+01:00", lastSubject: "Dernier de app", dirty: 2, ahead: 1, openTasks: 2 }],
    openTasks: 2,
  });

  await call("GET", "/api/forge/ci");
  assert.equal((await call("GET", "/api/forge/ci")).json().app.conclusion, "failure");
  assert.equal(agent.calls.filter((x) => x.url.startsWith("/github/runs")).length, 1);

  // The agent goes away: what Nocturne knows is still there.
  agent.srv.closeAllConnections();
  await new Promise((r) => agent.srv.close(r));
  await new Promise((r) => setTimeout(r, 5100));
  const off = (await call("GET", "/api/forge/projects")).json();
  assert.deepEqual([off.agent, off.projects.length, off.projects.find((p: { name: string }) => p.name === "app").openTasks], [false, 2, 2]);
  assert.equal((await call("GET", "/api/forge/projects/app")).statusCode, 200);
  await app.close();
});

test("previews, workspaces and the journal's folder need the admin mode; settings are checked; actions are audited", async () => {
  const closed = await api({ AUTH_PASSWORD_HASH: hashPassword("pw") });
  await closed.call("GET", "/api/forge/projects");
  const settings = (await closed.call("GET", "/api/forge/journal")).json().settings;
  assert.deepEqual(settings, { enabled: true, root: "Obsidian", folder: "Logs_Dev/Journal", time: "23:30", excluded: [], tasks: true, focus: true, weekly: false });
  for (const [m, u, b] of [
    ["PUT", "/api/forge/projects/app/preview", { config: CONFIG }],
    ["POST", "/api/forge/projects/app/previews", { branch: "x" }],
    ["POST", "/api/forge/previews/x/stop", undefined],
    ["GET", "/api/forge/projects/app/workspace", undefined],
    ["POST", "/api/forge/projects/app/workspace", undefined],
    ["DELETE", "/api/forge/projects/app/workspace", undefined],
    ["PUT", "/api/forge/journal/settings", { ...settings, folder: "Ailleurs" }],
    ["POST", "/api/forge/projects/app/workspace/extend", { hours: 2 }],
    ["POST", "/api/forge/previews/x/extend", { hours: 2 }],
    ["GET", "/api/forge/previews/x/output", undefined],
    ["POST", "/api/forge/previews/clean", undefined],
    ["POST", "/api/forge/projects", { name: "neuf" }],
    ["GET", "/api/forge/projects/app/tree", undefined],
    ["GET", "/api/forge/projects/app/file?path=a.js", undefined],
    ["PUT", "/api/forge/projects/app/file", { path: "a.js", text: "", sha: null }],
    ["POST", "/api/forge/projects/app/playground", { paths: ["a.js"] }],
    ["PUT", "/api/forge/projects/app/commands", { commands: [] }],
    ["POST", "/api/forge/projects/app/runs", { script: "dev" }],
    ["GET", "/api/forge/runs/x/log", undefined],
    ["POST", "/api/forge/runs/x/stop", undefined],
    ["POST", "/api/forge/projects/app/outdated", undefined],
    ["PUT", "/api/forge/forgejo", { url: "http://forge.example.com", token: "sesame-1234" }],
    ["DELETE", "/api/forge/forgejo", undefined],
    ["POST", "/api/forge/forgejo/publish", { project: "app", name: "app" }],
    ["POST", "/api/forge/forgejo/push", { project: "app", slug: "ada/app" }],
    ["POST", "/api/forge/forgejo/mirror", { github: "ada/app" }],
    ["POST", "/api/forge/forgejo/sync", { slug: "ada/app" }],
    ["POST", "/api/forge/git/app", { action: "push" }],
    ["GET", "/api/forge/git/app/hunks?path=a.js", undefined],
    ["GET", "/api/forge/git/app/stash?ref=stash@%7B0%7D", undefined],
    ["POST", "/api/forge/github/ada/app", { action: "rerun", id: 1 }],
    ["GET", "/api/forge/github/ada/app/diffs/1", undefined],
    ["GET", "/api/forge/github/ada/app/jobs/1", undefined],
  ] as const) {
    const r = await closed.call(m, u, b);
    assert.deepEqual([r.statusCode, r.json().needsAdmin], [403, true], `${m} ${u}`);
  }
  assert.equal((await closed.call("PUT", "/api/forge/journal/settings", { ...settings, time: "22:00", excluded: ["old"] })).statusCode, 200);
  assert.ok(!closed.agent.calls.some((c) => c.method === "POST"));
  closed.db.prepare("UPDATE forge_projects SET preview_json = ? WHERE name = 'app'").run(JSON.stringify(CONFIG));
  assert.deepEqual((await closed.call("GET", "/api/forge/projects/app")).json().preview, { ...CONFIG, env: {}, locked: true }, "the variables stay out");

  const { agent, call, app } = await api({ AUTH_DISABLED: "true" });
  await call("GET", "/api/forge/projects");
  for (const [u, b] of [
    ["/api/forge/git/app", { action: "gc" }],
    ["/api/forge/git/app", { action: "resolve", path: "/etc/passwd" }],
    ["/api/forge/github/ada/app", { action: "repo-delete" }],
    ["/api/forge/github/ada/app", { action: "dispatch", id: 1, ref: "main", inputs: { "a b": "c" } }],
  ] as const)
    assert.equal((await call("POST", u, b)).statusCode, 400, JSON.stringify(b));
  assert.equal((await call("GET", "/api/forge/github/ada/app/secrets")).statusCode, 404);
  assert.equal((await call("GET", "/api/forge/previews/nope/shot")).statusCode, 404);
  assert.equal((await call("POST", "/api/forge/projects/app/previews", { branch: "x" })).statusCode, 400, "no settings yet");
  const bad = [{ dockerfile: "../x" }, { dockerfile: "/x" }, { context: "-x" }, { port: 99999 }, { memory: 1 }, { env: { "A-B": "x" } }, { env: { A: "x\ny" } }];
  for (const b of bad) assert.equal((await call("PUT", "/api/forge/projects/app/preview", { config: { ...CONFIG, ...b } })).statusCode, 400, JSON.stringify(b));
  assert.equal((await call("PUT", "/api/forge/projects/app/preview", { config: CONFIG })).statusCode, 200);
  assert.equal((await call("POST", "/api/forge/projects/app/previews", { branch: "feat/x" })).statusCode, 200);
  const sent = JSON.parse(agent.calls.find((c) => c.url === "/forge/preview")!.body);
  assert.deepEqual((await call("GET", "/api/forge/projects/app")).json().preview, CONFIG);
  assert.deepEqual([sent.repo, sent.branch, sent.config.env], ["app", "feat/x", { A: "1" }]);
  assert.equal((await call("GET", "/api/forge/projects/app/workspace")).json().password, "pw");
  for (const folder of ["../x", "a/../b", ".obsidian", "a/.b"]) assert.equal((await call("PUT", "/api/forge/journal/settings", { ...settings, folder })).statusCode, 400, folder);
  assert.equal((await call("POST", "/api/forge/journal/write", { date: localDateMinus(-1) })).statusCode, 400);

  // Commands: only what the project has; the kept ones go as they were written.
  await call("PUT", "/api/forge/projects/app/commands", { commands: [{ label: "Tests", dir: ".", argv: ["npm", "test"] }] });
  assert.equal((await call("POST", "/api/forge/projects/app/runs", { command: "Autre" })).statusCode, 400);
  assert.equal((await call("POST", "/api/forge/projects/app/runs", { command: "Tests" })).statusCode, 200);
  assert.deepEqual(JSON.parse(agent.calls.filter((c) => c.url === "/forge/run").at(-1)!.body), { label: "Tests", dir: ".", argv: ["npm", "test"], repo: "app" });
  assert.equal((await call("POST", "/api/forge/projects/app/runs", { script: "dev", dir: "../x" })).statusCode, 400);
  assert.equal((await call("POST", "/api/forge/projects/app/workspace", { dir: "apps/web" })).statusCode, 200);
  assert.equal(JSON.parse(agent.calls.filter((c) => c.url === "/forge/workspace").at(-1)!.body).dir, "apps/web");
  assert.equal((await call("GET", "/api/forge/projects/app/file?path=/etc/passwd")).statusCode, 400);
  assert.equal((await call("GET", "/api/forge/forgejo/repos")).statusCode, 409, "not connected yet");
  assert.match((await call("GET", `/api/forge/qr?url=${encodeURIComponent("http://example.com:4300")}`)).body, /^<svg/);
  assert.equal((await call("GET", "/api/forge/qr?url=javascript:alert(1)")).statusCode, 400);
  assert.equal((await call("GET", "/api/forge/journal/2030-W60/draft")).statusCode, 400);

  // The playground's runs keep the files as they were.
  const code = (await call("POST", "/api/code/projects", { name: "Essai", lang: "python" })).json().project;
  await call("PUT", `/api/code/projects/${code.id}/file`, { path: "main.py", content: "print(1)" });
  const run = { lang: "python", entry: "main.py", stdin: "", exitCode: 0, ms: 12, output: "1" };
  const runId = (await call("POST", `/api/forge/code/${code.id}/runs`, run)).json().id;
  assert.deepEqual((await call("GET", `/api/forge/code/${code.id}/runs`)).json().map((r: { output: string }) => r.output), ["1"]);
  assert.equal(typeof (await call("GET", `/api/forge/code-runs/${runId}`)).json()["main.py"], "string");
  for (let i = 0; i < 32; i++) await call("POST", `/api/forge/code/${code.id}/runs`, run);
  assert.equal((await call("GET", `/api/forge/code/${code.id}/runs`)).json().length, 30);
  assert.equal((await call("POST", "/api/forge/code/nope/runs", run)).statusCode, 404);
  const actions = ((await call("GET", "/api/audit")).json() as { action: string }[]).map((a) => a.action);
  for (const a of ["preview.config", "preview.start", "project.commands", "project.run", "workspace.start"]) assert.ok(actions.includes(a), a);
  assert.equal((await call("POST", "/api/forge/projects/app/summary")).statusCode, 503, "no model");
  assert.ok(localDate());
  await Promise.all([app.close(), closed.app.close()]);
  agent.srv.close();
  closed.agent.srv.close();
});
