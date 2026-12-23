// Fine-tuning of small models on this machine's graphics card (see lab/finetune.py).
// One job at a time, from a fixed list of models and with checked numbers. A job runs in its own
// process, outside the agent's service, and tells where it is in a file: the agent can restart.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, open, readFile, readdir, rename, rm, statfs, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GB = 1024 ** 3;
/** What can be trained. The revision is fixed: what was checked is what is downloaded. */
const BASES = [
  { id: "smollm2-360m", label: "SmolLM2 360M", hf: "HuggingFaceTB/SmolLM2-360M-Instruct", revision: "a10cc1512eabd3dde888204e902eca88bddb4951", params: 362, download: 727_000_000, vram: 3 * GB, licence: "Apache 2.0", batch: 4, checkpoint: false },
  { id: "qwen2.5-0.5b", label: "Qwen 2.5 0,5B", hf: "Qwen/Qwen2.5-0.5B-Instruct", revision: "7ae557604adf67be50417f59c2c2f167def9a775", params: 494, download: 1_000_000_000, vram: 3.5 * GB, licence: "Apache 2.0", batch: 4, checkpoint: false },
  { id: "qwen2.5-1.5b", label: "Qwen 2.5 1,5B", hf: "Qwen/Qwen2.5-1.5B-Instruct", revision: "989aa7980e4cf806f80c7fef2b1adb7bc71aa306", params: 1544, download: 3_100_000_000, vram: 6 * GB, licence: "Apache 2.0", batch: 4, checkpoint: true },
];
/** The Python tools: what comes through the network, and what stays on the disk. */
const SETUP = { download: 3.1 * GB, disk: 5.8 * GB };
const PREFIX = "nocturne-";
const okId = (s) => typeof s === "string" && /^[0-9a-f-]{36}$/.test(s);

let ctx, SRC, HOME, OLLAMA, UV;
export function init(c) {
  ctx = c;
  const { env } = c;
  SRC = resolve(env.AGENT_LAB_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "../lab"));
  HOME = resolve(env.AGENT_LAB_HOME ?? join(homedir(), ".local/share/nocturne-lab"));
  OLLAMA = (env.AGENT_OLLAMA_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  UV = env.AGENT_UV ?? [join(homedir(), ".local/bin/uv"), "/usr/local/bin/uv", "/usr/bin/uv"].find((p) => existsSync(p)) ?? "uv";
}
const RUNS = () => join(HOME, "runs");
const PYTHON = () => join(HOME, "venv/bin/python");
const json = async (p) => {
  try {
    return JSON.parse(await readFile(p, "utf8"));
  } catch {
    return null;
  }
};
const save = async (p, v) => {
  await writeFile(`${p}.new`, JSON.stringify(v), { mode: 0o600 });
  await rename(`${p}.new`, p);
};
const lockHash = () => {
  try {
    return createHash("sha256").update(readFileSync(join(SRC, "uv.lock"))).digest("hex");
  } catch {
    return "";
  }
};
const size = async (p) => {
  if (!existsSync(p)) return 0;
  const r = await ctx.run("du", ["-sb", p], { timeout: 30_000 });
  return Number(r.stdout.split("\t")[0]) || 0;
};
/** Bytes written so far by the installation, without counting twice what is linked. */
const used = async (paths) => {
  const r = await ctx.run("du", ["-scB1", ...paths.filter((p) => existsSync(p))], { timeout: 30_000 });
  return Number(r.stdout.trim().split("\n").at(-1)?.split("\t")[0]) || 0;
};

/* ── The one job ── */

