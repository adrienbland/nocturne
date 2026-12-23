import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** agent/forge.mjs on temporary repositories, with a pretend Docker that keeps its containers in memory. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mod: any = await import(new URL("../../../agent/forge.mjs", import.meta.url).href);

interface Box {
  id: string;
  name: string;
  state: string;
  labels: Record<string, string>;
  image: string;
  args: string[];
  srv?: Server;
}

class Bad extends Error {
  constructor(
    msg: string,
    readonly status = 400,
  ) {
    super(msg);
  }
}

const STEP = `sha256:${"a".repeat(64)}`;
const BASE = `sha256:${"b".repeat(64)}`;

function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "nct-forge-")));
  const DEV = join(base, "dev");
  const vault = join(base, "vault");
  mkdirSync(DEV);
  mkdirSync(vault);
  const sh = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: join(DEV, repo), stdio: ["ignore", "pipe", "ignore"] }).toString();
  const repo = (name: string) => {
    mkdirSync(join(DEV, name));
    sh(name, "init", "-b", "main");
    sh(name, "config", "user.email", "ada@example.com");
    sh(name, "config", "user.name", "Ada");
    sh(name, "config", "commit.gpgsign", "false");
  };
  const commit = (name: string, file: string, text: string, msg: string) => {
    writeFileSync(join(DEV, name, file), text);
    sh(name, "add", ".");
    sh(name, "commit", "-m", msg);
    return sh(name, "rev-parse", "HEAD").trim();
  };

  const boxes: Box[] = [];
  const images = new Map<string, Record<string, string>>();
  const calls: string[][] = [];
  const events: string[] = [];
  const o = { silent: false, failBuild: false, gate: null as Promise<void> | null, building: 0, maxBuilding: 0 };
  const find = (ref: string) => boxes.find((b) => b.id === ref || b.name === ref);
  const ok = (stdout = "") => ({ ok: true, code: 0, stdout, stderr: "" });
  const no = { ok: false, code: 1, stdout: "", stderr: "No such object" };
  const up = async (b: Box) => {
    b.state = "running";
    if (o.silent) return void ((b.state = "exited"), (o.silent = false));
    b.srv = createServer((_q, r) => void r.end("hi"));
    await new Promise<void>((r) => b.srv!.listen(Number(b.labels["nocturne.port"]), "127.0.0.1", r));
  };
  const down = async (b: Box) => {
    b.state = "exited";
    if (b.srv) await new Promise((r) => (b.srv!.closeAllConnections(), b.srv!.close(r)));
    b.srv = undefined;
  };
  const labelsOf = (args: string[]) =>
    Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === "--label" ? [[a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]] : []))) as Record<string, string>;
  const docker = async (a: string[]) => {
    calls.push(a);
    const last = a[a.length - 1]!;
    if (a[0] === "ps") {
      const kind = a.find((x) => x.startsWith("label="))?.slice(6, -2);
      if (!kind) return ok();
      return ok(
        boxes
          .filter((b) => b.labels[kind] === "1" && a.includes(`label=nocturne.agent=${b.labels["nocturne.agent"]}`))
          .map((b) => [b.id, b.name, b.state, ...["id", "repo", "branch", "commit", "port", "expires", "started", "image", "dir"].map((k) => b.labels[`nocturne.${k}`] ?? "")].join("\t"))
          .join("\n"),
      );
    }
    if (a[0] === "container") {
      const b = find(last);
      if (!b) return no;
      if (a[3] === "{{.State.Running}}") return ok(String(b.state === "running"));
      if (a[3]!.includes("Config.Env")) return ok(JSON.stringify(["PASSWORD=from-the-container"]));
      const kind = /"(nocturne\.\w+)"/.exec(a[3]!)![1]!;
      return ok(`${b.id}\t/${b.name}\t${b.labels[kind] ?? ""}\t${b.labels["nocturne.agent"] ?? ""}`);
    }
    // Every image comes from one unnamed step, itself built on a named base.
    if (a[0] === "image" && last === STEP) return ok(`0\t0\t${BASE}`);
    if (a[0] === "image" && last === BASE) return ok("1\t1\t");
    if (a[0] === "image" && a[1] === "inspect" && images.has(last)) return ok(`${images.get(last)!["nocturne.preview"] ?? ""}\t${STEP}`);
    if (a[0] === "image" && a[1] === "inspect") return no;
    if (a[0] === "image") return ok();
    if (a[0] === "rmi") return (images.delete(last), ok());
    if (a[0] === "rename") return ((find(a[1]!)!.name = a[2]!), ok());
    if (a[0] === "stop") return (await down(find(last)!), ok());
    if (a[0] === "start") return (await up(find(last)!), ok());
    if (a[0] === "rm") {
      const b = find(last);
      if (!b) return no;
      await down(b);
      boxes.splice(boxes.indexOf(b), 1);
      return ok();
    }
    if (a[0] === "run") {
      const b: Box = { id: Buffer.from(`${boxes.length}${calls.length}${Date.now()}`).toString("hex").padEnd(64, "0").slice(0, 64), name: a[a.indexOf("--name") + 1]!, state: "created", labels: labelsOf(a), image: last, args: a };
      boxes.push(b);
      await up(b);
      return ok(b.id);
    }
    return ok();
  };
  const run = (cmd: string, args: string[], opt: { cwd?: string } = {}) =>
    cmd === "docker"
      ? docker(args)
      : new Promise((res) => execFile(cmd, args, { cwd: opt.cwd }, (err, stdout, stderr) => res({ ok: !err, code: 0, stdout: String(stdout), stderr: String(stderr) })));
  const repoPath = (n: string) => {
    if (!/^[\w.-]+$/.test(n)) throw new Bad("bad repo");
    if (!existsSync(join(DEV, n, ".git"))) throw new Bad("not a repo", 404);
    return join(DEV, n);
  };
  const ctx = {
    env: { AGENT_FORGE_STATE: join(base, "state") } as Record<string, string>,
    noTimers: true,
    run,
    git: (n: string, args: string[]) => run("git", args, { cwd: repoPath(n) }),
    Bad,
    DEV,
    ROOTS: [{ label: "Obsidian", path: vault }],
    repoPath,
    okRef: (s: unknown) => typeof s === "string" && /^[\w./-]{1,200}$/.test(s) && !s.includes("..") && !s.startsWith("-"),
    stream: async (_cmd: string, args: string[], s: { signal: AbortSignal }) => {
      calls.push(args);
      o.maxBuilding = Math.max(o.maxBuilding, ++o.building);
      const branch = labelsOf(args)["nocturne.branch"]!;
      events.push(`start ${branch}`);
      try {
        await Promise.race([o.gate, new Promise((_r, no2) => s.signal.addEventListener("abort", () => no2(new Error("aborted"))))]);
        await new Promise((r) => setTimeout(r, 15));
        if (o.failBuild) throw new Error("La construction a échoué.");
        images.set(args[args.indexOf("-t") + 1]!, labelsOf(args));
      } finally {
        o.building--;
        events.push(`end ${branch}`);
      }
    },
  };
  mod.init(ctx);
  const get = (p: string, q: Record<string, string> = {}) => mod.handle("GET", `/forge/${p}`, q, async () => ({}));
  const post = (p: string, b: unknown) => mod.handle("POST", `/forge/${p}`, {}, async () => b);
  const close = () => Promise.all(boxes.map(down));
  return { base, DEV, vault, sh, repo, commit, ctx, boxes, images, calls, events, o, get, post, close };
}
const CONFIG = { dockerfile: "Dockerfile", context: ".", port: 8080, memory: 512, buildArgs: { MODE: "test" }, env: { GREETING: "salut" } };

