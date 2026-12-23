// Nocturne host agent: runs on the server as its user, so Git, GitHub (gh), files and the
// terminal act with that user's own keys and rights. Nocturne reaches it with a shared token;
// it listens on one address only (the Docker bridge by default). No shell between a request
// and a command: every action is a fixed program with checked arguments.
import { execFile, spawn } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { mkdir, readdir, rename, rm, stat, writeFile, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, hostname, loadavg, totalmem, freemem, uptime, cpus } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { WebSocketServer } from "ws";
import * as docker from "./docker.mjs";
import * as forge from "./forge.mjs";
import * as host from "./host.mjs";
import * as keyboard from "./keyboard.mjs";
import * as lab from "./lab.mjs";
import * as shot from "./shot.mjs";
import * as storage from "./storage.mjs";
import pty from "@homebridge/node-pty-prebuilt-multiarch";

const env = process.env;
const TOKEN = env.AGENT_TOKEN ?? "";
if (TOKEN.length < 32) throw new Error("AGENT_TOKEN missing or too short");
const BIND = env.AGENT_BIND ?? "172.17.0.1";
const PORT = Number(env.AGENT_PORT ?? 4299);
/** Where the Git repositories are (each folder with a .git). */
const DEV = resolve(env.AGENT_DEV_ROOT ?? join(homedir(), "dev"));
/** Folders the file explorer may open: "Label=/path;Label2=/path2". */
const ROOTS = (env.AGENT_FILE_ROOTS ?? `Dev=${DEV}`)
  .split(";")
  .map((x) => x.split("="))
  .filter(([l, p]) => l && p && existsSync(p))
  .map(([label, p]) => ({ label, path: realpathSync(p) }));
/** Disks shown in the server's pulse: "Label=/mount;…". */
const DISKS = (env.AGENT_DISKS ?? "Système=/")
  .split(";")
  .map((x) => x.split("="))
  .filter(([l, p]) => l && p && existsSync(p));