const JOB = () => join(HOME, "job.json");
/** True while the process of a job lives (its number may have been given to another program since). */
function alive(job) {
  if (!job?.pid) return false;
  try {
    const cmd = readFileSync(`/proc/${job.pid}/cmdline`, "utf8");
    // Empty for a moment while systemd-run becomes our program, and for good once it is dead (Z).
    if (!cmd) return !/^[ZX]/.test(readFileSync(`/proc/${job.pid}/stat`, "utf8").split(") ").at(-1));
    return cmd.includes(job.mark);
  } catch {
    return false;
  }
}
let starting = false;
async function currentJob() {
  const job = await json(JOB());
  if (!job) return null;
  if (alive(job)) return job;
  await ended(job);
  await rm(JOB(), { force: true });
  return null;
}
/** A process that disappeared without a word (memory, reboot) leaves a job marked as running: close it. */
async function ended(job) {
  if (job.kind === "setup") {
    const ok = (await json(join(HOME, "setup.json")))?.code === 0;
    if (ok) await save(join(HOME, "env.json"), { lock: job.lock, size: await size(join(HOME, "venv")) });
    await rm(join(HOME, "uv-cache"), { recursive: true, force: true });
    return;
  }
  const file = join(RUNS(), job.id, job.kind === "train" ? "state.json" : "install.json");
  const s = await json(file);
  if (s && s.status !== "running") return;
  const error = job.stopped ? null : "Le programme s'est arrêté sans prévenir (mémoire, ou redémarrage du serveur).";
  await save(file, { ...(s ?? { phase: "loading", step: 0, steps: 0, loss: [], evalLoss: [], answers: [], startedAt: job.at, progress: 0 }), status: job.stopped ? "stopped" : "failed", error, eta: null, endedAt: new Date().toISOString() });
}

/** Its own systemd scope when there is one, so that restarting the agent's service does not end it. */
async function launch(job, cmd, args, extra = {}) {
  const log = await open(join(HOME, "last.log"), "w");
  const { PATH, LANG, XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS, CUDA_VISIBLE_DEVICES } = ctx.env;
  const env = Object.fromEntries(Object.entries({ PATH, LANG, XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS, CUDA_VISIBLE_DEVICES, HOME: homedir(), ...extra }).filter(([, v]) => v !== undefined));
  const scope = await ctx.run("systemd-run", ["--user", "--scope", "--quiet", "--collect", "true"], { timeout: 5000 });
  const [bin, list] = scope.ok ? ["systemd-run", ["--user", "--scope", "--quiet", "--collect", `--unit=nocturne-lab-${Date.now()}`, "--", cmd, ...args]] : [cmd, args];
  const p = spawn(bin, list, { cwd: SRC, env, detached: true, stdio: ["ignore", log.fd, log.fd] });
  await new Promise((res, rej) => (p.once("spawn", res), p.once("error", rej))).catch((e) => {
    throw new ctx.Bad(`Impossible de lancer ${cmd.split("/").at(-1)} : ${e.message}`, 502);
  });
  p.unref();
  await log.close();
  await save(JOB(), { ...job, pid: p.pid, at: new Date().toISOString() });
}
const pyEnv = (base) => ({
  HF_HOME: join(HOME, "hf"),
  HF_HUB_DISABLE_TELEMETRY: "1",
  HF_HUB_OFFLINE: cached(base) ? "1" : "0",
  TOKENIZERS_PARALLELISM: "false",
  PYTHONUNBUFFERED: "1",
  PYTORCH_CUDA_ALLOC_CONF: "expandable_segments:True",
});
/** One start at a time: checks and launch are not interleaved with another request. */
async function exclusive(fn) {
  const busy = () => new ctx.Bad("Un travail est déjà en cours : attends sa fin ou arrête-le.", 409);
  if (starting) throw busy();
  starting = true; // before any wait: two requests at once must not both get through
  try {
    if (await currentJob()) throw busy();
    await mkdir(RUNS(), { recursive: true });
    return await fn();
  } finally {
    starting = false;
  }
}

/* ── What the machine has ── */