test("repositories: worktrees skipped, activity, unpushed work, branches against main, the author's commits", async () => {
  const s = setup();
  s.repo("app");
  s.commit("app", "a.txt", "1", "Premier");
  s.sh("app", "switch", "-c", "feat/x");
  s.commit("app", "b.txt", "2", "Deuxième\n\nPourquoi.");
  s.commit("app", "c.txt", "3", "Troisième");
  s.sh("app", "worktree", "add", join(s.DEV, "app-wt"), "-b", "wt");
  s.sh("app", "remote", "add", "origin", ["https://user:s3cret", "github.com/ada/app.git"].join("@"));
  writeFileSync(join(s.DEV, "app", "a.txt"), "dirty");
  s.sh("app", "-c", "user.email=bob@example.com", "commit", "--allow-empty", "-m", "De Bob");

  const o = await s.get("overview");
  assert.deepEqual(o.repos.map((r: { name: string }) => r.name), ["app"]);
  const r = o.repos[0];
  assert.equal(r.slug, "ada/app");
  assert.ok(!JSON.stringify(o).includes("s3cret"), "a token in the remote stays on the server");
  assert.deepEqual([r.branch, r.main, r.dirty, r.ahead], ["feat/x", "main", 1, 4]);
  assert.equal(Object.values(r.activity as Record<string, number>).reduce((a, b) => a + b, 0), 4);

  const c = await s.get("commits", { since: new Date(Date.now() - 3_600_000).toISOString(), files: "1" });
  assert.deepEqual(c.map((x: { subject: string }) => x.subject).sort(), ["Deuxième", "Premier", "Troisième"], "Bob's commit is not the user's");
  const two = c.find((x: { subject: string }) => x.subject === "Deuxième");
  assert.deepEqual([two.files, two.body], [["b.txt"], "Pourquoi."]);
  await assert.rejects(s.get("commits", { since: "yesterday; rm" }), /bad since/);

  const d = await s.get("repo", { repo: "app" });
  const x = d.branches.find((b: { branch: string }) => b.branch === "feat/x");
  assert.deepEqual([x.ahead, x.behind, x.main], [3, 0, false]);
  for (const bad of ["..", ".", "../x", "app-wt", "nope", "a b"]) await assert.rejects(async () => s.get("repo", { repo: bad }), `refuses ${bad}`);
});

