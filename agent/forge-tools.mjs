// What a project page needs beyond Git: README, files, languages, scripts run with a log, outdated
// packages, new repositories, and a self-hosted Forgejo. Fixed programs with checked arguments,
// never a shell. Files that Git ignores (.env and the like) are never shown nor written.
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, delimiter, dirname, extname, join, sep } from "node:path";
import { answer as history } from "./forge-tree.mjs";

const LOG_MAX = 5_000_000;
const RUN_MAX_MS = 4 * 3_600_000;
const RUNS_AT_ONCE = 4;
const FILE_MAX = 1_000_000;

let ctx;
let dir;
let ownRepo;
let tail;

export function init(c, o) {
  ctx = c;
  dir = join(o.dir, "runs");
  ownRepo = o.ownRepo;
  tail = o.tail;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  runs.clear();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    try {
      const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
      if (r.state === "running") Object.assign(r, { state: "stopped", endedAt: now() });
      runs.set(r.id, r);
    } catch {
      /* one line of history less */
    }
  }
}

const now = () => new Date().toISOString();
const bad = (msg, status) => new ctx.Bad(msg, status);
const list = (s) => s.split("\0").filter(Boolean);
const sha = (s) => createHash("sha256").update(s).digest("hex");

/* ── Files of a repository ── */

const okPath = (p) => typeof p === "string" && p.length > 0 && p.length < 500 && !p.startsWith("/") && !/[\0\\\r\n]/.test(p) && !p.split("/").some((s) => s === "" || s === "." || s === ".." || s.toLowerCase() === ".git");

/** The absolute path of a file Git does not ignore, links followed, inside the repository. */
async function repoFile(repo, path) {
  const root = ownRepo(repo);
  if (!okPath(path)) throw bad("Chemin refusé.");
  const abs = join(root, path);
  let up = abs;
  // A broken link exists too: writing through it would create a file elsewhere.
  while (!lstatSync(up, { throwIfNoEntry: false })) up = dirname(up);
  let real;
  try {
    real = realpathSync(up);
  } catch {
    throw bad("Ce lien ne mène nulle part.", 403);
  }
  if (real !== root && !real.startsWith(root + sep)) throw bad("Ce chemin sort du dépôt.", 403);
  if (real.slice(root.length).split(sep).includes(".git")) throw bad("Chemin refusé.", 403);
  // The path asked and the one the links lead to: neither may be ignored.
  const led = (real + abs.slice(up.length)).slice(root.length + 1);
  for (const rel of new Set([path, led])) if ((await ctx.git(repo, ["check-ignore", "-q", "--", rel])).ok) throw bad("Git ignore ce fichier : il reste sur le serveur.", 403);
  return abs;
}
async function tree(repo) {
  const root = ownRepo(repo);
  const r = await ctx.git(repo, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  const all = [...new Set(list(r.stdout))].filter((p) => existsSync(join(root, p)) && lstatSync(join(root, p)).isFile());
  return { files: all.slice(0, 5000), total: all.length };
}
async function readRepoFile(repo, path) {
  const abs = await repoFile(repo, path);
  const s = await stat(abs).catch(() => null);
  if (!s?.isFile()) throw bad("Fichier introuvable.", 404);
  if (s.size > FILE_MAX) throw bad("Fichier trop gros pour être ouvert ici.", 413);
  const buf = await readFile(abs);
  if (buf.includes(0)) return { path, binary: true, text: null, sha: null };
  return { path, binary: false, text: buf.toString("utf8"), sha: sha(buf) };
}
/** Only over the version that was read: a file changed meanwhile is left alone. */
async function writeRepoFile(b) {
  const abs = await repoFile(b.repo, b.path);
  if (typeof b.text !== "string" || b.text.length > FILE_MAX) throw bad("Fichier trop gros.", 413);
  const there = existsSync(abs);
  if (there && !lstatSync(abs).isFile()) throw bad("Ce n'est pas un fichier.");
  const have = there ? sha(await readFile(abs)) : null;
  if (have !== (b.sha ?? null)) throw bad("Ce fichier vient de changer sur le serveur : rouvre-le avant d'enregistrer.", 409);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, b.text);
  return { saved: true, sha: sha(b.text) };
}

