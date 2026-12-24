// The commit tree of a repository: of the dev folder, of GitHub or of a Forgejo. The last two are not
// cloned for it: a bare mirror without the files (history only) is kept in the cache, brought up to
// date at most once a minute, and only when somebody looks. A Forgejo token comes with each request,
// travels in the environment of the one command that needs it, and is never written.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

let ctx;
let repoNames;
let ROOT;
export function init(c, o) {
  repoNames = o.repoNames;
  ctx = c;
  ROOT = c.env.AGENT_MIRRORS || join(homedir(), ".cache", "nocturne", "gh-mirrors");
  fetched.clear();
}

const US = "\x1f";
const FRESH_MS = 60_000;
const PAGE = 3000;
const bad = (msg, status) => new ctx.Bad(msg, status);
const lines = (s) => s.split("\n").filter(Boolean);
const okHash = (s) => typeof s === "string" && /^[0-9a-f]{4,40}$/.test(s);
const okSlug = (s) => typeof s === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s) && !s.split("/").some((x) => /^\.+$/.test(x));
const okFile = (s) => typeof s === "string" && s.length > 0 && s.length < 1000 && !/[\0\r\n]/.test(s) && !s.startsWith("/") && !s.split("/").includes("..");
const PLAIN = ["-c", "core.quotepath=off", "-c", "color.ui=never", "-c", "core.abbrev=12", "--literal-pathspecs"];
const ENV = { LC_ALL: "C.UTF-8", GIT_OPTIONAL_LOCKS: "0" };

/* ── Mirrors ── */

const fetched = new Map();
const busy = new Map();
const GH_CRED = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];

/** One clone or fetch at a time for a mirror, whoever asks. */
function mirror(dir, url, args, env) {
  if (busy.has(dir)) return busy.get(dir);
  const work = (async () => {
    if (!existsSync(dir)) {
      await mkdir(join(dir, ".."), { recursive: true });
      // Beside first: a clone cut halfway never passes for a mirror.
      const tmp = `${dir}.${process.pid}.part`;
      await rm(tmp, { recursive: true, force: true });
      const r = await ctx.run("git", [...args, "clone", "--bare", "--filter=blob:none", "--quiet", "--", url, tmp], { timeout: 300_000, env });
      if (!r.ok) {
        await rm(tmp, { recursive: true, force: true });
        throw bad(said(r) || "Ce dépôt n'a pas pu être lu.", 502);
      }
      await rename(tmp, dir);
    } else if (Date.now() - (fetched.get(dir) ?? 0) > FRESH_MS) {
      const r = await ctx.run("git", [...args, "-C", dir, "fetch", "--prune", "--quiet", "origin", "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*"], { timeout: 120_000, env });
      if (!r.ok) throw bad(said(r) || "Ce dépôt n'a pas pu être mis à jour.", 502);
    } else return dir;
    fetched.set(dir, Date.now());
    return dir;
  })().finally(() => busy.delete(dir));
  busy.set(dir, work);
  return work;
}
const said = (r) => (r.stderr || r.stdout).trim().replace(/(\w+:\/\/)[^/@\s]+@/g, "$1").slice(0, 400);

export async function githubMirror(slug) {
  if (!okSlug(slug)) throw bad("Dépôt refusé.");
  return mirror(join(ROOT, `${slug.replace("/", "__")}.git`), `https://github.com/${slug}.git`, GH_CRED);
}

/** Runs Git where the asked repository is. `far`: a mirror, whose files are fetched when needed. */
async function place(b) {
  if (b.kind === "local") {
    ctx.repoPath(b.name);
    return { far: false, git: (args, o) => ctx.git(b.name, [...PLAIN, ...args], { ...o, env: ENV }) };
  }
  if (!okSlug(b.name)) throw bad("Dépôt refusé.");
  if (b.kind === "github") {
    const dir = await githubMirror(b.name);
    return { far: true, git: (args, o) => ctx.run("git", ["-C", dir, ...GH_CRED, ...PLAIN, ...args], { timeout: 120_000, ...o, env: ENV }) };
  }
  if (b.kind === "forgejo" && b.env) {
    const dir = join(ROOT, `fj-${createHash("sha256").update(b.url).digest("hex").slice(0, 12)}`, `${b.name.replace("/", "__")}.git`);
    await mirror(dir, `${b.url}/${b.name}.git`, [], b.env);
    return { far: true, git: (args, o) => ctx.run("git", ["-C", dir, ...PLAIN, ...args], { timeout: 120_000, ...o, env: { ...ENV, ...b.env } }) };
  }
  throw bad("Demande refusée.");
}

/* ── The tree ── */