test("notes: only auto notes of the right name, inside the root, never over someone else's or a newer version", async () => {
  const s = setup();
  const auto = (t: string) => `---\ntype: journal-dev\nstatut: auto\n---\n${t}\n`;
  const at = { root: "Obsidian", folder: "Logs_Dev/Journal", name: "2030-01-02_Journal.md" };
  assert.deepEqual(await s.get("note", at), { text: null, sha: null, auto: false });
  const w = await s.post("note", { ...at, text: auto("un"), sha: null });
  assert.equal(w.indexed, null, "no scan configured");
  const read = await s.get("note", at);
  assert.equal(read.sha, w.sha);
  await assert.rejects(s.post("note", { ...at, text: auto("deux"), sha: null }), /vient de changer/);
  await s.post("note", { ...at, text: auto("deux"), sha: w.sha });
  assert.deepEqual(readdirSync(join(s.vault, "Logs_Dev/Journal")), [at.name], "no temporary file left");

  const mine = { ...at, name: "2030-01-03_Journal.md" };
  writeFileSync(join(s.vault, "Logs_Dev/Journal", mine.name), "---\ntype: journal-dev\nstatut: fini\n---\nstatut: auto\n");
  assert.deepEqual([(await s.get("note", mine)).foreign, (await s.get("note", mine)).text], [true, null]);
  await assert.rejects(s.post("note", { ...mine, text: auto("x"), sha: null }), /pas été créée par Nocturne/);

  symlinkSync(s.base, join(s.vault, "out"));
  for (const bad of [{ name: "x.md" }, { name: "../2030-01-02_Journal.md" }, { folder: "../dev" }, { folder: "a/../../b" }, { folder: ".obsidian" }, { folder: "out/state" }, { root: "Dev" }])
    await assert.rejects(s.post("note", { ...at, text: auto("x"), sha: null, ...bad }), JSON.stringify(bad));
  await assert.rejects(s.post("note", { ...at, name: "2030-01-04_Journal.md", text: "no frontmatter", sha: null }), /bad note/);

  s.ctx.env.AGENT_VAULT_SCAN = JSON.stringify(["touch", join(s.base, "scanned")]);
  mod.init(s.ctx);
  assert.equal((await s.post("note", { ...at, name: "2030-01-05_Journal.md", text: auto("x"), sha: null })).indexed, true);
  assert.ok(existsSync(join(s.base, "scanned")));
});