const README = /^readme(\.(md|markdown|txt))?$/i;
async function readme(repo) {
  const names = list((await ctx.git(repo, ["ls-files", "-z", "--", ":(glob)*"])).stdout).filter((f) => README.test(f));
  const path = names.sort((a, b) => Number(/\.md$/i.test(b)) - Number(/\.md$/i.test(a)))[0];
  if (!path) return { path: null, text: null };
  const f = await readRepoFile(repo, path).catch(() => null);
  return { path, text: f?.text?.slice(0, 200_000) ?? null };
}

const IMAGES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
async function image(repo, path) {
  const type = IMAGES[extname(String(path)).slice(1).toLowerCase()];
  if (!type) throw bad("Pas une image.");
  const abs = await repoFile(repo, path);
  const s = await stat(abs).catch(() => null);
  if (!s?.isFile()) throw bad("Image introuvable.", 404);
  if (s.size > 3_000_000) throw bad("Image trop grosse.", 413);
  return { type, data: (await readFile(abs)).toString("base64") };
}

/* ── What it is made of ── */

const LANGS = {
  TypeScript: "ts tsx mts cts",
  JavaScript: "js jsx mjs cjs",
  Python: "py ipynb",
  "C++": "cpp cc cxx hpp hh",
  C: "c h",
  "C#": "cs",
  Java: "java",
  Kotlin: "kt kts",
  PHP: "php",
  Go: "go",
  Rust: "rs",
  Ruby: "rb",
  Swift: "swift",
  Dart: "dart",
  Shell: "sh bash zsh",
  PowerShell: "ps1 psm1",
  HTML: "html htm",
  CSS: "css scss sass less",
  Vue: "vue",
  Svelte: "svelte",
  SQL: "sql",
  Lua: "lua",
  GDScript: "gd",
};
const LANG_OF = new Map(Object.entries(LANGS).flatMap(([l, x]) => x.split(" ").map((e) => [e, l])));
const NOT_MINE = /(^|\/)(node_modules|vendor|dist|build|third_party)\/|\.min\.(js|css)$/i;

/** npm, pnpm or yarn: what the lock file says, going up to the repository's root. */
function manager(root, rel) {
  for (let d = rel; ; d = dirname(d)) {
    const at = join(root, d);
    if (existsSync(join(at, "pnpm-lock.yaml"))) return "pnpm";
    if (existsSync(join(at, "yarn.lock"))) return "yarn";
    if (existsSync(join(at, "package-lock.json"))) return "npm";
    if (d === ".") break;
  }
  try {
    const m = /^(npm|pnpm|yarn)@/.exec(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).packageManager ?? "");
    if (m) return m[1];
  } catch {
    /* npm */
  }
  return "npm";
}
const readPackage = (root, rel) => {
  try {
    return JSON.parse(readFileSync(join(root, rel, "package.json"), "utf8"));
  } catch {
    return null;
  }
};

/** An address without the token somebody may have written in it. */
const cleanUrl = (u) => u.trim().replace(/^(\w+:\/\/)[^/@]+@/, "$1");

