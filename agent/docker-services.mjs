// Services described in Git, written from the app: create, edit, check, history, delete. Every
// change is checked by Compose first, then committed to the stacks repository. The values of .env
// are never committed, never logged, and sent only when asked for.
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let ctx;
export function init(c) {
  ctx = c;
}
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
const HASH = /^[0-9a-f]{7,40}$/;
const FILES = ["compose.yaml", "nocturne.json"];
const dirOf = (name) => join(ctx.STACKS, name);
const read = (p) => (existsSync(p) && lstatSync(p).isFile() ? readFileSync(p, "utf8") : "");
const stamp = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const mine = (name) => {
  if (!ctx.okStack(name)) throw new ctx.Bad("unknown service", 404);
  return dirOf(name);
};
const git = async (args, o) => ctx.run("git", ["-C", ctx.STACKS, "-c", "core.quotepath=off", "-c", "color.ui=never", ...args], o);
const mustGit = async (args) => {
  const r = await git(args);
  if (!r.ok) throw new ctx.Bad((r.stderr || r.stdout).trim().slice(0, 800) || "git failed", 502);
  return r.stdout;
};
/** Commits these paths only, whatever else is being changed in the repository. */
async function commit(message, paths) {
  const who = (await git(["config", "user.email"])).stdout.trim() ? [] : ["-c", "user.name=Nocturne", "-c", "user.email=nocturne@localhost"];
  await mustGit(["add", "-A", "--", ...paths]);
  if ((await git(["diff", "--cached", "--quiet", "--", ...paths])).ok) return null;
  await mustGit([...who, "commit", "-m", message, "--", ...paths]);
  return (await mustGit(["rev-parse", "--short", "HEAD"])).trim();
}
/** Data next to the files: kept out of Git on this machine only. */
function ignore(line) {
  const info = join(ctx.STACKS, ".git", "info");
  if (!existsSync(info)) return;
  const f = join(info, "exclude");
  if (!read(f).split("\n").includes(line)) appendFileSync(f, `\n${line}\n`);
}
/** First service on a new machine: the folder and its repository are made here. */
async function ensureRepo() {
  mkdirSync(ctx.STACKS, { recursive: true });
  if (existsSync(join(ctx.STACKS, ".git"))) return;
  await mustGit(["init", "-b", "main"]);
  if (!existsSync(join(ctx.STACKS, ".gitignore"))) writeFileSync(join(ctx.STACKS, ".gitignore"), ".env\n");
  await commit("Dépôt des services", [".gitignore"]);
}

/* ── .env ── */

const ENV_LINE = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=(.*)$/;
/** Name and value of each line, in order; comments are skipped. */
export function parseEnv(text) {
  return text
    .split("\n")
    .map((l) => ENV_LINE.exec(l))
    .filter(Boolean)
    .map((m) => ({ key: m[1], value: m[2].trim() }));
}
/** "generate:32" becomes a random secret of 32 characters. */
export const fillSecrets = (text) => text.replace(/^(\s*[A-Za-z_]\w*\s*=\s*)generate:(\d{1,3})\s*$/gm, (_, k, n) => k + randomBytes(+n).toString("hex").slice(0, +n));
/** What .env.example keeps: the names, and which ones are random. No value is ever committed. */
export const exampleOf = (text) =>
  parseEnv(text)
    .map(({ key, value }) => `${key}=${/^generate:\d{1,3}$/.test(value) ? value : ""}\n`)
    .join("");
/** Names added, changed and removed between two .env files: names only. */
export function envChanges(before, after) {
  const a = new Map(parseEnv(before).map((x) => [x.key, x.value]));
  const b = new Map(parseEnv(after).map((x) => [x.key, x.value]));
  return {
    added: [...b.keys()].filter((k) => !a.has(k)),
    changed: [...b.keys()].filter((k) => a.has(k) && a.get(k) !== b.get(k)),
    removed: [...a.keys()].filter((k) => !b.has(k)),
  };
}
function envState(dir) {
  const have = parseEnv(read(join(dir, ".env")));
  const want = parseEnv(read(join(dir, ".env.example")));
  const keys = new Map(have.map((x) => [x.key, { key: x.key, set: x.value !== "" }]));
  for (const x of want) if (!keys.has(x.key)) keys.set(x.key, { key: x.key, set: x.value !== "" });
  return [...keys.values()];
}

/* ── Ports ── */

