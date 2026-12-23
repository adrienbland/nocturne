// Containers, services described in Git, and the Docker disk. Fixed programs, names checked
// against what Docker itself lists, long work done as jobs whose log can be followed.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

let ctx;
let STACKS;
/** Containers Nocturne itself needs: restarted if asked, never stopped from here. */
let SELF;
export function init(c) {
  ctx = c;
  STACKS = resolve(ctx.env.AGENT_STACKS_ROOT ?? join(homedir(), "dev", "homelab-stacks"));
  SELF = (ctx.env.AGENT_SELF_CONTAINERS ?? "nocturne_server").split(",").map((x) => x.trim());
}
export const stacksRoot = () => STACKS;

const docker = (args, o) => ctx.run("docker", args, { timeout: 30_000, ...o });
const must = async (args, o) => {
  const r = await docker(args, o);
  if (!r.ok) throw new ctx.Bad((r.stderr || r.stdout).trim().slice(0, 1500) || "docker failed", 502);
  return r.stdout;
};

/* ── Jobs ── */

const jobs = new Map();
let chain = Promise.resolve();
/** Steps are programs, or functions given `step` to run some and `add` to write in the log. */
export function job(title, steps) {
  const j = { id: randomUUID(), title, state: "waiting", log: "", startedAt: new Date().toISOString(), endedAt: null };
  jobs.set(j.id, j);
  for (const old of [...jobs.keys()].slice(0, -30)) jobs.delete(old);
  const add = (s) => (j.log = (j.log + s).slice(-60_000));
  const step = ({ cmd, args, cwd }) =>
    new Promise((res, rej) => {
      add(`$ ${cmd} ${args.join(" ")}\n`);
      const p = spawn(cmd, args, { cwd, env: { ...ctx.env, COMPOSE_PROGRESS: "plain", COMPOSE_ANSI: "never" } });
      const t = setTimeout(() => p.kill(), 30 * 60_000);
      p.stdout.on("data", (d) => add(String(d)));
      p.stderr.on("data", (d) => add(String(d)));
      p.on("error", rej);
      p.on("close", (code) => (clearTimeout(t), code === 0 ? res() : rej(new Error(`${cmd} ended with ${code}`))));
    });
  const p = chain.then(async () => {
    j.state = "running";
    try {
      for (const s of steps) await (typeof s === "function" ? s(step, add) : step(s));
      j.state = "done";
    } catch (e) {
      add(`\n${e.message}\n`);
      j.state = "failed";
    }
    j.endedAt = new Date().toISOString();
  });
  chain = p;
  return j;
}
export const pub = (j, full) => ({ ...j, log: full ? j.log : j.log.trim().split("\n").at(-1)?.slice(0, 300) ?? "" });

/* ── Containers ── */

const GAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function inspectAll() {
  const ids = (await must(["ps", "-aq", "--no-trunc"])).trim().split("\n").filter(Boolean);
  if (!ids.length) return [];
  const r = await docker(["inspect", ...ids]);
  // A container removed between the two calls makes inspect fail but still print the others.
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new ctx.Bad("docker inspect failed", 502);
  }
}
function shape(c) {
  const l = c.Config.Labels ?? {};
  const name = c.Name.replace(/^\//, "");
  const dir = l["com.docker.compose.project.working_dir"] ?? "";
  const ports = [];
  for (const [p, binds] of Object.entries(c.NetworkSettings?.Ports ?? {}))
    for (const b of binds ?? [])
      if (!ports.some((x) => x.host === +b.HostPort && x.container === p)) ports.push({ host: +b.HostPort, container: p, address: b.HostIp });
  return {
    name,
    image: c.Config.Image,
    state: c.State.Status,
    health: c.State.Health?.Status ?? null,
    exitCode: c.State.Running ? null : c.State.ExitCode,
    startedAt: c.State.Running ? c.State.StartedAt : null,
    finishedAt: c.State.Running ? null : c.State.FinishedAt,
    restarts: c.RestartCount,
    policy: c.HostConfig?.RestartPolicy?.Name || "no",
    memLimit: c.HostConfig?.Memory || null,
    ports,
    project: l["com.docker.compose.project"] ?? null,
    service: l["com.docker.compose.service"] ?? null,
    owner: GAME.test(name)
      ? "game"
      : l["nocturne.preview"] || l["nocturne.workspace"]
        ? "nocturne"
        : dir.startsWith(STACKS)
          ? "git"
          : dir.startsWith("/data/compose/") || name === "portainer"
            ? "portainer"
            : dir
              ? "compose"
              : "manual",
    self: SELF.includes(name),
    chaos: l["nocturne.chaos"] === "1" || l["nocturne.preview"] === "1",
  };
}
async function known(name) {
  if (typeof name !== "string" || !/^[\w.-]{1,128}$/.test(name)) throw new ctx.Bad("bad container");
  const r = await docker(["inspect", "--type", "container", name]);
  if (!r.ok) throw new ctx.Bad("no such container", 404);
  return shape(JSON.parse(r.stdout)[0]);
}

const size = (s) => {
  const m = /^([\d.]+)\s*([kKMGT]?i?)B$/.exec(s.trim());
  if (!m) return 0;
  const i = "kmgt".indexOf(m[2][0]?.toLowerCase() ?? "") + 1;
  return +m[1] * (m[2].endsWith("i") ? 1024 : 1000) ** i;
};
let statsAt = 0;
let statsCache = null;
/** CPU as a share of one core, memory in bytes; measured at most every 4 s whoever asks. */
async function stats() {
  if (!statsCache || Date.now() - statsAt > 4000) {
    statsAt = Date.now();
    statsCache = must(["stats", "--no-stream", "--format", "{{json .}}"]).then((out) =>
      Object.fromEntries(
        out
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const s = JSON.parse(l);
            const [rx, tx] = s.NetIO.split("/").map(size);
            return [s.Name, { cpu: parseFloat(s.CPUPerc) / 100, mem: size(s.MemUsage.split("/")[0]), rx, tx, pids: +s.PIDs }];
          }),
      ),
    );
    statsCache.catch(() => (statsCache = null));
  }
  return statsCache;
}