async function insight(repo) {
  const root = ownRepo(repo);
  const g = (...a) => ctx.git(repo, a);
  const [ls, status, log, stash, remotes] = await Promise.all([
    g("ls-files", "-z"),
    g("status", "--porcelain=v1", "-z", "-uall"),
    g("log", "-n4", "--no-merges", "--name-only", "--format=%x1e%aI"),
    g("stash", "list"),
    g("remote", "-v"),
  ]);
  const files = list(ls.stdout);
  const bytes = {};
  let size = 0;
  await Promise.all(
    files.slice(0, 20_000).map(async (f) => {
      const s = await stat(join(root, f)).catch(() => null);
      if (!s?.isFile()) return;
      size += s.size;
      const l = LANG_OF.get(extname(f).slice(1).toLowerCase());
      if (l && s.size < 1_000_000 && !NOT_MINE.test(f)) bytes[l] = (bytes[l] ?? 0) + s.size;
    }),
  );
  // What is being worked on: files changed since the last commit, the most recent first.
  const changed = [];
  const st = list(status.stdout);
  for (let i = 0; i < st.length; i++) {
    const code = st[i].slice(0, 2);
    changed.push(st[i].slice(3));
    if (/[RC]/.test(code)) i++; // the former name follows
  }
  const working = (
    await Promise.all(changed.slice(0, 500).map(async (path) => ({ path, at: (await stat(join(root, path)).catch(() => null))?.mtime.toISOString() ?? null, committed: false })))
  )
    .filter((f) => f.at)
    .sort((a, b) => b.at.localeCompare(a.at));
  const seen = new Set(working.map((f) => f.path));
  const before = log.stdout
    .split("\x1e")
    .slice(1)
    .flatMap((c) => {
      const [at, ...names] = c.split("\n").filter(Boolean);
      return names.map((path) => ({ path, at, committed: true }));
    })
    .filter((f) => !seen.has(f.path) && seen.add(f.path) && existsSync(join(root, f.path)));
  const packages = files
    .filter((f) => /(^|\/)package\.json$/.test(f) && !NOT_MINE.test(f))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .slice(0, 8)
    .flatMap((f) => {
      const d = dirname(f);
      const p = readPackage(root, d);
      if (!p) return [];
      const scripts = Object.entries(p.scripts ?? {}).filter(([k, v]) => SCRIPT.test(k) && typeof v === "string");
      return [{ dir: d, name: String(p.name ?? basename(d === "." ? root : d)).slice(0, 80), manager: manager(root, d), scripts: scripts.slice(0, 40).map(([name, cmd]) => ({ name, cmd: cmd.slice(0, 200) })) }];
    });
  return {
    languages: Object.entries(bytes)
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => ({ name, bytes: n })),
    files: files.length,
    size,
    recent: [...working, ...before].slice(0, 8),
    packages,
    stashes: stash.stdout.split("\n").filter(Boolean).length,
    remotes: remotes.stdout
      .split("\n")
      .filter((l) => l.endsWith("(fetch)"))
      .map((l) => {
        const [name, rest] = l.split("\t");
        return { name, url: cleanUrl(rest.replace(/ \(fetch\)$/, "")) };
      }),
    readme: files.some((f) => README.test(f)),
  };
}

/* ── Commands: the scripts of package.json, or a known program with its arguments ── */

const SCRIPT = /^[\w][\w:.-]{0,60}$/;
export const PROGRAMS = ["npm", "npx", "pnpm", "yarn", "node", "python3", "pytest", "uv", "make", "cargo", "go", "dotnet", "mvn", "gradle", "composer", "php"];
const runs = new Map(); // id → what ran
const live = new Map(); // id → process

function saveRun(r) {
  runs.set(r.id, r);
  writeFileSync(join(dir, `${r.id}.json`), JSON.stringify(r));
  const old = [...runs.values()].filter((x) => x.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const x of old.slice(60)) {
    runs.delete(x.id);
    for (const e of ["json", "log"]) rmSync(join(dir, `${x.id}.${e}`), { force: true });
  }
}

/** The variables a project's own program receives: the agent's settings are not its business. */
export function runEnv(env) {
  const own = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(AGENT_|GIT_CONFIG_|INVOCATION_ID$|JOURNAL_STREAM$)/.test(k)));
  // The Node that runs the agent comes with npm and pnpm next to it.
  return { ...own, PATH: [dirname(process.execPath), own.PATH ?? "/usr/local/bin:/usr/bin:/bin"].join(delimiter), NO_COLOR: "1", FORCE_COLOR: "0", COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" };
}