async function refsOf(git, far) {
  const [r, head, at, stash] = await Promise.all([
    git(["for-each-ref", "refs/heads", "refs/remotes", "refs/tags", "--sort=-creatordate", "--count=3000", `--format=%(refname)${US}%(objectname:short=12)${US}%(*objectname:short=12)${US}%(symref)${US}%(upstream)${US}%(creatordate:unix)${US}%(objecttype)${US}%(*objecttype)`]),
    git(["symbolic-ref", "-q", "HEAD"]),
    git(["rev-parse", "-q", "--verify", "--short=12", "HEAD"]),
    far ? null : git(["stash", "list", `--format=%gd${US}%h${US}%H${US}%p${US}%gs`]),
  ]);
  if (!r.ok) throw bad(said(r) || "Git a refusé.", 502);
  const named = lines(r.stdout).map((l) => l.split(US));
  const far0 = named.find(([ref, , , sym]) => ref === "refs/remotes/origin/HEAD" && sym)?.[3];
  const refs = named
    .filter(([, , , sym, , , type, peeled]) => !sym && (type === "commit" || peeled === "commit"))
    .map(([ref, h, peeled, , upstream, date]) => {
      const kind = ref.startsWith("refs/tags/") ? "tag" : ref.startsWith("refs/remotes/") ? "remote" : "branch";
      return { name: ref.replace(/^refs\/(heads|remotes|tags)\//, ""), kind, h: peeled || h, t: Number(date) || 0, ...(upstream ? { up: upstream.replace(/^refs\/(heads|remotes)\//, "") } : {}) };
    });
  const branch = head.stdout.trim().replace(/^refs\/heads\//, "") || null;
  const has = (n) => refs.some((x) => x.kind === "branch" && x.name === n);
  // A mirror's HEAD is the main branch; here, it is where the work goes on.
  const main = [far ? branch : null, far0?.replace(/^refs\/remotes\/origin\//, ""), "main", "master", branch].find((n) => n && (has(n) || refs.some((x) => x.kind === "remote" && x.name === `origin/${n}`))) ?? null;
  return {
    refs,
    main,
    head: far || !at.ok ? null : { branch, h: at.stdout.trim() },
    stashes: lines(stash?.stdout ?? "").map((l) => {
      const [ref, h, hash, parents, subject] = l.split(US);
      return { ref, h, hash, parents: parents.split(" "), subject };
    }),
  };
}

/**
 * With a path, the last commit of a branch is often not shown: `near` is the first one below that is.
 * The most recent forty places are enough to name the lines.
 */
async function nearest(git, refs, head, what) {
  const places = [...new Set([...(head ? [head.h] : []), ...refs.filter((r) => r.kind !== "tag").map((r) => r.h)])].slice(0, 40);
  const near = new Map();
  await Promise.all(
    [0, 1, 2].map(async (lane) => {
      for (let i = lane; i < places.length; i += 3) {
        const r = await git(["log", "-1", "--format=%h", places[i], ...what]);
        if (r.ok && r.stdout.trim()) near.set(places[i], r.stdout.trim());
      }
    }),
  );
  const put = (x) => (near.has(x.h) && near.get(x.h) !== x.h ? { ...x, near: near.get(x.h) } : x);
  return { refs: refs.map(put), head: head && put(head) };
}

/**
 * `q.key`: what the page already has; when nothing moved the answer is one word. `q.skip`: where the
 * next page starts. `q.path`: only the commits that touch it, linked to each other as if the rest did
 * not exist. `q.order`: "date", or "topo" to keep the commits of a branch together.
 */
async function tree(b, q) {
  const { git, far } = await place(b);
  const { refs, main, head, stashes } = await refsOf(git, far);
  const key = createHash("sha256").update(JSON.stringify([refs, main, head, stashes, q.path ?? "", q.order ?? ""])).digest("hex").slice(0, 16);
  const skip = Math.max(0, Math.trunc(Number(q.skip) || 0));
  if (q.key === key && !skip) return { key, same: true };
  // Something moved between two pages: the first is asked again.
  if (skip && q.key !== key) return { key, moved: true };
  const base = { key, main, head, refs, stashes: stashes.map(({ parents: _, ...s }) => s), commits: [], authors: [], next: null, total: 0 };
  if (!refs.length && !head) return base;
  if (q.path !== undefined && !okFile(q.path)) throw bad("Chemin refusé.");
  const from = ["--branches", "--tags", "--remotes", ...(head ? ["HEAD"] : []), ...stashes.map((s) => s.hash)];
  const what = q.path ? ["--", q.path] : ["--"];
  const [log, count, named] = await Promise.all([
    git(["log", ...from, q.order === "topo" ? "--topo-order" : "--date-order", "--parents", `--skip=${skip}`, `-n${PAGE}`, `--format=${US}%h${US}%p${US}%aN${US}%at${US}%s`, ...what], { maxBuffer: 60_000_000 }),
    skip ? null : git(["rev-list", "--count", ...from, ...what]),
    q.path && !skip ? nearest(git, refs, head, what) : null,
  ]);
  if (!log.ok) throw bad(said(log) || "Git a refusé.", 502);
  // Beside its own commit, a stash keeps one or two others for the index and the new files: not history.
  const inner = new Set(stashes.flatMap((s) => s.parents.slice(1)));
  const kept = new Set(stashes.map((s) => s.h));
  const authors = new Map();
  const rows = lines(log.stdout);
  for (const l of rows) {
    const [, h, p, author, at, s] = l.split(US);
    if (inner.has(h)) continue;
    if (!authors.has(author)) authors.set(author, authors.size);
    const parents = p ? p.split(" ") : [];
    base.commits.push({ h, p: kept.has(h) ? parents.slice(0, 1) : parents, a: authors.get(author), t: Number(at), s: s.slice(0, 300) });
  }
  return { ...base, ...named, authors: [...authors.keys()], next: rows.length === PAGE ? skip + PAGE : null, total: count?.ok ? Math.max(0, Number(count.stdout) - inner.size) : 0 };
}

/** One commit: who, when, why, the size of the change in each file, and what holds it. */
async function commit(b, hash) {
  if (!okHash(hash)) throw bad("Commit refusé.");
  const { git } = await place(b);
  const [head, stat, where, tag] = await Promise.all([
    git(["log", "-1", `--format=%H${US}%p${US}%aN${US}%aI${US}%cN${US}%cI${US}%B`, hash, "--"]),
    git(["show", "--format=", "--numstat", "-z", "--no-renames", "-m", "--first-parent", hash, "--"], { timeout: 120_000 }),
    git(["for-each-ref", "refs/heads", "refs/remotes", "--sort=-committerdate", "--contains", hash, "--format=%(refname:short)"]),
    git(["for-each-ref", "refs/tags", "--sort=creatordate", "--count=1", "--contains", hash, "--format=%(refname:short)"]),
  ]);
  if (!head.ok) throw bad("Commit introuvable.", 404);
  const [h, parents, author, date, committer, committed, ...message] = head.stdout.split(US);
  const files = stat.stdout
    .split("\0")
    .filter((l) => l.includes("\t"))
    .map((l) => {
      const [added, deleted, path] = l.trim().split("\t");
      return { path, added: added === "-" ? null : Number(added), deleted: deleted === "-" ? null : Number(deleted) };
    });
  return {
    hash: h,
    parents: parents ? parents.split(" ") : [],
    author,
    date,
    ...(committer !== author ? { committer, committed } : {}),
    message: message.join(US).trim(),
    files: files.slice(0, 500),
    count: files.length,
    branches: lines(where.stdout).slice(0, 20),
    tag: tag.stdout.trim() || null,
  };
}
const DIFF_MAX = 400_000;
async function diff(b, hash, path) {
  if (!okHash(hash) || (path !== undefined && !okFile(path))) throw bad("Demande refusée.");
  const { git } = await place(b);
  const r = await git(["show", "--format=", "--no-ext-diff", "-m", "--first-parent", hash, "--", ...(path ? [path] : [])], { timeout: 120_000 });
  if (!r.ok) throw bad(said(r) || "Commit introuvable.", 404);
  return { text: r.stdout.slice(0, DIFF_MAX), cut: r.stdout.length > DIFF_MAX };
}

/* ── The year, over every repository ── */

/** The author's own commits, wherever they are named; what is put aside is not one. */
async function own(repo, since, format) {
  const emails = [...new Set(lines((await ctx.git(repo, ["config", "--get-all", "user.email"])).stdout))];
  const r = await ctx.git(repo, ["log", "--exclude=refs/stash", "--all", "-F", ...emails.map((e) => `--author=<${e}>`), `--since=${since}`, "--date=short", `--format=${format}`], { maxBuffer: 60_000_000 });
  return r.ok ? lines(r.stdout) : [];
}
const YEAR = 366 * 86_400_000;
/** Commits a day, by repository. */
export async function calendar() {
  const since = new Date(Date.now() - YEAR).toISOString();
  const repos = {};
  await Promise.all(
    repoNames().map(async (repo) => {
      const days = {};
      for (const d of await own(repo, since, "%ad")) days[d] = (days[d] ?? 0) + 1;
      if (Object.keys(days).length) repos[repo] = days;
    }),
  );
  return { repos };
}
const DAY_MAX = 300;
/** The commits of one day of the calendar, the last first. Counted by the same date as there. */
async function day(date) {
  const at = /^\d{4}-\d\d-\d\d$/.test(date ?? "") ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(at)) throw bad("Date refusée.");
  // A commit is recorded the day it is written, or later when it was moved: never before.
  const since = new Date(at - 86_400_000).toISOString();
  const all = await Promise.all(
    repoNames().map(async (repo) =>
      (await own(repo, since, `%ad${US}%h${US}%aI${US}%s`))
        .filter((l) => l.startsWith(date))
        .map((l) => {
          const [, h, at, ...s] = l.split(US);
          return { repo, h, at, s: s.join(US).slice(0, 300) };
        }),
    ),
  );
  return all.flat().sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, DAY_MAX);
}

/* ── Routes ── */

/** Shared with the Forgejo of forge-tools.mjs, which brings `b.env`. */
export async function answer(what, b) {
  if (what === "tree") return tree(b, b);
  if (what === "tree-commit") return commit(b, b.hash);
  if (what === "tree-diff") return diff(b, b.hash, b.path);
  return undefined;
}
export async function handle(method, p, q) {
  if (method !== "GET") return undefined;
  if (p === "day") return day(q.date);
  if (!p.startsWith("history")) return undefined;
  if (q.kind !== "local" && q.kind !== "github") throw bad("Demande refusée.");
  return answer(p.replace("history", "tree"), q);
}
