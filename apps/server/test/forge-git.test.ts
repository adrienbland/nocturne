import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** agent/forge-git.mjs on temporary repositories and agent/forge-github.mjs with a pretend gh. */
const load = (f: string) => import(new URL(`../../../agent/${f}`, import.meta.url).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const [mod, gitMod, hubMod]: any[] = await Promise.all([load("forge.mjs"), load("forge-git.mjs"), load("forge-github.mjs")]);

class Bad extends Error {
  constructor(
    msg: string,
    readonly status = 400,
  ) {
    super(msg);
  }
}
const base = realpathSync(mkdtempSync(join(tmpdir(), "nct-git-")));
const DEV = join(base, "dev");
mkdirSync(DEV);
writeFileSync(join(base, "gitconfig"), "[user]\n\tname = Ada\n\temail = ada@example.com\n[init]\n\tdefaultBranch = main\n");
const env: Record<string, string> = { PATH: process.env.PATH!, HOME: base, GIT_CONFIG_GLOBAL: join(base, "gitconfig"), GIT_TERMINAL_PROMPT: "0", AGENT_TOKEN: "agent-secret", AGENT_FORGE_STATE: join(base, "state") };
const asked: string[][] = [];
let answer: (args: string[]) => string | Error = () => "null";
const run = (cmd: string, args: string[], o: { cwd?: string; env?: Record<string, string> } = {}) => {
  if (cmd === "gh") {
    asked.push(args);
    const a = answer(args);
    return Promise.resolve(a instanceof Error ? { ok: false, code: 1, stdout: "", stderr: a.message } : { ok: true, code: 0, stdout: a, stderr: "" });
  }
  return new Promise((res) => execFile(cmd, args, { cwd: o.cwd, env: { ...env, ...o.env } }, (err, stdout, stderr) => res({ ok: !err, code: 0, stdout: String(stdout), stderr: String(stderr) })));
};
const repoPath = (n: string) => {
  if (typeof n !== "string" || !/^[\w.-]+$/.test(n)) throw new Bad("bad repo");
  if (!existsSync(join(DEV, n, ".git"))) throw new Bad("not a repo", 404);
  return join(DEV, n);
};
mod.init({ env, noTimers: true, run, git: (n: string, a: string[], o: object = {}) => run("git", a, { cwd: repoPath(n), ...o }), Bad, DEV, ROOTS: [], repoPath, okRef: () => true });
const get = (p: string, q: Record<string, string> = {}) => mod.handle("GET", `/forge/${p}`, q, async () => ({}));
const post = (p: string, b: unknown = {}) => mod.handle("POST", `/forge/${p}`, {}, async () => b);
const git = (action: string, b: object = {}, repo = "app") => post("git", { repo, action, ...b });
const sh = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: join(DEV, repo), env, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
const write = (f: string, text: string, repo = "app") => writeFileSync(join(DEV, repo, f), text);
const read = (f: string) => readFileSync(join(DEV, "app", f), "utf8");
const commit = (f: string, text: string, msg: string) => (write(f, text), sh("app", "add", "-A"), sh("app", "commit", "-qm", msg));
const state = () => get("git-state", { repo: "app" });

const remote = join(base, "remote.git");
execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote], { env });
mkdirSync(join(DEV, "app"));
sh("app", "init", "-q");
const TEN = Array.from({ length: 30 }, (_, i) => `ligne ${i + 1}`);
commit("a.txt", `${TEN.join("\n")}\n`, "Premier");
sh("app", "remote", "add", "origin", remote);

test("push: the branch starts to follow, and what was pushed is told once, from the terminal too", async () => {
  const before = Date.now() - 5000;
  await git("push");
  assert.equal(sh("app", "rev-parse", "--abbrev-ref", "@{u}"), "origin/main");
  commit("b.txt", "b\n", "Deux");
  commit("b.txt", "bb\n", "Trois");
  sh("app", "push", "-q");
  const all = await get("pushes", { since: new Date(before).toISOString() });
  assert.equal(all.length, 1);
  assert.deepEqual([all[0].repo, all[0].branch, all[0].remote, all[0].count], ["app", "main", "origin", 3]);
  assert.deepEqual(await get("pushes", { since: new Date(Date.now() + 5000).toISOString() }), []);
  // A fetch is not a push.
  sh("app", "fetch", "-q");
  assert.equal((await get("pushes", { since: new Date(before).toISOString() })).length, 1);
});

