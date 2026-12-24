// Projects, journal, previews and workspaces. Like the rest of the agent: fixed programs with
// checked arguments, never a shell. Containers are only ever stopped or removed when they carry
// one of our own labels.
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { get as httpGet } from "node:http";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { rows } from "./containers.mjs";
import * as gitMore from "./forge-git.mjs";
import * as github from "./forge-github.mjs";
import * as pictures from "./forge-pictures.mjs";
import * as tools from "./forge-tools.mjs";
import * as trees from "./forge-tree.mjs";

// `hours`: how long it lives. `most`: how far from now it can be put off.
const PREVIEW = { kind: "preview", from: 4300, to: 4349, max: 6, hours: 48, most: 14 * 24 };
const WORKSPACE = { kind: "workspace", from: 4350, to: 4359, max: 10, hours: 3, most: 12 };
const LOG_MAX = 5_000_000;
const HOUR = 3_600_000;

let ctx;
let S; // settings read once from the environment

export function init(c) {
  ctx = c;
  const env = c.env;
  const bind = env.AGENT_PREVIEW_BIND || "127.0.0.1";
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(bind)) throw new Error("AGENT_PREVIEW_BIND must be an IPv4 address");
  S = {
    bind,
    host: /^[\w.-]+$/.test(env.AGENT_PREVIEW_HOST ?? "") ? env.AGENT_PREVIEW_HOST : bind === "0.0.0.0" ? null : bind,
    dir: resolve(env.AGENT_FORGE_STATE || join(homedir(), ".cache", "nocturne", "forge")),
    image: env.AGENT_WORKSPACE_IMAGE || "codercom/code-server:latest",
    scan: argv(env.AGENT_VAULT_SCAN),
  };
  // Two agents on one machine (a test one next to the real one) leave each other's containers alone.
  S.me = sha(S.dir).slice(0, 12);
  mkdirSync(join(S.dir, "previews"), { recursive: true, mode: 0o700 });
  rmSync(join(S.dir, "tmp"), { recursive: true, force: true });
  previews.clear();
  workspaces.clear();
  probes.clear();
  queue.length = 0;
  buildx = null;
  ends = readState("expiry.json");
  steps = readState("steps.json");
  tools.init(c, { dir: S.dir, ownRepo, tail });
  gitMore.init(c);
  github.init(c);
  pictures.init(c, { ownRepo, repoNames });
  trees.init(c, { repoNames });
  for (const f of readdirSync(join(S.dir, "previews")).filter((x) => x.endsWith(".json"))) {
    try {
      const e = JSON.parse(readFileSync(join(S.dir, "previews", f), "utf8"));
      if (e.state === "queued" || e.state === "building") {
        Object.assign(e, { state: "failed", error: "L'agent a redémarré pendant la construction.", finishedAt: now() });
        steps.lost = [...new Set([...(steps.lost ?? []), ...builtSteps(readLog(e.id)).mine])];
      }
      previews.set(e.id, e);
    } catch {
      /* a broken state file is only a lost line of history */
    }
  }
  if (!c.noTimers) setInterval(() => void reap().catch((e) => console.error("forge reap", e)), 60_000).unref();
}

/** Small JSON kept next to the previews; anything unreadable starts empty. */
function readState(name) {
  try {
    return JSON.parse(readFileSync(join(S.dir, name), "utf8"));
  } catch {
    return {};
  }
}
const writeState = (name, v) => writeFileSync(join(S.dir, name), JSON.stringify(v));
let ends = {}; // container id → when it stops, once put off
let steps = {}; // preview id → unnamed images its builds left; "lost": those that could not go yet
let buildx = null;

function argv(s) {
  if (!s) return null;
  try {
    const a = JSON.parse(s);
    if (Array.isArray(a) && a.length && a.every((x) => typeof x === "string" && x)) return a;
  } catch {
    /* said below */
  }
  console.error('AGENT_VAULT_SCAN ignored: expected a JSON array of strings, e.g. ["docker","exec",…]');
  return null;
}

const now = () => new Date().toISOString();
const bad = (msg, status) => new ctx.Bad(msg, status);
const lines = (s) => s.split("\n").filter(Boolean);
const docker = (args, o) => ctx.run("docker", args, o);
const sha = (s) => createHash("sha256").update(s).digest("hex");

/* ── Repositories ── */

const isWorktree = (name) => !lstatSync(join(ctx.DEV, name, ".git")).isDirectory();

/** The folder of a repository we may build or mount: a real one, directly in the dev folder. */
export function ownRepo(name) {
  if (typeof name !== "string" || /^\.+$/.test(name)) throw bad("bad repo");
  const p = ctx.repoPath(name);
  if (isWorktree(name)) throw bad("Un worktree n'est pas un projet.");
  const real = realpathSync(p);
  if (dirname(real) !== realpathSync(ctx.DEV)) throw bad("outside the dev folder", 403);
  return real;
}

const repoNames = () =>
  readdirSync(ctx.DEV, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[\w.-]+$/.test(d.name) && existsSync(join(ctx.DEV, d.name, ".git")) && !isWorktree(d.name))
    .map((d) => d.name);

/** "owner/name" on GitHub. The address itself stays here: it may hold a token. */
export const slugOf = (remote) => /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(remote.trim())?.[1] ?? null;

