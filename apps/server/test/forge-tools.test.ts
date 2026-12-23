import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";

/** agent/forge-tools.mjs on temporary repositories, with a pretend Forgejo that really receives Git pushes. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mod: any = await import(new URL("../../../agent/forge.mjs", import.meta.url).href);

class Bad extends Error {
  constructor(
    msg: string,
    readonly status = 400,
  ) {
    super(msg);
  }
}
const base = realpathSync(mkdtempSync(join(tmpdir(), "nct-tools-")));
const DEV = join(base, "dev");
mkdirSync(DEV);
writeFileSync(join(base, "gitconfig"), "[user]\n\tname = Ada\n\temail = ada@example.com\n[init]\n\tdefaultBranch = main\n");
const env: Record<string, string> = { PATH: process.env.PATH!, HOME: base, GIT_CONFIG_GLOBAL: join(base, "gitconfig"), GIT_TERMINAL_PROMPT: "0", AGENT_TOKEN: "agent-secret", AGENT_FORGE_STATE: join(base, "state") };
const run = (cmd: string, args: string[], o: { cwd?: string; env?: Record<string, string> } = {}) =>
  new Promise((res) => execFile(cmd, args, { cwd: o.cwd, env: { ...env, ...o.env } }, (err, stdout, stderr) => res({ ok: !err, code: 0, stdout: String(stdout), stderr: String(stderr) })));
const repoPath = (n: string) => {
  if (typeof n !== "string" || !/^[\w.-]+$/.test(n)) throw new Bad("bad repo");
  if (!existsSync(join(DEV, n, ".git"))) throw new Bad("not a repo", 404);
  return join(DEV, n);
};
const ctx = { env, noTimers: true, run, git: (n: string, a: string[], o: object = {}) => run("git", a, { cwd: repoPath(n), ...o }), Bad, DEV, ROOTS: [], repoPath, okRef: () => true };
mod.init(ctx);
const get = (p: string, q: Record<string, string> = {}) => mod.handle("GET", `/forge/${p}`, q, async () => ({}));
const post = (p: string, b: unknown = {}) => mod.handle("POST", `/forge/${p}`, {}, async () => b);
const sh = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: join(DEV, repo), env, stdio: ["ignore", "pipe", "ignore"] }).toString();
const put = (repo: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(DEV, repo, f, ".."), { recursive: true });
    writeFileSync(join(DEV, repo, f), text);
  }
};

test("a new repository, and a folder Git starts to follow", async () => {
  await post("create", { name: "app", kind: "node", goal: "Trier vite" });
  assert.equal(readFileSync(join(DEV, "app/README.md"), "utf8"), "# app\n\nTrier vite\n");
  assert.equal(sh("app", "log", "--format=%s").trim(), "Premier commit");
  assert.match(readFileSync(join(DEV, "app/.gitignore"), "utf8"), /^\.env$/m);
  await assert.rejects(post("create", { name: "app" }), /existe déjà/);
  for (const name of ["../x", ".git", "a b", "", "-x/y"]) await assert.rejects(post("create", { name }), JSON.stringify(name));
  mkdirSync(join(DEV, "old"));
  put("old", { "a.py": "print(1)" });
  assert.deepEqual(await get("folders"), ["old"]);
  await post("create", { name: "old", follow: true });
  assert.equal(sh("old", "status", "--porcelain").trim(), "?? a.py", "nothing is committed for the user");
  await assert.rejects(post("create", { name: "old", follow: true }), /suit déjà/);
});

test("files: read and written only when Git does not ignore them, inside the repository, over the version that was read", async () => {
  put("app", { "src/a.ts": "const a = 1;\n", ".env": "KEY=secret", "bin.dat": "a\0b", "docs/x.svg": "<svg/>" });
  symlinkSync(join(DEV, "app/.env"), join(DEV, "app/sneaky.txt"));
  symlinkSync(base, join(DEV, "app/out"));
  symlinkSync(join(DEV, "app/.git"), join(DEV, "app/g"));
  const t = await get("tree", { repo: "app" });
  assert.ok(t.files.includes("src/a.ts") && !t.files.includes(".env") && !t.files.includes("sneaky.txt"));
  const f = await get("file", { repo: "app", path: "src/a.ts" });
  assert.equal(f.text, "const a = 1;\n");
  assert.equal((await get("file", { repo: "app", path: "bin.dat" })).binary, true);
  for (const path of [".env", "sneaky.txt", "out/gitconfig", "g/config", ".git/config", "../old/a.py", "/etc/passwd", "a/../.env", "nope.ts", ""])
    await assert.rejects(get("file", { repo: "app", path }), JSON.stringify(path));
  for (const path of [".env", "node_modules/x.js", "out/x", ".git/hooks/pre-commit", "g/hooks/x"]) await assert.rejects(post("file", { repo: "app", path, text: "x", sha: null }), path);

  const w = await post("file", { repo: "app", path: "src/a.ts", text: "const a = 2;\n", sha: f.sha });
  await assert.rejects(post("file", { repo: "app", path: "src/a.ts", text: "trop tard", sha: f.sha }), /vient de changer/);
  await assert.rejects(post("file", { repo: "app", path: "src/a.ts", text: "x", sha: null }), /vient de changer/);
  await post("file", { repo: "app", path: "src/new/b.ts", text: "b", sha: null });
  assert.deepEqual([readFileSync(join(DEV, "app/src/a.ts"), "utf8"), readFileSync(join(DEV, "app/src/new/b.ts"), "utf8")], ["const a = 2;\n", "b"]);
  assert.ok(w.sha !== f.sha);
  assert.equal(Buffer.from((await get("image", { repo: "app", path: "docs/x.svg" })).data, "base64").toString(), "<svg/>");
  await assert.rejects(get("image", { repo: "app", path: "src/a.ts" }), /Pas une image/);
});

test("insight: languages, scripts by package, what is being worked on, remotes without their token", async () => {
  put("app", {
    "package.json": JSON.stringify({ name: "app", scripts: { ok: "node -e \"console.log(process.env.AGENT_TOKEN ?? 'no token')\"", long: "sleep 30", ko: "exit 3", "bad name": "x" } }),
    "pnpm-lock.yaml": "",
    "web/package.json": JSON.stringify({ name: "web", scripts: { dev: "vite" } }),
    "main.py": "print('salut')",
  });
  sh("app", "add", "src/a.ts", "package.json", "pnpm-lock.yaml", "web", "main.py");
  sh("app", "commit", "-m", "Base");
  put("app", { "src/a.ts": "const a = 3;\n" });
  sh("app", "remote", "add", "origin", ["https://user:s3cret", "github.com/ada/app.git"].join("@"));
  const i = await get("insight", { repo: "app" });
  assert.deepEqual(i.languages.map((l: { name: string }) => l.name).sort(), ["Python", "TypeScript"]);
  assert.deepEqual(i.packages.map((p: { dir: string; manager: string }) => [p.dir, p.manager]), [[".", "pnpm"], ["web", "pnpm"]]);
  assert.deepEqual(i.packages[0].scripts.map((x: { name: string }) => x.name), ["ok", "long", "ko"]);
  assert.deepEqual([i.recent.find((r: { path: string }) => r.path === "src/a.ts").committed, i.recent.some((r: { path: string; committed: boolean }) => r.path === "main.py" && r.committed)], [false, true]);
  assert.deepEqual(i.remotes, [{ name: "origin", url: "https://github.com/ada/app.git" }]);
  assert.match((await get("readme", { repo: "app" })).text, /^# app/);
  assert.deepEqual(await get("readme", { repo: "old" }), { path: null, text: null });
});

test("commands: scripts of package.json or known programs, one log each, stopped with their children, no agent secret", async () => {
  const until = async (id: string, state: string) => {
    for (let i = 0; i < 100; i++) {
      const r = await get("run-log", { id });
      if (r.state === state) return r;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    throw new Error(`never ${state}`);
  };
  // The machine that runs this test may not have pnpm: a small one that does the same.
  const bin = join(base, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "pnpm"), `#!/bin/sh\nexec node -e 'const{spawnSync}=require("child_process");const p=require(process.cwd()+"/package.json");process.exit(spawnSync("sh",["-c",p.scripts[process.argv[2]]],{stdio:"inherit"}).status??1)' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, "make"), "#!/bin/sh\necho \"cible $1\"\n", { mode: 0o755 });
  const real = process.execPath;
  Object.defineProperty(process, "execPath", { value: join(bin, "node"), configurable: true });
  try {
    const ok = await post("run", { repo: "app", script: "ok" });
    const done = await until(ok.id, "done");
    assert.deepEqual([done.argv, done.code], [["pnpm", "run", "ok"], 0]);
    assert.match(done.text, /^\$ pnpm run ok\nno token\n/);
    assert.match((await until((await post("run", { repo: "app", script: "ko" })).id, "failed")).text, /code 3/);
    assert.match((await until((await post("run", { repo: "app", argv: ["make", "; rm -rf /"] })).id, "done")).text, /^\$ make ; rm -rf \/\ncible ; rm -rf \/\n/, "an argument stays an argument");

    const long = await post("run", { repo: "app", script: "long" });
    assert.equal((await post("run", { repo: "app", script: "long" })).id, long.id, "not twice at once");
    const t = Date.now();
    await post("run-stop", { id: long.id });
    assert.ok(Date.now() - t < 4000);
    assert.equal((await get("run-log", { id: long.id })).state, "stopped");
  } finally {
    Object.defineProperty(process, "execPath", { value: real, configurable: true });
  }
  for (const b of [{ script: "nope" }, { script: "bad name" }, { script: "toString" }, { argv: ["sh", "-c", "x"] }, { argv: ["bash"] }, { argv: ["/bin/ls"] }, { argv: [] }, { argv: ["node", "a\nb"] }, { argv: ["node"], dir: "../old" }, { argv: ["node"], dir: "out" }, { install: true, dir: "src" }])
    await assert.rejects(post("run", { repo: "app", ...b }), JSON.stringify(b));
  assert.equal((await get("runs", { repo: "app" })).length, 4);
  assert.deepEqual(await get("runs", { repo: "old" }), []);
  // After a restart the history is still there.
  mod.init(ctx);
  assert.equal((await get("runs", { repo: "app" })).length, 4);
});

test("outdated packages: the manager's answer, or a clear reason", async () => {
  const bin = join(base, "bin2");
  mkdirSync(bin);
  const say = (out: string, code: number) => writeFileSync(join(bin, "pnpm"), `#!/bin/sh\necho '${out}'\nexit ${code}\n`, { mode: 0o755 });
  const plain = ctx.run;
  ctx.run = (cmd, args, o) => plain(cmd, args, { ...o, env: { ...o?.env, PATH: `${bin}${delimiter}${env.PATH}` } });
  say(JSON.stringify({ left: { current: "1.0.0", latest: "2.0.0", wanted: "1.1.0", dependencyType: "devDependencies" }, same: { current: "1.0.0", latest: "1.0.0" } }), 1);
  const o = await post("outdated", { repo: "app" });
  assert.deepEqual([o.manager, o.items], ["pnpm", [{ name: "left", current: "1.0.0", wanted: "1.1.0", latest: "2.0.0", dev: true }]]);
  say("no network", 1);
  await assert.rejects(post("outdated", { repo: "app" }), /pnpm n'a pas pu répondre/);
  await assert.rejects(post("outdated", { repo: "old" }), /package\.json/);
  ctx.run = plain;
});

test("Forgejo: checked, listed, published and mirrored; the token never lands on the disk nor in an answer", async () => {
  const TOKEN = "f".repeat(40);
  const store = join(base, "remote");
  mkdirSync(join(store, "ada"), { recursive: true });
  const seen: { method: string; url: string; body: string }[] = [];
  const repos: object[] = [];
  let scope = true;
  const srv = createServer((req, res) => {
    const auth = req.headers.authorization ?? "";
    if (!req.url!.startsWith("/api/")) {
      // Git over HTTP, through Git's own server program.
      if (auth !== `Basic ${Buffer.from(`ada:${TOKEN}`).toString("base64")}`) return void res.writeHead(401, { "www-authenticate": "Basic" }).end();
      const u = new URL(req.url!, "http://x");
      const cgi = spawn("git", ["http-backend"], {
        env: { ...env, GIT_PROJECT_ROOT: store, GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "ada", PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: req.method!, CONTENT_TYPE: req.headers["content-type"] ?? "", ...(req.headers["content-encoding"] ? { HTTP_CONTENT_ENCODING: String(req.headers["content-encoding"]) } : {}) },
      });
      req.pipe(cgi.stdin);
      const out: Buffer[] = [];
      cgi.stdout.on("data", (d: Buffer) => out.push(d));
      cgi.on("close", () => {
        const all = Buffer.concat(out);
        const cut = all.indexOf("\r\n\r\n");
        const heads = Object.fromEntries(all.subarray(0, cut).toString().split("\r\n").map((l) => l.split(": ") as [string, string]));
        res.writeHead(Number(heads.Status?.slice(0, 3) ?? 200), heads).end(all.subarray(cut + 4));
      });
      return;
    }
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      seen.push({ method: req.method!, url: req.url!, body });
      const out = (code: number, x: unknown) => void res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(x));
      if (auth !== `token ${TOKEN}`) return out(401, { message: `bad ${auth}` });
      const p = req.url!.slice(7).split("?")[0];
      const make = (name: string, o: object = {}) => ({ full_name: `ada/${name}`, name, private: true, html_url: `http://forge.example.com/ada/${name}`, updated_at: "2030-01-02T10:00:00Z", size: 12, ...o });
      if (p === "/user") return out(200, { login: "ada" });
      if (p === "/version") return out(200, { version: "17.0.4" });
      if (p === "/user/repos" && req.method === "GET") return out(200, repos);
      if (!scope) return out(403, { message: "token does not have at least one of required scope(s)" });
      if (p === "/user/repos") {
        const { name } = JSON.parse(body) as { name: string };
        if (existsSync(join(store, "ada", `${name}.git`))) return out(409, { message: "exists" });
        execFileSync("git", ["init", "-q", "--bare", join(store, "ada", `${name}.git`)], { env });
        repos.push(make(name));
        return out(201, make(name));
      }
      if (p === "/repos/migrate") return out(201, make("tool", { mirror: true, original_url: "https://github.com/ada/tool.git" }));
      if (p === "/repos/ada/tool/mirror-sync") return void res.writeHead(200).end();
      out(404, { message: "nope" });
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const ask = (op: string, o: object = {}) => post("forgejo", { url, token: TOKEN, op, ...o });
  try {
    assert.deepEqual(await ask("test"), { login: "ada", version: "17.0.4" });
    await assert.rejects(ask("test", { token: "0".repeat(40) }), (e: Error) => /refuse ce jeton/.test(e.message) && !e.message.includes("000"));
    await assert.rejects(ask("test", { url: "http://127.0.0.1:1" }), /ne répond pas/);
    for (const u of ["ftp://x", "http://a:b@x", "http://x/../y?z", "x"]) await assert.rejects(ask("test", { url: u }), /mal formé/, u);

    sh("app", "branch", "feat/x");
    sh("app", "tag", "v1");
    const r = await ask("publish", { repo: "app", name: "app" });
    assert.deepEqual([r.slug, r.pushed], ["ada/app", true]);
    assert.equal(JSON.parse(seen.find((x) => x.method === "POST" && x.url.endsWith("/user/repos"))!.body).private, true, "private unless asked");
    const there = execFileSync("git", ["for-each-ref", "--format=%(refname)"], { cwd: join(store, "ada/app.git"), env }).toString();
    assert.deepEqual(there.trim().split("\n"), ["refs/heads/feat/x", "refs/heads/main", "refs/tags/v1"]);
    assert.equal(sh("app", "remote", "get-url", "forgejo").trim(), `${url}/ada/app.git`);
    assert.ok(!readFileSync(join(DEV, "app/.git/config"), "utf8").includes(TOKEN));
    assert.ok(!JSON.stringify(r).includes(TOKEN));
    assert.deepEqual((await ask("repos")).map((x: { slug: string; local: string }) => [x.slug, x.local]), [["ada/app", "app"]]);

    sh("app", "commit", "--allow-empty", "-m", "Suite");
    await ask("push", { repo: "app", slug: "ada/app" });
    assert.equal(execFileSync("git", ["log", "-1", "--format=%s", "main"], { cwd: join(store, "ada/app.git"), env }).toString().trim(), "Suite");
    await assert.rejects(ask("push", { repo: "app", slug: "ada/other" }), /déjà un remote/);
    await assert.rejects(ask("publish", { repo: "app", name: "app" }), /existe déjà sur Forgejo/);
    await assert.rejects(ask("publish", { repo: "old", name: "old" }), /pas encore de commit/);

    const m = await ask("mirror", { github: "ada/tool" });
    assert.deepEqual([m.mirror, m.mirrorOf], [true, "https://github.com/ada/tool.git"]);
    const sent = JSON.parse(seen.find((x) => x.url.endsWith("/migrate"))!.body);
    assert.deepEqual([sent.clone_addr, sent.mirror, "auth_token" in sent], ["https://github.com/ada/tool.git", true, false]);
    assert.deepEqual(await ask("sync", { slug: "ada/tool" }), { synced: true });
    await assert.rejects(ask("sync", { slug: "../x" }), /refusé/);
    scope = false;
    await assert.rejects(ask("mirror", { github: "ada/tool" }), /repository/);
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});