const run = (cmd, args, o = {}) =>
  new Promise((res) => {
    execFile(
      cmd,
      args,
      { maxBuffer: 30_000_000, timeout: o.timeout ?? 60_000, cwd: o.cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", ...(o.env ?? {}) } },
      (err, stdout, stderr) => res({ ok: !err, code: err?.code ?? 0, stdout: String(stdout), stderr: String(stderr) }),
    );
  });

class Bad extends Error {
  constructor(msg, status = 400) {
    super(msg);
    this.status = status;
  }
}

/* ── Paths ── */

function inRoot(rootLabel, rel = "") {
  const root = ROOTS.find((r) => r.label === rootLabel);
  if (!root) throw new Bad("unknown root", 404);
  if (typeof rel !== "string" || rel.includes("\0")) throw new Bad("bad path");
  const abs = resolve(root.path, rel.replace(/^\/+/, ""));
  if (abs !== root.path && !abs.startsWith(root.path + sep)) throw new Bad("outside the root", 403);
  // Links are followed from the nearest thing that exists: a new file in a linked folder, or one
  // that a broken link would create elsewhere, is judged by where it would really be.
  let up = abs;
  while (up !== root.path && !lstatSync(up, { throwIfNoEntry: false })) up = dirname(up);
  let real;
  try {
    real = realpathSync(up);
  } catch {
    throw new Bad(up === root.path ? "unknown root" : "broken link", up === root.path ? 404 : 403);
  }
  if (real !== root.path && !real.startsWith(root.path + sep)) throw new Bad("link outside the root", 403);
  return abs;
}

/* ── Pulse ── */

let lastCpu = null;
function cpuUse() {
  const t = cpus().reduce(
    (a, c) => {
      const s = c.times;
      a.idle += s.idle;
      a.total += s.user + s.nice + s.sys + s.idle + s.irq;
      return a;
    },
    { idle: 0, total: 0 },
  );
  const prev = lastCpu;
  lastCpu = t;
  if (!prev || t.total === prev.total) return null;
  return 1 - (t.idle - prev.idle) / (t.total - prev.total);
}
cpuUse();

async function metrics() {
  const gpu = await run(
    "nvidia-smi",
    ["--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw", "--format=csv,noheader,nounits"],
    { timeout: 5000 },
  );
  const g = gpu.ok
    ? gpu.stdout
        .trim()
        .split("\n")[0]
        .split(",")
        .map((x) => x.trim())
    : null;
  const disks = await Promise.all(
    DISKS.map(async ([label, p]) => {
      const r = await run("df", ["-B1", "--output=size,used,avail", p], { timeout: 5000 });
      const [size, used, avail] = (r.stdout.trim().split("\n")[1] ?? "").trim().split(/\s+/).map(Number);
      return { label, path: p, size, used, avail };
    }),
  );
  let temp = null;
  try {
    const zones = await readdir("/sys/class/thermal");
    const ts = await Promise.all(
      zones
        .filter((z) => z.startsWith("thermal_zone"))
        .map(async (z) => Number(await readFile(`/sys/class/thermal/${z}/temp`, "utf8").catch(() => "0")) / 1000),
    );
    temp = Math.max(...ts.filter((x) => x > 0 && x < 120));
    if (!Number.isFinite(temp)) temp = null;
  } catch {}
  const dk = await run("docker", ["ps", "-a", "--format", "{{json .}}"], { timeout: 10_000 });
  const containers = dk.ok
    ? dk.stdout
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .map((c) => ({ name: c.Names, image: c.Image, state: c.State, status: c.Status, ports: c.Ports }))
    : null;
  return {
    host: hostname(),
    uptime: uptime(),
    load: loadavg(),
    cpu: { use: cpuUse(), cores: cpus().length, model: cpus()[0]?.model ?? "", temp },
    mem: { total: totalmem(), free: freemem(), available: memAvailable() },
    gpu: g ? { name: g[0], temp: +g[1], use: +g[2] / 100, memUsed: +g[3] * 1048576, memTotal: +g[4] * 1048576, power: +g[5] } : null,
    disks,
    containers,
    at: new Date().toISOString(),
  };
}
function memAvailable() {
  try {
    const m = /MemAvailable:\s+(\d+)/.exec(readFileSync("/proc/meminfo", "utf8"));
    return m ? Number(m[1]) * 1024 : null;
  } catch {
    return null;
  }
}

/* ── Git ── */

async function repos() {
  const names = (await readdir(DEV, { withFileTypes: true })).filter((d) => d.isDirectory() && existsSync(join(DEV, d.name, ".git"))).map((d) => d.name);
  return Promise.all(names.map(repoSummary));
}
function repoPath(name) {
  if (typeof name !== "string" || !/^(?!\.{1,2}$)[\w.-]+$/.test(name)) throw new Bad("bad repo");
  const p = join(DEV, name);
  if (!existsSync(join(p, ".git"))) throw new Bad("not a repo", 404);
  return p;
}
const git = (name, args, o) => run("git", ["-c", "core.quotepath=off", "-c", "color.ui=never", ...args], { cwd: repoPath(name), ...o });

async function repoSummary(name) {
  const [st, last, remote] = await Promise.all([
    git(name, ["status", "--porcelain=v2", "--branch"]),
    git(name, ["log", "-1", "--format=%H%x1f%s%x1f%an%x1f%aI"]),
    git(name, ["remote", "get-url", "origin"]),
  ]);
  const lines = st.stdout.split("\n");
  const head = lines.find((l) => l.startsWith("# branch.head "))?.slice(14) ?? null;
  const ab = /# branch\.ab \+(\d+) -(\d+)/.exec(st.stdout);
  const dirty = lines.filter((l) => /^[12u?] /.test(l)).length;
  const [hash, subject, author, date] = last.stdout.trim().split("\x1f");
  return {
    name,
    branch: head,
    dirty,
    ahead: ab ? +ab[1] : 0,
    behind: ab ? +ab[2] : 0,
    // A token written in the address stays on this machine.
    remote: remote.ok ? remote.stdout.trim().replace(/^(\w+:\/\/)[^/@]+@/, "$1") : null,
    last: hash ? { hash, subject, author, date } : null,
  };
}

async function repoStatus(name) {
  const st = await git(name, ["status", "--porcelain=v2", "--branch", "-uall"]);
  const files = [];
  for (const l of st.stdout.split("\n")) {
    if (l.startsWith("1 ") || l.startsWith("2 ")) {
      const parts = l.split(" ");
      const xy = parts[1];
      const path = l.startsWith("2 ") ? l.split("\t")[0].split(" ").slice(9).join(" ") : parts.slice(8).join(" ");
      files.push({ path, staged: xy[0] !== ".", unstaged: xy[1] !== ".", code: xy });
    } else if (l.startsWith("? ")) files.push({ path: l.slice(2), staged: false, unstaged: true, code: "??" });
    else if (l.startsWith("u ")) files.push({ path: l.split(" ").slice(10).join(" "), staged: false, unstaged: true, code: "UU" });
  }
  return { ...(await repoSummary(name)), files };
}

const LOG_ARGS = (n) => ["log", "--all", "--date-order", `-n${Math.min(1000, n)}`, "--format=%H%x1f%P%x1f%D%x1f%s%x1f%an%x1f%aI"];
async function repoLog(name, n = 300) {
  return parseLog((await git(name, LOG_ARGS(n))).stdout);
}
function parseLog(stdout) {
  return stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [hash, parents, refs, subject, author, date] = l.split("\x1f");
      return { hash, parents: parents ? parents.split(" ") : [], refs: refs ? refs.split(", ") : [], subject, author, date };
    });
}