export async function startRun(b) {
  const root = ownRepo(b.repo);
  const rel = b.dir ?? ".";
  if (rel !== "." && !okPath(rel)) throw bad("Dossier refusé.");
  const cwd = join(root, rel);
  if (!existsSync(cwd)) throw bad("Dossier introuvable.", 404);
  const real = realpathSync(cwd);
  if (real !== root && !real.startsWith(root + sep)) throw bad("Ce dossier sort du dépôt.", 403);
  let argv;
  if (b.script !== undefined) {
    const p = readPackage(root, rel);
    if (!SCRIPT.test(b.script) || typeof p?.scripts?.[b.script] !== "string") throw bad(`Le script « ${String(b.script).slice(0, 60)} » n'existe pas dans package.json.`, 404);
    argv = [manager(root, rel), "run", b.script];
  } else if (b.install) {
    if (!readPackage(root, rel)) throw bad("Pas de package.json ici.", 404);
    argv = [manager(root, rel), "install"];
  } else {
    argv = b.argv;
    if (!Array.isArray(argv) || !argv.length || argv.length > 30 || !argv.every((a) => typeof a === "string" && a.length <= 300 && !/[\0\r\n]/.test(a))) throw bad("Commande refusée.");
    if (!PROGRAMS.includes(argv[0])) throw bad(`Programme refusé. Possibles : ${PROGRAMS.join(", ")}.`);
  }
  const same = [...runs.values()].find((r) => live.has(r.id) && r.repo === b.repo && r.dir === rel && r.argv.join("\0") === argv.join("\0"));
  if (same) return same;
  if (live.size >= RUNS_AT_ONCE) throw bad(`Déjà ${RUNS_AT_ONCE} commandes en cours : arrête-en une d'abord.`, 409);

  const r = { id: randomUUID(), repo: b.repo, dir: rel, label: String(b.label ?? argv.join(" ")).slice(0, 80), argv, state: "running", code: null, startedAt: now(), endedAt: null };
  const out = createWriteStream(join(dir, `${r.id}.log`), { mode: 0o600 });
  out.write(`$ ${argv.join(" ")}\n`);
  // Its own process group: a stop reaches what the script itself started.
  const p = spawn(argv[0], argv.slice(1), { cwd: real, env: runEnv(ctx.env), stdio: ["ignore", "pipe", "pipe"], detached: true });
  let n = 0;
  const add = (d) => ((n += d.length) < LOG_MAX ? out.write(d) : undefined);
  p.stdout.on("data", add);
  p.stderr.on("data", add);
  const late = setTimeout(() => stopRun(r.id), RUN_MAX_MS);
  late.unref();
  const h = { p, stopped: false };
  h.done = new Promise((finish) => {
    const end = (state, code, words) => {
      if (r.endedAt) return;
      clearTimeout(late);
      live.delete(r.id);
      Object.assign(r, { state, code, endedAt: now() });
      out.end(words ? `\n${words}\n` : "", () => finish());
      saveRun(r);
    };
    p.on("error", (e) => end("failed", null, e.code === "ENOENT" ? `« ${argv[0]} » n'est pas installé sur le serveur, ou l'agent ne le trouve pas.` : e.message));
    p.on("close", (code) => end(h.stopped ? "stopped" : code === 0 ? "done" : "failed", code, h.stopped ? "Arrêté." : code ? `Terminé avec le code ${code}.` : ""));
  });
  live.set(r.id, h);
  saveRun(r);
  return r;
}
export async function stopRun(id) {
  const h = live.get(id);
  if (!h) return { stopped: false };
  h.stopped = true;
  const kill = (sig) => {
    try {
      process.kill(-h.p.pid, sig);
    } catch {
      /* already gone */
    }
  };
  kill("SIGTERM");
  const hard = setTimeout(() => kill("SIGKILL"), 5000);
  await h.done;
  clearTimeout(hard);
  return { stopped: true };
}
const listRuns = (repo) => [...runs.values()].filter((r) => !repo || r.repo === repo).sort((a, b) => b.startedAt.localeCompare(a.startedAt));

