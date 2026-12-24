// Fine-tuning of small models on this machine's graphics card (see lab/finetune.py).
// One job at a time, from a fixed list of models and with checked numbers. A job runs in its own
// process, outside the agent's service, and tells where it is in a file: the agent can restart.
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, open, readFile, readdir, realpath, rename, rm, statfs, writeFile } from "node:fs/promises";
import { cpus, homedir, loadavg } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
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
  const file = join(RUNS(), job.id, { train: "state.json", install: "install.json", export: "export.json" }[job.kind]);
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
  const r = await ctx.run("nvidia-smi", ["--query-gpu=name,temperature.gpu,memory.used,memory.total,utilization.gpu,power.draw", "--format=csv,noheader,nounits"], { timeout: 5000 });
  if (!r.ok) return null;
  const [name, temp, usedMb, total, busy, watts] = r.stdout.trim().split("\n")[0].split(",").map((x) => x.trim());
  return { name, temp: +temp, used: +usedMb * 1048576, total: +total * 1048576, busy: (+busy || 0) / 100, watts: +watts || null };
}
/** Who holds the card's memory: our own training, Ollama, or another program by its name. */
async function holders(job) {
  const r = await ctx.run("nvidia-smi", ["--query-compute-apps=pid,used_memory,process_name", "--format=csv,noheader,nounits"], { timeout: 5000 });
  if (!r.ok) return [];
  return r.stdout
    .trim()
    .split("\n")
    .map((l) => l.split(",").map((x) => x.trim()))
    .filter((c) => c.length >= 3 && +c[0] && !c[2].startsWith("[")) // a program that is ending has no name any more
    .map(([pid, mb, ...name]) => {
      const cmd = name.join(",");
      const kind = +pid === job?.pid || cmd === PYTHON() ? "lab" : /ollama|llama/i.test(cmd) ? "ollama" : "other";
      return { kind, name: basename(cmd).slice(0, 60), used: (+mb || 0) * 1048576 };
    });
}
/** The energy-saving profile keeps the processor slow: a training then takes several times longer. */
const saving = () => readFile("/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference", "utf8").then((t) => t.trim() === "power", () => false);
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
/** What Ollama keeps ready, and where: `gpu` is the part of the model on the card. */
const loadedModels = () =>
  ollama("/api/ps").then(
    (r) => ({ up: true, loaded: (r.models ?? []).map((m) => ({ name: m.name, size: m.size ?? 0, gpu: m.size_vram ?? 0, until: m.expires_at ?? null })) }),
    () => ({ up: false, loaded: [] }),
  );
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
  const [spec, st, ins, exp] = await Promise.all(["job.json", "state.json", "install.json", "export.json"].map((f) => json(join(dir, f))));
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
    heat: st?.heat ?? [],
    paused: mine === "train" ? (st?.paused ?? null) : null,
    exam: mine === "train" && !!st?.exam,
    examDone: st?.examDone ?? 0,
    examTotal: st?.examTotal ?? 0,
    seen: st?.seen ?? 0,
    speed: mine === "train" ? (st?.speed ?? null) : null,
    arch: st?.arch ?? null,
    change: st?.change ?? null,
    reading: mine === "train" ? (st?.reading ?? null) : null,
    kept: st?.kept ?? null,
    system: spec.system,
    startedAt: st?.startedAt ?? spec.at,
    endedAt: st?.endedAt ?? null,
    installed: !mine ? inOllama(ins) : null,
    installing: mine === "install" ? (ins?.name ?? PREFIX + spec.name) : null,
    installProgress: mine === "install" ? (ins?.progress ?? 0) : 0,
    installError: !mine && ins?.status === "failed" ? ins.error : null,
    track: st?.track ?? [],
    hard: st?.hard ?? [],
    sure: st?.sure ?? [],
    pace: st?.pace ?? null,
    // What was learned before the cut is on the disk.
    resume: !mine && (st?.status === "stopped" || st?.status === "failed") && existsSync(join(dir, "rest.pt")) ? (st.resume ?? st.step ?? 0) : null,
    exported: !mine && exp?.status === "done" && exp.file ? { file: join(dir, "export", exp.file).replace(`${homedir()}/`, "~/"), size: exp.size } : null,
    exportError: !mine && exp?.status === "failed" ? exp.error : null,
    exportProgress: mine === "export" ? (exp?.progress ?? 0) : 0,
    size: await size(dir),
  };
}