const okRef = (s) => typeof s === "string" && /^[\w./-]{1,200}$/.test(s) && !s.includes("..") && !s.startsWith("-");
const okHash = (s) => typeof s === "string" && /^[0-9a-f]{4,40}$/.test(s);
const okFile = (s) => typeof s === "string" && s.length < 1000 && !s.startsWith("-") && !s.includes("\0");

async function gitAction(name, b) {
  const files = Array.isArray(b.files) ? b.files.filter(okFile) : [];
  const out = async (args, o) => {
    const r = await git(name, args, o);
    if (!r.ok) throw new Bad((r.stderr || r.stdout).trim().slice(0, 2000) || "git failed");
    return r.stdout + r.stderr;
  };
  switch (b.action) {
    case "stage":
      return out(["add", "--", ...(files.length ? files : ["."])]);
    case "unstage":
      return out(["restore", "--staged", "--", ...(files.length ? files : ["."])]);
    case "discard":
      if (!files.length) throw new Bad("files required");
      return out(["restore", "--", ...files]);
    case "commit": {
      if (typeof b.message !== "string" || !b.message.trim()) throw new Bad("message required");
      return out(["commit", "-m", b.message.slice(0, 5000)]);
    }
    case "checkout":
      if (!okRef(b.ref)) throw new Bad("bad ref");
      return out(["switch", b.ref]);
    case "branch":
      if (!okRef(b.ref)) throw new Bad("bad ref");
      return out(["switch", "-c", b.ref]);
    case "merge":
      if (!okRef(b.ref)) throw new Bad("bad ref");
      return out(["merge", "--no-edit", b.ref]);
    case "fetch":
      return out(["fetch", "--all", "--prune"], { timeout: 120_000 });
    case "pull":
      return out(["pull", "--ff-only"], { timeout: 120_000 });
    case "push":
      return out(["push", ...(b.setUpstream ? ["-u", "origin", "HEAD"] : [])], { timeout: 120_000 });
    case "stash":
      return out(["stash", "push", "-u", ...(b.message ? ["-m", String(b.message).slice(0, 200)] : [])]);
    case "stash-pop":
      return out(["stash", "pop"]);
    default:
      throw new Bad("unknown action");
  }
}

