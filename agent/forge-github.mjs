// GitHub from the app, through the gh login of this user: workflows (runs, steps, logs, launch,
// re-run, cancel), pull requests, issues and releases. Fixed gh commands with checked arguments.
import { okName } from "./forge-git.mjs";

let ctx;
export function init(c) {
  ctx = c;
  inputsOf.clear();
}

const bad = (msg, status) => new ctx.Bad(msg, status);
const okSlug = (s) => typeof s === "string" && /^[\w.-]+\/[\w.-]+$/.test(s) && !s.split("/").some((x) => /^\.+$/.test(x));
const okId = (v) => /^\d{1,20}$/.test(String(v));
const text = (s, max) => (typeof s === "string" ? s.slice(0, max) : "");

/** What gh answered, in one sentence when it is a known situation. */
function explain(s) {
  if (/not logged in|gh auth login|HTTP 401/i.test(s)) return "Le serveur n'est pas connecté à GitHub : lance « gh auth login » dans le terminal.";
  if (/rate limit/i.test(s)) return "GitHub demande de patienter : trop de requêtes en une heure.";
  if (/HTTP 404|Could not resolve to/i.test(s)) return "GitHub ne trouve pas cet élément, ou ton compte n'y a pas accès.";
  if (/does not have 'workflow_dispatch'|HTTP 422.*workflow_dispatch/is.test(s)) return "Ce workflow ne se lance pas à la main : ajoute « workflow_dispatch » à ses déclencheurs.";
  if (/cannot be (rerun|retried)|created over a month ago/i.test(s)) return "Cette exécution ne peut plus être relancée.";
  if (/not mergeable|merge conflict/i.test(s)) return "La fusion est impossible pour l'instant : conflit, ou vérifications en attente.";
  if (/admin rights|HTTP 403|must have/i.test(s)) return "Ton compte n'a pas le droit de faire cela sur ce dépôt.";
  if (/error connecting|dial tcp|timeout/i.test(s)) return "GitHub ne répond pas.";
  return null;
}
async function gh(args, o) {
  const r = await ctx.run("gh", args, { timeout: 90_000, ...o });
  if (r.ok) return r.stdout;
  const raw = (r.stderr || r.stdout).trim().slice(0, 800);
  const said = explain(raw);
  throw bad(said ? `${said}\n${raw}` : raw || "GitHub a refusé.", /HTTP 404/.test(raw) ? 404 : 409);
}
const json = async (args) => JSON.parse((await gh(args)) || "null");
const rest = (path) => json(["api", "-H", "Accept: application/vnd.github+json", path]);

/* ── Workflows ── */

/**
 * The inputs of "on: workflow_dispatch:", read from the file. Not a whole YAML reader: only the
 * shapes GitHub documents for this part. Null when the workflow cannot be launched by hand.
 */