test("previews: one build at a time, locked-down container, replaced on the same port, old one back when the new one fails", async () => {
  const s = setup();
  s.repo("site");
  s.commit("site", "Dockerfile", "FROM scratch", "Base");
  s.sh("site", "branch", "feat/a");
  s.sh("site", "branch", "feat/b");
  writeFileSync(join(s.DEV, "site", "untouched.txt"), "work in progress");

  let release!: () => void;
  s.o.gate = new Promise<void>((r) => (release = r));
  const a = await s.post("preview", { repo: "site", branch: "feat/a", config: CONFIG });
  await s.post("preview", { repo: "site", branch: "feat/b", config: CONFIG });
  await new Promise((r) => setTimeout(r, 60));
  let list = await s.get("previews");
  assert.deepEqual(list.items.map((i: { branch: string; state: string }) => `${i.branch} ${i.state}`).sort(), ["feat/a building", "feat/b queued"]);
  release();
  s.o.gate = null;
  await mod.pump();
  assert.equal(s.o.maxBuilding, 1);
  assert.deepEqual(s.events, ["start feat/a", "end feat/a", "start feat/b", "end feat/b"]);
  list = await s.get("previews");
  assert.ok(list.items.every((i: { state: string; live: object }) => i.state === "running" && i.live));

  const run = s.boxes.find((b) => b.labels["nocturne.branch"] === "feat/a")!.args.join(" ");
  for (const f of ["--memory 512m", "--cpus 1", "--pids-limit 256", "--cap-drop ALL", "--security-opt no-new-privileges", "-p 127.0.0.1:43", ":8080", "--env GREETING=salut"])
    assert.ok(run.includes(f), f);
  assert.ok(!/ -v | --volume|--mount|docker\.sock|--privileged/.test(run));
  assert.ok(existsSync(join(s.DEV, "site", "untouched.txt")), "the working copy is left alone");
  assert.deepEqual(readdirSync(join(s.base, "state", "tmp")), [], "the temporary folder is gone");

  // The branch moves: the new version takes the same port, the old container and image go.
  const port = list.items.find((i: { id: string }) => i.id === a.id).live.port;
  s.sh("site", "switch", "feat/a");
  const next = s.commit("site", "x.txt", "x", "Suite");
  await s.post("preview", { repo: "site", branch: "feat/a", config: CONFIG });
  await mod.pump();
  let now = (await s.get("previews")).items.find((i: { id: string }) => i.id === a.id);
  assert.deepEqual([now.live.commit, now.live.port], [next, port]);
  assert.equal(s.boxes.length, 2);
  assert.equal(s.images.size, 2);

  // A version that never answers: the one before comes back.
  const broken = s.commit("site", "y.txt", "y", "Cassé");
  s.o.silent = true;
  await s.post("preview", { repo: "site", branch: "feat/a", config: CONFIG });
  await mod.pump();
  now = (await s.get("previews")).items.find((i: { id: string }) => i.id === a.id);
  assert.deepEqual([now.state, now.commit, now.live?.commit, now.live?.port], ["failed", broken, next, port]);

  // A failed build leaves what is online.
  s.o.failBuild = true;
  await s.post("preview", { repo: "site", branch: "feat/b", config: CONFIG });
  await mod.pump();
  const b = (await s.get("previews")).items.find((i: { branch: string }) => i.branch === "feat/b");
  assert.equal(b.state, "failed");
  assert.ok(b.live);
  assert.match((await s.get("preview-log", { id: b.id })).text, /La construction a échoué/);

  await s.post("preview-stop", { id: a.id });
  await mod.reap(Date.now() + 49 * 3_600_000);
  assert.equal(s.boxes.length, 0, "stopped by hand, and after 48 hours");
  assert.equal(s.images.size, 0);
  // The unnamed steps go with the image, never the base.
  const gone = s.calls.filter((c) => c[0] === "rmi").map((c) => c.at(-1));
  assert.ok(gone.includes(STEP) && !gone.includes(BASE));
  await s.close();
});