/* ── Outdated packages, asked by hand ── */

async function outdated(repo) {
  const root = ownRepo(repo);
  if (!readPackage(root, ".")) throw bad("Pas de package.json à la racine : rien à vérifier ici.", 404);
  const m = manager(root, ".");
  if (m === "yarn") throw bad("Yarn n'est pas pris en charge ici.");
  const args = m === "pnpm" ? ["outdated", ...(existsSync(join(root, "pnpm-workspace.yaml")) ? ["-r"] : []), "--format", "json"] : ["outdated", "--json"];
  const r = await ctx.run(m, args, { cwd: root, timeout: 90_000, env: runEnv(ctx.env) });
  // Both end with 1 when something is outdated: only the answer counts.
  let found;
  try {
    found = JSON.parse(r.stdout.slice(Math.max(0, r.stdout.indexOf("{"))) || (r.ok ? "{}" : ""));
  } catch {
    throw bad(`${m} n'a pas pu répondre : ${(r.stderr || r.stdout || "pas de réponse").trim().slice(0, 300)}`, 502);
  }
  if (found.error) throw bad(`${m} : ${String(found.error.summary ?? found.error.message ?? "erreur").slice(0, 300)}`, 502);
  const items = Object.entries(found).map(([name, v]) => {
    const x = Array.isArray(v) ? v[0] : v;
    return { name, current: x.current ?? null, wanted: x.wanted ?? null, latest: x.latest ?? null, dev: (x.dependencyType ?? x.type) === "devDependencies" };
  });
  return { manager: m, at: now(), items: items.filter((i) => i.latest && i.latest !== i.current).slice(0, 300) };
}

/* ── New repositories ── */

const NAME = /^(?!\.)[\w.-]{1,100}$/;
const folders = () =>
  readdirSync(ctx.DEV, { withFileTypes: true })
    .filter((d) => d.isDirectory() && NAME.test(d.name) && d.name !== "node_modules" && !existsSync(join(ctx.DEV, d.name, ".git")))
    .map((d) => d.name);
const IGNORE = {
  none: ".env\n.env.*\n!.env.example\n",
  node: "node_modules/\ndist/\nbuild/\n*.log\n.env\n.env.*\n!.env.example\n",
  python: "__pycache__/\n*.pyc\n.venv/\nvenv/\n.pytest_cache/\n.env\n.env.*\n!.env.example\n",
};
/** A new folder with its first commit, or an existing folder that Git starts to follow (nothing committed). */
async function create(b) {
  if (typeof b.name !== "string" || !NAME.test(b.name)) throw bad("Nom refusé : lettres, chiffres, points et tirets.");
  const at = join(ctx.DEV, b.name);
  const git = async (...args) => {
    const r = await ctx.run("git", args, { cwd: at });
    if (!r.ok) throw bad((r.stderr || "git a échoué").trim().slice(0, 500));
  };
  if (b.follow) {
    if (!folders().includes(b.name)) throw bad("Ce dossier n'existe pas, ou Git le suit déjà.", 409);
    if (realpathSync(at) !== join(realpathSync(ctx.DEV), b.name)) throw bad("Ce dossier est un lien.", 403);
    await git("init", "-b", "main");
    return { name: b.name };
  }
  if (existsSync(at)) throw bad(`Un dossier ${b.name} existe déjà.`, 409);
  if (!(await ctx.run("git", ["config", "user.email"], { cwd: ctx.DEV })).ok) throw bad("Git ne connaît pas encore ton nom et ton adresse sur le serveur (git config --global user.email).");
  await mkdir(at);
  await writeFile(join(at, "README.md"), `# ${b.name}\n${b.goal ? `\n${String(b.goal).replace(/\s+/g, " ").slice(0, 300)}\n` : ""}`);
  await writeFile(join(at, ".gitignore"), IGNORE[b.kind] ?? IGNORE.none);
  await git("init", "-b", "main");
  await git("add", "--", "README.md", ".gitignore");
  await git("commit", "-m", "Premier commit");
  return { name: b.name };
}