/** Commits per day over a year, all repositories, by the configured author. */
async function heatmap() {
  const since = new Date(Date.now() - 366 * 86400_000).toISOString().slice(0, 10);
  const list = await repos();
  const days = {};
  await Promise.all(
    list.map(async (r) => {
      const email = (await git(r.name, ["config", "user.email"])).stdout.trim();
      const res = await git(r.name, ["log", "--all", `--since=${since}`, "--format=%ad", "--date=short", ...(email ? [`--author=${email}`] : [])]);
      for (const d of res.stdout.split("\n").filter(Boolean)) days[d] = (days[d] ?? 0) + 1;
    }),
  );
  return days;
}

/* ── GitHub (gh, logged in as this user) ── */

/* Every branch of a GitHub repository, without cloning it into the dev folder:
   a bare, blob-less mirror (history only) kept in the cache and fetched at most once a minute. */
const MIRRORS = join(homedir(), ".cache", "nocturne", "gh-mirrors");
const fetchedAt = new Map();
const GH_CRED = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];
async function ghGraph(slug, n) {
  const dir = join(MIRRORS, slug.replace("/", "__") + ".git");
  if (!existsSync(dir)) {
    await mkdir(MIRRORS, { recursive: true });
    await gh(["repo", "clone", slug, dir, "--", "--bare", "--filter=blob:none", "--quiet"], { timeout: 300_000 });
    fetchedAt.set(dir, Date.now());
  } else if (Date.now() - (fetchedAt.get(dir) ?? 0) > 60_000) {
    const f = await run("git", [...GH_CRED, "-C", dir, "fetch", "--prune", "--quiet", "origin", "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*"], {
      timeout: 120_000,
    });
    if (!f.ok) throw new Bad((f.stderr || "fetch failed").trim().slice(0, 500), 502);
    fetchedAt.set(dir, Date.now());
  }
  const r = await run("git", ["-C", dir, ...LOG_ARGS(n)]);
  if (!r.ok) throw new Bad((r.stderr || "log failed").trim().slice(0, 500), 502);
  return parseLog(r.stdout);
}