const ACTIONS = { start: [], stop: ["-t", "20"], restart: ["-t", "20"], pause: [], unpause: [] };
async function act(b) {
  if (!Object.hasOwn(ACTIONS, b.action)) throw new ctx.Bad("unknown action");
  const c = await known(b.name);
  if (c.self && b.action !== "restart") throw new ctx.Bad("Nocturne ne peut pas s'arrêter lui-même.", 409);
  await must([b.action, ...ACTIONS[b.action], c.name], { timeout: 90_000 });
  return known(c.name);
}

/** Kills the main process from the outside, so the restart policy answers as after a real crash. */
async function crash(b) {
  const c = await known(b.name);
  if (!c.chaos) throw new ctx.Bad("only containers labelled nocturne.chaos=1 can be crashed", 403);
  if (c.state !== "running") throw new ctx.Bad("not running", 409);
  const pid = Number((await must(["inspect", "-f", "{{.State.Pid}}", c.name])).trim());
  if (!(pid > 1)) throw new ctx.Bad("no process", 409);
  const at = Date.now();
  await must(["run", "--rm", "--pid=host", "--network=none", "--read-only", "--cap-drop=ALL", "--cap-add=KILL", "alpine:3", "kill", "-9", String(pid)], { timeout: 60_000 });
  const limit = at + 90_000;
  while (Date.now() < limit) {
    await new Promise((r) => setTimeout(r, 500));
    const n = await known(c.name).catch(() => null);
    if (n?.state === "running" && Date.parse(n.startedAt) > at && (n.health === null || n.health === "healthy"))
      return { recovered: true, ms: Date.now() - at, policy: c.policy };
  }
  return { recovered: false, ms: null, policy: c.policy };
}

