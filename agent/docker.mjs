// Containers, services described in Git, and the Docker disk. Fixed programs, names checked
// against what Docker itself lists, long work done as jobs whose log can be followed.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { cpus, homedir, totalmem } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import * as services from "./docker-services.mjs";
import * as store from "./docker-store.mjs";

let ctx;
let STACKS;
/** Containers Nocturne itself needs: restarted if asked, never stopped from here. */
let SELF;
export function init(c) {
  ctx = c;
  STACKS = resolve(ctx.env.AGENT_STACKS_ROOT ?? join(homedir(), "dev", "homelab-stacks"));
  SELF = (ctx.env.AGENT_SELF_CONTAINERS ?? "nocturne_server").split(",").map((x) => x.trim());
  const shared = { ...ctx, STACKS, docker, must, job, pub, inspectAll, shape, known, size, compose, composeEnv, prepareEnv, okStack, envKeys, readJson, assertProject };
  services.init(shared);
  store.init(shared);
}
/** What Compose may read from the agent's environment: never its token, nor a variable that would win over a .env. */
const PASSED = /^(PATH|HOME|USER|LOGNAME|LANG|LC_\w+|TMPDIR|XDG_RUNTIME_DIR|DOCKER_\w+|https?_proxy|no_proxy)$/i;
const composeEnv = () => Object.fromEntries(Object.keys(ctx.env).map((k) => [k, PASSED.test(k) ? ctx.env[k] : undefined]));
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
      const p = spawn(cmd, args, { cwd, env: { ...composeEnv(), COMPOSE_PROGRESS: "plain", COMPOSE_ANSI: "never" } });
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
      if (/address pools have been fully subnetted/.test(j.log)) add("Docker n'a plus de réseau à donner. Supprime un réseau inutilisé (Conteneurs, Images et volumes, Réseaux), ou donne à ce service sa propre plage d'adresses (networks: default: ipam:).\n");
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
  // "ps" itself fails when a container goes away while it lists them: asked a second time then.
  const first = await docker(["ps", "-aq", "--no-trunc"]);
  const ids = (first.ok ? first.stdout : await must(["ps", "-aq", "--no-trunc"])).trim().split("\n").filter(Boolean);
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
    // A limit as big as the machine is how "no limit" is written on a live container.
    memLimit: c.HostConfig?.Memory && c.HostConfig.Memory < totalmem() * 0.99 ? c.HostConfig.Memory : null,
    ports,
    project: l["com.docker.compose.project"] ?? null,
    service: l["com.docker.compose.service"] ?? null,
    owner: GAME.test(name)
      ? "game"
      : l["nocturne.preview"] || l["nocturne.workspace"]
        ? "nocturne"
        : dir.startsWith(STACKS + sep)
          ? "git"
          : dir.startsWith("/data/compose/") || name === "portainer"
            ? "portainer"
            : dir
              ? "compose"
              : "manual",
    self: SELF.includes(name),
    imageId: c.Image,
    stack: dir.startsWith(STACKS + sep) ? dir.slice(STACKS.length + 1).split(sep)[0] : null,
    chaos: l["nocturne.chaos"] === "1" || l["nocturne.preview"] === "1",
  };
}
async function raw(name) {
  if (typeof name !== "string" || !/^\w[\w.-]{0,127}$/.test(name)) throw new ctx.Bad("bad container");
  const r = await docker(["inspect", "--type", "container", name]);
  if (!r.ok) throw new ctx.Bad("no such container", 404);
  return JSON.parse(r.stdout)[0];
}
const known = async (name) => shape(await raw(name));

/* ── One container in full ── */

