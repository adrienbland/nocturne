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
import { Forge, type AgentHeads } from "../src/services/forge.js";
import { Journal, type AgentCommit } from "../src/services/forge-journal.js";
import { buildNote, plain, userNotes } from "../src/services/forge-note.js";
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
  assert.deepEqual(settings, { enabled: true, root: "Obsidian", folder: "Logs_Dev/Journal", time: "23:30", excluded: [] });
  for (const [m, u, b] of [
    ["PUT", "/api/forge/projects/app/preview", { config: CONFIG }],
    ["POST", "/api/forge/projects/app/previews", { branch: "x" }],
    ["POST", "/api/forge/previews/x/stop", undefined],
    ["GET", "/api/forge/projects/app/workspace", undefined],
    ["POST", "/api/forge/projects/app/workspace", undefined],
    ["DELETE", "/api/forge/projects/app/workspace", undefined],
    ["PUT", "/api/forge/journal/settings", { ...settings, folder: "Ailleurs" }],
  ] as const) {
    const r = await closed.call(m, u, b);
    assert.deepEqual([r.statusCode, r.json().needsAdmin], [403, true], `${m} ${u}`);
  }
  assert.equal((await closed.call("PUT", "/api/forge/journal/settings", { ...settings, time: "22:00", excluded: ["old"] })).statusCode, 200);
  assert.ok(!closed.agent.calls.some((c) => c.method === "POST"));

  const { agent, call, app } = await api({ AUTH_DISABLED: "true" });
  await call("GET", "/api/forge/projects");
  assert.equal((await call("POST", "/api/forge/projects/app/previews", { branch: "x" })).statusCode, 400, "no settings yet");
  const bad = [{ dockerfile: "../x" }, { dockerfile: "/x" }, { context: "-x" }, { port: 99999 }, { memory: 1 }, { env: { "A-B": "x" } }, { env: { A: "x\ny" } }];
  for (const b of bad) assert.equal((await call("PUT", "/api/forge/projects/app/preview", { config: { ...CONFIG, ...b } })).statusCode, 400, JSON.stringify(b));
  assert.equal((await call("PUT", "/api/forge/projects/app/preview", { config: CONFIG })).statusCode, 200);
  assert.equal((await call("POST", "/api/forge/projects/app/previews", { branch: "feat/x" })).statusCode, 200);
  const sent = JSON.parse(agent.calls.find((c) => c.url === "/forge/preview")!.body);
  assert.deepEqual([sent.repo, sent.branch, sent.config.env], ["app", "feat/x", { A: "1" }]);
  assert.equal((await call("GET", "/api/forge/projects/app/workspace")).json().password, "pw");
  for (const folder of ["../x", "a/../b", ".obsidian", "a/.b"]) assert.equal((await call("PUT", "/api/forge/journal/settings", { ...settings, folder })).statusCode, 400, folder);
  assert.equal((await call("POST", "/api/forge/journal/write", { date: localDateMinus(-1) })).statusCode, 400);
  const actions = ((await call("GET", "/api/audit")).json() as { action: string }[]).map((a) => a.action);
  for (const a of ["preview.config", "preview.start"]) assert.ok(actions.includes(a), a);
  assert.equal((await call("POST", "/api/forge/projects/app/summary")).statusCode, 503, "no model");
  assert.ok(localDate());
  await Promise.all([app.close(), closed.app.close()]);
  agent.srv.close();
  closed.agent.srv.close();
});