export function dispatchInputs(yaml) {
  const rows = [];
  let block = null;
  for (const raw of String(yaml).split(/\r?\n/)) {
    const depth = raw.length - raw.trimStart().length;
    if (block !== null) {
      if (!raw.trim() || depth > block) continue;
      block = null;
    }
    if (!raw.trim() || raw.trimStart().startsWith("#")) continue;
    const line = raw.trimStart().replace(/^((?:[^'"#]|"[^"]*"|'[^']*')*?)\s+#.*$/, "$1").trimEnd();
    if (/:\s*[|>][+-]?\d?$/.test(line)) block = depth;
    rows.push({ depth, line });
  }
  const plain = (v) => {
    const s = v.trim();
    if (/^"(.*)"$/.test(s)) return s.slice(1, -1).replace(/\\(["\\])/g, "$1");
    if (/^'(.*)'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
    return s === "~" || s === "null" ? "" : s;
  };
  const flow = (v) => (/^\[.*\]$/.test(v.trim()) ? (v.trim().slice(1, -1).match(/"[^"]*"|'[^']*'|[^,]+/g) ?? []).map(plain).filter(Boolean) : null);
  /** The rows deeper than row i. A list may sit at the depth of its key. */
  const under = (i) => {
    const out = [];
    for (let j = i + 1; j < rows.length && (rows[j].depth > rows[i].depth || (rows[j].depth === rows[i].depth && rows[j].line.startsWith("- "))); j++) out.push(j);
    return out;
  };
  const pair = (line) => /^("[^"]*"|'[^']*'|[^:]+):(?:\s+(.*))?$/.exec(line);
  const on = rows.findIndex((r) => r.depth === 0 && /^(on|"on"|'on'|true):/.test(r.line));
  if (on < 0) return null;
  const said = pair(rows[on].line)?.[2];
  if (said) return /(^|[\s,[{"'])workflow_dispatch([\s,\]}:"']|$)/.test(said) ? [] : null;
  const kids = under(on);
  const wd = kids.find((i) => /^(- )?["']?workflow_dispatch["']?(:|$)/.test(rows[i].line));
  if (wd === undefined) return null;
  const top = under(wd).find((i) => /^inputs:\s*$/.test(rows[i].line));
  if (top === undefined) return [];
  const all = under(top);
  const depth = Math.min(...all.map((i) => rows[i].depth));
  return all
    .filter((i) => rows[i].depth === depth && pair(rows[i].line))
    .map((i) => {
      const input = { name: plain(pair(rows[i].line)[1]), description: "", required: false, default: "", type: "string", options: [] };
      const own = under(i);
      const at = Math.min(...own.map((j) => rows[j].depth));
      for (const j of own.filter((x) => rows[x].depth === at)) {
        const m = pair(rows[j].line);
        if (!m) continue;
        const [, key, value = ""] = m;
        if (key === "description" || key === "default") input[key] = /^[|>]/.test(value) ? "" : plain(value);
        else if (key === "required") input.required = plain(value) === "true";
        else if (key === "type") input.type = plain(value);
        else if (key === "options")
          input.options =
            flow(value) ??
            under(j)
              .filter((x) => rows[x].line.startsWith("- "))
              .map((x) => plain(rows[x].line.slice(2)));
      }
      return input;
    })
    .slice(0, 25);
}

async function workflows(slug) {
  const r = await rest(`repos/${slug}/actions/workflows?per_page=100`);
  // "dynamic/…" ones are GitHub's own (Pages, Dependabot): they have no file.
  return r.workflows.filter((w) => w.path.startsWith(".github/")).map((w) => ({ id: w.id, name: w.name, path: w.path, state: w.state, url: w.html_url }));
}
const inputsOf = new Map();
async function workflow(slug, id, ref) {
  const w = await rest(`repos/${slug}/actions/workflows/${id}`);
  const key = `${slug} ${id} ${ref ?? ""}`;
  const had = inputsOf.get(key);
  if (had && Date.now() - had.at < 60_000) return had.value;
  const f = await rest(`repos/${slug}/contents/${w.path.split("/").map(encodeURIComponent).join("/")}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`).catch((e) => {
    if (e.status === 404) return null;
    throw e;
  });
  const value = { id: w.id, name: w.name, path: w.path, state: w.state, inputs: f ? dispatchInputs(Buffer.from(f.content, "base64").toString("utf8")) : null, missing: !f };
  if (inputsOf.size > 200) inputsOf.clear();
  inputsOf.set(key, { at: Date.now(), value });
  return value;
}

const run = (r) => ({
  id: r.id,
  number: r.run_number,
  attempt: r.run_attempt,
  title: r.display_title,
  workflow: r.name,
  workflowId: r.workflow_id,
  branch: r.head_branch,
  commit: r.head_sha,
  event: r.event,
  status: r.status,
  conclusion: r.conclusion,
  actor: r.triggering_actor?.login ?? r.actor?.login ?? null,
  url: r.html_url,
  createdAt: r.created_at,
  startedAt: r.run_started_at,
  updatedAt: r.updated_at,
});
async function runs(slug, q) {
  const p = new URLSearchParams({ per_page: String(Math.min(50, Number(q.n) || 20)), page: String(Math.min(50, Number(q.page) || 1)) });
  if (q.branch && okName(q.branch)) p.set("branch", q.branch);
  const r = await rest(`repos/${slug}/actions/${okId(q.workflow) ? `workflows/${q.workflow}/` : ""}runs?${p}`);
  return { total: r.total_count, runs: r.workflow_runs.map(run) };
}
async function oneRun(slug, id) {
  const [r, j, a] = await Promise.all([
    rest(`repos/${slug}/actions/runs/${id}`),
    rest(`repos/${slug}/actions/runs/${id}/jobs?per_page=100`),
    rest(`repos/${slug}/actions/runs/${id}/artifacts?per_page=50`).catch(() => ({ artifacts: [] })),
  ]);
  return {
    ...run(r),
    jobs: j.jobs.map((x) => ({
      id: x.id,
      name: x.name,
      status: x.status,
      conclusion: x.conclusion,
      startedAt: x.started_at,
      completedAt: x.completed_at,
      url: x.html_url,
      steps: (x.steps ?? []).map((s) => ({ number: s.number, name: s.name, status: s.status, conclusion: s.conclusion, startedAt: s.started_at, completedAt: s.completed_at })),
    })),
    artifacts: a.artifacts.map((x) => ({ id: x.id, name: x.name, size: x.size_in_bytes, expired: x.expired })),
  };
}

/**
 * The log of a job, each line given to its step. GitHub writes one file per job, with the time of
 * each line; the steps only have times to the second, so a step that starts within the same second
 * is recognised by what opens it.
 */
export function splitLog(raw, steps) {
  const real = steps.filter((s) => s.startedAt && s.conclusion !== "skipped");
  const out = Object.fromEntries(steps.map((s) => [s.number, []]));
  const sec = (iso) => Math.floor(Date.parse(iso) / 1000);
  let i = 0;
  let opened = 0;
  for (const l of String(raw).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) ?(.*)$/s.exec(l);
    const line = m ? m[2] : l;
    if (m && real.length) {
      const at = sec(m[1]);
      const opens = /^##\[group\]Run |^Post job cleanup\.|^Cleaning up orphan processes/.test(line);
      while (i + 1 < real.length && real[i].completedAt && at > sec(real[i].completedAt) && at >= sec(real[i + 1].startedAt)) {
        i++;
        opened = 0;
      }
      if (opens && i + 1 < real.length && at >= sec(real[i + 1].startedAt) && (opened || real[i].number === 1 || !/^##\[group\]Run /.test(line))) {
        i++;
        opened = 0;
      }
      if (opens) opened++;
    }
    if (!m && !line) continue;
    (out[real[i]?.number ?? steps[0]?.number ?? 0] ??= []).push(line);
  }
  return out;
}
const LOG_MAX = 400_000;
async function jobLog(slug, id) {
  const job = await rest(`repos/${slug}/actions/jobs/${id}`);
  if (job.status !== "completed") return { ready: false, steps: {} };
  const raw = await gh(["api", `repos/${slug}/actions/jobs/${id}/logs`], { timeout: 120_000 }).catch((e) => {
    if (/404|410/.test(e.message)) return null;
    throw e;
  });
  if (raw === null) return { ready: true, gone: true, steps: {} };
  const steps = splitLog(
    raw,
    (job.steps ?? []).map((s) => ({ number: s.number, startedAt: s.started_at, completedAt: s.completed_at, conclusion: s.conclusion })),
  );
  // The end of a long step is where the answer is.
  return { ready: true, steps: Object.fromEntries(Object.entries(steps).map(([n, l]) => [n, l.join("\n").slice(-LOG_MAX)])) };
}

/* ── Pull requests and issues ── */

const who = (a) => a?.login ?? null;
async function pull(slug, n) {
  const p = await json([
    "pr", "view", n, "-R", slug, "--json",
    "number,title,body,state,isDraft,author,headRefName,baseRefName,url,createdAt,updatedAt,mergeable,mergeStateStatus,additions,deletions,files,comments,reviews,statusCheckRollup,commits,labels",
  ]);
  return {
    number: p.number,
    title: p.title,
    body: p.body,
    state: p.state,
    draft: p.isDraft,
    author: who(p.author),
    head: p.headRefName,
    base: p.baseRefName,
    url: p.url,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    mergeable: p.mergeable,
    mergeState: p.mergeStateStatus,
    additions: p.additions,
    deletions: p.deletions,
    commits: p.commits.length,
    labels: p.labels.map((l) => l.name),
    files: p.files.slice(0, 300).map((f) => ({ path: f.path, added: f.additions, deleted: f.deletions })),
    checks: p.statusCheckRollup.map((c) => ({
      name: c.name ?? c.context,
      status: c.status ? c.status.toLowerCase() : c.state === "PENDING" || c.state === "EXPECTED" ? "in_progress" : "completed",
      conclusion: (c.conclusion ?? c.state ?? "").toLowerCase() || null,
      url: c.detailsUrl ?? c.targetUrl ?? null,
    })),
    comments: [
      ...p.comments.map((c) => ({ author: who(c.author), at: c.createdAt, body: c.body, review: null })),
      ...p.reviews.filter((r) => r.body || r.state !== "COMMENTED").map((r) => ({ author: who(r.author), at: r.submittedAt, body: r.body, review: r.state })),
    ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
  };
}
async function issue(slug, n) {
  const p = await json(["issue", "view", n, "-R", slug, "--json", "number,title,body,state,author,url,createdAt,updatedAt,comments,labels"]);
  return {
    number: p.number,
    title: p.title,
    body: p.body,
    state: p.state,
    author: who(p.author),
    url: p.url,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    labels: p.labels.map((l) => l.name),
    comments: p.comments.map((c) => ({ author: who(c.author), at: c.createdAt, body: c.body, review: null })),
  };
}

async function releases(slug, n) {
  const r = await rest(`repos/${slug}/releases?per_page=${Math.min(50, Number(n) || 20)}`);
  return r.map((x) => ({
    id: x.id,
    tag: x.tag_name,
    name: x.name || x.tag_name,
    body: text(x.body, 20_000),
    draft: x.draft,
    prerelease: x.prerelease,
    at: x.published_at ?? x.created_at,
    url: x.html_url,
    assets: x.assets.map((a) => ({ name: a.name, size: a.size, downloads: a.download_count, url: a.browser_download_url })),
  }));
}
async function refs(slug) {
  const [repo, branches] = await Promise.all([rest(`repos/${slug}`), rest(`repos/${slug}/branches?per_page=100`)]);
  return { main: repo.default_branch, branches: branches.map((b) => b.name), canPush: Boolean(repo.permissions?.push), private: repo.private };
}

/* ── Actions ── */

async function act(b) {
  const { slug } = b;
  if (!okSlug(slug)) throw bad("Dépôt refusé.");
  const R = ["-R", slug];
  const id = () => {
    if (!okId(b.id)) throw bad("Numéro refusé.");
    return String(b.id);
  };
  const ref = (v) => {
    if (!okName(v)) throw bad("Nom refusé.");
    return v;
  };
  const title = () => {
    if (!text(b.title, 250).trim()) throw bad("Il manque un titre.");
    return `--title=${text(b.title, 250).trim()}`;
  };
  const post = (path, method = "POST") => gh(["api", "-X", method, path]);
  switch (b.action) {
    case "dispatch": {
      const args = ["workflow", "run", id(), ...R, "--ref", ref(b.ref)];
      for (const [k, v] of Object.entries(b.inputs ?? {})) {
        if (!/^[\w-]{1,100}$/.test(k)) throw bad("Champ refusé.");
        args.push("-f", `${k}=${text(v, 5000)}`);
      }
      await gh(args);
      return { done: true };
    }
    case "workflow-enable":
    case "workflow-disable":
      await gh(["workflow", b.action.slice(9), id(), ...R]);
      return { done: true };
    case "rerun":
    case "rerun-failed":
      await gh(["run", "rerun", id(), ...R, ...(b.action === "rerun-failed" ? ["--failed"] : []), ...(b.debug ? ["--debug"] : [])]);
      return { done: true };
    case "rerun-job":
      await post(`repos/${slug}/actions/jobs/${id()}/rerun`);
      return { done: true };
    case "cancel":
      await post(`repos/${slug}/actions/runs/${id()}/cancel`);
      return { done: true };
    case "run-delete":
      await post(`repos/${slug}/actions/runs/${id()}`, "DELETE");
      return { done: true };
    case "pr-create": {
      const url = await gh(["pr", "create", ...R, "--head", ref(b.head), "--base", ref(b.base), title(), `--body=${text(b.body, 20_000)}`, ...(b.draft ? ["--draft"] : [])]);
      return { done: true, url: url.trim().split("\n").at(-1) };
    }
    case "pr-merge":
      if (!["merge", "squash", "rebase"].includes(b.how)) throw bad("Façon de fusionner inconnue.");
      await gh(["pr", "merge", id(), ...R, `--${b.how}`, ...(b.auto ? ["--auto"] : [])]);
      if (b.deleteBranch && !b.auto) {
        const p = await json(["pr", "view", id(), ...R, "--json", "headRefName,isCrossRepository"]);
        // Someone else's fork is not ours to clean.
        if (!p.isCrossRepository) await post(`repos/${slug}/git/refs/heads/${ref(p.headRefName).split("/").map(encodeURIComponent).join("/")}`, "DELETE").catch(() => undefined);
      }
      return { done: true };
    case "pr-ready":
      await gh(["pr", "ready", id(), ...R]);
      return { done: true };
    case "pr-review":
      if (!["approve", "request-changes", "comment"].includes(b.how)) throw bad("Avis inconnu.");
      await gh(["pr", "review", id(), ...R, `--${b.how}`, `--body=${text(b.body, 20_000)}`]);
      return { done: true };
    case "pr-close":
    case "pr-reopen":
    case "issue-close":
    case "issue-reopen": {
      const [kind, verb] = b.action.split("-");
      await gh([kind, verb, id(), ...R]);
      return { done: true };
    }
    case "pr-comment":
    case "issue-comment":
      if (!text(b.body, 20_000).trim()) throw bad("Le commentaire est vide.");
      await gh([b.action.split("-")[0], "comment", id(), ...R, `--body=${text(b.body, 20_000)}`]);
      return { done: true };
    case "issue-create": {
      const url = await gh(["issue", "create", ...R, title(), `--body=${text(b.body, 20_000)}`]);
      return { done: true, url: url.trim().split("\n").at(-1) };
    }
    case "release-create": {
      const args = ["release", "create", ref(b.tag), ...R, "--target", ref(b.ref), `--title=${text(b.title, 250).trim() || b.tag}`, `--notes=${text(b.body, 50_000)}`];
      if (b.generate) args.push("--generate-notes");
      if (b.draft) args.push("--draft");
      if (b.prerelease) args.push("--prerelease");
      const url = await gh(args);
      return { done: true, url: url.trim().split("\n").at(-1) };
    }
    case "release-publish":
      await gh(["api", "-X", "PATCH", `repos/${slug}/releases/${id()}`, "-F", "draft=false"]);
      return { done: true };
    case "release-delete":
      // The tag stays: it belongs to the history.
      await post(`repos/${slug}/releases/${id()}`, "DELETE");
      return { done: true };
    default:
      throw bad("Action inconnue.");
  }
}

/* ── Routes ── */

export async function handle(method, p, q, readBody) {
  if (!p.startsWith("gh-") && p !== "gh") return undefined;
  if (method === "POST" && p === "gh") return act(await readBody());
  if (method !== "GET") return undefined;
  if (!okSlug(q.slug)) throw bad("Dépôt refusé.");
  if (p === "gh-workflows") return workflows(q.slug);
  if (p === "gh-runs") return runs(q.slug, q);
  if (p === "gh-refs") return refs(q.slug);
  if (p === "gh-releases") return releases(q.slug, q.n);
  if (!okId(q.id)) throw bad("Numéro refusé.");
  if (p === "gh-workflow") return workflow(q.slug, q.id, q.ref && okName(q.ref) ? q.ref : null);
  if (p === "gh-run") return oneRun(q.slug, q.id);
  if (p === "gh-log") return jobLog(q.slug, q.id);
  if (p === "gh-pull") return pull(q.slug, q.id);
  if (p === "gh-pull-diff") return { text: (await gh(["pr", "diff", q.id, "-R", q.slug])).slice(0, 1_000_000) };
  if (p === "gh-issue") return issue(q.slug, q.id);
  return undefined;
}