test("previews: at most six, a stop cancels the build, bad settings refused", async () => {
  const s = setup();
  s.repo("many");
  s.commit("many", "Dockerfile", "FROM scratch", "Base");
  for (let i = 0; i < 7; i++) s.sh("many", "branch", `b${i}`);
  s.o.gate = new Promise(() => undefined);
  const ids: string[] = [];
  for (let i = 0; i < 6; i++) ids.push((await s.post("preview", { repo: "many", branch: `b${i}`, config: CONFIG })).id);
  await assert.rejects(s.post("preview", { repo: "many", branch: "b6", config: CONFIG }), /Déjà 6/);
  for (const id of ids.slice(1)) await s.post("preview-stop", { id });
  await new Promise((r) => setTimeout(r, 40));
  await s.post("preview-stop", { id: ids[0] });
  assert.ok((await s.get("previews")).items.every((i: { state: string }) => i.state === "stopped"));
  assert.equal(s.boxes.length, 0);

  const bad = [
    { dockerfile: "../Dockerfile" },
    { dockerfile: "/etc/passwd" },
    { context: "--output=x" },
    { port: 0 },
    { memory: 999_999 },
    { env: { "A B": "x" } },
    { env: { A: "x\ny" } },
    { buildArgs: { A: 1 } },
  ];
  for (const b of bad) await assert.rejects(s.post("preview", { repo: "many", branch: "b0", config: { ...CONFIG, ...b } }), JSON.stringify(b));
  for (const branch of ["--upload-pack=x", "a..b", "nope"]) await assert.rejects(s.post("preview", { repo: "many", branch, config: CONFIG }), branch);
  await s.close();
});