async function heads(name) {
  const r = await ctx.git(name, ["for-each-ref", "--sort=-committerdate", "--format=%(refname:lstrip=2)%09%(objectname)%09%(committerdate:iso-strict)%09%(subject)", "refs/heads"]);
  return lines(r.stdout).map((l) => {
    const [branch, hash, date, ...subject] = l.split("\t");
    return { branch, hash, date, subject: subject.join("\t") };
  });
}
async function mainBranch(name, hs) {
  const r = await ctx.git(name, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  const remote = r.ok ? r.stdout.trim().replace(/^origin\//, "") : null;
  if (remote) return remote;
  return ["main", "master"].find((b) => hs.some((h) => h.branch === b)) ?? null;
}

const ACTIVITY_DAYS = 56;
async function repoState(name) {
  const [st, hs, remote, unpushed, act, any] = await Promise.all([
    ctx.git(name, ["status", "--porcelain=v2", "--branch"]),
    heads(name),
    ctx.git(name, ["remote", "get-url", "origin"]),
    ctx.git(name, ["rev-list", "--count", "--branches", "--not", "--remotes"]),
    ctx.git(name, ["log", "--branches", `--since=${ACTIVITY_DAYS}.days`, "--format=%ad", "--date=format-local:%Y-%m-%d"]),
    ctx.git(name, ["remote"]),
  ]);
  const remotes = lines(any.stdout);
  const status = st.stdout.split("\n");
  const activity = {};
  for (const d of lines(act.stdout)) activity[d] = (activity[d] ?? 0) + 1;
  const last = hs[0] ?? null;
  return {
    name,
    branch: status.find((l) => l.startsWith("# branch.head "))?.slice(14) ?? null,
    main: await mainBranch(name, hs),
    dirty: status.filter((l) => /^[12u?] /.test(l)).length,
    ahead: remotes.length ? Number(unpushed.stdout.trim()) || 0 : 0,
    behind: Number(/# branch\.ab \+\d+ -(\d+)/.exec(st.stdout)?.[1] ?? 0),
    hasRemote: remotes.length > 0,
    slug: remote.ok ? slugOf(remote.stdout) : null,
    last: last && { hash: last.hash, subject: last.subject, date: last.date, branch: last.branch },
    activity,
  };
}

async function overview() {
  const names = repoNames();
  const [repos, containers] = await Promise.all([Promise.all(names.map(repoState)), composeContainers(names)]);
  return { repos, containers };
}

/** Containers of a repository's own compose project (its working folder, or its name). */
async function composeContainers(names) {
  const all = await rows().catch(() => []);
  return all.flatMap(({ name, image, state, status, labels }) => {
    const project = labels["com.docker.compose.project"];
    const dir = labels["com.docker.compose.project.working_dir"];
    if (!project) return [];
    const byDir = dir?.startsWith(ctx.DEV + sep) ? dir.slice(ctx.DEV.length + 1).split(sep)[0] : null;
    const repo = names.includes(byDir) ? byDir : !byDir && names.includes(project) ? project : null;
    return repo ? [{ name, image, state, status, repo }] : [];
  });
}

const US = "\x1f";
/** Commits by the repository's own author, on every local branch, since a date. */
async function commits(q) {
  const since = new Date(q.since ?? "");
  if (Number.isNaN(since.getTime())) throw bad("bad since");
  const all = await Promise.all(
    repoNames().map(async (repo) => {
      const emails = [...new Set(lines((await ctx.git(repo, ["config", "--get-all", "user.email"])).stdout))];
      if (!emails.length) return [];
      const r = await ctx.git(repo, [
        "log",
        "--branches",
        "--no-merges",
        "-F",
        ...emails.map((e) => `--author=<${e}>`),
        `--since=${since.toISOString()}`,
        "-n500",
        `--format=%x1e%H%x1f%S%x1f%aI%x1f%s%x1f%b%x1f`,
        ...(q.files === "1" ? ["--name-only"] : []),
      ]);
      return r.stdout
        .split("\x1e")
        .slice(1)
        .map((c) => {
          const [hash, ref, date, subject, body, files] = c.split(US);
          return { repo, hash, branch: ref.replace(/^refs\/heads\//, ""), date, subject, body: body.trim().slice(0, 1000), files: lines(files ?? "").slice(0, 60) };
        });
    }),
  );
  return all.flat();
}

async function repoDetail(name) {
  ownRepo(name);
  const hs = await heads(name);
  const main = await mainBranch(name, hs);
  const base = main && (hs.some((h) => h.branch === main) ? `refs/heads/${main}` : `refs/remotes/origin/${main}`);
  const remote = (await ctx.git(name, ["remote"])).stdout.trim() !== "";
  const count = async (a, b) => {
    const r = await ctx.git(name, ["rev-list", "--left-right", "--count", `${a}...${b}`]);
    const [behind, ahead] = r.stdout.trim().split("\t").map(Number);
    return r.ok ? { ahead, behind } : null;
  };
  const [log, files, branches] = await Promise.all([
    ctx.git(name, ["log", "--branches", "-n120", "--format=%H%x1f%S%x1f%aI%x1f%an%x1f%s"]),
    ctx.git(name, ["ls-files", "--", "Dockerfile", "*/Dockerfile", "*.Dockerfile", "Dockerfile.*", "*/Dockerfile.*"]),
    Promise.all(
      hs.slice(0, 30).map(async (h) => ({
        ...h,
        main: h.branch === main,
        ...((base && h.branch !== main && (await count(base, `refs/heads/${h.branch}`))) || { ahead: 0, behind: 0 }),
        unpushed: remote ? Number((await ctx.git(name, ["rev-list", "--count", `refs/heads/${h.branch}`, "--not", "--remotes"])).stdout.trim()) || 0 : 0,
      })),
    ),
  ]);
  return {
    branches,
    branchCount: hs.length,
    commits: lines(log.stdout).map((l) => {
      const [hash, ref, date, author, ...subject] = l.split(US);
      return { hash, branch: ref.replace(/^refs\/heads\//, ""), date, author, subject: subject.join(US) };
    }),
    dockerfiles: lines(files.stdout).slice(0, 30),
  };
}

/* ── The journal's notes: only ours, only by their own name, only inside the root ── */

/** A day, or a week ("2030-W01"). */
const NOTE_NAME = /^\d{4}-(\d{2}-\d{2}|W\d{2})_Journal\.md$/;

/** Written by Nocturne: the frontmatter says "type: journal-dev" and "statut: auto". */
export function isAutoNote(text) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(text)?.[1] ?? "";
  return /^type:\s*["']?journal-dev["']?\s*$/m.test(front) && /^statut:\s*["']?auto["']?\s*$/m.test(front);
}

function notePath(q) {
  const root = ctx.ROOTS.find((r) => r.label === q.root);
  if (!root) throw bad(`Le dossier « ${String(q.root).slice(0, 60)} » n'est pas partagé par l'agent.`, 404);
  if (!NOTE_NAME.test(q.name ?? "")) throw bad("bad note name");
  const parts = String(q.folder ?? "").split("/").filter(Boolean);
  if (parts.length > 12 || parts.some((p) => p.startsWith(".") || p.length > 120 || /[\0\\]/.test(p))) throw bad("bad folder");
  const file = join(root.path, ...parts, q.name);
  // The nearest folder that exists, links followed, must still be inside the root.
  let up = file;
  while (!existsSync(up)) up = dirname(up);
  const real = realpathSync(up);
  if (real !== root.path && !real.startsWith(root.path + sep)) throw bad("outside the root", 403);
  return file;
}

async function readNote(q) {
  const file = notePath(q);
  if (!existsSync(file)) return { text: null, sha: null, auto: false };
  if ((await stat(file)).size > 1_000_000) throw bad("too big", 413);
  const text = await readFile(file, "utf8");
  // Someone else's note is not shown, only reported.
  return isAutoNote(text) ? { text, sha: sha(text), auto: true } : { text: null, sha: null, auto: false, foreign: true };
}

async function writeNote(b) {
  const file = notePath(b);
  if (typeof b.text !== "string" || b.text.length > 1_000_000 || !isAutoNote(b.text)) throw bad("bad note");
  const old = await readNote(b);
  if (old.foreign) throw bad("Cette note n'a pas été créée par Nocturne : elle reste comme elle est.", 409);
  if (old.sha !== (b.sha ?? null)) throw bad("La note vient de changer : réessaie.", 409);
  if (old.text !== b.text) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = join(dirname(file), `.${b.name}.${randomBytes(4).toString("hex")}.tmp`);
    try {
      await writeFile(tmp, b.text, { flag: "wx" });
      await rename(tmp, file);
    } finally {
      await rm(tmp, { force: true });
    }
  }
  let indexed = null;
  if (S.scan) indexed = (await ctx.run(S.scan[0], S.scan.slice(1), { timeout: 120_000 })).ok;
  return { saved: true, sha: sha(b.text), indexed };
}

/* ── Our own containers ── */

const nameRe = { preview: /^nocturne-preview-[a-z0-9-]+$/, workspace: /^nocturne-workspace-[a-z0-9-]+$/ };

/** Every container that carries the label of this kind. */
async function owned({ kind }) {
  const f = ["ID", "Names", "State"].map((x) => `{{.${x}}}`);
  const l = ["id", "repo", "branch", "commit", "port", "expires", "started", "image", "dir"].map((x) => `{{.Label "nocturne.${x}"}}`);
  const r = await docker(["ps", "-a", "--no-trunc", "--filter", `label=nocturne.${kind}=1`, "--filter", `label=nocturne.agent=${S.me}`, "--format", [...f, ...l].join("\t")], { timeout: 15_000 });
  if (!r.ok) throw bad("Docker ne répond pas.", 502);
  return lines(r.stdout).map((x) => {
    const [cid, name, state, id, repo, branch, commit, port, expires, started, image, dir] = x.split("\t");
    return { cid, name, state, id, repo, branch, commit, port: Number(port), expires: ends[cid] ?? Number(expires), started: Number(started), image, dir: dir || null };
  });
}

/** The container's full id, after checking on the container itself that it is one of ours. */
export async function checkOwn(kind, ref) {
  if (!nameRe[kind]) throw bad("bad kind");
  if (typeof ref !== "string" || !(/^[0-9a-f]{12,64}$/.test(ref) || nameRe[kind].test(ref))) throw bad("bad container");
  const r = await docker(["container", "inspect", "--format", `{{.Id}}\t{{.Name}}\t{{index .Config.Labels "nocturne.${kind}"}}\t{{index .Config.Labels "nocturne.agent"}}`, ref], { timeout: 10_000 });
  if (!r.ok) return null;
  const [id, name, label, agent] = r.stdout.trim().split("\t");
  if (label !== "1" || agent !== S.me || !nameRe[kind].test(name.replace(/^\//, ""))) throw bad("Ce conteneur n'appartient pas à Nocturne.", 403);
  return id;
}
async function removeContainer(kind, ref) {
  const id = await checkOwn(kind, ref);
  if (!id) return;
  await docker(["rm", "-f", "-v", id], { timeout: 60_000 });
  if (ends[id]) (delete ends[id], writeState("expiry.json", ends));
}
/** Puts off the end of one of our containers, by that many hours; never further than the most one may last from now. */
async function setEnd(o, c, hours) {
  if (!between(hours, 1, o.most)) throw bad(`Entre 1 et ${o.most} heures.`);
  ends[c.cid] = Math.min(Math.max(c.expires, Date.now()) + hours * HOUR, Date.now() + o.most * HOUR);
  writeState("expiry.json", ends);
  return { expiresAt: iso(ends[c.cid]) };
}
async function removeImage(tag) {
  if (!/^nocturne-preview\/[a-z0-9-]+:[a-z0-9-]+$/.test(tag ?? "")) return pruneOurs();
  const r = await docker(["image", "inspect", "--format", '{{index .Config.Labels "nocturne.preview"}}\t{{.Parent}}', tag], { timeout: 10_000 });
  const [label, parent] = r.stdout.trim().split("\t");
  if (r.ok && label === "1" && (await docker(["rmi", tag], { timeout: 60_000 })).ok) await removeSteps(parent);
  await pruneOurs();
}
/** Docker keeps the unnamed steps of a build. Goes up from the image just removed, and stops at the first one with a name (the base). */
async function removeSteps(id) {
  for (let i = 0; i < 100 && /^sha256:[0-9a-f]{64}$/.test(id ?? ""); i++) {
    const r = await docker(["image", "inspect", "--format", "{{len .RepoTags}}\t{{len .RepoDigests}}\t{{.Parent}}", id], { timeout: 10_000 });
    const [tags, digests, parent] = r.stdout.trim().split("\t");
    if (!r.ok || tags !== "0" || digests !== "0" || !(await docker(["rmi", id], { timeout: 60_000 })).ok) return;
    id = parent;
  }
}
/**
 * The same commit built again leaves its former image without a name. Docker writes one step per label, in
 * alphabetical order: only a finished image carries "nocturne.repo", so the steps of a live one are left alone.
 */
async function pruneOurs() {
  const r = await docker(["image", "ls", "-q", "--no-trunc", "--filter", "dangling=true", "--filter", "label=nocturne.preview=1", "--filter", "label=nocturne.repo"], { timeout: 30_000 });
  for (const id of new Set(r.ok ? r.stdout.split("\n").filter(Boolean) : [])) await removeSteps(id);
}

/**
 * The unnamed images a build wrote, read in its output: the ones it made itself, and the ones it found in the
 * cache. The classic builder leaves them behind when it fails, and leaves the first stages when it succeeds.
 */
export function builtSteps(log) {
  const mine = [];
  const cached = [];
  let from = false;
  let found = false;
  for (const l of log.split("\n")) {
    const step = /^Step \d+\/\d+ : *(\w+)/i.exec(l);
    if (step) [from, found] = [/^from$/i.test(step[1]), false];
    else if (/^ ---> Using cache/.test(l)) found = true;
    else {
      const id = /^ ---> ([0-9a-f]{12})\s*$/.exec(l)?.[1];
      if (id && !from) (found ? cached : mine).push(id);
    }
  }
  return { mine: [...new Set(mine)], cached: [...new Set(cached)] };
}
const readLog = (id) => {
  try {
    return readFileSync(logFile(id), "utf8");
  } catch {
    return "";
  }
};
/** Removes unnamed images, the last built first. Those still used by another build wait for the next pass. */
async function dropSteps(ids) {
  const kept = [];
  for (const id of [...ids].reverse()) {
    const r = await docker(["image", "inspect", "--format", "{{len .RepoTags}}\t{{len .RepoDigests}}", id], { timeout: 10_000 });
    if (!r.ok) continue; // already gone
    if (!/^0\t0/.test(r.stdout)) continue; // it has a name: somebody's image now
    if (!(await docker(["rmi", "--no-prune", id], { timeout: 60_000 })).ok) kept.unshift(id);
  }
  return kept;
}
async function forgetSteps(id, gone = steps[id] ?? []) {
  const left = (steps[id] ?? []).filter((x) => !gone.includes(x));
  if (left.length) steps[id] = left;
  else delete steps[id];
  const lost = await dropSteps(gone);
  if (lost.length) steps.lost = [...new Set([...(steps.lost ?? []), ...lost])];
  writeState("steps.json", steps);
}

const freeOn = (port) =>
  new Promise((ok) => {
    const s = createServer();
    s.once("error", () => ok(false));
    s.listen(port, S.bind, () => s.close(() => ok(true)));
  });
async function freePort(r, taken) {
  for (let p = r.from; p <= r.to; p++) if (!taken.includes(p) && (await freeOn(p))) return p;
  throw bad("Plus de port libre.", 409);
}

/** Waits for any HTTP answer; false when the container stops or stays silent. */
async function answers(cid, port, ms, signal, path = "/") {
  const host = S.bind === "0.0.0.0" ? "127.0.0.1" : S.bind;
  const until = Date.now() + ms;
  while (Date.now() < until && !signal?.aborted) {
    const up = await new Promise((ok) => {
      const q = httpGet({ host, port, path, timeout: 3000 }, (res) => (res.destroy(), ok(true)));
      q.on("error", () => ok(false));
      q.on("timeout", () => (q.destroy(), ok(false)));
    });
    if (up) return true;
    const st = await docker(["container", "inspect", "--format", "{{.State.Running}}", cid], { timeout: 10_000 });
    if (st.stdout.trim() !== "true") return false;
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

/* ── Previews ── */

const previews = new Map(); // id → last known build
const queue = []; // { entry, config, ctl }
let current = null;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "x";
export const previewId = (repo, branch) => `${slug(repo)}-${slug(branch)}-${sha(`${repo}\0${branch}`).slice(0, 6)}`;
const logFile = (id) => join(S.dir, "previews", `${id}.log`);
function save(e) {
  previews.set(e.id, e);
  writeFileSync(join(S.dir, "previews", `${e.id}.json`), JSON.stringify(e));
  const done = [...previews.values()].filter((x) => x.finishedAt).sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  for (const old of done.slice(40)) {
    previews.delete(old.id);
    for (const ext of ["json", "log"]) rmSync(join(S.dir, "previews", `${old.id}.${ext}`), { force: true });
  }
}

const okPath = (s) => typeof s === "string" && /^[\w.-]+(\/[\w.-]+)*$/.test(s) && s.length <= 200 && !s.startsWith("-") && !s.split("/").includes("..");
const okVars = (o) =>
  o === undefined ||
  (o !== null &&
    typeof o === "object" &&
    !Array.isArray(o) &&
    Object.keys(o).length <= 40 &&
    Object.entries(o).every(([k, v]) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) && typeof v === "string" && v.length <= 1000 && !/[\r\n\0]/.test(v)));
const between = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;

export function checkConfig(c) {
  if (!c || typeof c !== "object") throw bad("Configuration manquante.");
  if (!okPath(c.dockerfile)) throw bad("Chemin du Dockerfile refusé.");
  if (!okPath(c.context)) throw bad("Dossier de construction refusé.");
  if (!between(c.port, 1, 65535)) throw bad("Port du conteneur refusé.");
  if (!between(c.memory, 64, 4096)) throw bad("Mémoire : entre 64 et 4096 Mo.");
  if (!okVars(c.buildArgs)) throw bad("Arguments de construction refusés.");
  if (!okVars(c.env)) throw bad("Variables d'environnement refusées.");
  if (![undefined, true, false].includes(c.root)) throw bad("Réglage refusé.");
  return { dockerfile: c.dockerfile, context: c.context, port: c.port, memory: c.memory, buildArgs: c.buildArgs ?? {}, env: c.env ?? {}, root: c.root === true };
}

/** What only BuildKit understands in a Dockerfile: the line and the words, or null. */
export function needsBuildkit(text) {
  const src = text.split(/\r?\n/);
  for (let i = 0; i < src.length; i++) {
    const at = i + 1;
    let l = src[i].trim();
    if (!l || l.startsWith("#")) continue;
    while (l.endsWith("\\") && i + 1 < src.length) {
      const next = src[++i].trim();
      l = l.slice(0, -1) + (next.startsWith("#") ? "\\" : next || "\\");
    }
    const [, word = "", rest = ""] = /^(\w+)\s+([\s\S]*)$/.exec(l) ?? [];
    const flags = /^((--[\w-]+(=\S*)?\s+)*)/.exec(rest)[1].match(/--[\w-]+/g) ?? [];
    const only = { RUN: ["--mount", "--network", "--security"], COPY: ["--chmod", "--link", "--parents", "--exclude"], ADD: ["--chmod", "--link", "--checksum", "--exclude", "--keep-git-dir"] }[word.toUpperCase()];
    const f = only && flags.find((x) => only.includes(x));
    if (f) return { line: at, what: `${word.toUpperCase()} ${f}` };
    if (only && /(^|\s)<<-?["']?[A-Za-z_]\w*/.test(rest)) return { line: at, what: `${word.toUpperCase()} <<EOF` };
    if (word.toUpperCase() === "FROM" && /\$\{?(BUILD|TARGET)(PLATFORM|OS|ARCH)/.test(rest)) return { line: at, what: "FROM --platform=$BUILDPLATFORM" };
  }
  return null;
}
/** An error the page knows how to explain: `hint` says which. */
const hinted = (hint, msg) => Object.assign(new Error(msg), { hint });
const WANTS_ROOT = /operation not permitted|permission denied|must be run as root|EACCES|EPERM|\(13: |\(1: |set[gu]id\(|chown\(/i;

export async function listPreviews() {
  const live = await owned(PREVIEW);
  const known = new Map(previews);
  // A container from before a lost state file still shows, and can still be stopped.
  for (const c of live)
    if (!known.has(c.id)) known.set(c.id, { id: c.id, repo: c.repo, branch: c.branch, commit: c.commit, subject: "", state: "running", queuedAt: iso(c.started), finishedAt: iso(c.started) });
  const items = [...known.values()].map((e) => {
    const c = live.find((x) => x.id === e.id && x.state === "running");
    return {
      ...e,
      state: e.state === "running" && !c ? "stopped" : e.state,
      live: c ? { commit: c.commit, port: c.port, startedAt: iso(c.started), expiresAt: iso(c.expires), ...probe(c) } : null,
    };
  });
  return { host: S.host, max: PREVIEW.max, items: items.sort((a, b) => b.queuedAt.localeCompare(a.queuedAt)) };
}
const iso = (ms) => new Date(ms || 0).toISOString();

const probes = new Map(); // container id → { at, status, ms, size }
/** What the page answers and how heavy its image is: the last known, asked again behind the scenes. */
function probe(c) {
  const p = probes.get(c.cid) ?? { at: 0, status: null, ms: null, size: null };
  if (Date.now() - p.at > 20_000) {
    p.at = Date.now();
    probes.set(c.cid, p);
    void look(c, p).catch(() => undefined);
  }
  return { status: p.status, ms: p.ms, size: p.size };
}
async function look(c, p) {
  const t = Date.now();
  const host = S.bind === "0.0.0.0" ? "127.0.0.1" : S.bind;
  p.status = await new Promise((ok) => {
    const q = httpGet({ host, port: c.port, path: "/", timeout: 5000 }, (res) => (res.destroy(), ok(res.statusCode)));
    q.on("error", () => ok(0));
    q.on("timeout", () => (q.destroy(), ok(0)));
  });
  p.ms = p.status ? Date.now() - t : null;
  if (p.size === null && /^nocturne-preview\//.test(c.image)) {
    const r = await docker(["image", "inspect", "--format", "{{.Size}}", c.image], { timeout: 10_000 });
    p.size = r.ok ? Number(r.stdout.trim()) || null : null;
  }
}

export async function requestPreview(b) {
  ownRepo(b.repo);
  if (!ctx.okRef(b.branch)) throw bad("bad branch");
  const config = checkConfig(b.config);
  const r = await ctx.git(b.repo, ["log", "-1", "--format=%H%x1f%s", `refs/heads/${b.branch}`, "--"]);
  if (!r.ok) throw bad(`La branche ${b.branch} n'existe pas ici.`, 404);
  const [commit, subject] = r.stdout.trim().split(US);
  const id = previewId(b.repo, b.branch);
  const { items } = await listPreviews();
  const busy = items.filter((x) => x.id !== id && (x.live || x.state === "queued" || x.state === "building"));
  if (busy.length >= PREVIEW.max) throw bad(`Déjà ${PREVIEW.max} aperçus : arrête-en un d'abord.`, 409);
  if (current?.entry.id === id && current.entry.commit === commit) return { id, state: "building" };
  // One place in the queue per branch: the newest commit takes it.
  const waiting = queue.findIndex((j) => j.entry.id === id);
  if (waiting >= 0) queue.splice(waiting, 1);
  const entry = { id, repo: b.repo, branch: b.branch, commit, subject, state: "queued", error: null, hint: null, queuedAt: now(), startedAt: null, finishedAt: null };
  if (current?.entry.id === id) current.ctl.abort("replaced");
  else writeFileSync(logFile(id), "");
  save(entry);
  queue.push({ entry, config, ctl: new AbortController(), ...later() });
  void pump();
  return { id, state: "queued" };
}

const later = () => {
  let finish;
  const done = new Promise((r) => (finish = r));
  return { done, finish };
};
let pumping = null;
/** One build at a time. */
export function pump() {
  pumping ??= (async () => {
    while (queue.length) {
      const job = (current = queue.shift());
      const { entry, ctl } = job;
      Object.assign(entry, { state: "building", startedAt: now() });
      save(entry);
      const out = createWriteStream(logFile(entry.id));
      out.on("error", (e) => console.error("forge log", e.message));
      try {
        await build(job, out);
        Object.assign(entry, { state: "running", error: null, hint: null });
      } catch (e) {
        Object.assign(entry, ctl.signal.aborted ? { state: "stopped", error: null } : { state: "failed", error: String(e.message ?? e).slice(0, 500), hint: e.hint ?? null });
        out.write(`\n${ctl.signal.aborted ? "Arrêté." : entry.error}\n`);
      } finally {
        await new Promise((r) => out.end(r));
        await tidy(entry).catch((e) => console.error("forge tidy", e));
        entry.finishedAt = now();
        // A newer request for the same branch already replaced this line.
        if (previews.get(entry.id) === entry || !queue.some((j) => j.entry.id === entry.id)) save(entry);
        current = null;
        job.finish();
      }
    }
  })().finally(() => (pumping = null));
  return pumping;
}

/** After a build: a failed one leaves nothing, a good one only what the version online is made of. */
async function tidy({ id, state }) {
  const { mine, cached } = builtSteps(readLog(id));
  if (state !== "running") {
    steps.lost = [...new Set([...(steps.lost ?? []), ...mine])];
    return forgetSteps("lost");
  }
  const used = [...cached, ...mine];
  const old = (steps[id] ?? []).filter((x) => !used.includes(x));
  steps[id] = [...new Set([...(steps[id] ?? []), ...mine])];
  await forgetSteps(id, old);
}

/** Runs a program with its output in the log. Replaceable in tests (ctx.stream). */
function stream(cmd, args, o) {
  if (ctx.stream) return ctx.stream(cmd, args, o);
  return new Promise((ok, no) => {
    let n = 0;
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], signal: o.signal, timeout: o.timeout, env: { ...ctx.env, AGENT_TOKEN: "" } });
    // Stopped, the program may still speak for a moment: its log is closed by then.
    let over = false;
    const add = (d) => (!over && (n += d.length) < LOG_MAX ? o.out.write(d) : undefined);
    p.stdout.on("data", add);
    p.stderr.on("data", add);
    p.on("error", (e) => ((over = true), no(e)));
    p.on("close", (code, sig) => (code === 0 ? ok() : no(new Error(sig ? "La construction a dépassé son temps." : "La construction a échoué."))));
  });
}

async function build({ entry, config, ctl }, out) {
  const { id, repo, branch, commit } = entry;
  const say = (s) => out.write(`› ${s}\n`);
  const alive = () => {
    if (ctl.signal.aborted) throw new Error("aborted");
  };
  await mkdir(join(S.dir, "tmp"), { recursive: true, mode: 0o700 });
  const tmp = await mkdtemp(join(S.dir, "tmp", "build-"));
  const tag = `nocturne-preview/${slug(repo)}:${id.slice(-6)}-${commit.slice(0, 12)}`;
  const name = `nocturne-preview-${id}`;
  try {
    say(`${repo}, ${branch} à ${commit.slice(0, 7)}`);
    // The commit's files, never the working copy.
    const src = join(tmp, "src");
    await mkdir(src);
    const tar = join(tmp, "src.tar");
    const a = await ctx.git(repo, ["archive", "--format=tar", "-o", tar, commit], { timeout: 120_000 });
    if (!a.ok) throw new Error("Impossible de sortir les fichiers du commit.");
    const x = await ctx.run("tar", ["-xf", tar, "-C", src], { timeout: 120_000 });
    if (!x.ok) throw new Error("Impossible de déballer les fichiers du commit.");
    await rm(tar);
    const inside = (rel, what) => {
      const p = join(src, rel);
      if (!existsSync(p)) throw new Error(`${what} introuvable dans ce commit : ${rel}`);
      const real = realpathSync(p);
      if (real !== src && !real.startsWith(src + sep)) throw new Error(`${what} : lien hors du dépôt refusé.`);
      return real;
    };
    const file = inside(config.dockerfile, "Dockerfile");
    const context = inside(config.context, "Dossier");
    const labels = { "nocturne.preview": "1", "nocturne.repo": repo, "nocturne.branch": branch, "nocturne.commit": commit };
    const flags = (o) => Object.entries(o).flatMap(([k, v]) => ["--label", `${k}=${v}`]);
    const only = needsBuildkit(await readFile(file, "utf8"));
    if (only) {
      buildx ??= (await docker(["buildx", "version"], { timeout: 10_000 })).ok;
      if (!buildx) throw hinted("buildkit", `Ligne ${only.line} du Dockerfile : « ${only.what} » demande BuildKit, que ce serveur n'a pas (paquet docker-buildx).`);
    }
    alive();
    say("docker build");
    await stream("docker", ["build", "--force-rm", "-t", tag, "-f", file, ...flags(labels), ...Object.entries(config.buildArgs).flatMap(([k, v]) => ["--build-arg", `${k}=${v}`]), context], {
      out,
      signal: ctl.signal,
      timeout: 20 * 60_000,
    });
    alive();

    // The version already online keeps its port: it steps aside, and comes back if the new one fails.
    const all = await owned(PREVIEW);
    const mine = all.filter((c) => c.id === id);
    const old = mine.find((c) => c.state === "running" && c.name === name) ?? mine.find((c) => c.state === "running");
    for (const c of mine) if (c !== old) await removeContainer("preview", c.cid);
    const port = old?.port || (await freePort(PREVIEW, all.map((c) => c.port)));
    if (old) {
      const cid = await checkOwn("preview", old.cid);
      if (old.name === name && !(await docker(["rename", cid, `${name}-old`])).ok) throw new Error("Impossible de remplacer la version en ligne.");
      await docker(["stop", "-t", "5", cid], { timeout: 60_000 });
    }
    let cid = null;
    try {
      say(`docker run, port ${port}`);
      const t = Date.now();
      const r = await docker(
        [
          "run",
          "-d",
          "--init", // so that "docker stop" is heard at once
          "--name",
          name,
          ...flags({ ...labels, "nocturne.agent": S.me, "nocturne.id": id, "nocturne.port": port, "nocturne.image": tag, "nocturne.started": t, "nocturne.expires": t + PREVIEW.hours * HOUR }),
          "--memory",
          `${config.memory}m`,
          "--memory-swap",
          `${config.memory}m`,
          "--cpus",
          "1",
          "--pids-limit",
          "256",
          "--cap-drop",
          "ALL",
          // What an image needs to start as root and then leave it (nginx, postgres): still no more than a part of Docker's own defaults.
          ...(config.root ? ["CHOWN", "SETUID", "SETGID", "DAC_OVERRIDE", "FOWNER", "NET_BIND_SERVICE"].flatMap((x) => ["--cap-add", x]) : []),
          "--security-opt",
          "no-new-privileges",
          "--log-opt",
          "max-size=5m",
          "-p",
          `${S.bind}:${port}:${config.port}`,
          ...Object.entries(config.env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
          tag,
        ],
        { timeout: 60_000 },
      );
      if (!r.ok) throw new Error((r.stderr || "docker run a échoué").trim().slice(0, 400));
      cid = r.stdout.trim();
      if (!(await answers(cid, port, 60_000, ctl.signal))) {
        const l = await docker(["logs", "--tail", "60", cid], { timeout: 10_000 });
        out.write(l.stdout + l.stderr);
        if (ctl.signal.aborted) throw new Error("aborted");
        if (!config.root && WANTS_ROOT.test(l.stdout + l.stderr)) throw hinted("root", "Cette image veut démarrer en root, ce que les aperçus refusent par défaut.");
        const x = await docker(["image", "inspect", "--format", "{{json .Config.ExposedPorts}}", tag], { timeout: 10_000 });
        const ports = [...x.stdout.matchAll(/"(\d+)\/tcp"/g)].map((m) => m[1]).filter((n) => Number(n) !== config.port);
        throw hinted("port", `Rien ne répond sur le port ${config.port} du conteneur.${ports.length ? ` L'image annonce le port ${ports.join(", ")}.` : ""}`);
      }
      alive();
    } catch (e) {
      await removeContainer("preview", name).catch(() => undefined);
      await removeImage(tag === old?.image ? null : tag);
      if (old) {
        await docker(["rename", old.cid, name]);
        // A stop asked during the build stops the whole preview, the old version included.
        if (ctl.signal.reason !== "stop") await docker(["start", old.cid], { timeout: 60_000 });
      }
      throw e;
    }
    if (old) {
      await removeContainer("preview", old.cid);
      await removeImage(old.image === tag ? null : old.image);
    }
    say(`En ligne sur le port ${port}.`);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

export async function stopPreview(id) {
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/.test(id)) throw bad("bad preview");
  const waiting = queue.findIndex((j) => j.entry.id === id);
  if (waiting >= 0) queue.splice(waiting, 1);
  if (current?.entry.id === id) {
    const job = current;
    job.ctl.abort("stop");
    await job.done;
  }
  for (const c of (await owned(PREVIEW)).filter((x) => x.id === id)) {
    await removeContainer("preview", c.cid);
    await removeImage(c.image);
  }
  await forgetSteps(id);
  const e = previews.get(id);
  if (e) save({ ...e, state: "stopped", error: null, hint: null, finishedAt: now() });
  return { stopped: true };
}

/** The end of a file is what matters: its last 200 kB. */
async function tail(file) {
  if (!existsSync(file)) return "";
  const f = await open(file);
  try {
    const { size } = await f.stat();
    const n = Math.min(size, 200_000);
    const { buffer } = await f.read(Buffer.alloc(n), 0, n, size - n);
    return buffer.toString("utf8");
  } finally {
    await f.close();
  }
}
const okId = (id) => {
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/.test(id)) throw bad("bad preview");
  return id;
};
const previewLog = async (id) => ({ text: /^[a-z0-9-]{1,80}$/.test(id ?? "") ? await tail(logFile(id)) : "" });
const livePreview = async (id) => {
  const c = (await owned(PREVIEW)).find((x) => x.id === okId(id) && x.state === "running");
  if (!c) throw bad("Cet aperçu n'est pas en ligne.", 404);
  return c;
};
/** What the app itself writes, once online. */
async function previewOutput(id) {
  const c = await livePreview(id);
  const r = await docker(["logs", "--tail", "400", "--timestamps", c.cid], { timeout: 15_000 });
  // Docker sends the two outputs apart: put back in the order of time.
  const all = lines(`${r.stdout}\n${r.stderr}`).sort((a, b) => a.slice(0, 30).localeCompare(b.slice(0, 30)));
  return { text: all.map((l) => l.replace(/^(\S+?)(\.\d+)?Z /, "$1 ")).join("\n").slice(-200_000) };
}
/** Forgets what is no longer online, and removes what builds left behind. */
async function cleanPreviews() {
  let forgotten = 0;
  for (const e of (await listPreviews()).items) {
    if (e.live || e.state === "queued" || e.state === "building") continue;
    for (const c of (await owned(PREVIEW)).filter((x) => x.id === e.id)) await removeContainer("preview", c.cid);
    previews.delete(e.id);
    for (const ext of ["json", "log"]) rmSync(join(S.dir, "previews", `${e.id}.${ext}`), { force: true });
    await forgetSteps(e.id);
    forgotten++;
  }
  await forgetSteps("lost");
  await pruneOurs();
  return { forgotten };
}

/** Stops what ran past its time, and clears what stopped by itself. */
export async function reap(at = Date.now()) {
  for (const c of await owned(PREVIEW)) {
    if (current?.entry.id === c.id) continue;
    if (c.expires <= at) await stopPreview(c.id);
    else if (c.state === "exited" || c.state === "dead") {
      const l = await docker(["logs", "--tail", "60", c.cid], { timeout: 10_000 });
      const e = previews.get(c.id);
      await stopPreview(c.id);
      if (e) {
        writeFileSync(logFile(c.id), `${l.stdout}${l.stderr}\nLe conteneur s'est arrêté.\n`, { flag: "a" });
        save({ ...e, state: "failed", error: "Le conteneur s'est arrêté tout seul.", finishedAt: now() });
      }
    }
  }
  if (steps.lost?.length && !current) await forgetSteps("lost");
  for (const c of await owned(WORKSPACE)) if (c.expires <= at || c.state === "exited" || c.state === "dead") await stopWorkspace(c.repo);
}

/* ── Workspaces: VS Code in the browser, on one repository ── */

const workspaces = new Map(); // repo → { state: "starting" | "failed", error }
const workspaceName = (repo) => `nocturne-workspace-${slug(repo)}-${sha(repo).slice(0, 6)}`;

async function listWorkspaces() {
  const live = (await owned(WORKSPACE)).filter((c) => c.state === "running");
  const items = live.map((c) => ({
    repo: c.repo,
    state: workspaces.get(c.repo)?.state === "starting" ? "starting" : "running",
    port: c.port,
    dir: c.dir ?? ".",
    startedAt: iso(c.started),
    expiresAt: iso(c.expires),
    error: null,
  }));
  for (const [repo, w] of workspaces) if (!items.some((i) => i.repo === repo)) items.push({ repo, port: null, dir: ".", startedAt: null, expiresAt: null, ...w });
  return { host: S.host, items };
}

/** Folders of a repository two levels deep, to choose where VS Code opens. */
async function repoFolders(repo) {
  ownRepo(repo);
  const r = await ctx.git(repo, ["ls-files", "-z"]);
  const out = new Set();
  for (const f of r.stdout.split("\0")) {
    const parts = f.split("/").slice(0, -1);
    for (let i = 1; i <= Math.min(2, parts.length); i++) out.add(parts.slice(0, i).join("/"));
  }
  return [...out].sort().slice(0, 200);
}

/** A port is free until a container takes it: one start at a time from the choice to the launch. */
let launching = Promise.resolve();
const oneLaunch = (work) => {
  const mine = launching.then(work);
  launching = mine.catch(() => undefined);
  return mine;
};

export async function startWorkspace(repo, dir = ".") {
  const path = ownRepo(repo);
  if (dir !== "." && (!okPath(dir) || !existsSync(join(path, dir)))) throw bad("Dossier introuvable dans ce dépôt.", 404);
  if (workspaces.get(repo)?.state === "starting") return { state: "starting" };
  const me = { state: "starting", error: null };
  workspaces.set(repo, me);
  if ((await owned(WORKSPACE)).some((c) => c.repo === repo && c.state === "running")) {
    if (workspaces.get(repo) === me) workspaces.delete(repo);
    return { state: "running" };
  }
  // Stopped meanwhile: what was being started must not appear afterwards.
  const wanted = () => workspaces.get(repo) === me;
  const work = (async () => {
    // The image is large: fetched the first time only.
    if (!(await docker(["image", "inspect", S.image], { timeout: 15_000 })).ok) {
      const p = await docker(["pull", "-q", S.image], { timeout: 20 * 60_000 });
      if (!p.ok) throw new Error("Impossible de télécharger l'image de VS Code.");
    }
    const name = workspaceName(repo);
    let port;
    const r = await oneLaunch(async () => {
      if (!wanted()) return null;
      await removeContainer("workspace", name);
      port = await freePort(WORKSPACE, (await owned(WORKSPACE)).map((c) => c.port));
      const t = Date.now();
      const target = `/work/${repo}`;
      // Settings and extensions live here, the same for every project, and outlive the container.
      const home = join(S.dir, "code");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      return docker(
        [
          "run",
          "-d",
          "--name",
          name,
          ...Object.entries({ workspace: 1, agent: S.me, id: name, repo, dir, port, started: t, expires: t + WORKSPACE.hours * HOUR }).flatMap(([k, v]) => ["--label", `nocturne.${k}=${v}`]),
          "--user",
          `${process.getuid()}:${process.getgid()}`,
          "--memory",
          "2g",
          "--memory-swap",
          "2g",
          "--cpus",
          "2",
          "--pids-limit",
          "512",
          "--cap-drop",
          "ALL",
          "--security-opt",
          "no-new-privileges",
          "--log-opt",
          "max-size=5m",
          "--mount",
          `type=bind,source=${path},target=${target}`,
          "--mount",
          `type=bind,source=${home},target=/data`,
          "-p",
          `${S.bind}:${port}:8080`,
          // Its value comes from this process's environment, so it never shows in the process list.
          "--env",
          "PASSWORD",
          "--env",
          "HOME=/tmp/home",
          "--entrypoint",
          "dumb-init",
          S.image,
          "/usr/bin/code-server",
          "--bind-addr",
          "0.0.0.0:8080",
          "--auth",
          "password",
          "--disable-telemetry",
          "--disable-update-check",
          "--user-data-dir",
          "/data/user",
          "--extensions-dir",
          "/data/extensions",
          dir === "." ? target : `${target}/${dir}`,
        ],
        { timeout: 60_000, env: { PASSWORD: randomBytes(18).toString("base64url") } },
      );
    });
    if (!r) return;
    if (!r.ok) throw new Error((r.stderr || "docker run a échoué").trim().slice(0, 400));
    const up = wanted() && (await answers(r.stdout.trim(), port, 60_000, null, "/healthz"));
    if (!up || !wanted()) await removeContainer("workspace", r.stdout.trim());
    if (!wanted()) return;
    if (!up) throw new Error("VS Code n'a pas démarré.");
    workspaces.delete(repo);
  })().catch((e) => wanted() && workspaces.set(repo, { state: "failed", error: String(e.message ?? e).slice(0, 500) }));
  if (ctx.noTimers) await work;
  return { state: workspaces.get(repo)?.state ?? "running" };
}

/** Where it is and its password, read back from the container so a restart of the agent keeps it. */
async function workspace(repo) {
  ownRepo(repo);
  const { host, items } = await listWorkspaces();
  const w = items.find((i) => i.repo === repo);
  if (!w) return { host, state: "stopped", port: null, dir: ".", startedAt: null, expiresAt: null, error: null, password: null };
  let password = null;
  if (w.state === "running") {
    const id = await checkOwn("workspace", workspaceName(repo));
    const r = id && (await docker(["container", "inspect", "--format", "{{json .Config.Env}}", id], { timeout: 10_000 }));
    if (r?.ok) password = JSON.parse(r.stdout).find((e) => e.startsWith("PASSWORD="))?.slice(9) ?? null;
  }
  return { host, ...w, password };
}

export async function stopWorkspace(repo) {
  if (typeof repo !== "string" || !/^[\w.-]+$/.test(repo)) throw bad("bad repo");
  workspaces.delete(repo);
  await removeContainer("workspace", workspaceName(repo));
  return { stopped: true };
}

async function extendWorkspace(repo, hours) {
  ownRepo(repo);
  const c = (await owned(WORKSPACE)).find((x) => x.repo === repo && x.state === "running");
  if (!c) throw bad("VS Code n'est pas ouvert sur ce projet.", 404);
  return setEnd(WORKSPACE, c, hours);
}

/* ── Routes ── */

/** The answer, or undefined when the path is not one of ours. */
export async function handle(method, path, query, readBody) {
  if (!path.startsWith("/forge/")) return undefined;
  const p = path.slice(7);
  for (const part of [tools, gitMore, github, pictures, trees]) {
    const answer = await part.handle(method, p, query, readBody);
    if (answer !== undefined) return answer;
  }
  if (method === "GET") {
    if (p === "overview") return overview();
    if (p === "commits") return commits(query);
    if (p === "repo") return repoDetail(query.repo);
    if (p === "heads") return Promise.all(repoNames().map(async (repo) => heads(repo).then(async (h) => ({ repo, main: await mainBranch(repo, h), heads: h.slice(0, 100) }))));
    if (p === "pushes") return (await Promise.all(repoNames().map((repo) => gitMore.pushes(repo, Date.parse(query.since) || Date.now())))).flat();
    if (p === "roots") return ctx.ROOTS.map((r) => r.label);
    if (p === "note") return readNote(query);
    if (p === "previews") return listPreviews();
    if (p === "preview-log") return previewLog(query.id);
    if (p === "preview-output") return previewOutput(query.id);
    if (p === "repo-folders") return repoFolders(query.repo);
    if (p === "workspaces") return listWorkspaces();
    if (p === "workspace") return workspace(query.repo);
  }
  if (method === "POST") {
    const b = await readBody();
    if (p === "note") return writeNote(b);
    if (p === "preview") return requestPreview(b);
    if (p === "preview-stop") return stopPreview(b.id);
    if (p === "preview-extend") return setEnd(PREVIEW, await livePreview(b.id), b.hours);
    if (p === "preview-clean") return cleanPreviews();
    if (p === "workspace") return startWorkspace(b.repo, b.dir);
    if (p === "workspace-extend") return extendWorkspace(b.repo, b.hours);
    if (p === "workspace-stop") return stopWorkspace(b.repo);
  }
  return undefined;
}