const HUB = () => join(HOME, "hf/hub");
const cached = (b) => existsSync(join(HUB(), `models--${b.hf.replace("/", "--")}`, "snapshots", b.revision, "model.safetensors"));
async function gpu() {
  const r = await ctx.run("nvidia-smi", ["--query-gpu=name,temperature.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"], { timeout: 5000 });
  if (!r.ok) return null;
  const [name, temp, usedMb, total] = r.stdout.trim().split("\n")[0].split(",").map((x) => x.trim());
  return { name, temp: +temp, used: +usedMb * 1048576, total: +total * 1048576 };
}
async function diskFree() {
  let p = HOME;
  while (!existsSync(p)) p = dirname(p);
  const s = await statfs(p);
  return s.bavail * s.bsize;
}
async function ollama(path, body, o = {}) {
  let r;
  try {
    r = await fetch(OLLAMA + path, { method: o.method ?? (body ? "POST" : "GET"), headers: { "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(o.timeout ?? 4000) });
  } catch {
    throw new ctx.Bad("Ollama ne répond pas.", 502);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ctx.Bad(`Ollama : ${data.error ?? r.status}`, r.status === 404 ? 404 : 502);
  return data;
}
/** Asks Ollama to give the card back, then waits for the memory to be free. */
async function freeGpu(need) {
  const loaded = await ollama("/api/ps").then((r) => r.models ?? [], () => []);
  for (const m of loaded.filter((m) => m.size_vram > 0)) await ollama("/api/generate", { model: m.name, keep_alive: 0 }, { timeout: 20_000 }).catch(() => {});
  for (let i = 0; ; i++) {
    const g = await gpu();
    if (!g) throw new ctx.Bad("Aucune carte graphique NVIDIA n'est visible.", 409);
    const free = g.total - g.used;
    if (free >= need) return;
    if (i >= 8) throw new ctx.Bad(`La carte graphique n'a que ${(free / GB).toFixed(1)} Go libres, il en faut ${(need / GB).toFixed(1)}.`, 409);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
async function needDisk(bytes) {
  const free = await diskFree();
  if (free < bytes + 3 * GB) throw new ctx.Bad(`Il reste ${(free / GB).toFixed(0)} Go sur le disque, il en faut ${((bytes + 3 * GB) / GB).toFixed(0)}.`, 409);
}

/* ── Reading ── */

const envReady = async () => existsSync(PYTHON()) && (await json(join(HOME, "env.json")))?.lock === lockHash();

/** The name of a run's model in Ollama, once its installation went to the end. */
const inOllama = (ins) => (ins?.status === "done" ? ins.name : null);

async function readRun(id, job) {
  const dir = join(RUNS(), id);
  const [spec, st, ins] = await Promise.all(["job.json", "state.json", "install.json"].map((f) => json(join(dir, f))));
  if (!spec) return null;
  const mine = job?.id === id ? job.kind : null;
  return {
    id,
    name: spec.name,
    base: spec.base,
    steps: spec.steps,
    lr: spec.lr,
    rank: spec.rank,
    rows: { train: spec.train.length, test: spec.test.length },
    status: st?.status ?? (mine === "train" ? "running" : "failed"),
    phase: st?.phase ?? "loading",
    step: st?.step ?? 0,
    loss: st?.loss ?? [],
    evalLoss: st?.evalLoss ?? [],
    eta: st?.eta ?? null,
    gpuTemp: st?.gpuTemp ?? null,
    error: st?.error ?? null,
    answers: st?.answers ?? [],
    startedAt: st?.startedAt ?? spec.at,
    endedAt: st?.endedAt ?? null,
    installed: !mine ? inOllama(ins) : null,
    installing: mine === "install" ? (ins?.name ?? PREFIX + spec.name) : null,
    installProgress: mine === "install" ? (ins?.progress ?? 0) : 0,
    installError: !mine && ins?.status === "failed" ? ins.error : null,
    size: await size(dir),
  };
}

async function state() {
  const job = await currentJob();
  const ids = existsSync(RUNS()) ? (await readdir(RUNS())).filter(okId) : [];
  const [ready, g, free, ps, info, setup, runs] = await Promise.all([
    envReady(),
    gpu(),
    diskFree(),
    ollama("/api/ps").then((r) => ({ up: true, loaded: (r.models ?? []).map((m) => m.name) }), () => ({ up: false, loaded: [] })),
    json(join(HOME, "env.json")),
    json(join(HOME, "setup.json")),
    Promise.all(ids.map((id) => readRun(id, job))),
  ]);
  const list = runs.filter(Boolean).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const installing = job?.kind === "setup";
  let line = "";
  let done = 0;
  if (installing) {
    line = (await readFile(join(HOME, "last.log"), "utf8").catch(() => "")).trim().split("\n").at(-1)?.trim().slice(0, 160) ?? "";
    done = await used([join(HOME, "uv-cache"), join(HOME, "venv"), join(HOME, "python")]);
  }
  const run = job && list.find((r) => r.id === job.id);
  // The first time, the model itself has to come: how much the store grew (its files are shared between models).
  const base = job?.kind === "train" && run?.phase === "loading" && BASES.find((b) => b.id === run.base);
  if (base && !cached(base)) ((run.phase = "downloading"), (run.fetched = Math.min(0.99, Math.max(0, (await size(HUB())) - (job.hub ?? 0)) / base.download)));
  return {
    env: {
      ready,
      installing,
      progress: installing ? Math.min(0.98, done / SETUP.disk) : ready ? 1 : 0,
      line,
      error: !ready && !installing && setup?.code ? setup.error : null,
      size: info?.size ?? 0,
      ...SETUP,
    },
    gpu: g,
    diskFree: free,
    ollama: ps,
    bases: BASES.map((b) => ({ id: b.id, label: b.label, params: b.params, download: b.download, vram: b.vram, licence: b.licence, cached: cached(b) })),
    job: job && {
      kind: job.kind,
      id: job.id ?? "",
      name: run?.name ?? "",
      progress: installing ? Math.min(0.98, done / SETUP.disk) : job.kind === "install" ? (run?.installProgress ?? 0) : run?.fetched !== undefined ? run.fetched : run?.steps ? run.step / run.steps : 0,
    },
    runs: list.map(({ installProgress, fetched, ...r }) => r),
  };
}

/* ── Acting ── */

const setup = () =>
  exclusive(async () => {
    if (await envReady()) throw new ctx.Bad("Les outils sont déjà installés.", 409);
    if (!lockHash()) throw new ctx.Bad(`Le dossier ${SRC} est introuvable sur le serveur.`, 409);
    await needDisk(SETUP.disk);
    await rm(join(HOME, "setup.json"), { force: true });
    // The exit code is written by a small Node program: no shell.
    const args = ["-e", RUNNER, "nocturne-lab-setup", UV, SRC, join(HOME, "setup.json")];
    await launch({ kind: "setup", mark: "nocturne-lab-setup", lock: lockHash() }, process.execPath, args, {
      UV_PROJECT_ENVIRONMENT: join(HOME, "venv"),
      UV_CACHE_DIR: join(HOME, "uv-cache"),
      UV_PYTHON_INSTALL_DIR: join(HOME, "python"),
      UV_NO_PROGRESS: "1",
    });
    return { ok: true };
  });
const RUNNER = `
const { spawn } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const [, uv, src, out] = process.argv.slice(1);
let tail = "";
const p = spawn(uv, ["sync", "--project", src, "--frozen", "--no-dev"], { stdio: ["ignore", "pipe", "pipe"] });
const read = (d) => { process.stdout.write(d); tail = (tail + d).slice(-2000); };
p.stdout.on("data", read); p.stderr.on("data", read);
process.on("SIGTERM", () => p.kill("SIGTERM"));
const end = (code, why) => writeFileSync(out, JSON.stringify({ code, error: code ? (why || tail.trim().split("\\n").slice(-3).join(" ")).slice(0, 400) : null }));
p.on("error", (e) => end(1, "uv : " + e.message));
p.on("close", (c, s) => end(c ?? 1, s ? "Installation arrêtée." : ""));
`;

const text = (v, max) => typeof v === "string" && v.length <= max;
const number = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const pairs = (v, max) => Array.isArray(v) && v.length <= max && v.every((r) => r && text(r.prompt, 20_000) && text(r.answer, 20_000) && r.prompt.trim() && r.answer.trim());

function train(b) {
  const base = BASES.find((x) => x.id === b.base);
  if (!base) throw new ctx.Bad("Ce modèle n'est pas dans la liste.");
  if (!okId(b.id) || typeof b.name !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(b.name)) throw new ctx.Bad("Nom invalide.");
  if (!Number.isInteger(b.steps) || !number(b.steps, 5, 5000) || !number(b.lr, 1e-6, 1e-3) || ![4, 8, 16, 32].includes(b.rank)) throw new ctx.Bad("Réglages hors limites.");
  if (!text(b.system, 2000) || !pairs(b.train, 20_000) || b.train.length < 4 || !pairs(b.test, 20_000)) throw new ctx.Bad("Données invalides.");
  return exclusive(async () => {
    if (!(await envReady())) throw new ctx.Bad("Installe d'abord les outils d'entraînement.", 409);
    const dir = join(RUNS(), b.id);
    if (existsSync(dir)) throw new ctx.Bad("Cet entraînement existe déjà.", 409);
    await needDisk(cached(base) ? 0 : base.download);
    await freeGpu(base.vram);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const pick = (l) => l.map(({ prompt, answer }) => ({ prompt, answer }));
    await save(join(dir, "job.json"), { id: b.id, name: b.name, base: base.id, hf: base.hf, revision: base.revision, batch: base.batch, checkpoint: base.checkpoint, steps: b.steps, lr: b.lr, rank: b.rank, system: b.system, train: pick(b.train), test: pick(b.test), at: new Date().toISOString() });
    await launch({ kind: "train", id: b.id, mark: dir, hub: await size(HUB()) }, PYTHON(), [join(SRC, "finetune.py"), "train", dir], pyEnv(base));
    return { ok: true };
  });
}

async function stop() {
  const job = await currentJob();
  if (!job) return { ok: true };
  await save(JOB(), { ...job, stopped: true });
  const kill = (s) => {
    try {
      process.kill(-job.pid, s); // the whole group: it was started detached
    } catch {}
  };
  kill("SIGTERM");
  for (let i = 0; i < 40 && alive(job); i++) await new Promise((r) => setTimeout(r, 500));
  if (alive(job)) (kill("SIGKILL"), await new Promise((r) => setTimeout(r, 500)));
  await currentJob();
  return { ok: true };
}

const known = async (id) => {
  const spec = okId(id) && (await json(join(RUNS(), id, "job.json")));
  if (!spec) throw new ctx.Bad("Entraînement introuvable.", 404);
  return { dir: join(RUNS(), id), spec, installed: inOllama(await json(join(RUNS(), id, "install.json"))) };
};
async function install(id) {
  const { dir, spec, installed } = await known(id);
  const base = BASES.find((x) => x.id === spec.base);
  if (!base || !existsSync(join(dir, "adapter")) || (await json(join(dir, "state.json")))?.status !== "done") throw new ctx.Bad("Cet entraînement n'est pas allé au bout.", 409);
  if (installed) throw new ctx.Bad("Ce modèle est déjà dans Ollama.", 409);
  const name = PREFIX + spec.name;
  return exclusive(async () => {
    const tags = await ollama("/api/tags");
    if (tags.models?.some((m) => m.name === `${name}:latest`)) throw new ctx.Bad(`Ollama a déjà un modèle « ${name} ».`, 409);
    await needDisk(base.download * 1.5);
    await rm(join(dir, "install.json"), { force: true });
    await save(join(dir, "install-job.json"), { name, ollama: OLLAMA });
    await launch({ kind: "install", id, mark: dir }, PYTHON(), [join(SRC, "finetune.py"), "install", dir], pyEnv(base));
    return { ok: true };
  });
}
/** Only ever removes a model that one of our runs installed. */
async function uninstall(id) {
  const { dir, installed } = await known(id);
  if (!installed) return { ok: true };
  if (!installed.startsWith(PREFIX)) throw new ctx.Bad("Ce modèle ne vient pas d'ici.", 403);
  await ollama("/api/delete", { model: installed }, { method: "DELETE", timeout: 30_000 }).catch((e) => {
    if (e.status !== 404) throw e;
  });
  await rm(join(dir, "install.json"), { force: true });
  return { ok: true };
}
async function remove(id) {
  const { dir } = await known(id);
  if ((await currentJob())?.id === id) throw new ctx.Bad("Arrête-le d'abord.", 409);
  await uninstall(id);
  await rm(dir, { recursive: true, force: true });
  return { ok: true };
}
async function ask(id, prompt) {
  const { installed } = await known(id);
  if (!installed) throw new ctx.Bad("Installe d'abord ce modèle dans Ollama.", 409);
  if (!text(prompt, 4000) || !prompt.trim()) throw new ctx.Bad("Question vide.");
  if ((await currentJob())?.kind === "train") throw new ctx.Bad("La carte graphique est prise par un entraînement.", 409);
  const t = Date.now();
  const r = await ollama("/api/chat", { model: installed, messages: [{ role: "user", content: prompt }], stream: false, keep_alive: "3m", options: { num_predict: 400 } }, { timeout: 120_000 });
  return { answer: r.message?.content?.trim() ?? "", ms: Date.now() - t };
}

/** The answer, or undefined when the path is not one of ours. */
export async function handle(method, path, query, readBody) {
  if (!path.startsWith("/lab/")) return undefined;
  if (method === "GET") return path === "/lab/state" ? state() : undefined;
  if (method !== "POST") return undefined;
  if (path === "/lab/setup") return setup();
  if (path === "/lab/stop") return stop();
  if (path === "/lab/train") return train((await readBody()) ?? {});
  const m = /^\/lab\/runs\/([0-9a-f-]{36})\/(stop|install|uninstall|delete|ask)$/.exec(path);
  if (!m) return undefined;
  if (m[2] === "ask") return ask(m[1], (await readBody())?.prompt);
  if (m[2] === "stop") {
    if ((await currentJob())?.id !== m[1]) return { ok: true };
    return stop();
  }
  return { install, uninstall, delete: remove }[m[2]](m[1]);
}
