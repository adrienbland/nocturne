import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { GitTreePage, GitTreeCommitDetail } from "@nocturne/shared";

/** agent/forge-tree.mjs on temporary repositories: here, and through a pretend Forgejo. */
const load = (f: string) => import(new URL(`../../../agent/${f}`, import.meta.url).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const [mod, tree]: any[] = await Promise.all([load("forge.mjs"), load("forge-tree.mjs")]);

class Bad extends Error {
  constructor(
    msg: string,
    readonly status = 400,
  ) {
    super(msg);
  }
}
const base = realpathSync(mkdtempSync(join(tmpdir(), "nct-tree-")));
const DEV = join(base, "dev");
mkdirSync(join(DEV, "app"), { recursive: true });
writeFileSync(join(base, "gitconfig"), "[user]\n\tname = Ada\n\temail = ada@example.com\n[init]\n\tdefaultBranch = main\n[uploadpack]\n\tallowFilter = true\n");
const env: Record<string, string> = { PATH: process.env.PATH!, HOME: base, GIT_CONFIG_GLOBAL: join(base, "gitconfig"), GIT_TERMINAL_PROMPT: "0", AGENT_TOKEN: "agent-secret", AGENT_FORGE_STATE: join(base, "state"), AGENT_MIRRORS: join(base, "mirrors") };
const ran: { args: string[]; env: Record<string, string> }[] = [];
const run = (cmd: string, args: string[], o: { cwd?: string; env?: Record<string, string> } = {}) => {
  ran.push({ args, env: o.env ?? {} });
  return new Promise((res) => execFile(cmd, args, { cwd: o.cwd, env: { ...env, ...o.env }, maxBuffer: 30_000_000 }, (err, stdout, stderr) => res({ ok: !err, code: 0, stdout: String(stdout), stderr: String(stderr) })));
};
const repoPath = (n: string) => {
  if (typeof n !== "string" || !/^[\w.-]+$/.test(n)) throw new Bad("bad repo");
  if (!existsSync(join(DEV, n, ".git"))) throw new Bad("not a repo", 404);
  return join(DEV, n);
};
mod.init({ env, noTimers: true, run, git: (n: string, a: string[], o: object = {}) => run("git", a, { cwd: repoPath(n), ...o }), Bad, DEV, ROOTS: [], repoPath, okRef: () => true });
const get = <T>(p: string, q: Record<string, string> = {}): Promise<T> => mod.handle("GET", `/forge/${p}`, { kind: "local", name: "app", ...q }, async () => ({}));
let clock = 1_700_000_000;
const sh = (...args: string[]) => {
  const at = `${(clock += 60)} +0000`;
  return execFileSync("git", args, { cwd: join(DEV, "app"), env: { ...env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at }, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
};
const commit = (f: string, msg: string) => (writeFileSync(join(DEV, "app", f), `${msg}\n`), sh("add", "-A"), sh("commit", "-qm", msg), sh("rev-parse", "--short=12", "HEAD"));

sh("init", "-q");
const first = commit("a.txt", "Premier");
sh("switch", "-qc", "feat");
const feat = commit("b.txt", "Idée");
sh("switch", "-q", "main");
const second = commit("a.txt", "Deuxième");
sh("merge", "-q", "--no-ff", "--no-edit", "feat");
const merge = sh("rev-parse", "--short=12", "HEAD");
sh("tag", "-am", "v1", "v1");
writeFileSync(join(DEV, "app", "a.txt"), "à côté\n");
writeFileSync(join(DEV, "app", "new.txt"), "neuf\n");
sh("stash", "push", "-qum", "essai");

test("the tree holds every branch, tag and stash, children before parents", async () => {
  const r = await get<GitTreePage>("history");
  assert.equal(r.main, "main");
  assert.deepEqual(r.head, { branch: "main", h: merge });
  const by = new Map(r.commits.map((c, i) => [c.h, { ...c, i }]));
  assert.deepEqual(by.get(merge)!.p, [second, feat]);
  for (const c of r.commits) for (const p of c.p) assert.ok(by.get(p)!.i > by.get(c.h)!.i);
  // The commits a stash keeps for the index and the new files are not history.
  assert.equal(r.stashes.length, 1);
  assert.equal(r.commits.length, 5);
  assert.equal(r.total, 5);
  assert.deepEqual(by.get(r.stashes[0]!.h)!.p, [merge]);
  // An annotated tag points at its commit.
  assert.equal(r.refs.find((x) => x.kind === "tag")!.h, merge);
  assert.deepEqual(r.authors, ["Ada"]);
  assert.deepEqual(await get("history", { key: r.key }), { key: r.key, same: true });
  assert.deepEqual(await get("history", { key: "0", skip: "3000" }), { key: r.key, moved: true });
});

test("only the commits of a file, linked to each other", async () => {
  const r = await get<GitTreePage>("history", { path: "b.txt" });
  assert.deepEqual(r.commits.filter((c) => c.h === feat).map((c) => c.p), [[]]);
  assert.ok(!r.commits.some((c) => c.h === second));
  // The main branch stands on a merge that is not shown: its line starts at the first commit that is.
  assert.equal(r.refs.find((x) => x.name === "main")!.h, merge);
  assert.ok(r.commits.some((c) => c.h === (r.head!.near ?? r.head!.h)));
  assert.equal((await get<GitTreePage>("history", { path: "a.txt" })).refs.find((x) => x.name === "main")!.near, second);
  await assert.rejects(get("history", { path: "../etc" }), /Chemin/);
});

test("one commit: files, tag that holds it, and the diff of one file", async () => {
  const d = await get<GitTreeCommitDetail>("history-commit", { hash: merge });
  assert.deepEqual(d.parents, [second, feat]);
  assert.deepEqual(d.files, [{ path: "b.txt", added: 1, deleted: 0 }]);
  assert.equal(d.tag, "v1");
  assert.match((await get<{ text: string }>("history-diff", { hash: second, path: "a.txt" })).text, /^\+Deuxième$/m);
  await assert.rejects(get("history-commit", { hash: "--all" }), /refusé/);
});

test("nothing yet, and a head on no branch", async () => {
  mkdirSync(join(DEV, "vide"));
  execFileSync("git", ["init", "-q"], { cwd: join(DEV, "vide"), env });
  assert.deepEqual((await get<GitTreePage>("history", { name: "vide" })).commits, []);
  sh("switch", "-q", "--detach", first);
  assert.deepEqual((await get<GitTreePage>("history")).head, { branch: null, h: first });
  sh("switch", "-q", "main");
});

/* ── A pretend Forgejo: its API, and git's plain http protocol ── */

const bare = join(base, "srv", "ada", "app.git");
execFileSync("git", ["clone", "-q", "--bare", join(DEV, "app"), bare], { env });
execFileSync("git", ["update-server-info"], { cwd: bare, env });
const token = "jeton-de-test-123";
const seen: (string | undefined)[] = [];
const server = createServer((req, res) => {
  const path = req.url!.split("?")[0]!;
  if (path === "/api/v1/user") return void res.end(JSON.stringify({ login: "ada" }));
  seen.push(req.headers.authorization);
  const file = join(base, "srv", path);
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
after(() => server.close());

test("a Forgejo repository is read without being cloned in the dev folder, its token never written", async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (op: string, b: object = {}) => mod.handle("POST", "/forge/forgejo", {}, async () => ({ op, url, token, name: "ada/app", ...b }));
  ran.length = 0;
  const r = (await post("tree")) as GitTreePage;
  assert.equal(r.commits.length, 4);
  assert.equal(r.head, null);
  assert.equal(r.main, "main");
  assert.deepEqual(readdirSync(DEV).sort(), ["app", "vide"]);
  const secret = Buffer.from(`ada:${token}`).toString("base64");
  assert.ok(seen.length && seen.every((a) => a === `Basic ${secret}`));
  assert.ok(ran.every((x) => !x.args.join(" ").includes(token) && !x.args.join(" ").includes(secret)));
  const grep = (dir: string): boolean => readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? grep(join(dir, e.name)) : /jeton-de-test|YWRhOmpl/.test(readFileSync(join(dir, e.name), "latin1"))));
  assert.equal(grep(join(base, "mirrors")), false);
  assert.match(((await post("tree-diff", { hash: second })) as { text: string }).text, /Deuxième/);
  await assert.rejects(post("tree", { name: "../app" }), /refusé/);
});

test("the calendar and one of its days: the author's commits, not what is put aside", async () => {
  const day = (await tree.calendar()) as { repos: Record<string, Record<string, number>> };
  // Everything above is dated 2023: the year is empty until today's commit.
  assert.deepEqual(day.repos, {});
  const now = Math.floor(Date.now() / 1000);
  execFileSync("git", ["commit", "-qm", "Aujourd'hui", "--allow-empty"], { cwd: join(DEV, "app"), env: { ...env, GIT_AUTHOR_DATE: `${now} +0000`, GIT_COMMITTER_DATE: `${now} +0000` } });
  execFileSync("git", ["commit", "-qm", "Un autre", "--allow-empty", "--author=Bo <bo@example.com>"], { cwd: join(DEV, "app"), env });
  const today = new Date(now * 1000).toISOString().slice(0, 10);
  assert.deepEqual((await tree.calendar()).repos, { app: { [today]: 1 } });
  assert.deepEqual((await get<{ repo: string; s: string }[]>("day", { date: today })).map((c) => [c.repo, c.s]), [["app", "Aujourd'hui"]]);
  assert.equal((await get<unknown[]>("day", { date: "2023-11-14" })).length, 4);
  await assert.rejects(get("day", { date: "hier" }), /Date/);
});