test("the last commit is changed only while it is mine alone", async () => {
  await assert.rejects(git("amend", { message: "Autre" }), /déjà poussé/);
  await assert.rejects(git("undo"), /déjà poussé/);
  commit("c.txt", "c\n", "Quatre");
  await git("amend", { message: "Quatre, mieux dit" });
  assert.equal((await state()).last.message, "Quatre, mieux dit");
  await git("undo");
  assert.equal(sh("app", "status", "--porcelain"), "A  c.txt", "the work stays, ready to commit");
  sh("app", "commit", "-qm", "Quatre");
  await git("revert", { hash: sh("app", "rev-parse", "HEAD") });
  assert.equal(existsSync(join(DEV, "app/c.txt")), false);
  await git("push");
});

test("one part of a file at a time, and only the part that was seen", async () => {
  const lines = [...TEN];
  lines[1] = "DEUX";
  lines[25] = "VINGT-SIX";
  write("a.txt", `${lines.join("\n")}\n`);
  const { hunks } = await get("git-hunks", { repo: "app", path: "a.txt" });
  assert.equal(hunks.length, 2);
  await git("hunk", { path: "a.txt", how: "stage", hunk: hunks[0].id });
  assert.match(sh("app", "diff", "--cached"), /\+DEUX/);
  assert.doesNotMatch(sh("app", "diff", "--cached"), /VINGT-SIX/);
  await assert.rejects(git("hunk", { path: "a.txt", how: "stage", hunk: hunks[0].id }), /vient de changer/);
  const staged = await get("git-hunks", { repo: "app", path: "a.txt", staged: "1" });
  await git("hunk", { path: "a.txt", how: "unstage", hunk: staged.hunks[0].id });
  assert.equal(sh("app", "diff", "--cached"), "");
  const again = (await get("git-hunks", { repo: "app", path: "a.txt" })).hunks;
  await git("hunk", { path: "a.txt", how: "discard", hunk: again[1].id });
  assert.match(read("a.txt"), /DEUX/);
  assert.doesNotMatch(read("a.txt"), /VINGT-SIX/);
  await assert.rejects(git("hunk", { path: "../x", how: "stage", hunk: "0" }), /refusée/);
});

test("stashes: put aside, looked at, taken back; a list that moved is refused", async () => {
  write("neuf.txt", "neuf");
  await git("stash", { message: "essai" });
  assert.ok(!existsSync(join(DEV, "app", "neuf.txt")), "a new file is put aside too");
  const [s] = (await state()).stashes;
  assert.match(s.subject, /essai/);
  assert.match((await get("git-stash", { repo: "app", ref: s.ref })).text, /\+DEUX/);
  await assert.rejects(git("stash-pop", { stash: s.ref, hash: "0".repeat(40) }), /vient de changer/);
  await git("stash-pop", { stash: s.ref, hash: s.hash });
  assert.match(read("a.txt"), /DEUX/);
  assert.equal(read("neuf.txt"), "neuf");
  sh("app", "clean", "-fq");
  sh("app", "checkout", "-q", "--", "a.txt");
});

test("a conflict: named, settled file by file, continued or abandoned", async () => {
  await git("branch", { name: "feat/x" });
  commit("a.txt", "chez x\n", "x");
  sh("app", "switch", "-q", "main");
  commit("a.txt", "chez main\n", "m");
  await assert.rejects(git("merge", { name: "feat/x" }), /Conflit/);
  let s = await state();
  assert.deepEqual([s.operation, s.conflicts], ["merge", ["a.txt"]]);
  await assert.rejects(git("continue"), /Il reste des conflits/);
  await assert.rejects(git("resolve", { path: "a.txt" }), /marques de conflit/);
  await git("abort");
  assert.equal((await state()).operation, null);
  await assert.rejects(git("merge", { name: "feat/x" }));
  await git("resolve", { path: "a.txt", side: "theirs" });
  assert.equal(read("a.txt"), "chez x\n");
  await git("continue");
  s = await state();
  assert.deepEqual([s.operation, s.conflicts], [null, []]);
  assert.ok(s.branches.find((b: { name: string }) => b.name === "feat/x").merged);
});