async function state() {
  const job = await currentJob();
  const ids = existsSync(RUNS()) ? (await readdir(RUNS())).filter(okId) : [];
  const [ready, g, by, eco, free, ps, info, setup, runs] = await Promise.all([
    envReady(),
    gpu(),
    holders(job),
    saving(),
    diskFree(),
    loadedModels(),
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
    gpu: g && { ...g, by },
    load: Math.min(1, loadavg()[0] / cpus().length),
    eco,
    diskFree: free,
    ollama: ps,
    bases: BASES.map((b) => ({ id: b.id, label: b.label, params: b.params, download: b.download, vram: b.vram, licence: b.licence, cached: cached(b) })),
    job: job && {
      kind: job.kind,
      id: job.id ?? "",
      name: run?.name ?? "",
      progress: installing ? Math.min(0.98, done / SETUP.disk) : job.kind === "install" ? (run?.installProgress ?? 0) : job.kind === "export" ? (run?.exportProgress ?? 0) : run?.fetched !== undefined ? run.fetched : run?.steps ? run.step / run.steps : 0,
    },
    runs: list.map(({ installProgress, exportProgress, fetched, ...r }) => r),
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
  if (b.gentle !== undefined && typeof b.gentle !== "boolean") throw new ctx.Bad("Réglages hors limites.");
  if (!text(b.system, 4000) || !pairs(b.train, 20_000) || b.train.length < 4 || !pairs(b.test, 20_000)) throw new ctx.Bad("Données invalides.");
  return exclusive(async () => {
    if (!(await envReady())) throw new ctx.Bad("Installe d'abord les outils d'entraînement.", 409);
    const dir = join(RUNS(), b.id);
    if (existsSync(dir)) throw new ctx.Bad("Cet entraînement existe déjà.", 409);
    await needDisk(cached(base) ? 0 : base.download);
    await freeGpu(base.vram);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const pick = (l) => l.map(({ prompt, answer }) => ({ prompt, answer }));
    await save(join(dir, "job.json"), { id: b.id, name: b.name, base: base.id, hf: base.hf, revision: base.revision, batch: base.batch, checkpoint: base.checkpoint, steps: b.steps, lr: b.lr, rank: b.rank, gentle: !!b.gentle, system: b.system, train: pick(b.train), test: pick(b.test), at: new Date().toISOString() });
    await launch({ kind: "train", id: b.id, mark: dir, hub: await size(HUB()) }, PYTHON(), [join(SRC, "finetune.py"), "train", dir], pyEnv(base));
    return { ok: true };
  });
}

/** Goes on with a training that was cut, from the last thing it kept. */
async function resume(id) {
  const { dir, spec } = await known(id);
  const base = BASES.find((x) => x.id === spec.base);
  const st = await json(join(dir, "state.json"));
  if (!base || !["stopped", "failed"].includes(st?.status) || !existsSync(join(dir, "rest.pt"))) throw new ctx.Bad("Il n'y a rien à reprendre pour cet entraînement.", 409);
  return exclusive(async () => {
    if (!(await envReady())) throw new ctx.Bad("Installe d'abord les outils d'entraînement.", 409);
    await freeGpu(base.vram);
    await save(join(dir, "state.json"), { ...st, status: "running", phase: "loading", error: null, endedAt: null });
    await launch({ kind: "train", id, mark: dir, hub: await size(HUB()) }, PYTHON(), [join(SRC, "finetune.py"), "train", dir], pyEnv(base));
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
/** One file to take elsewhere: llama.cpp reads it, and Ollama with the Modelfile beside it. */
async function takeOut(id) {
  const { dir, spec } = await known(id);
  const base = BASES.find((x) => x.id === spec.base);
  if (!base || !existsSync(join(dir, "adapter")) || (await json(join(dir, "state.json")))?.status !== "done") throw new ctx.Bad("Cet entraînement n'est pas allé au bout.", 409);
  return exclusive(async () => {
    await needDisk(base.download);
    await rm(join(dir, "export.json"), { force: true });
    await save(join(dir, "export-job.json"), { name: PREFIX + spec.name });
    await launch({ kind: "export", id, mark: dir }, PYTHON(), [join(SRC, "finetune.py"), "export", dir], pyEnv(base));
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
  return chat({ model: installed, prompt, maxTokens: 400 });
}

/* ── Talking to the models ── */

const okModel = (s) => typeof s === "string" && /^[\w.:/-]{1,120}$/.test(s) && !s.includes("..");
async function readyToTalk(b) {
  if (!okModel(b.model)) throw new ctx.Bad("Modèle inconnu.");
  if (!text(b.prompt, 30_000) || !b.prompt.trim()) throw new ctx.Bad("Question vide.");
  if (b.system !== undefined && !text(b.system, 8000)) throw new ctx.Bad("Consigne trop longue.");
  if ((await currentJob())?.kind === "train") throw new ctx.Bad("La carte graphique est prise par un entraînement.", 409);
}
const question = (b, stream) => ({
  model: b.model,
  messages: [...(b.system ? [{ role: "system", content: b.system }] : []), { role: "user", content: b.prompt }],
  stream,
  think: false,
  keep_alive: "10m",
  options: { num_predict: number(b.maxTokens, 1, 1000) ? Math.round(b.maxTokens) : 400, ...(number(b.temperature, 0, 2) ? { temperature: b.temperature } : {}) },
});
/** One whole answer. */
async function chat(b) {
  await readyToTalk(b);
  const t = Date.now();
  const r = await ollama("/api/chat", question(b, false), { timeout: number(b.timeout, 500, 300_000) ? b.timeout : 120_000 });
  return { answer: r.message?.content?.trim() ?? "", ms: Date.now() - t, tokens: r.eval_count ?? 0, evalMs: Math.round((r.eval_duration ?? 0) / 1e6), loadMs: Math.round((r.load_duration ?? 0) / 1e6) };
}

/**
 * An answer word by word. Ollama streams to us; the hub comes back to read what is new, and waits
 * here a moment when there is nothing yet.
 */
const plays = new Map();
async function play(b) {
  await readyToTalk(b);
  for (const [k, p] of plays) if (p.done && Date.now() - p.at > 60_000) plays.delete(k);
  if ([...plays.values()].filter((p) => !p.done).length >= 4) throw new ctx.Bad("Trop de réponses à la fois.", 429);
  const id = randomUUID();
  const p = { at: Date.now(), words: [], done: false, error: null, stats: null, stop: new AbortController(), wake: [] };
  plays.set(id, p);
  const tell = () => p.wake.splice(0).forEach((f) => f());
  void (async () => {
    try {
      const r = await fetch(`${OLLAMA}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...question(b, true), logprobs: true, top_logprobs: 5 }),
        signal: AbortSignal.any([p.stop.signal, AbortSignal.timeout(300_000)]),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Ollama ${r.status}`);
      let rest = "";
      const dec = new TextDecoder();
      for await (const part of r.body) {
        rest += dec.decode(part, { stream: true });
        const lines = rest.split("\n");
        rest = lines.pop();
        for (const l of lines) {
          if (!l.trim()) continue;
          const d = JSON.parse(l);
          if (d.error) throw new Error(d.error);
          if (d.message?.content || d.logprobs?.length) {
            const lp = d.logprobs?.[0];
            const prob = (x) => Math.round(Math.exp(x.logprob) * 1000) / 1000;
            p.words.push({ t: d.message?.content ?? "", ...(lp ? { p: prob(lp), alt: (lp.top_logprobs ?? []).map((x) => [x.token, prob(x)]) } : {}) });
          }
          if (d.done) p.stats = { tokens: d.eval_count ?? p.words.length, evalMs: Math.round((d.eval_duration ?? 0) / 1e6), loadMs: Math.round((d.load_duration ?? 0) / 1e6), promptMs: Math.round((d.prompt_eval_duration ?? 0) / 1e6), cut: d.done_reason === "length" };
          tell();
        }
      }
    } catch (e) {
      p.error = p.stop.signal.aborted ? null : e.cause?.code === "ECONNREFUSED" ? "Ollama ne répond pas." : String(e.message).slice(0, 300);
    } finally {
      ((p.done = true), (p.at = Date.now()), tell());
    }
  })();
  return { id };
}
async function playMore(id, from) {
  const p = plays.get(id);
  if (!p) throw new ctx.Bad("Cette réponse n'existe plus.", 404);
  if (p.words.length <= from && !p.done)
    await new Promise((r) => {
      const t = setTimeout(r, 10_000);
      p.wake.push(() => (clearTimeout(t), r()));
    });
  return { words: p.words.slice(from), done: p.done, error: p.error, stats: p.stats };
}

async function models() {
  const r = await ollama("/api/tags");
  return { models: (r.models ?? []).map((m) => ({ name: m.name.replace(/:latest$/, ""), size: m.size ?? 0, params: m.details?.parameter_size ?? "", quant: m.details?.quantization_level ?? "" })).sort((a, b) => a.size - b.size) };
}
/** Ollama forgets what it kept ready; it takes it again when asked something. */
async function unload() {
  const { loaded } = await loadedModels();
  for (const m of loaded) await ollama("/api/generate", { model: m.name, keep_alive: 0 }, { timeout: 20_000 });
  return { ok: true, freed: loaded.reduce((s, m) => s + m.gpu, 0) };
}

/* ── Reading what the examples are made of ── */

/** The person's own commits (Git's name on this machine), newest first, with the start of what changed. */
async function commits(q) {
  const names = (await readdir(ctx.DEV, { withFileTypes: true })).filter((d) => d.isDirectory() && existsSync(join(ctx.DEV, d.name, ".git"))).map((d) => d.name);
  const wanted = q.repo ? names.filter((n) => n === q.repo) : names;
  const per = Math.max(20, Math.min(400, Number(q.n) || 150));
  const out = [];
  const left = wanted.filter((n) => /^(?!\.{1,2}$)[\w.-]+$/.test(n)).slice(0, 60);
  // Generated files say nothing of why, and weigh the most.
  const skip = ["*.lock", "*lock.json", "*lock.yaml", "*.min.*", "*.map", "*.svg", "*.csv", "*.ipynb"].map((g) => `:(exclude,glob)**/${g}`);
  const read = async () => {
    for (let repo; (repo = left.shift()); ) {
      const me = (await ctx.git(repo, ["config", "user.email"])).stdout.trim();
      if (!me) continue;
      const r = await ctx.git(repo, ["log", "--no-merges", "--fixed-strings", `--author=<${me}>`, "-n", String(per), "--format=%x1e%H%x1f%aI%x1f%B%x1f", "--patch", "--unified=0", "--no-ext-diff", "--no-textconv", "--no-renames", "--", ".", ...skip], { timeout: 60_000 });
      for (const part of r.stdout.split("\x1e")) {
        const [hash, date, message, patch] = part.split("\x1f");
        if (patch?.trim() && message?.trim()) out.push({ repo, hash, date, message: message.trim(), patch: patch.trim().slice(0, 40_000) });
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, read));
  // What the hub accepts in one answer stays reasonable.
  let room = 12_000_000;
  return { repos: names, commits: out.sort((a, b) => (a.date < b.date ? 1 : -1)).filter((c) => (room -= c.patch.length) > 0) };
}

/** Markdown notes of one allowed folder: where they are, their tags, the start of their text. */
async function notes(q) {
  const root = ctx.ROOTS.find((r) => r.label === q.root);
  if (!root) throw new ctx.Bad("Ce dossier n'est pas ouvert sur le serveur.", 404);
  // Judged by where it really is: a linked folder may lead out.
  const inside = (p) => p === root.path || p.startsWith(`${root.path}/`);
  const asked = resolve(root.path, q.folder ?? "");
  if (!inside(asked)) throw new ctx.Bad("Dossier invalide.");
  const from = await realpath(asked).catch(() => null);
  if (!from) return { notes: [] };
  if (!inside(from)) throw new ctx.Bad("Dossier invalide.");
  const out = [];
  // A search reads further than an example does.
  const most = Math.max(1600, Math.min(8000, Number(q.chars) || 0));
  const walk = async (dir, depth) => {
    if (depth > 7 || out.length >= 3000) return;
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      if (e.isDirectory()) await walk(join(dir, e.name), depth + 1);
      else if (e.name.endsWith(".md") && out.length < 3000) {
        const raw = await readFile(join(dir, e.name), "utf8").catch(() => "");
        if (raw.length > 200_000) continue;
        const [, head = "", body = raw] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw) ?? [];
        out.push({ folder: relative(root.path, dir), title: e.name.slice(0, -3), head: head.slice(0, 1500), body: body.trim().slice(0, most) });
      }
    }
  };
  await walk(from, 0);
  return { notes: out };
}

/** The answer, or undefined when the path is not one of ours. */
export async function handle(method, path, query, readBody) {
  if (!path.startsWith("/lab/")) return undefined;
  if (method === "GET") {
    if (path === "/lab/state") return state();
    if (path === "/lab/ollama") return models();
    if (path === "/lab/commits") return commits(query);
    if (path === "/lab/notes") return notes(query);
    const p = /^\/lab\/play\/([0-9a-f-]{36})$/.exec(path);
    return p ? playMore(p[1], Math.max(0, Number(query.from) || 0)) : undefined;
  }
  if (method !== "POST") return undefined;
  if (path === "/lab/setup") return setup();
  if (path === "/lab/stop") return stop();
  if (path === "/lab/train") return train((await readBody()) ?? {});
  if (path === "/lab/chat") return chat((await readBody()) ?? {});
  if (path === "/lab/play") return play((await readBody()) ?? {});
  if (path === "/lab/unload") return unload();
  const p = /^\/lab\/play\/([0-9a-f-]{36})\/stop$/.exec(path);
  if (p) return (plays.get(p[1])?.stop.abort(), { ok: true });
  const m = /^\/lab\/runs\/([0-9a-f-]{36})\/(stop|resume|install|uninstall|export|delete|ask)$/.exec(path);
  if (!m) return undefined;
  if (m[2] === "ask") return ask(m[1], (await readBody())?.prompt);
  if (m[2] === "stop") {
    if ((await currentJob())?.id !== m[1]) return { ok: true };
    return stop();
  }
  return { resume, install, uninstall, export: takeOut, delete: remove }[m[2]](m[1]);
}