const wild = (a) => !a || a === "0.0.0.0" || a === "::" || a === "*";
/** Ports in use: what listens on the machine, and what a stopped container would take back. */
async function takenPorts(name) {
  const [ss, all] = await Promise.all([ctx.run("ss", ["-H", "-tuln"], { timeout: 5000 }), ctx.inspectAll()]);
  const own = new Set();
  const out = [];
  for (const c of all) {
    const l = c.Config.Labels ?? {};
    const ours = name && l["com.docker.compose.project.working_dir"] === dirOf(name);
    for (const [p, binds] of Object.entries(c.HostConfig?.PortBindings ?? {}))
      for (const b of binds ?? []) {
        const port = +b.HostPort;
        const proto = p.split("/")[1];
        if (!port) continue;
        if (ours) own.add(`${proto}:${port}`);
        else out.push({ port, proto, address: b.HostIp, who: c.Name.slice(1) });
      }
  }
  for (const l of ss.stdout.split("\n")) {
    const f = l.trim().split(/\s+/);
    if (f.length < 5) continue;
    const i = f[4].lastIndexOf(":");
    const port = +f[4].slice(i + 1);
    const address = f[4].slice(0, i).replace(/^\[|\]$/g, "").replace(/%.*/, "");
    if (!own.has(`${f[0]}:${port}`) && !out.some((x) => x.port === port && x.proto === f[0] && (wild(x.address) || x.address === address))) out.push({ port, proto: f[0], address, who: null });
  }
  return out;
}
/** Ports written in the other services, even those that are off. */
function promisedPorts() {
  const out = new Set();
  if (!existsSync(ctx.STACKS)) return out;
  for (const n of readdirSync(ctx.STACKS)) {
    if (!ctx.okStack(n)) continue;
    for (const m of read(join(dirOf(n), "compose.yaml")).matchAll(/[:"'\s-](\d{2,5}):\d{2,5}\b/g)) out.add(+m[1]);
    for (const { key, value } of parseEnv(read(join(dirOf(n), ".env")))) if (/PORT/.test(key) && /^\d{2,5}$/.test(value)) out.add(+value);
  }
  return out;
}
async function freePort(near) {
  const from = Math.min(60_000, Math.max(1024, Number(near) || 4410));
  const used = new Set([...(await takenPorts(null)).map((x) => x.port), ...promisedPorts()]);
  for (let p = from; p < from + 5000; p++) if (!used.has(p)) return { port: p };
  throw new ctx.Bad("no free port", 409);
}
/** "a.b.c.d/n" as its first and last address. */
export function range(cidr) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)(?:\/(\d+))?$/.exec(cidr);
  if (!m) return null;
  const size = 2 ** (32 - Number(m[5] ?? 32));
  const from = Math.floor((((+m[1] * 256 + +m[2]) * 256 + +m[3]) * 256 + +m[4]) / size) * size;
  return [from, from + size - 1];
}
/** Sixteen addresses nobody uses. Docker only has about thirty networks to give: a service with its own does not take one. */
export function freeSubnet(used) {
  const taken = used.map(range).filter(Boolean);
  for (let i = 0; i < 4096; i++) {
    const cidr = `${[10, 213, i >> 4, (i & 15) * 16].join(".")}/28`;
    const [a, b] = range(cidr);
    if (!taken.some(([x, y]) => a <= y && x <= b)) return cidr;
  }
  return null;
}
async function usedSubnets() {
  const ids = (await ctx.must(["network", "ls", "-q"])).trim().split("\n").filter(Boolean);
  const [nets, routes] = await Promise.all([ctx.docker(["network", "inspect", ...ids]), ctx.run("ip", ["-4", "route", "show", "table", "all"], { timeout: 5000 })]);
  const out = [...routes.stdout.matchAll(/^(?:\w+ )?(\d+\.\d+\.\d+\.\d+(?:\/\d+)?)/gm)].map((m) => m[1]);
  try {
    for (const n of JSON.parse(nets.stdout)) for (const c of n.IPAM?.Config ?? []) out.push(c.Subnet);
  } catch {}
  if (existsSync(ctx.STACKS)) for (const n of readdirSync(ctx.STACKS)) if (ctx.okStack(n)) for (const x of parseEnv(read(join(dirOf(n), ".env")))) if (x.key === "SUBNET") out.push(x.value);
  return out;
}
/** The address the other services listen on, so that a new one is reachable the same way. */
function bindDefault() {
  if (!existsSync(ctx.STACKS)) return "127.0.0.1";
  for (const n of readdirSync(ctx.STACKS)) {
    const v = ctx.okStack(n) && parseEnv(read(join(dirOf(n), ".env"))).find((x) => x.key === "BIND")?.value;
    if (v) return v;
  }
  return "127.0.0.1";
}

/* ── Checking ── */

/** What a resolved Compose file would do that deserves a word. `problems` block the save. */
export function review(cfg, { name, all, dir, taken, create }) {
  const problems = [];
  const warnings = [];
  const label = (c, k) => c.Config.Labels?.[`com.docker.compose.${k}`];
  if (cfg.name !== name) problems.push({ code: "project", vars: { name } });
  const clash = all.find((c) => label(c, "project") === cfg.name && label(c, "project.working_dir") !== dir);
  if (clash) problems.push({ code: "clash", vars: { name: clash.Name.slice(1) } });
  const services = Object.entries(cfg.services ?? {});
  if (!services.length) problems.push({ code: "empty", vars: {} });
  for (const [s, x] of services) {
    const same = x.container_name && all.find((c) => c.Name === `/${x.container_name}` && label(c, "project.working_dir") !== dir);
    if (same) problems.push({ code: "container", vars: { name: x.container_name } });
    for (const p of x.ports ?? []) {
      if (!p.published) continue;
      const [a, b] = String(p.published).split("-").map(Number);
      for (let port = a; port <= (b || a) && port < a + 200; port++) {
        const hit = taken.find((t) => t.port === port && t.proto === (p.protocol ?? "tcp") && (wild(t.address) || wild(p.host_ip) || t.address === p.host_ip));
        if (hit) (create ? problems : warnings).push({ code: hit.who ? "port" : "portHost", vars: { port, name: hit.who ?? "" } });
      }
      if (wild(p.host_ip)) warnings.push({ code: "open", vars: { service: s, port: String(p.published) } });
    }
    if (x.image && !x.image.includes("@") && (/:latest$/.test(x.image) || !/:[^/]+$/.test(x.image))) warnings.push({ code: "latest", vars: { service: s } });
    if (x.privileged) warnings.push({ code: "privileged", vars: { service: s } });
    if (x.network_mode === "host") warnings.push({ code: "hostnet", vars: { service: s } });
    for (const v of x.volumes ?? []) {
      if (v.type !== "bind") continue;
      if (/docker\.sock$/.test(v.source)) warnings.push({ code: "socket", vars: { service: s } });
      else if (/^\/(etc|root|home|boot|usr|var|dev|proc|sys)?\/?$/.test(v.source)) warnings.push({ code: "bigmount", vars: { service: s, path: v.source || "/" } });
    }
    if (!x.restart || x.restart === "no") warnings.push({ code: "norestart", vars: { service: s } });
  }
  return { problems, warnings };
}
async function diff(tmp, before, after) {
  if (before === after) return "";
  writeFileSync(join(tmp, "a"), before);
  writeFileSync(join(tmp, "b"), after);
  const r = await ctx.run("git", ["diff", "--no-index", "--no-color", "--no-ext-diff", "-U3", join(tmp, "a"), join(tmp, "b")]);
  const i = r.stdout.indexOf("\n@@");
  return i < 0 ? "" : r.stdout.slice(i + 1).slice(0, 400_000);
}
const text = (v, what, max) => {
  if (typeof v !== "string" || v.length > max || v.includes("\0")) throw new ctx.Bad(`bad ${what}`);
  return v.replace(/\r\n/g, "\n").replace(/\n*$/, "\n");
};
/** Runs Compose on the proposed files, in a private temporary folder. Nothing is written in the repository. */
async function check(b, create) {
  if (typeof b.name !== "string" || !NAME.test(b.name)) throw new ctx.Bad("bad name");
  const dir = dirOf(b.name);
  if (create ? existsSync(dir) : !ctx.okStack(b.name)) throw new ctx.Bad(create ? "Un service porte déjà ce nom." : "unknown service", create ? 409 : 404);
  const yaml = text(b.compose, "compose", 200_000);
  const oldEnv = create ? "" : read(join(dir, ".env"));
  const env = b.env === undefined || b.env === null ? oldEnv : fillSecrets(text(b.env, "env", 100_000));
  const tmp = mkdtempSync(join(tmpdir(), "nct-svc-")); // 0700
  try {
    const stage = join(tmp, b.name);
    mkdirSync(stage);
    writeFileSync(join(stage, "compose.yaml"), yaml);
    writeFileSync(join(stage, ".env"), env, { mode: 0o600 });
    const args = ["compose", "--project-directory", create ? stage : dir, "--env-file", join(stage, ".env"), "-f", join(stage, "compose.yaml"), "config", "--format", "json"];
    const r = await ctx.docker(args, { env: ctx.composeEnv() });
    const clean = (s) => s.replaceAll(stage + "/", "").replaceAll(tmp, "").trim();
    const unset = [...new Set([...r.stderr.matchAll(/The \\?"(\w+)\\?" variable is not set/g)].map((m) => m[1]))];
    const old = create ? "" : read(join(dir, "compose.yaml"));
    const out = { ok: false, error: null, problems: [], warnings: [], diff: await diff(tmp, old, yaml), env: envChanges(oldEnv, env) };
    if (!r.ok) return { ...out, error: clean(r.stderr).split("\n").filter((l) => !/level=warning/.test(l)).join("\n").slice(0, 1500) || "compose.yaml invalide", yaml, envText: env };
    const cfg = JSON.parse(r.stdout);
    const [all, taken] = await Promise.all([ctx.inspectAll(), takenPorts(create ? null : b.name)]);
    const v = review(cfg, { name: b.name, all, dir, taken, create });
    for (const key of unset) v.warnings.push({ code: "unset", vars: { key } });
    // Folders of its own that the files ask for: made before Docker makes them as root.
    const inside = Object.values(cfg.services ?? {})
      .flatMap((s) => s.volumes ?? [])
      .filter((v) => v.type === "bind" && v.source.startsWith((create ? stage : dir) + "/"))
      .map((v) => v.source.slice((create ? stage : dir).length + 1))
      .filter((p) => !/\.\w{1,8}$/.test(p));
    return { ...out, ...v, ok: !v.problems.length, yaml, envText: env, inside };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
/** The answer of a check never carries the values of .env back. */
const said = ({ yaml: _y, envText: _e, inside: _i, ...r }) => r;

/* ── Saving ── */

const LINE = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export function describe(old, m) {
  const url = LINE(m?.url, 300);
  if (url && !/^https?:\/\/\S+$/.test(url)) return null;
  return {
    ...old,
    title: LINE(m?.title, 80) || old.title,
    category: LINE(m?.category, 40) || old.category || "Autres",
    about: LINE(m?.about, 500),
    url: url || null,
    note: LINE(m?.note, 500) || undefined,
  };
}
const put = (file, content, mode) => {
  const tmp = `${file}.nocturne-tmp`;
  writeFileSync(tmp, content, { mode });
  renameSync(tmp, file);
};
async function save(b, create) {
  if (create) await ensureRepo();
  const c = await check(b, create);
  if (!c.ok) throw new ctx.Bad(c.error ?? `Refusé : ${c.problems.map((p) => p.code).join(", ")}`, 409);
  const dir = dirOf(b.name);
  const before = create ? null : Object.fromEntries(FILES.map((f) => [f, read(join(dir, f))]));
  if (!create && b.base && b.base !== stamp(before["compose.yaml"])) throw new ctx.Bad("Le fichier a changé entre-temps. Rouvre le service pour repartir de la bonne version.", 409);
  const old = create ? { title: b.name, enabled: false } : ctx.readJson(join(dir, "nocturne.json"), {});
  const meta = b.meta ? describe(old, b.meta) : old;
  if (!meta) throw new ctx.Bad("L'adresse doit commencer par http.");
  const envBefore = read(join(dir, ".env"));
  if (create) mkdirSync(dir);
  const paths = FILES.map((f) => `${b.name}/${f}`);
  try {
    put(join(dir, "compose.yaml"), c.yaml, 0o644);
    put(join(dir, "nocturne.json"), JSON.stringify(meta, null, 2) + "\n", 0o644);
    if (create) {
      writeFileSync(join(dir, ".env.example"), exampleOf(text(b.env ?? "", "env", 100_000)));
      paths.push(`${b.name}/.env.example`);
    }
    if (b.env !== undefined && b.env !== null) put(join(dir, ".env"), c.envText, 0o600);
    for (const p of c.inside) {
      if (existsSync(join(dir, p))) continue;
      mkdirSync(join(dir, p), { recursive: true });
      ignore(`/${b.name}/${p}/`);
    }
    const title = meta.title ?? b.name;
    const hash = await commit(LINE(b.message, 200) || `${create ? "Ajouter" : "Modifier"} ${title}`, paths);
    const running = !create && meta.enabled === true && b.apply === true;
    const job = running ? ctx.pub(ctx.job(`Appliquer ${title}`, [{ cmd: "docker", args: ctx.compose(b.name, ["up", "-d", "--remove-orphans"]), cwd: dir }])) : null;
    return { name: b.name, commit: hash, job };
  } catch (e) {
    // What could not be committed is put back as it was.
    if (create) rmSync(dir, { recursive: true, force: true });
    else {
      for (const f of FILES) if (before[f]) put(join(dir, f), before[f], 0o644);
      if (b.env !== undefined && b.env !== null && envBefore) put(join(dir, ".env"), envBefore, 0o600);
    }
    await git(["reset", "-q", "--", ...paths]);
    throw e;
  }
}

/* ── Reading ── */

async function volumesOf(name) {
  const r = await ctx.docker(["volume", "ls", "--filter", `label=com.docker.compose.project=${name}`, "--format", "{{.Name}}"]);
  return r.stdout.trim().split("\n").filter(Boolean);
}
async function files(name) {
  const dir = mine(name);
  const compose = read(join(dir, "compose.yaml"));
  const meta = ctx.readJson(join(dir, "nocturne.json"), {});
  return {
    name,
    compose,
    base: stamp(compose),
    env: envState(dir),
    meta: { title: meta.title ?? name, category: meta.category ?? "", about: meta.about ?? "", url: meta.url ?? "", note: meta.note ?? "" },
    enabled: meta.enabled === true,
    others: readdirSync(dir).filter((f) => ![...FILES, ".env", ".env.example"].includes(f)),
    volumes: await volumesOf(name),
  };
}
/** The .env as it is, with the names still to fill in at the end. */
function envText(name) {
  const dir = mine(name);
  const now = read(join(dir, ".env"));
  const have = new Set(parseEnv(now).map((x) => x.key));
  const missing = parseEnv(read(join(dir, ".env.example"))).filter((x) => !have.has(x.key));
  return { text: (now ? now.replace(/\n*$/, "\n") : "") + missing.map((x) => `${x.key}=${x.value}\n`).join("") };
}
async function history(name) {
  mine(name);
  const r = await git(["log", "-n60", "--format=%H%x1f%s%x1f%aI%x1f%an", "--", name]);
  return r.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\x1f"))
    .map(([hash, subject, date, author]) => ({ hash, subject, date, author }));
}
async function versionAt(name, hash) {
  mine(name);
  if (typeof hash !== "string" || !HASH.test(hash)) throw new ctx.Bad("bad version");
  if (!(await history(name)).some((h) => h.hash.startsWith(hash))) throw new ctx.Bad("unknown version", 404);
  const at = async (f) => {
    const r = await git(["show", `${hash}:${name}/${f}`]);
    return r.ok ? r.stdout : null;
  };
  const [compose, json, d] = await Promise.all([at("compose.yaml"), at("nocturne.json"), git(["show", "--format=", "--no-ext-diff", hash, "--", ...FILES.map((f) => `${name}/${f}`)])]);
  let meta = null;
  try {
    meta = JSON.parse(json);
  } catch {}
  return { hash, compose, meta, diff: d.stdout.slice(0, 400_000) };
}

/* ── Deleting: containers go, the folder goes to a trash, the volumes stay unless asked twice ── */

async function remove(b) {
  const dir = mine(b.name);
  if (b.confirm !== b.name) throw new ctx.Bad("Écris le nom du service pour confirmer.", 409);
  const meta = ctx.readJson(join(dir, "nocturne.json"), {});
  const running = (await ctx.inspectAll()).some((c) => c.Config.Labels?.["com.docker.compose.project.working_dir"] === dir);
  const steps = [];
  if (running || b.volumes === true) {
    await ctx.assertProject(b.name);
    steps.push({ cmd: "docker", args: ctx.compose(b.name, ["down", ...(b.volumes === true ? ["--volumes"] : [])]), cwd: dir });
  }
  steps.push(async (_step, log) => {
    const trash = join(ctx.STACKS, ".nocturne-trash");
    mkdirSync(trash, { recursive: true });
    ignore("/.nocturne-trash/");
    const to = `${new Date().toISOString().replace(/[:.]/g, "-")}-${b.name}`;
    renameSync(dir, join(trash, to));
    log(`${b.name} → .nocturne-trash/${to}\n`);
    await commit(`Supprimer ${meta.title ?? b.name}`, [b.name]).catch((e) => log(`${e.message}\n`));
  });
  return ctx.pub(ctx.job(`Supprimer ${meta.title ?? b.name}`, steps));
}

export async function handle(method, p, query, readBody) {
  if (method === "GET") {
    if (p === "service") return files(query.name);
    if (p === "service-env") return envText(query.name);
    if (p === "service-history") return history(query.name);
    if (p === "service-version") return versionAt(query.name, query.hash);
    if (p === "free-port") return { ...(await freePort(query.near)), bind: bindDefault(), subnet: freeSubnet(await usedSubnets()) };
  }
  if (method === "POST") {
    if (p === "service-check") {
      const b = await readBody();
      return said(await check(b, b.create === true));
    }
    if (p === "service-save") {
      const b = await readBody();
      return save(b, b.create === true);
    }
    if (p === "service-delete") return remove(await readBody());
  }
  return undefined;
}