test("branches and tags; a branch whose commits are nowhere else needs a clear yes", async () => {
  await git("branch", { name: "suite" });
  await git("branch", { name: "suite-deux" });
  commit("s.txt", "s\n", "s");
  await git("branch", { name: "suite-trois" });
  assert.equal((await state()).branches.find((b: { name: string }) => b.name === "suite-deux").merged, false, "the start of the current branch, not merged");
  sh("app", "switch", "-q", "main");
  await git("branch-delete", { name: "suite" });
  for (const name of ["suite-trois", "suite-deux"]) await git("branch-delete", { name, force: true });
  await assert.rejects(git("branch-delete", { name: "main", force: true }), /principale/);
  await git("branch-rename", { name: "feat/x", to: "feat/y" });
  await git("branch-delete", { name: "feat/y" });
  await git("branch", { name: "essai/@types+1", stay: true });
  assert.equal(sh("app", "branch", "--show-current"), "main");
  sh("app", "switch", "-q", "essai/@types+1");
  commit("z.txt", "z\n", "seul");
  await git("push", { name: "essai/@types+1" });
  sh("app", "switch", "-q", "main");
  sh("app", "update-ref", "-d", "refs/remotes/origin/essai/@types+1");
  sh("app", "branch", "--unset-upstream", "essai/@types+1");
  await assert.rejects(git("branch-delete", { name: "essai/@types+1" }), /nulle part ailleurs/);
  await git("branch-delete", { name: "essai/@types+1", force: true });
  sh("app", "fetch", "-q");
  await git("track", { name: "origin/essai/@types+1" });
  assert.equal(sh("app", "branch", "--show-current"), "essai/@types+1");
  sh("app", "switch", "-q", "main");
  await git("remote-delete", { name: "essai/@types+1" });
  await git("tag", { name: "v1.0", message: "Première version" });
  await git("tag-push", { name: "v1.0" });
  assert.equal((await state()).tags[0].subject, "Première version");
  assert.match(execFileSync("git", ["tag"], { cwd: remote, env }).toString(), /v1\.0/);
  for (const name of ["-D", "a..b", "a b", "", "x~1", "a:b", "@{0}", "/x", "x/", ".x"]) await assert.rejects(git("branch", { name }), /refusé/, name);
});