async function gh(args, o) {
  const r = await run("gh", args, { timeout: 90_000, ...o });
  if (!r.ok) throw new Bad((r.stderr || r.stdout).trim().slice(0, 2000) || "gh failed", 502);
  return r.stdout;
}
const okSlug = (s) => typeof s === "string" && /^[\w.-]+\/[\w.-]+$/.test(s);
async function github(path, q) {
  if (path === "user") return JSON.parse(await gh(["api", "user"]));
  if (path === "repos")
    return JSON.parse(
      await gh([
        "repo",
        "list",
        "--limit",
        "100",
        "--json",
        "name,nameWithOwner,description,isPrivate,isFork,pushedAt,url,stargazerCount,primaryLanguage,defaultBranchRef",
      ]),
    );
  if (!okSlug(q.repo)) throw new Bad("bad repo");
  if (path === "pulls")
    return JSON.parse(
      await gh([
        "pr",
        "list",
        "-R",
        q.repo,
        "--state",
        "all",
        "--limit",
        "30",
        "--json",
        "number,title,state,author,headRefName,baseRefName,updatedAt,url,isDraft",
      ]),
    );
  if (path === "issues")
    return JSON.parse(await gh(["issue", "list", "-R", q.repo, "--state", "all", "--limit", "30", "--json", "number,title,state,author,updatedAt,url,labels"]));
  if (path === "runs")
    return JSON.parse(
      await gh([
        "run",
        "list",
        "-R",
        q.repo,
        "--limit",
        "15",
        "--json",
        "databaseId,displayTitle,status,conclusion,workflowName,headBranch,createdAt,url,event",
      ]),
    );
  if (path === "releases")
    return JSON.parse(await gh(["release", "list", "-R", q.repo, "--limit", "10", "--json", "name,tagName,publishedAt,isDraft,isPrerelease"]));
  if (path === "graph") {
    if (!okSlug(q.repo)) throw new Bad("repo required");
    return ghGraph(q.repo, Number(q.n) || 300);
  }
  throw new Bad("unknown", 404);
}
async function githubAction(b) {
  switch (b.action) {
    case "fork-clone": {
      if (!okSlug(b.repo)) throw new Bad("bad repo");
      const name = b.repo.split("/")[1];
      if (existsSync(join(DEV, name))) throw new Bad(`${name} already exists in the dev folder`, 409);
      await gh(["repo", "fork", b.repo, "--clone=false"]);
      const me = JSON.parse(await gh(["api", "user"])).login;
      await gh(["repo", "clone", `${me}/${name}`, join(DEV, name)], { timeout: 600_000 });
      return { cloned: name };
    }
    case "clone": {
      if (!okSlug(b.repo)) throw new Bad("bad repo");
      const name = b.repo.split("/")[1];
      if (existsSync(join(DEV, name))) throw new Bad(`${name} already exists in the dev folder`, 409);
      await gh(["repo", "clone", b.repo, join(DEV, name)], { timeout: 600_000 });
      return { cloned: name };
    }
    case "pr-create": {
      if (!okRef(b.head) || !okRef(b.base) || typeof b.title !== "string") throw new Bad("bad pr");
      const p = repoPath(b.local);
      const out = await gh(
        ["pr", "create", "--head", b.head, "--base", b.base, "--title", b.title.slice(0, 250), "--body", String(b.body ?? "").slice(0, 20000)],
        { cwd: p },
      );
      return { url: out.trim() };
    }
    case "publish": {
      // A folder of files (a code project) as a new repository, pushed.
      if (typeof b.name !== "string" || !/^[\w.-]{1,100}$/.test(b.name)) throw new Bad("bad name");
      if (!b.files || typeof b.files !== "object") throw new Bad("files required");
      const dir = join(DEV, b.name);
      if (existsSync(dir)) throw new Bad(`${b.name} already exists in the dev folder`, 409);
      for (const [p, c] of Object.entries(b.files)) {
        if (!okFile(p) || p.split("/").some((s) => s === ".." || s === "") || typeof c !== "string") throw new Bad("bad file");
        await mkdir(dirname(join(dir, p)), { recursive: true });
        await writeFile(join(dir, p), c);
      }
      const g = (args) => run("git", args, { cwd: dir });
      await g(["init", "-b", "main"]);
      await g(["add", "."]);
      const c = await g(["commit", "-m", String(b.message || "Premier commit")]);
      if (!c.ok) throw new Bad(c.stderr.slice(0, 1000));
      await gh(["repo", "create", b.name, b.private === false ? "--public" : "--private", "--source", dir, "--push"], { timeout: 180_000 });
      return { name: b.name, url: (await gh(["repo", "view", b.name, "--json", "url", "-q", ".url"], { cwd: dir })).trim() };
    }
    default:
      throw new Bad("unknown action");
  }
}

/* ── Files ── */

async function list(root, rel) {
  const abs = inRoot(root, rel);
  const entries = await readdir(abs, { withFileTypes: true });
  const items = await Promise.all(
    entries.map(async (e) => {
      try {
        const s = await stat(join(abs, e.name));
        return { name: e.name, dir: s.isDirectory(), size: s.size, mtime: s.mtime.toISOString() };
      } catch {
        return null;
      }
    }),
  );
  return { root, path: rel ?? "", items: items.filter(Boolean).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)) };
}

/* ── Areas in their own files: each exports init(ctx) and handle(method, path, query, readBody) ── */

const areas = [docker, forge, lab, keyboard, host, storage, shot];
const ctx = { env, run, git, gh, Bad, DEV, ROOTS, repoPath, repos, okRef, okHash, okSlug };
for (const a of areas) a.init(ctx);

/* ── HTTP ── */