/* ── Forgejo: its address and token come with each request and are never kept here ── */

const REMOTE = "forgejo";
const okUrl = (u) => typeof u === "string" && /^https?:\/\/[\w.-]+(:\d{1,5})?(\/[\w.-]+)*$/.test(u);
const okToken = (t) => typeof t === "string" && /^[\w-]{8,200}$/.test(t);
const okSlug = (s) => typeof s === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s) && !s.split("/").some((x) => /^\.+$/.test(x));

async function call(b, method, path, body, timeout = 20_000) {
  let r;
  try {
    r = await fetch(`${b.url}/api/v1${path}`, {
      method,
      // Followed elsewhere, the token would go with it.
      redirect: "manual",
      headers: { accept: "application/json", authorization: `token ${b.token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw bad("Forgejo ne répond pas à cette adresse.", 502);
  }
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not Forgejo */
  }
  if (r.status === 401) throw bad("Forgejo refuse ce jeton.", 400);
  if (r.status === 403) throw bad("Ce jeton n'a pas les droits qu'il faut : il lui faut « repository » et « user » en lecture et écriture.", 400);
  if (r.status === 409) throw bad("Un dépôt de ce nom existe déjà sur Forgejo.", 409);
  if (!r.ok || (text && data === null)) throw bad(`Forgejo : ${String(data?.message || `réponse ${r.status}`).replaceAll(b.token, "…").slice(0, 300)}`, r.status === 404 ? 404 : 502);
  return data;
}
const toRepo = (r) => ({
  slug: r.full_name,
  name: r.name,
  description: r.description ?? "",
  private: Boolean(r.private),
  mirror: Boolean(r.mirror),
  mirrorOf: r.mirror && r.original_url ? cleanUrl(r.original_url) : null,
  mirroredAt: r.mirror && r.mirror_updated && !r.mirror_updated.startsWith("0001") ? r.mirror_updated : null,
  empty: Boolean(r.empty),
  size: (r.size ?? 0) * 1024,
  branch: r.default_branch ?? null,
  url: r.html_url,
  updatedAt: r.updated_at,
});
/** Local repositories whose "forgejo" remote points to this instance. */
async function linked(url) {
  const out = {};
  for (const d of readdirSync(ctx.DEV, { withFileTypes: true })) {
    if (!d.isDirectory() || !NAME.test(d.name) || !existsSync(join(ctx.DEV, d.name, ".git"))) continue;
    const r = await ctx.git(d.name, ["remote", "get-url", REMOTE]);
    const u = r.ok ? cleanUrl(r.stdout) : "";
    if (u.startsWith(`${url}/`)) out[u.slice(url.length + 1).replace(/\.git$/, "")] ??= d.name;
  }
  return out;
}
/** The token travels in the environment of one command: not on its command line, not in .git/config. */
async function gitEnv(b) {
  const { login } = await call(b, "GET", "/user");
  return {
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: `http.${b.url}/.extraHeader`,
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`${login}:${b.token}`).toString("base64")}`,
    GIT_CONFIG_KEY_1: "credential.helper",
    GIT_CONFIG_VALUE_1: "",
  };
}
async function push(b) {
  ownRepo(b.repo);
  if (!okSlug(b.slug)) throw bad("Dépôt refusé.");
  const url = `${b.url}/${b.slug}.git`;
  const have = await ctx.git(b.repo, ["remote", "get-url", REMOTE]);
  if (!have.ok) {
    const r = await ctx.git(b.repo, ["remote", "add", REMOTE, url]);
    if (!r.ok) throw bad((r.stderr || "git remote a échoué").trim().slice(0, 300));
  } else if (cleanUrl(have.stdout) !== url) throw bad(`Ce dépôt a déjà un remote « ${REMOTE} » vers ${cleanUrl(have.stdout)}.`, 409);
  const env = await gitEnv(b);
  const r = await ctx.git(b.repo, ["push", REMOTE, "refs/heads/*:refs/heads/*", "refs/tags/*:refs/tags/*"], { timeout: 600_000, env });
  const said = (r.stderr || r.stdout).trim().replaceAll(b.token, "…").slice(0, 1500);
  if (!r.ok) throw bad(/rejected|non-fast-forward/.test(said) ? "Forgejo a des commits que ce dossier n'a pas : récupère-les d'abord." : said || "git push a échoué.", 502);
  return { pushed: true, output: said };
}
async function forgejo(b) {
  if (!okUrl(b.url) || !okToken(b.token)) throw bad("Adresse ou jeton mal formé.");
  switch (b.op) {
    case "test": {
      const [user, v] = [await call(b, "GET", "/user"), await call(b, "GET", "/version")];
      return { login: user.login, version: String(v?.version ?? "") };
    }
    case "repos": {
      const all = [];
      for (let page = 1; page <= 6; page++) {
        const some = await call(b, "GET", `/user/repos?limit=50&page=${page}`);
        if (!Array.isArray(some)) throw bad("Cette adresse n'est pas celle d'un Forgejo.", 502);
        all.push(...some);
        if (some.length < 50) break;
      }
      const here = await linked(b.url);
      return all.map(toRepo).map((r) => ({ ...r, local: here[r.slug] ?? null }));
    }
    case "publish": {
      ownRepo(b.repo);
      if (typeof b.name !== "string" || !NAME.test(b.name)) throw bad("Nom refusé.");
      if (!(await ctx.git(b.repo, ["rev-parse", "--verify", "-q", "HEAD"])).ok) throw bad("Ce dépôt n'a pas encore de commit : rien à pousser.");
      const r = toRepo(await call(b, "POST", "/user/repos", { name: b.name, description: String(b.description ?? "").slice(0, 300), private: b.private !== false, auto_init: false }));
      return { ...r, ...(await push({ ...b, slug: r.slug })) };
    }
    case "push":
      return push(b);
    case "mirror": {
      if (!okSlug(b.github)) throw bad("Dépôt GitHub refusé.");
      const r = await call(
        b,
        "POST",
        "/repos/migrate",
        { clone_addr: `https://github.com/${b.github}.git`, repo_name: b.github.split("/")[1], service: "git", mirror: true, mirror_interval: "8h0m0s", private: b.private !== false },
        10 * 60_000,
      );
      return toRepo(r);
    }
    case "sync":
      if (!okSlug(b.slug)) throw bad("Dépôt refusé.");
      await call(b, "POST", `/repos/${b.slug}/mirror-sync`);
      return { synced: true };
    case "tree":
    case "tree-commit":
    case "tree-diff":
      return history(b.op, { ...b, kind: "forgejo", env: await gitEnv(b) });
    default:
      throw bad("unknown", 404);
  }
}

/* ── Routes ── */

export async function handle(method, p, q, readBody) {
  if (method === "GET") {
    if (p === "insight") return insight(q.repo);
    if (p === "readme") return (ownRepo(q.repo), readme(q.repo));
    if (p === "tree") return tree(q.repo);
    if (p === "file") return readRepoFile(q.repo, q.path);
    if (p === "image") return image(q.repo, q.path);
    if (p === "runs") return listRuns(q.repo);
    if (p === "run-log") return runs.has(q.id) ? { ...runs.get(q.id), text: await tail(join(dir, `${q.id}.log`)) } : Promise.reject(bad("Commande introuvable.", 404));
    if (p === "folders") return folders();
    return undefined;
  }
  if (method !== "POST" || !["file", "run", "run-stop", "outdated", "create", "forgejo"].includes(p)) return undefined;
  const b = await readBody();
  if (p === "file") return writeRepoFile(b);
  if (p === "run") return startRun(b);
  if (p === "run-stop") return stopRun(b.id);
  if (p === "outdated") return outdated(b.repo);
  if (p === "create") return create(b);
  return forgejo(b);
}