async function logs(q) {
  const c = await known(q.name);
  const tail = Math.min(5000, Math.max(1, Number(q.tail) || 300));
  const r = await docker(["logs", "--tail", String(tail), "--timestamps", c.name]);
  // Docker keeps the two streams apart: put back in order by their timestamps.
  const lines = (r.stdout + r.stderr).split("\n").filter(Boolean).sort();
  return {
    // eslint-disable-next-line no-control-regex
    lines: lines.slice(-tail).map((l) => ({ at: l.slice(0, 30).trim(), text: l.slice(31).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").slice(0, 2000) })),
  };
}

/* ── Docker's disk ── */

async function disk() {
  const out = await must(["system", "df", "--format", "{{json .}}"], { timeout: 120_000 });
  return out
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .map((x) => ({ type: x.Type, count: +x.TotalCount, active: +x.Active, size: size(x.Size), reclaimable: size(String(x.Reclaimable).split(" ")[0]) }));
}

/* ── Services described in Git: one folder each with compose.yaml and nocturne.json ── */

const okStack = (s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(s) && existsSync(join(STACKS, s, "compose.yaml"));
const readJson = (p, d) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return d;
  }
};
const envKeys = (p) =>
  existsSync(p)
    ? readFileSync(p, "utf8")
        .split("\n")
        .map((l) => /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(l.trim()))
        .filter(Boolean)
        .map((m) => [m[1], m[2]])
    : [];
/** Writes .env from .env.example the first time: "generate:N" becomes a random secret. */
function prepareEnv(name) {
  const dir = join(STACKS, name);
  const have = new Map(envKeys(join(dir, ".env")));
  const want = envKeys(join(dir, ".env.example"));
  const missing = want.filter(([k]) => !have.has(k));
  if (!missing.length) return;
  const lines = missing.map(([k, v]) => {
    const g = /^generate:(\d{1,3})$/.exec(v);
    return `${k}=${g ? randomBytes(+g[1]).toString("hex").slice(0, +g[1]) : v}`;
  });
  const old = existsSync(join(dir, ".env")) ? readFileSync(join(dir, ".env"), "utf8").replace(/\n*$/, "\n") : "";
  writeFileSync(join(dir, ".env"), old + lines.join("\n") + "\n", { mode: 0o600 });
}
const compose = (name, args) => ["compose", "--project-directory", join(STACKS, name), "-f", join(STACKS, name, "compose.yaml"), ...args];

async function stack(name, all) {
  const dir = join(STACKS, name);
  const meta = readJson(join(dir, "nocturne.json"), {});
  const missing = envKeys(join(dir, ".env.example"))
    .filter(([k, v]) => !v.startsWith("generate:") && v === "" && !new Map(envKeys(join(dir, ".env"))).get(k))
    .map(([k]) => k);
  const h = await docker(compose(name, ["config", "--hash", "*"]));
  const want = new Map(
    h.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split(" ")),
  );
  const mine = all.filter((c) => c.Config.Labels?.["com.docker.compose.project.working_dir"] === dir);
  const services = [...new Set([...want.keys(), ...mine.map((c) => c.Config.Labels["com.docker.compose.service"])])].map((s) => {
    const c = mine.find((x) => x.Config.Labels["com.docker.compose.service"] === s);
    return {
      name: s,
      container: c ? c.Name.slice(1) : null,
      state: c ? c.State.Status : "absent",
      health: c?.State.Health?.Status ?? null,
      sync: !want.has(s) ? "removed" : !c ? "absent" : c.Config.Labels["com.docker.compose.config-hash"] === want.get(s) ? "ok" : "drift",
    };
  });
  // A service living in another's network or processes is hashed with that container's id: ask
  // Compose itself whether it would change it.
  const tied = services.filter((s) => s.sync === "drift" && /^container:/m.test(["PidMode", "NetworkMode", "IpcMode"].map((k) => mine.find((x) => x.Name.slice(1) === s.container)?.HostConfig?.[k] ?? "").join("\n")));
  if (tied.length) {
    const plan = await docker(compose(name, ["up", "-d", "--dry-run"]));
    if (plan.ok) for (const s of tied) if (!new RegExp(`\\b${s.container}\\s+(Recreate|Starting|Creat)`).test(plan.stdout + plan.stderr)) s.sync = "ok";
  }
  const enabled = meta.enabled === true;
  const up = services.filter((s) => s.state === "running").length;
  return {
    name,
    title: meta.title ?? name,
    about: meta.about ?? "",
    url: meta.url ?? null,
    note: meta.note ?? null,
    category: meta.category ?? "Autres",
    enabled,
    missing,
    error: h.ok ? null : h.stderr.trim().slice(0, 500),
    services,
    // What Git asks for, against what runs.
    state: !h.ok ? "error" : enabled ? (services.every((s) => s.sync === "ok" && s.state === "running") ? "synced" : "drift") : up ? "extra" : "off",
  };
}
async function stacks() {
  if (!existsSync(STACKS)) return { root: null, repo: null, stacks: [] };
  const all = await inspectAll();
  const names = readdirSync(STACKS).filter((n) => okStack(n) && statSync(join(STACKS, n)).isDirectory());
  const g = (args) => ctx.run("git", ["-C", STACKS, ...args]);
  const [head, st, remote] = await Promise.all([g(["log", "-8", "--format=%h%x1f%s%x1f%aI"]), g(["status", "--porcelain=v2", "--branch"]), g(["remote"])]);
  const ab = /# branch\.ab \+(\d+) -(\d+)/.exec(st.stdout);
  return {
    root: STACKS,
    repo: {
      commits: head.stdout
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => l.split("\x1f"))
        .map(([hash, subject, date]) => ({ hash, subject, date })),
      dirty: st.stdout.split("\n").filter((l) => /^[12u?] /.test(l)).length,
      remote: !!remote.stdout.trim(),
      ahead: ab ? +ab[1] : 0,
      behind: ab ? +ab[2] : 0,
    },
    stacks: await Promise.all(names.map((n) => stack(n, all))),
  };
}
async function commit(name, message) {
  const f = `${name}/nocturne.json`;
  const g = (args) => ctx.run("git", ["-C", STACKS, ...args]);
  await g(["add", "--", f]);
  await g(["commit", "-m", message, "--", f]);
}
async function stackAction(b) {
  if (b.action === "sync") {
    // Git is the truth: fetch what was pushed elsewhere, then make the machine match.
    if ((await ctx.run("git", ["-C", STACKS, "remote"])).stdout.trim()) {
      const r = await ctx.run("git", ["-C", STACKS, "pull", "--ff-only"], { timeout: 120_000 });
      if (!r.ok) throw new ctx.Bad(r.stderr.trim().slice(0, 500), 502);
    }
    const s = (await stacks()).stacks;
    const out = [];
    for (const x of s)
      if (x.state === "drift" && !x.missing.length) {
        prepareEnv(x.name);
        out.push(job(`Appliquer ${x.title}`, [{ cmd: "docker", args: compose(x.name, ["up", "-d", "--remove-orphans"]), cwd: join(STACKS, x.name) }]));
      } else if (x.state === "extra") out.push(job(`Arrêter ${x.title}`, [{ cmd: "docker", args: compose(x.name, ["down"]), cwd: join(STACKS, x.name) }]));
    return { jobs: out.map((j) => pub(j)) };
  }
  if (!okStack(b.name)) throw new ctx.Bad("unknown service", 404);
  const dir = join(STACKS, b.name);
  const file = join(dir, "nocturne.json");
  const meta = readJson(file, {});
  const set = async (enabled) => {
    if (meta.enabled === enabled) return;
    writeFileSync(file, JSON.stringify({ ...meta, enabled }, null, 2) + "\n");
    await commit(b.name, `${enabled ? "Activer" : "Désactiver"} ${meta.title ?? b.name}`);
  };
  const step = (args) => ({ cmd: "docker", args: compose(b.name, args), cwd: dir });
  const title = meta.title ?? b.name;
  if (b.action === "enable") {
    prepareEnv(b.name);
    const s = await stack(b.name, []);
    if (s.missing.length) throw new ctx.Bad(`À remplir dans ${b.name}/.env : ${s.missing.join(", ")}`, 409);
    await set(true);
    return pub(job(`Lancer ${title}`, [step(["up", "-d", "--remove-orphans"])]));
  }
  if (b.action === "disable") {
    await set(false);
    return pub(job(`Arrêter ${title}`, [step(["down"])])); // volumes stay
  }
  if (b.action === "update") return pub(job(`Mettre à jour ${title}`, [step(["pull"]), step(["up", "-d", "--remove-orphans"])]));
  throw new ctx.Bad("unknown action");
}

export async function handle(method, path, query, readBody) {
  if (!path.startsWith("/docker/")) return undefined;
  const p = path.slice(8);
  if (method === "GET") {
    if (p === "containers") return (await inspectAll()).map(shape);
    if (p === "stats") return stats();
    if (p === "logs") return logs(query);
    if (p === "disk") return disk();
    if (p === "stacks") return stacks();
    if (p === "jobs") return [...jobs.values()].reverse().map((j) => pub(j));
    if (p === "job") {
      const j = jobs.get(query.id);
      if (!j) throw new ctx.Bad("no such job", 404);
      return pub(j, true);
    }
  }
  if (method === "POST") {
    const b = await readBody();
    if (p === "action") return act(b);
    if (p === "crash") return crash(b);
    if (p === "stack") return stackAction(b);
    if (p === "prune") {
      const args = b.what === "cache" ? ["builder", "prune", "-f", "--filter", "until=168h"] : b.what === "images" ? ["image", "prune", "-f"] : null;
      if (!args) throw new ctx.Bad("unknown target");
      return pub(job(b.what === "cache" ? "Vider le cache de construction de plus de 7 jours" : "Supprimer les images sans nom", [{ cmd: "docker", args }]));
    }
  }
  return undefined;
}