const authOk = (h) => {
  const got = Buffer.from(String(h ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && timingSafeEqual(got, want);
};
const body = (req, max = 5_000_000) =>
  new Promise((res, rej) => {
    let n = 0;
    const chunks = [];
    req.on("data", (c) => {
      n += c.length;
      if (n > max) return (rej(new Bad("too big", 413)), req.destroy());
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        res(n ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        rej(new Bad("bad json"));
      }
    });
  });

const server = createServer(async (req, res) => {
  const send = (code, data) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(data)));
  const url = new URL(req.url, "http://agent");
  const p = url.pathname;
  const q = Object.fromEntries(url.searchParams);
  if (p === "/health") return send(200, { ok: true, roots: ROOTS.map((r) => r.label) });
  if (!authOk(req.headers.authorization)) return send(401, { error: "unauthorized" });
  try {
    for (const a of areas) {
      const out = await a.handle(req.method, p, q, () => body(req));
      if (out !== undefined) return send(200, out);
    }
    if (req.method === "GET") {
      if (p === "/metrics") return send(200, await metrics());
      if (p === "/git/repos") return send(200, await repos());
      if (p === "/git/heatmap") return send(200, await heatmap());
      let m;
      if ((m = /^\/git\/([\w.-]+)\/status$/.exec(p))) return send(200, await repoStatus(m[1]));
      if ((m = /^\/git\/([\w.-]+)\/log$/.exec(p))) return send(200, await repoLog(m[1], Number(q.n) || 300));
      if ((m = /^\/git\/([\w.-]+)\/branches$/.exec(p))) {
        const r = await git(m[1], ["branch", "-a", "--format=%(refname:short)%09%(HEAD)%09%(upstream:short)%09%(committerdate:iso-strict)"]);
        return send(
          200,
          r.stdout
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((l) => {
              const [name, head, upstream, date] = l.split("\t");
              return { name, current: head === "*", upstream: upstream || null, date };
            }),
        );
      }
      if ((m = /^\/git\/([\w.-]+)\/diff$/.exec(p))) {
        const args = q.commit
          ? okHash(q.commit)
            ? ["show", "--format=%H%n%P%n%an%n%aI%n%B%x1e", "--stat", "--patch", q.commit]
            : null
          : ["diff", ...(q.staged === "1" ? ["--cached"] : []), ...(q.path && okFile(q.path) ? ["--", q.path] : [])];
        if (!args) throw new Bad("bad commit");
        const r = await git(m[1], args);
        let text = r.stdout;
        // An untracked file has no diff: show it whole.
        if (!text && q.path && okFile(q.path) && !q.commit) {
          const f = join(repoPath(m[1]), q.path);
          if (existsSync(f) && (await stat(f)).size < 500_000)
            text =
              `+++ ${q.path} (nouveau fichier)\n` +
              (await readFile(f, "utf8"))
                .split("\n")
                .map((l) => "+" + l)
                .join("\n");
        }
        return send(200, { text: text.slice(0, 2_000_000) });
      }
      if (p.startsWith("/github/")) return send(200, await github(p.slice(8), q));
      if (p === "/fs/roots")
        return send(
          200,
          ROOTS.map((r) => ({ label: r.label })),
        );
      if (p === "/fs/list") return send(200, await list(q.root, q.path));
      if (p === "/fs/read") {
        const abs = inRoot(q.root, q.path);
        const s = await stat(abs);
        if (s.size > 2_000_000) throw new Bad("too big to open here: download it", 413);
        return send(200, { text: await readFile(abs, "utf8"), mtime: s.mtime.toISOString() });
      }
      if (p === "/fs/download") {
        const abs = inRoot(q.root, q.path);
        const s = await stat(abs);
        if (!s.isFile()) throw new Bad("not a file");
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-length": s.size,
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(basename(abs))}`,
        });
        return void createReadStream(abs).pipe(res);
      }
    }
    if (req.method === "PUT" && p === "/fs/upload") {
      const abs = inRoot(q.root, q.path);
      if (existsSync(abs) && q.overwrite !== "1") throw new Bad("exists", 409);
      await mkdir(dirname(abs), { recursive: true });
      await pipeline(req, createWriteStream(abs));
      return send(200, { saved: true });
    }
    if (req.method === "POST") {
      const b = await body(req);
      let m;
      if ((m = /^\/git\/([\w.-]+)$/.exec(p))) return send(200, { output: await gitAction(m[1], b) });
      if (p === "/github") return send(200, await githubAction(b));
      // Wakes the screen: GNOME refuses to share a session while the screen saver is up.
      if (p === "/desktop/wake") {
        const r = await run(
          "gdbus",
          [
            "call",
            "--session",
            "--dest",
            "org.gnome.ScreenSaver",
            "--object-path",
            "/org/gnome/ScreenSaver",
            "--method",
            "org.gnome.ScreenSaver.SetActive",
            "false",
          ],
          { timeout: 5000 },
        );
        return send(200, { woken: r.ok });
      }
      if (p === "/fs/write") {
        const abs = inRoot(b.root, b.path);
        if (typeof b.text !== "string") throw new Bad("text required");
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, b.text);
        return send(200, { saved: true });
      }
      if (p === "/fs/mkdir") return (await mkdir(inRoot(b.root, b.path), { recursive: true }), send(200, { ok: true }));
      if (p === "/fs/rename") {
        const from = inRoot(b.root, b.path);
        const to = inRoot(b.root, b.to);
        if (existsSync(to)) throw new Bad("exists", 409);
        await rename(from, to);
        return send(200, { ok: true });
      }
      if (p === "/fs/delete") {
        // Into a trash folder at the root, never gone at once.
        const abs = inRoot(b.root, b.path);
        const root = ROOTS.find((r) => r.label === b.root).path;
        if (abs === root) throw new Bad("not the root");
        const trash = join(root, ".nocturne-trash", new Date().toISOString().replace(/[:.]/g, "-"));
        await mkdir(trash, { recursive: true });
        await rename(abs, join(trash, basename(abs)));
        return send(200, { ok: true, trash: trash.slice(root.length + 1) });
      }
    }
    send(404, { error: "not found" });
  } catch (e) {
    send(e.status ?? 500, { error: String(e.message ?? e).slice(0, 2000) });
  }
});

/* ── Terminal: one pseudo-terminal per WebSocket ── */

const wss = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });
server.on("upgrade", async (req, socket, head) => {
  // Until the WebSocket takes over, nobody else listens: a connection cut short must not end the agent.
  socket.on("error", () => socket.destroy());
  const url = new URL(req.url, "http://agent");
  if (url.pathname !== "/term" || !authOk(req.headers.authorization)) return socket.destroy();
  // With ?container=, the shell opens inside that container instead of on the machine.
  const name = url.searchParams.get("container");
  const inside = name === null ? null : await docker.shellIn(name).catch(() => false);
  if (inside === false || socket.destroyed) return void (inside && inside.end(), socket.destroy());
  wss.handleUpgrade(req, socket, head, (ws) => {
    const cols = Math.min(400, Number(url.searchParams.get("cols")) || 100);
    const rows = Math.min(200, Number(url.searchParams.get("rows")) || 30);
    const term = pty.spawn(inside ? "docker" : env.SHELL || "/bin/bash", inside ? inside.args : ["-l"], {
      name: "xterm-256color",
      cols,
      rows,
      cwd: homedir(),
      env: { ...env, TERM: "xterm-256color", AGENT_TOKEN: "" },
    });
    term.onData((d) => ws.readyState === 1 && ws.send(d));
    term.onExit(() => ws.close());
    ws.on("message", (m) => {
      const s = m.toString();
      // Control messages are JSON with a leading NUL; the rest is keystrokes.
      if (s.startsWith("\u0000")) {
        try {
          const c = JSON.parse(s.slice(1));
          if (c.resize) term.resize(Math.min(400, c.resize.cols), Math.min(200, c.resize.rows));
        } catch {}
      } else term.write(s);
    });
    ws.on("close", () => (term.kill(), inside?.end()));
  });
});

server.listen(PORT, BIND, () => console.log(`agent on ${BIND}:${PORT}, repos in ${DEV}, roots: ${ROOTS.map((r) => r.label).join(", ")}`));