const SECRET_KEY = /pass|secret|token|key|credential|private|auth|salt|pwd|webhook|dsn|cookie|session|seed|cert|license/i;
/** The variables of a container; the value of what looks like a secret never leaves the machine. */
export function maskEnv(list) {
  return (list ?? []).map((l) => {
    const i = l.indexOf("=");
    const key = i < 0 ? l : l.slice(0, i);
    const value = i < 0 ? "" : l.slice(i + 1);
    const secret = value !== "" && (SECRET_KEY.test(key) || /:\/\/[^/\s]*:[^/\s]*@/.test(value) || /^(gh[pousr]_|github_pat_|sk-|ey[JK][\w-]+\.)/.test(value) || /-----BEGIN/.test(value));
    return { key, value: secret ? null : value.slice(0, 2000) };
  });
}
/** A command line without the secrets passed as arguments. */
export function maskArgs(args) {
  const out = [];
  let hide = false;
  for (const a of args ?? []) {
    if (hide && !a.startsWith("-")) {
      out.push("•••");
      hide = false;
      continue;
    }
    const m = /^(--?[\w-]+)(=.*)?$/.exec(a);
    hide = !!m && !m[2] && SECRET_KEY.test(m[1]);
    out.push(
      m?.[2] && SECRET_KEY.test(m[1])
        ? `${m[1]}=•••`
        : a.replace(/(:\/\/[^/\s:]*:)[^/\s]*@/g, "$1•••@").replace(/((?:pass\w*|secret|token|key)=)[^\s&"']+/gi, "$1•••"),
    );
  }
  return out;
}
/** The Compose project of a container, when its files are on this machine. */
function composeOf(c) {
  const l = c.Config.Labels ?? {};
  const files = (l["com.docker.compose.project.config_files"] ?? "").split(",").filter(Boolean);
  const dir = l["com.docker.compose.project.working_dir"];
  const env = (l["com.docker.compose.project.environment_file"] ?? "").split(",").filter(Boolean);
  if (!dir || !files.length || ![dir, ...files, ...env].every((f) => isAbsolute(f) && existsSync(f))) return null;
  return {
    dir,
    service: l["com.docker.compose.service"],
    args: ["compose", "-p", l["com.docker.compose.project"], "--project-directory", dir, ...files.flatMap((f) => ["-f", f]), ...env.flatMap((f) => ["--env-file", f])],
  };
}
const stopped = (s) => ["exited", "created", "dead"].includes(s.state);
async function details(name) {
  const c = await raw(name);
  const s = shape(c);
  const l = c.Config.Labels ?? {};
  const h = c.HostConfig;
  const img = await store.image(c.Image);
  const dir = l["com.docker.compose.project.working_dir"] ?? null;
  return {
    ...s,
    id: c.Id.slice(0, 12),
    created: c.Created,
    imageId: c.Image,
    digest: img?.digests[0]?.split("@")[1] ?? null,
    imageCreated: img?.created ?? null,
    imageSize: img?.size ?? null,
    imageLocal: img?.local ?? false,
    entrypoint: maskArgs([].concat(c.Config.Entrypoint ?? [])),
    command: maskArgs(c.Config.Cmd),
    user: c.Config.User || null,
    workdir: c.Config.WorkingDir || null,
    healthcheck: c.Config.Healthcheck?.Test ? maskArgs(c.Config.Healthcheck.Test.slice(1)).join(" ") : null,
    healthLog: c.State.Health?.Log?.at(-1)?.Output?.trim().slice(0, 500) ?? null,
    privileged: !!h.Privileged,
    mounts: (c.Mounts ?? []).map((m) => ({ type: m.Type, source: m.Type === "volume" ? m.Name : m.Source, target: m.Destination, rw: m.RW })),
    networks: Object.entries(c.NetworkSettings?.Networks ?? {}).map(([n, v]) => ({ name: n, ip: v.IPAddress || null, aliases: [...new Set(v.DNSNames ?? v.Aliases ?? [])].filter((a) => a !== c.Id.slice(0, 12)) })),
    networkMode: h.NetworkMode,
    limits: { memory: s.memLimit, cpus: (h.NanoCpus ? h.NanoCpus / 1e9 : h.CpuQuota > 0 ? h.CpuQuota / (h.CpuPeriod || 100_000) : 0) || null, pids: h.PidsLimit > 0 ? h.PidsLimit : null },
    machine: { memory: totalmem(), cpus: cpus().length },
    env: maskEnv(c.Config.Env),
    home: { dir, files: (l["com.docker.compose.project.config_files"] ?? "").split(",").filter(Boolean), stack: s.owner === "git" ? dir.slice(STACKS.length + 1).split(sep)[0] : null },
    can: {
      limits: !s.self && s.owner !== "portainer" && s.owner !== "game",
      remove: !s.self && stopped(s) && !["portainer", "git", "game"].includes(s.owner),
      update: !s.self && s.owner === "compose" && !img?.local && !!composeOf(c),
    },
  };
}

/** Limits and restart policy of a live container (docker update). Its definition does not change. */
export function limitArgs(b, now, machine) {
  const args = [];
  if (b.memory !== undefined) {
    if (!Number.isInteger(b.memory) || b.memory < 0 || (b.memory && b.memory < 16 * 1048576)) return "memory";
    // Docker cannot take a limit away from a live container: the whole machine is the same thing.
    const m = b.memory && b.memory < machine.memory ? b.memory : machine.memory;
    const swap = now.MemorySwap && now.MemorySwap === now.Memory ? m : m * 2;
    args.push("--memory", String(m), "--memory-swap", String(swap));
  }
  if (b.cpus !== undefined) {
    if (typeof b.cpus !== "number" || !Number.isFinite(b.cpus) || b.cpus < 0 || (b.cpus && b.cpus < 0.05)) return "cpus";
    args.push("--cpus", String(b.cpus && b.cpus < machine.cpus ? Math.round(b.cpus * 100) / 100 : machine.cpus));
  }
  if (b.policy !== undefined) {
    if (!["no", "always", "unless-stopped", "on-failure"].includes(b.policy)) return "policy";
    args.push("--restart", b.policy);
  }
  return args.length ? args : "nothing";
}
async function limits(b) {
  const c = await raw(b.name);
  const s = shape(c);
  if (s.self) throw new ctx.Bad("Nocturne ne change pas ses propres limites : elles sont dans son fichier compose.", 409);
  if (s.owner === "portainer") throw new ctx.Bad("Ce conteneur est défini dans Portainer : ses limites se changent là-bas.", 409);
  if (s.owner === "game") throw new ctx.Bad("Ce serveur de jeu est réglé par Pterodactyl.", 409);
  const args = limitArgs(b, c.HostConfig, { memory: totalmem(), cpus: cpus().length });
  if (typeof args === "string") throw new ctx.Bad(`bad ${args}`);
  if (b.memory && s.state === "running") {
    const used = (await stats())[s.name]?.mem ?? 0;
    if (b.memory < used * 1.05) throw new ctx.Bad(`Il utilise déjà ${Math.ceil(used / 1048576)} Mo : une limite plus basse le ferait tomber.`, 409);
  }
  await must(["update", ...args, c.Id]);
  return details(s.name);
}
async function remove(b) {
  const c = await raw(b.name);
  const s = shape(c);
  if (s.self || ["portainer", "git", "game"].includes(s.owner)) throw new ctx.Bad("Ce conteneur est géré ailleurs : il ne se supprime pas d'ici.", 409);
  if (!stopped(s)) throw new ctx.Bad("Arrête-le d'abord.", 409);
  await must(["rm", c.Id]); // without -v: its volumes stay
  return { removed: s.name };
}
async function updateOne(b) {
  const c = await raw(b.name);
  const s = shape(c);
  const k = composeOf(c);
  if (s.self || s.owner !== "compose" || !k) throw new ctx.Bad("Ce conteneur ne se met pas à jour d'ici.", 409);
  return pub(
    job(`Mettre à jour ${s.name}`, [
      { cmd: "docker", args: [...k.args, "pull", k.service], cwd: k.dir },
      { cmd: "docker", args: [...k.args, "up", "-d", "--no-deps", k.service], cwd: k.dir },
    ]),
  );
}

/* ── Who needs whom ── */

const HOSTISH = /host|url|uri|addr|server|endpoint|dsn|broker|upstream|proxy/i;
/** For each container, those it needs: its network or processes, "depends_on", or a name found in its settings. */
export function links(list) {
  const nameOf = (c) => c.Name.replace(/^\//, "");
  const label = (c, k) => c.Config.Labels?.[`com.docker.compose.${k}`];
  const byId = new Map(list.map((c) => [c.Id, nameOf(c)]));
  const out = {};
  for (const c of list) {
    const me = nameOf(c);
    const needs = new Map();
    const add = (name, how) => name && name !== me && !needs.has(name) && needs.set(name, how);
    for (const m of [c.HostConfig?.NetworkMode, c.HostConfig?.PidMode, c.HostConfig?.IpcMode]) {
      const id = /^container:(.+)$/.exec(m ?? "")?.[1];
      if (id) add(byId.get(id) ?? list.map(nameOf).find((n) => n === id), "tied");
    }
    for (const d of (label(c, "depends_on") ?? "").split(",").filter(Boolean)) {
      const service = d.split(":")[0];
      for (const o of list) if (label(o, "project") === label(c, "project") && label(o, "project.working_dir") === label(c, "project.working_dir") && label(o, "service") === service) add(nameOf(o), "compose");
    }
    const nets = Object.keys(c.NetworkSettings?.Networks ?? {}).filter((n) => !["bridge", "host", "none"].includes(n));
    for (const o of list) {
      const names = new Set();
      for (const n of nets) {
        const v = o.NetworkSettings?.Networks?.[n];
        if (v) for (const a of [nameOf(o), label(o, "service"), ...(v.Aliases ?? [])]) if (a && a !== o.Id.slice(0, 12)) names.add(a.toLowerCase());
      }
      if (!names.size) continue;
      const hit = (c.Config.Env ?? []).some((l) => {
        const i = l.indexOf("=");
        const value = l.slice(i + 1).toLowerCase();
        for (const m of value.matchAll(/(?:^|:\/\/|@|,|\()([a-z0-9][\w.-]*)(:\d+)?(?=$|[/,?)])/g)) if (names.has(m[1]) && (m[2] || m[0].startsWith("://") || m[0].startsWith("@") || HOSTISH.test(l.slice(0, i)))) return true;
        return false;
      });
      if (hit) add(nameOf(o), "settings");
    }
    if (needs.size) out[me] = [...needs].map(([name, how]) => ({ name, how }));
  }
  return out;
}

/* ── What each container uses, read from the kernel: no work for Docker ── */

async function usage() {
  const rows = (await must(["ps", "--no-trunc", "--format", "{{.ID}}\t{{.Names}}"])).trim().split("\n").filter(Boolean);
  const out = {};
  await Promise.all(
    rows.map(async (l) => {
      const [id, name] = l.split("\t");
      for (const base of [`/sys/fs/cgroup/system.slice/docker-${id}.scope`, `/sys/fs/cgroup/docker/${id}`]) {
        const read = (f) => readFile(join(base, f), "utf8").catch(() => "");
        const [cpu, mem, stat] = await Promise.all([read("cpu.stat"), read("memory.current"), read("memory.stat")]);
        const usec = /^usage_usec (\d+)/m.exec(cpu);
        if (!usec || !mem) continue;
        out[name] = { id: id.slice(0, 12), cpuUsec: +usec[1], mem: Math.max(0, +mem - +(/^inactive_file (\d+)/m.exec(stat)?.[1] ?? 0)) };
        return;
      }
    }),
  );
  return { at: Date.now(), containers: out };
}

/** A shell inside a container, for the terminal; `end` closes what Docker leaves running in it. */
export async function shellIn(name) {
  const c = await known(name);
  if (c.state !== "running") throw new ctx.Bad("not running", 409);
  const mark = randomUUID();
  return {
    args: ["exec", "-it", "-e", `NOCTURNE_TERM=${mark}`, "-e", "TERM=xterm-256color", c.name, "sh", "-c", "command -v bash >/dev/null 2>&1 && exec bash; exec sh"],
    end: () =>
      void docker(["exec", c.name, "sh", "-c", 'for p in /proc/[0-9]*; do grep -q "NOCTURNE_TERM=$1" "$p/environ" 2>/dev/null && kill -9 "${p#/proc/}"; done', "sh", mark], { timeout: 15_000 }),
  };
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
  const tail = Math.min(50_000, Math.max(1, Number(q.tail) || 300));
  if (q.since && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/.test(q.since)) throw new ctx.Bad("bad since");
  const r = await docker(["logs", "--tail", String(tail), ...(q.since ? ["--since", q.since] : []), "--timestamps", c.name]);
  // Docker keeps the two streams apart: put back in order by their timestamps.
  const stamp = (l) => l.slice(0, 30);
  const lines = `${r.stdout}\n${r.stderr}`
    .split("\n")
    .filter((l) => /^\d{4}-\d\d-\d\dT/.test(l))
    .sort((a, b) => (stamp(a) < stamp(b) ? -1 : stamp(a) > stamp(b) ? 1 : 0));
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

/** A folder of the root itself: a link leading elsewhere is not a service. */
const okStack = (s) => {
  if (typeof s !== "string" || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(s) || !existsSync(join(STACKS, s, "compose.yaml"))) return false;
  const root = realpathSync(STACKS);
  return realpathSync(join(STACKS, s)) === join(root, s) && realpathSync(join(STACKS, s, "compose.yaml")) === join(root, s, "compose.yaml");
};
/** Two folders with one project name would remove each other's containers: refused before Compose runs. */
async function assertProject(name) {
  const dir = join(STACKS, name);
  const r = await docker(compose(name, ["config", "--format", "json"]), { env: composeEnv() });
  if (!r.ok) throw new ctx.Bad(r.stderr.trim().slice(0, 800) || "compose.yaml invalide", 409);
  const project = JSON.parse(r.stdout).name;
  const other = (await inspectAll()).find((c) => c.Config.Labels?.["com.docker.compose.project"] === project && c.Config.Labels["com.docker.compose.project.working_dir"] !== dir);
  if (other) throw new ctx.Bad(`Le nom de projet « ${project} » est déjà celui d'autres conteneurs (${other.Name.slice(1)}).`, 409);
}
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
  const h = await docker(compose(name, ["config", "--hash", "*"]), { env: composeEnv() });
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
    const plan = await docker(compose(name, ["up", "-d", "--dry-run"]), { env: composeEnv() });
    if (plan.ok) for (const s of tied) if (!new RegExp(`\\b${s.container}\\s+(Recreate|Starting|Creat)`).test(plan.stdout + plan.stderr)) s.sync = "ok";
  }
  // Another project with the same name would lose its containers to this one: never applied.
  const project = /^name:\s*["']?([\w.-]+)/m.exec(readFileSync(join(dir, "compose.yaml"), "utf8"))?.[1] ?? name;
  const clash = all.find((c) => c.Config.Labels?.["com.docker.compose.project"] === project && c.Config.Labels["com.docker.compose.project.working_dir"] !== dir);
  const error = !h.ok ? h.stderr.trim().slice(0, 500) : clash ? `Le nom de projet « ${project} » est déjà celui de ${clash.Name.slice(1)}.` : null;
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
    error,
    services,
    // What Git asks for, against what runs.
    state: error ? "error" : enabled ? (services.every((s) => s.sync === "ok" && s.state === "running") ? "synced" : "drift") : up ? "extra" : "off",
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
        await assertProject(x.name);
        out.push(job(`Appliquer ${x.title}`, [{ cmd: "docker", args: compose(x.name, ["up", "-d", "--remove-orphans"]), cwd: join(STACKS, x.name) }]));
      } else if (x.state === "extra") {
        await assertProject(x.name);
        out.push(job(`Arrêter ${x.title}`, [{ cmd: "docker", args: compose(x.name, ["down"]), cwd: join(STACKS, x.name) }]));
      }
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
    await assertProject(b.name);
    await set(true);
    return pub(job(`Lancer ${title}`, [step(["up", "-d", "--remove-orphans"])]));
  }
  if (b.action === "disable") {
    await assertProject(b.name);
    await set(false);
    return pub(job(`Arrêter ${title}`, [step(["down"])])); // volumes stay
  }
  if (b.action === "update") await assertProject(b.name);
  if (b.action === "update") return pub(job(`Mettre à jour ${title}`, [step(["pull"]), step(["up", "-d", "--remove-orphans"])]));
  throw new ctx.Bad("unknown action");
}

export async function handle(method, path, query, readBody) {
  if (!path.startsWith("/docker/")) return undefined;
  const p = path.slice(8);
  for (const part of [services, store]) {
    const out = await part.handle(method, p, query, readBody);
    if (out !== undefined) return out;
  }
  if (method === "GET") {
    if (p === "containers") return (await inspectAll()).map(shape);
    if (p === "stats") return stats();
    if (p === "logs") return logs(query);
    if (p === "container") return details(query.name);
    if (p === "links") return links(await inspectAll());
    if (p === "usage") return usage();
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
    if (p === "limits") return limits(b);
    if (p === "remove") return remove(b);
    if (p === "update") return updateOne(b);
    if (p === "stack") return stackAction(b);
    if (p === "prune") {
      const args = b.what === "cache" ? ["builder", "prune", "-f", "--filter", "until=168h"] : b.what === "images" ? ["image", "prune", "-f"] : null;
      if (!args) throw new ctx.Bad("unknown target");
      return pub(job(b.what === "cache" ? "Vider le cache de construction de plus de 7 jours" : "Supprimer les images sans nom", [{ cmd: "docker", args }]));
    }
  }
  return undefined;
}