test("a branch that went its own way: said plainly, then rebased", async () => {
  const other = join(base, "other");
  execFileSync("git", ["clone", "-q", remote, other], { env, stdio: "ignore" });
  await git("push");
  execFileSync("git", ["pull", "-q"], { cwd: other, env });
  writeFileSync(join(other, "o.txt"), "o\n");
  for (const a of [["add", "-A"], ["commit", "-qm", "ailleurs"], ["push", "-q"]]) execFileSync("git", a, { cwd: other, env, stdio: "ignore" });
  commit("p.txt", "p\n", "ici");
  await assert.rejects(git("push"), /récupère-les d'abord/);
  await assert.rejects(git("pull"), /chacune avancé/);
  await git("pull", { how: "rebase" });
  await git("push");
  const c = await get("git-commit", { repo: "app", hash: sh("app", "rev-parse", "HEAD") });
  assert.deepEqual([c.message, c.files], ["ici", [{ path: "p.txt", added: 1, deleted: 0 }]]);
});

test("a remote's address never holds a password; an unknown file goes only by its name", async () => {
  await assert.rejects(git("remote-add", { remote: "b", url: ["https://ada:s3cret", "example.com/a.git"].join("@") }), /mot de passe/);
  await assert.rejects(git("remote-add", { remote: "b", url: "ext::sh -c id" }), /refusée/);
  await git("remote-add", { remote: "b", url: "https://example.com/a.git" });
  assert.deepEqual((await state()).remotes.map((r: { name: string }) => r.name), ["b", "origin"]);
  await git("remote-remove", { remote: "b" });
  write("neuf.txt", "x");
  await assert.rejects(git("remove", { path: "a.txt" }), /suivi/);
  await git("remove", { path: "neuf.txt" });
  assert.equal(existsSync(join(DEV, "app/neuf.txt")), false);
  await assert.rejects(git("explode"), /inconnue/);
});

test("the inputs of a workflow launched by hand", () => {
  const read = hubMod.dispatchInputs;
  assert.equal(read("on: push\njobs: {}\n"), null);
  assert.deepEqual(read("on: [push, workflow_dispatch]\n"), []);
  assert.deepEqual(read("on:\n  push:\n  workflow_dispatch:\njobs:\n  a:\n    inputs:\n      x: 1\n"), []);
  const yaml = `name: Livrer
"on":
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      # où livrer
      cible:
        description: "Où livrer : le site"
        required: true
        type: choice
        options:
        - test
        - 'prod' # attention
        default: test
      essai:
        type: boolean
        default: false
      note:
        description: >
          sur plusieurs
          options: [non]
        options: [a, "b c"]
env:
  X: 1
`;
  assert.deepEqual(read(yaml), [
    { name: "cible", description: "Où livrer : le site", required: true, default: "test", type: "choice", options: ["test", "prod"] },
    { name: "essai", description: "", required: false, default: "false", type: "boolean", options: [] },
    { name: "note", description: "", required: false, default: "", type: "string", options: ["a", "b c"] },
  ]);
});

test("a job's log is given back to its steps", () => {
  const T = (s: number, ms = "0") => `2030-01-02T10:00:${String(s).padStart(2, "0")}.${ms}000000Z`;
  const steps = [
    { number: 1, startedAt: "2030-01-02T10:00:00Z", completedAt: "2030-01-02T10:00:01Z", conclusion: "success" },
    { number: 2, startedAt: "2030-01-02T10:00:01Z", completedAt: "2030-01-02T10:00:02Z", conclusion: "success" },
    { number: 3, startedAt: null, completedAt: null, conclusion: "skipped" },
    { number: 4, startedAt: "2030-01-02T10:00:02Z", completedAt: "2030-01-02T10:00:09Z", conclusion: "failure" },
    { number: 5, startedAt: "2030-01-02T10:00:09Z", completedAt: "2030-01-02T10:00:09Z", conclusion: "success" },
  ];
  const raw = [
    `\uFEFF${T(0)} préparation`,
    `${T(1)} encore`,
    `${T(1, "5")} ##[group]Run actions/checkout@v4`,
    `${T(2)} cloné`,
    `${T(2, "6")} ##[group]Run npm test`,
    `${T(5)} raté`,
    `${T(9)} ##[error]Process completed with exit code 1.`,
    `${T(9, "2")} Post job cleanup.`,
  ].join("\n");
  const out = gitMod && hubMod.splitLog(raw, steps);
  assert.deepEqual(out[1], ["préparation", "encore"]);
  assert.deepEqual(out[2], ["##[group]Run actions/checkout@v4", "cloné"]);
  assert.deepEqual(out[4], ["##[group]Run npm test", "raté", "##[error]Process completed with exit code 1."]);
  assert.deepEqual(out[5], ["Post job cleanup."]);
});

test("GitHub: fixed commands, checked arguments, clear refusals", async () => {
  const hub = (action: string, b: object = {}) => post("gh", { slug: "ada/app", action, ...b });
  answer = () => "";
  await hub("dispatch", { id: 12, ref: "main", inputs: { cible: "@/etc/passwd" } });
  assert.deepEqual(asked.at(-1), ["workflow", "run", "12", "-R", "ada/app", "--ref", "main", "-f", "cible=@/etc/passwd"]);
  await hub("rerun-failed", { id: 7 });
  assert.deepEqual(asked.at(-1), ["run", "rerun", "7", "-R", "ada/app", "--failed"]);
  const n = asked.length;
  for (const [action, b] of [
    ["dispatch", { id: 1, ref: "--repo=x" }],
    ["dispatch", { id: 1, ref: "main", inputs: { "a=b": "c" } }],
    ["rerun", { id: "1 --debug" }],
    ["rerun", { id: 1, slug: "../user" }],
    ["pr-merge", { id: 1, how: "admin" }],
    ["issue-create", { title: " " }],
    ["pr-comment", { id: 1, body: "" }],
    ["delete-repo", {}],
  ] as const)
    await assert.rejects(hub(action, b), (e: Bad) => e.status === 400, action);
  assert.equal(asked.length, n, "nothing reached gh");
  await assert.rejects(get("gh-run", { slug: "ada/app", id: "1/../2" }));
  answer = () => new Error("HTTP 403: Must have admin rights to Repository.");
  await assert.rejects(hub("rerun", { id: 7 }), /pas le droit/);
});

test("detach: the files as they were at a commit, no branch moves", async () => {
  mkdirSync(join(DEV, "past"));
  sh("past", "init", "-q");
  for (const n of ["un", "deux"]) (write("a.txt", n, "past"), sh("past", "add", "-A"), sh("past", "commit", "-qm", n));
  const [tip, first] = [sh("past", "rev-parse", "HEAD"), sh("past", "rev-parse", "HEAD~1")];
  await git("detach", { hash: first }, "past");
  assert.equal(readFileSync(join(DEV, "past", "a.txt"), "utf8"), "un");
  assert.equal(sh("past", "rev-parse", "main"), tip);
  assert.equal(sh("past", "rev-parse", "HEAD"), first);
  await assert.rejects(git("detach", { hash: "--orphan" }, "past"));
});
