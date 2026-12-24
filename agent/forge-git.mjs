// What Git needs beyond stage, commit, pull and push: branches, tags, stashes, conflicts, undoing,
// one part of a file at a time, and the pushes made from this machine. Fixed commands with checked
// arguments; nothing here rewrites what is already pushed, except a push asked for with a lease.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, sep } from "node:path";

let ctx;
let ownRepo;
export function init(c) {
  ctx = c;
  // A worktree of the dev folder is worked in like a repository.
  ownRepo = (name) => realpathSync(c.repoPath(name));
}

const bad = (msg, status) => new ctx.Bad(msg, status);
/** In English whatever the machine speaks (its words are read below), and "*" in a name is a "*". */
const git = (repo, args, o) => ctx.git(repo, ["--literal-pathspecs", ...args], { ...o, env: { LC_ALL: "C.UTF-8" } });
const US = "\x1f";
const okHash = (s) => typeof s === "string" && /^[0-9a-f]{4,40}$/.test(s);
const okRemote = (s) => typeof s === "string" && /^[\w][\w.-]{0,60}$/.test(s);
const okFile = (s) => typeof s === "string" && s.length > 0 && s.length < 1000 && !/[\0\r\n]/.test(s) && !s.startsWith("/") && !s.split("/").some((x) => x === ".." || x.toLowerCase() === ".git");
const okStash = (s) => typeof s === "string" && /^stash@\{\d{1,3}\}$/.test(s);
/** A name Git accepts for a branch or a tag ("dependabot/npm/@types/node", "v1.2+3"), never an option. */
export const okName = (s) => typeof s === "string" && /^[^\s~^:?*[\\\x00-\x1f\x7f-][^\s~^:?*[\\\x00-\x1f\x7f]{0,199}$/.test(s) && !/\.\.|@\{|\/\/|^\/|[/.]$|\.lock$|(^|\/)\./.test(s) && s !== "@";
const noSecret = (url) => url.replace(/^(\w+:\/\/)[^/@]+@/, "$1");

/** What Git answered, said in one sentence when it is a known situation. */
export function explain(text) {
  const s = String(text);
  const known = [
    [/\[rejected\].*(fetch first|non-fast-forward)|tip of your current branch is behind/is, "Le dépôt distant a des commits que tu n'as pas : récupère-les d'abord."],
    [/stale info/i, "Quelqu'un a poussé entre-temps : récupère d'abord."],
    [/Not possible to fast-forward|divergent branches/i, "Ta branche et sa version distante ont chacune avancé : choisis de rebaser ou de fusionner."],
    [/CONFLICT|fix conflicts|could not apply/i, "Conflit : règle les fichiers en rouge, puis continue ou abandonne."],
    [/would be overwritten by|local changes.*(commit|stash)|You have unstaged changes|index contains uncommitted|cannot (pull|rebase)/is, "Des fichiers non validés gênent : valide-les ou mets-les de côté d'abord."],
    [/not fully merged/i, "Cette branche a des commits qui ne sont nulle part ailleurs."],
    [/used by worktree|checked out at/i, "Cette branche est ouverte dans un autre dossier de travail."],
    [/already exists/i, "Ce nom existe déjà."],
    [/Authentication failed|could not read Username|Permission denied|terminal prompts disabled|403/i, "Le dépôt distant refuse l'accès : vérifie la connexion du serveur (gh auth status)."],
    [/Could not resolve host|unable to access|Connection (timed out|refused)/i, "Le dépôt distant ne répond pas."],
    [/nothing to commit|nothing added to commit/i, "Rien à valider."],
    [/Please tell me who you are/i, "Git ne connaît pas ton nom sur ce serveur : règle user.name et user.email."],
    [/No configured push destination|does not appear to be a git repository/i, "Ce dépôt n'a pas encore d'adresse distante."],
    [/protected branch|GH006/i, "Cette branche est protégée sur GitHub : passe par une pull request."],
  ];
  return known.find(([re]) => re.test(s))?.[1] ?? null;
}

async function run(repo, args, o) {
  const r = await git(repo, args, o);
  if (r.ok) return (r.stdout + r.stderr).trim();
  const raw = noSecretText((r.stderr || r.stdout).trim()).slice(0, 1500);
  const both = `${r.stdout}\n${r.stderr}`;
  const said = explain(both);
  throw bad(said ? `${said}\n${raw}` : raw || "Git a refusé.", 409);
}
const noSecretText = (s) => s.replace(/(\w+:\/\/)[^/@\s]+@/g, "$1");
const NET = { timeout: 180_000 };

/** The folder Git keeps its state in: a file points to it in a worktree. */
async function gitDir(repo, what = "--git-dir") {
  const r = (await git(repo, ["rev-parse", what])).stdout.trim();
  return isAbsolute(r) ? r : join(ownRepo(repo), r);
}
function operation(dir) {
  if (existsSync(join(dir, "rebase-merge")) || existsSync(join(dir, "rebase-apply"))) return "rebase";
  if (existsSync(join(dir, "MERGE_HEAD"))) return "merge";
  if (existsSync(join(dir, "CHERRY_PICK_HEAD"))) return "cherry-pick";
  if (existsSync(join(dir, "REVERT_HEAD"))) return "revert";
  return null;
}
const lines = (s) => s.split("\n").filter(Boolean);

/** The branch the others end up in: what the remote says, or main, or master. */
async function mainOf(repo) {
  const far = (await git(repo, ["symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"])).stdout.trim().replace(/^origin\//, "");
  for (const b of [far, "main", "master"]) if (b && (await git(repo, ["rev-parse", "-q", "--verify", `refs/heads/${b}`])).ok) return b;
  return null;
}
/** Whether the last commit is already on a remote. */
const pushed = async (repo) => Boolean((await git(repo, ["branch", "-r", "--contains", "HEAD"])).stdout.trim());

/** Everything the page shows besides the files and the graph. */
async function state(repo) {
  ownRepo(repo);
  const [dir, conflicts, stashes, tags, refs, remotes, last] = await Promise.all([
    gitDir(repo),
    git(repo, ["diff", "--name-only", "--diff-filter=U", "-z"]),
    git(repo, ["stash", "list", `--format=%gd${US}%H${US}%gs${US}%cI`]),
    git(repo, ["for-each-ref", "refs/tags", "--sort=-creatordate", "--count=100", `--format=%(refname:short)${US}%(objectname)${US}%(creatordate:iso-strict)${US}%(contents:subject)`]),
    git(repo, [
      "for-each-ref",
      "refs/heads",
      "refs/remotes",
      "--sort=-committerdate",
      "--count=300",
      `--format=%(refname)${US}%(HEAD)${US}%(upstream:short)${US}%(upstream:track)${US}%(objectname)${US}%(committerdate:iso-strict)${US}%(contents:subject)${US}%(symref)`,
    ]),
    git(repo, ["remote", "-v"]),
    git(repo, ["log", "-1", `--format=%H${US}%B`]),
  ]);
  const [hash, message = ""] = last.stdout.trim().split(US);
  const main = await mainOf(repo);
  // Into the main branch: being the start of the current one is no reason to be tidied away.
  const merged = new Set(lines((await git(repo, ["branch", "--merged", main ?? "HEAD", "--format=%(refname:short)"])).stdout));
  const branches = lines(refs.stdout)
    .map((l) => {
      const [ref, head, upstream, track, h, date, subject, symref] = l.split(US);
      const remote = ref.startsWith("refs/remotes/");
      return {
        name: ref.replace(/^refs\/(heads|remotes)\//, ""),
        remote,
        current: head === "*",
        upstream: upstream || null,
        gone: track === "[gone]",
        ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
        merged: !remote && head !== "*" && ref.slice(11) !== main && merged.has(ref.slice(11)),
        hash: h,
        date,
        subject,
        symref,
      };
    })
    .filter((b) => !b.symref)
    .map(({ symref: _, ...b }) => b);
  return {
    main,
    operation: operation(dir),
    conflicts: conflicts.stdout.split("\0").filter(Boolean),
    stashes: lines(stashes.stdout).map((l) => {
      const [ref, h, subject, date] = l.split(US);
      return { ref, hash: h, subject, date };
    }),
    tags: lines(tags.stdout).map((l) => {
      const [name, h, date, subject] = l.split(US);
      return { name, hash: h, date, subject };
    }),
    branches,
    remotes: lines(remotes.stdout)
      .filter((l) => l.endsWith("(push)"))
      .map((l) => ({ name: l.split("\t")[0], url: noSecret(l.split("\t")[1].replace(/ \(push\)$/, "")) })),
    last: hash ? { hash, message: message.trim(), pushed: await pushed(repo) } : null,
  };
}

/** One commit: who, when, why, and the size of the change in each file. */
async function commit(repo, hash) {
  ownRepo(repo);
  if (!okHash(hash)) throw bad("Commit refusé.");
  const [head, stat, where] = await Promise.all([
    git(repo, ["log", "-1", `--format=%H${US}%P${US}%an${US}%aI${US}%B`, hash]),
    git(repo, ["show", "--format=", "--numstat", "-z", "--no-renames", "-m", "--first-parent", hash]),
    git(repo, ["branch", "-a", "--contains", hash, "--format=%(refname:short)"]),
  ]);
  if (!head.ok) throw bad("Commit introuvable.", 404);
  const [h, parents, author, date, message] = head.stdout.split(US);
  const files = stat.stdout
    .split("\0")
    .filter((l) => l.includes("\t"))
    .map((l) => {
      const [a, d, path] = l.trim().split("\t");
      return { path, added: a === "-" ? null : Number(a), deleted: d === "-" ? null : Number(d) };
    });
  return { hash: h, parents: parents ? parents.split(" ") : [], author, date, message: message.trim(), files: files.slice(0, 500), branches: lines(where.stdout).slice(0, 20) };
}

/* ── One part of a file ── */

/** A diff of one file, cut in parts that can be applied one by one. */
export function splitDiff(text) {
  const at = text.search(/^@@ /m);
  if (at < 0) return { head: text, hunks: [] };
  return { head: text.slice(0, at), hunks: text.slice(at).split(/^(?=@@ )/m) };
}
const diffArgs = (path, staged) => ["diff", "--no-ext-diff", "--no-color", "-U3", ...(staged ? ["--cached"] : []), "--", path];
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
async function hunks(repo, path, staged) {
  ownRepo(repo);
  if (!okFile(path)) throw bad("Fichier refusé.");
  const { head, hunks: list } = splitDiff((await git(repo, diffArgs(path, staged))).stdout);
  return { binary: /^Binary files/m.test(head), hunks: list.slice(0, 300).map((text) => ({ id: sha(text), text })) };
}
/** Applied from the diff as it is now: a part that moved or changed is refused. */
async function applyHunk(repo, b) {
  if (!okFile(b.path) || !["stage", "unstage", "discard"].includes(b.how)) throw bad("Demande refusée.");
  const { head, hunks: list } = splitDiff((await git(repo, diffArgs(b.path, b.how === "unstage"))).stdout);
  const one = list.find((h) => sha(h) === b.hunk);
  if (!one) throw bad("Ce fichier vient de changer : regarde-le à nouveau.", 409);
  const tmp = await mkdtemp(join(tmpdir(), "nct-hunk-"));
  try {
    const file = join(tmp, "part.patch");
    await writeFile(file, head + one, { mode: 0o600 });
    await run(repo, ["apply", "--whitespace=nowarn", ...(b.how === "stage" ? ["--cached"] : b.how === "unstage" ? ["--cached", "--reverse"] : ["--reverse"]), file]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return "";
}

/* ── Actions ── */

/** Never changes a commit others may already have. */
async function onlyMine(repo) {
  if (operation(await gitDir(repo))) throw bad("Termine ou abandonne d'abord l'opération en cours.", 409);
  if (await pushed(repo)) throw bad("Ce commit est déjà poussé : annule-le plutôt avec un nouveau commit.", 409);
}
const clearly = (cond, msg = "Demande refusée.") => {
  if (!cond) throw bad(msg);
};

async function action(b) {
  const repo = b.repo;
  const root = ownRepo(repo);
  const g = (args, o) => run(repo, args, o);
  const ref = (s) => {
    clearly(okName(s), "Nom refusé.");
    return s;
  };
  const hash = () => {
    clearly(okHash(b.hash), "Commit refusé.");
    return b.hash;
  };
  const remote = () => {
    clearly(okRemote(b.remote ?? "origin"), "Dépôt distant refusé.");
    return b.remote ?? "origin";
  };
  switch (b.action) {
    case "hunk":
      return applyHunk(repo, b);
    case "remove": {
      // A file Git does not know yet: nothing would bring it back, so only when asked by name.
      clearly(okFile(b.path));
      const st = (await git(repo, ["status", "--porcelain", "-z", "--", b.path])).stdout;
      if (!st.startsWith("??")) throw bad("Ce fichier est suivi par Git.", 409);
      return g(["clean", "-f", "--", b.path]);
    }
    case "amend":
      await onlyMine(repo);
      return g(["commit", "--amend", ...(b.message?.trim() ? ["-m", b.message.trim().slice(0, 5000)] : ["--no-edit"])]);
    case "undo":
      await onlyMine(repo);
      clearly((await git(repo, ["rev-parse", "--verify", "-q", "HEAD~1"])).ok, "C'est le premier commit : il n'y a rien avant.");
      return g(["reset", "--soft", "HEAD~1"]);
    case "revert":
    case "cherry-pick": {
      const merge = (await g(["log", "-1", "--format=%P", hash()])).includes(" ");
      return g([b.action, ...(b.action === "revert" ? ["--no-edit"] : []), ...(merge ? ["-m", "1"] : []), b.hash]);
    }
    case "abort":
    case "continue": {
      const op = operation(await gitDir(repo));
      if (!op) throw bad("Aucune opération en cours.", 409);
      if (b.action === "abort") return g([op, "--abort"]);
      const left = (await git(repo, ["diff", "--name-only", "--diff-filter=U"])).stdout.trim();
      if (left) throw bad("Il reste des conflits à régler.", 409);
      return g(["-c", "core.editor=true", op, "--continue"]);
    }
    case "resolve": {
      clearly(okFile(b.path));
      const left = (await git(repo, ["diff", "--name-only", "--diff-filter=U", "-z"])).stdout.split("\0");
      if (!left.includes(b.path)) throw bad("Ce fichier n'est plus en conflit.", 409);
      if (b.side === "ours" || b.side === "theirs") {
        const r = await git(repo, ["checkout", `--${b.side}`, "--", b.path]);
        // One side deleted the file: keeping that side means deleting it.
        if (!r.ok) return g(["rm", "-q", "--", b.path]);
      } else {
        const abs = join(root, b.path);
        if (existsSync(abs) && realpathSync(abs).startsWith(root + sep) && /^(<{7}|>{7}) /m.test(await readFile(abs, "utf8"))) throw bad("Il reste des marques de conflit (<<<<<<<) dans ce fichier.", 409);
      }
      return g(["add", "-A", "--", b.path]);
    }
    case "branch":
      return g(b.stay ? ["branch", "--no-track", ref(b.name), ...(b.from ? [ref(b.from)] : [])] : ["switch", "--no-track", "-c", ref(b.name), ...(b.from ? [ref(b.from)] : [])]);
    case "branch-rename":
      return g(["branch", "-m", ref(b.name), ref(b.to)]);
    case "branch-delete": {
      // Git itself only compares with the current branch.
      const main = await mainOf(repo);
      clearly(ref(b.name) !== main, "C'est la branche principale.");
      const safe = main && (await git(repo, ["merge-base", "--is-ancestor", `refs/heads/${b.name}`, `refs/heads/${main}`])).ok;
      return g(["branch", b.force || safe ? "-D" : "-d", "--", b.name]);
    }
    case "remote-delete":
      return g(["push", remote(), "--delete", `refs/heads/${ref(b.name)}`], NET);
    case "track": {
      // origin/feat/x → a local feat/x that follows it.
      const name = ref(b.name);
      return g(["switch", "--track", name]);
    }
    case "detach":
      // To look at the files as they were: no branch moves.
      return g(["switch", "--detach", hash()]);
    case "merge":
      return g(["merge", "--no-edit", ...(b.noFf ? ["--no-ff"] : []), ref(b.name)]);
    case "rebase":
      return g(["rebase", ref(b.name)], NET);
    case "pull":
      return g(["pull", ...(b.how === "rebase" ? ["--rebase"] : b.how === "merge" ? ["--no-rebase", "--no-edit"] : ["--ff-only"])], NET);
    case "push": {
      const name = b.name ? ref(b.name) : await g(["symbolic-ref", "--short", "HEAD"]);
      const to = remote();
      const follow = (await git(repo, ["config", `branch.${name}.remote`])).ok;
      return g(["push", ...(b.force ? ["--force-with-lease"] : []), ...(follow ? [] : ["-u"]), to, `refs/heads/${name}:refs/heads/${name}`], NET);
    }
    case "tag":
      return g(["tag", ...(b.message?.trim() ? ["-a", "-m", b.message.trim().slice(0, 2000)] : []), ref(b.name), ...(b.hash ? [hash()] : [])]);
    case "tag-delete":
      return g(["tag", "-d", "--", ref(b.name)]);
    case "tag-push":
      return g(["push", remote(), `refs/tags/${ref(b.name)}`], NET);
    case "stash":
      // Git clears the new files with a pattern of its own, that a literal reading leaves in place.
      return g(["--no-literal-pathspecs", "stash", "push", "-u", ...(b.message?.trim() ? ["-m", b.message.trim().slice(0, 200)] : [])]);
    case "stash-apply":
    case "stash-pop":
    case "stash-drop":
      clearly(okStash(b.stash));
      // The list may have moved since it was shown.
      if ((await git(repo, ["rev-parse", "-q", "--verify", b.stash])).stdout.trim() !== b.hash) throw bad("La liste vient de changer : regarde-la à nouveau.", 409);
      return g(["stash", b.action.slice(6), b.stash]);
    case "remote-add":
      clearly(typeof b.url === "string" && /^(https?:\/\/|ssh:\/\/|git@)[\w.@:/~+-]+$/.test(b.url) && b.url.length < 500, "Adresse refusée.");
      clearly(!/^https?:\/\/[^/]*@/.test(b.url), "Pas de mot de passe dans l'adresse : elle resterait lisible dans le dépôt.");
      return g(["remote", "add", remote(), b.url]);
    case "remote-remove":
      return g(["remote", "remove", remote()]);
    default:
      throw bad("Action inconnue.");
  }
}

/* ── Pushes made from this machine, whoever made them ── */

function files(dir, base = "") {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]));
}
const ZERO = /^0+$/;
/** Git notes each push in the log of the remote branch: read there, so the terminal counts too. */
export async function pushes(repo, since) {
  const logs = join(await gitDir(repo, "--git-common-dir"), "logs", "refs", "remotes");
  const out = [];
  for (const f of files(logs)) {
    const abs = join(logs, f);
    if (statSync(abs).mtimeMs < since) continue;
    let first = null;
    let last = null;
    for (const l of lines(readFileSync(abs, "utf8"))) {
      const m = /^([0-9a-f]+) ([0-9a-f]+) .*> (\d+) [+-]\d{4}\tupdate by push/.exec(l);
      if (!m || Number(m[3]) * 1000 <= since) continue;
      first ??= m;
      last = m;
    }
    if (!last) continue;
    const [remote, ...rest] = f.split("/");
    const old = first[1];
    const count = await git(repo, ["rev-list", "--count", last[2], ...(ZERO.test(old) ? ["--not", `--exclude=${remote}/${rest.join("/")}`, "--remotes"] : [`^${old}`])]);
    const url = await git(repo, ["remote", "get-url", remote]);
    out.push({ repo, remote, branch: rest.join("/"), hash: last[2], at: new Date(Number(last[3]) * 1000).toISOString(), count: Number(count.stdout.trim()) || 0, url: noSecret(url.stdout.trim()) });
  }
  return out;
}

/* ── Routes ── */

export async function handle(method, p, q, readBody) {
  if (method === "GET") {
    if (p === "git-state") return state(q.repo);
    if (p === "git-commit") return commit(q.repo, q.hash);
    if (p === "git-hunks") return hunks(q.repo, q.path, q.staged === "1");
    if (p === "git-stash") {
      ownRepo(q.repo);
      if (!okStash(q.ref)) throw bad("Demande refusée.");
      return { text: (await run(q.repo, ["stash", "show", "-p", "--include-untracked", q.ref])).slice(0, 500_000) };
    }
    return undefined;
  }
  if (method !== "POST" || p !== "git") return undefined;
  const b = await readBody();
  return { output: noSecretText(String(await action(b))) };
}