test("workspace: one folder mounted, as the user, password only in the container; other containers can't be touched", async () => {
  const s = setup();
  s.repo("app");
  s.commit("app", "a", "1", "x");
  await s.post("workspace", { repo: "app" });
  const box = s.boxes[0]!;
  const run = box.args.join(" ");
  const mounts = box.args.filter((_a, i) => box.args[i - 1] === "--mount");
  assert.deepEqual(mounts, [`type=bind,source=${join(s.DEV, "app")},target=/work/app`, `type=bind,source=${join(s.base, "state", "code")},target=/data`], "the project, and the settings kept between runs");
  assert.ok(!box.args.includes("-v") && run.endsWith("--user-data-dir /data/user --extensions-dir /data/extensions /work/app"));
  assert.ok(run.includes(`type=bind,source=${join(s.DEV, "app")},target=/work/app`));
  assert.ok(run.includes(`--user ${process.getuid!()}:${process.getgid!()}`) && run.includes("--memory 2g"));
  assert.ok(!run.includes("PASSWORD="), "not on the command line");
  assert.equal((await s.get("workspace", { repo: "app" })).password, "from-the-container");
  assert.ok(!JSON.stringify(await s.get("workspaces")).includes("password"));

  // Its end can be put off, up to 12 hours; the choice outlives the agent.
  await assert.rejects(s.post("workspace-extend", { repo: "app", hours: 13 }), /Entre 1 et 12/);
  await assert.rejects(s.post("workspace-extend", { repo: "app", hours: "2" }));
  await s.post("workspace-extend", { repo: "app", hours: 6 });
  mod.init(s.ctx);
  const left = Date.parse((await s.get("workspace", { repo: "app" })).expiresAt) - Date.now();
  assert.ok(left > 8.9 * 3_600_000 && left <= 9 * 3_600_000, "added to the 3 hours it had");
  await s.post("workspace-extend", { repo: "app", hours: 12 });
  assert.ok(Date.parse((await s.get("workspace", { repo: "app" })).expiresAt) - Date.now() <= 12 * 3_600_000, "never past the limit");
  await mod.reap(Date.now() + 4 * 3_600_000);
  assert.equal(s.boxes.length, 1);

  const foreign = { id: "f".repeat(64), name: "production", state: "running", labels: {}, image: "db", args: [] };
  // Right name, but not our label.
  const lookalike = { ...foreign, id: "e".repeat(64), name: box.name.replace(/app/, "zzz") };
  // Ours by its labels, but of another agent on the same machine.
  const other = { ...foreign, id: "d".repeat(64), name: box.name.replace(/app/, "yyy"), labels: { ...box.labels, "nocturne.agent": "0" } };
  s.boxes.push(foreign, lookalike, other);
  await assert.rejects(mod.checkOwn("workspace", other.id), /n'appartient pas/);
  await assert.rejects(mod.checkOwn("preview", foreign.id), /n'appartient pas/);
  await assert.rejects(mod.checkOwn("workspace", lookalike.name), /n'appartient pas/);
  await assert.rejects(mod.checkOwn("preview", box.id), /n'appartient pas/, "a workspace is not a preview");
  await assert.rejects(mod.checkOwn("preview", "production"), /bad container/);
  await mod.reap(Date.now() + 13 * 3_600_000);
  assert.deepEqual(s.boxes.map((b) => b.name), ["production", lookalike.name, other.name], "only ours stops, at its hour");
  assert.ok(!s.calls.some((c) => c[0] === "rm" && [foreign.id, lookalike.id, other.id].includes(c[c.length - 1]!)));
  assert.ok(!readFileSync(new URL("../../../agent/forge.mjs", import.meta.url), "utf8").includes("shell: true"));
  await s.close();
});

test("workspace: opens on a folder of the project, and nowhere else", async () => {
  const s = setup();
  s.repo("app");
  mkdirSync(join(s.DEV, "app", "apps/web"), { recursive: true });
  s.commit("app", "apps/web/a.ts", "1", "x");
  assert.deepEqual(await s.get("repo-folders", { repo: "app" }), ["apps", "apps/web"]);
  for (const dir of ["../x", "/etc", "nope", "-x"]) await assert.rejects(s.post("workspace", { repo: "app", dir }), dir);
  await s.post("workspace", { repo: "app", dir: "apps/web" });
  assert.equal(s.boxes[0]!.args.at(-1), "/work/app/apps/web");
  assert.equal((await s.get("workspace", { repo: "app" })).dir, "apps/web");
  await s.close();
});

test("previews: BuildKit and root are explained, root is a setting, what builds leave behind goes", async () => {
  assert.deepEqual(mod.needsBuildkit("# RUN --mount\nFROM node\nRUN echo --mount\nRUN \\\n  --mount=type=cache,target=/x npm ci"), { line: 4, what: "RUN --mount" });
  assert.equal(mod.needsBuildkit("FROM a\nCOPY --from=b --chown=1 x y\nRUN cat <a && echo '<<'\nCMD [\"x\"]"), null);
  assert.equal(mod.needsBuildkit("FROM a\nCOPY --chmod=755 x y").what, "COPY --chmod");
  assert.equal(mod.needsBuildkit("FROM a\nRUN <<EOF\necho\nEOF").what, "RUN <<EOF");
  assert.equal(mod.needsBuildkit("FROM --platform=$BUILDPLATFORM a").line, 1);

  const log = [
    "Step 1/4 : FROM base",
    " ---> aaaaaaaaaaaa",
    "Step 2/4 : RUN a",
    " ---> Using cache",
    " ---> bbbbbbbbbbbb",
    "Step 3/4 : RUN b",
    " ---> Running in dddddddddddd",
    " ---> cccccccccccc",
  ].join("\n");
  assert.deepEqual(mod.builtSteps(log), { mine: ["cccccccccccc"], cached: ["bbbbbbbbbbbb"] });

  const s = setup();
  s.repo("site");
  s.commit("site", "Dockerfile", "FROM base\nRUN --mount=type=cache,target=/x true", "Base");
  const last = async () => (await s.get("previews")).items[0];
  const plain = s.ctx.run;
  let steps = new Set(["cccccccccccc"]);
  s.ctx.run = (async (cmd: string, args: string[], opt: object) => {
    if (cmd === "docker" && args[0] === "buildx") return { ok: false, code: 1, stdout: "", stderr: "" };
    if (cmd === "docker" && args[0] === "logs") return { ok: true, code: 0, stdout: "", stderr: "nginx: chown() failed (1: Operation not permitted)" };
    if (cmd === "docker" && args[1] === "inspect" && steps.has(args.at(-1)!)) return { ok: true, code: 0, stdout: "0\t0", stderr: "" };
    if (cmd === "docker" && args[0] === "rmi" && args[1] === "--no-prune") return { ok: steps.delete(args[2]!), code: 0, stdout: "", stderr: "" };
    return plain(cmd, args, opt);
  }) as typeof plain;
  mod.init(s.ctx);
  await s.post("preview", { repo: "site", branch: "main", config: CONFIG });
  await mod.pump();
  assert.deepEqual([(await last()).state, (await last()).hint], ["failed", "buildkit"]);
  assert.match((await last()).error, /Ligne 2 .*RUN --mount/);
  assert.ok(!s.calls.some((c) => c[0] === "build"), "nothing is built for nothing");

  s.commit("site", "Dockerfile", "FROM base", "Simple");
  const build = s.ctx.stream;
  (s.ctx as { stream: unknown }).stream = async (cmd: string, args: string[], o: { signal: AbortSignal; out: { write(t: string): void } }) => (o.out.write(`${log}\n`), build(cmd, args, o));
  s.o.failBuild = true;
  await s.post("preview", { repo: "site", branch: "main", config: CONFIG });
  await mod.pump();
  assert.equal(steps.size, 0, "a failed build leaves no unnamed image");
  s.o.failBuild = false;
  steps = new Set(["cccccccccccc"]);
  s.o.silent = true;
  await s.post("preview", { repo: "site", branch: "main", config: CONFIG });
  await mod.pump();
  assert.deepEqual([(await last()).hint, steps.size, s.boxes.length], ["root", 0, 0]);

  steps = new Set(["cccccccccccc"]);
  await s.post("preview", { repo: "site", branch: "main", config: { ...CONFIG, root: true } });
  await mod.pump();
  const args = s.boxes[0]!.args.join(" ");
  assert.ok(args.includes("--cap-drop ALL --cap-add CHOWN") && args.includes("no-new-privileges") && !/SYS_ADMIN|--privileged/.test(args));
  assert.deepEqual([(await last()).state, steps.size], ["running", 1]);

  // Its end is put off; then stopped, nothing stays, and the list can be cleared.
  const { id } = await last();
  await assert.rejects(s.post("preview-extend", { id, hours: 400 }), /Entre 1 et 336/);
  await s.post("preview-extend", { id, hours: 100 });
  await mod.reap(Date.now() + 50 * 3_600_000);
  assert.ok((await last()).live);
  assert.match((await s.get("preview-output", { id })).text, /chown/);
  await s.post("preview-stop", { id });
  assert.equal(steps.size, 0);
  assert.equal((await s.post("preview-clean", {})).forgotten, 1);
  assert.deepEqual((await s.get("previews")).items, []);
  assert.deepEqual(readdirSync(join(s.base, "state", "previews")), []);
  await s.close();
});
