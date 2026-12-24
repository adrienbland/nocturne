// The agent's training jobs, with a fake uv, a fake Python and a fake Ollama: no card, no download.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const root = mkdtempSync(join(tmpdir(), "nocturne-lab-"));
const [SRC, HOME] = [join(root, "src"), join(root, "home")];
class Bad extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
const script = (p: string, body: string) => (writeFileSync(p, `#!/bin/sh\n${body}\n`), chmodSync(p, 0o755));

// "train" writes a state then waits when asked to, "install" says it is done.
const PYTHON = `dir="$3"
if [ "$2" = export ]; then echo '{"status":"done","file":"nocturne-test-un.gguf","size":9,"progress":1}' > "$dir/export.json"; exit 0; fi
if [ "$2" = install ]; then echo '{"status":"done","name":"nocturne-test-un","progress":1}' > "$dir/install.json"; exit 0; fi
if grep -q '"name":"crash"' "$dir/job.json"; then exit 137; fi
echo '{"status":"running","phase":"training","step":1,"steps":5,"loss":[],"evalLoss":[],"answers":[],"startedAt":"2030-01-01T00:00:00Z"}' > "$dir/state.json"
if grep -q '"name":"long"' "$dir/job.json"; then sleep 60; fi
mkdir -p "$dir/adapter"
echo '{"status":"done","phase":"done","step":5,"steps":5,"loss":[{"step":5,"loss":0.5}],"evalLoss":[],"answers":[],"startedAt":"2030-01-01T00:00:00Z"}' > "$dir/state.json"`;

let usedMb = 7000;
const loaded = new Set(["big:latest"]);
const models = new Set(["mine:latest"]);
const DEV = join(root, "dev");
const NOTES = join(root, "notes");
const calls: { path: string; body: any }[] = [];
const ollama = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d)).on("end", () => {
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ path: req.url!, body });
    let out: unknown = {};
    if (req.url === "/api/ps") out = { models: [...loaded].map((name) => ({ name, size_vram: 5e9 })) };
    if (req.url === "/api/generate" && body.keep_alive === 0) (loaded.delete(body.model), (usedMb = 500));
    if (req.url === "/api/tags") out = { models: [...models].map((name) => ({ name })) };
    if (req.url === "/api/delete") models.delete(`${body.model}:latest`);
    if (req.url === "/api/chat" && body.stream) {
      const lp = (token: string, p: number) => ({ token, logprob: Math.log(p) });
      const parts = [{ message: { content: "Bon" }, logprobs: [{ ...lp("Bon", 0.8), top_logprobs: [lp("Bon", 0.8), lp("Sa", 0.1)] }] }, { message: { content: "jour" } }, { done: true, eval_count: 2, eval_duration: 5e8, done_reason: "stop" }];
      return void res.end(parts.map((p) => JSON.stringify(p)).join("\n") + "\n");
    }
    if (req.url === "/api/chat") out = { message: { content: " Bonjour. " } };
    res.setHeader("content-type", "application/json").end(JSON.stringify(out));
  });
});

let lab: any;
const post = (path: string, body: unknown = {}) => lab.handle("POST", path, new URLSearchParams(), async () => body);
const state = () => lab.handle("GET", "/lab/state");
const until = async (ok: (s: any) => unknown) => {
  for (let i = 0; i < 100; i++) {
    const s = await state();
    if (ok(s)) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("trop long");
};
const status = (code: number) => (e: any) => e.status === code;
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ prompt: `Question ${i}`, answer: `Réponse ${i}` }));
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const job = (n: number, name: string, o = {}) => ({ id: id(n), name, base: "smollm2-360m", steps: 5, lr: 2e-4, rank: 8, system: "", train: rows(8), test: rows(2), ...o });

before(async () => {
  mkdirSync(SRC);
  writeFileSync(join(SRC, "uv.lock"), "v1");
  writeFileSync(join(root, "python"), "");
  script(join(root, "python"), PYTHON);
  script(join(root, "uv"), `sleep 0.3; mkdir -p "$UV_PROJECT_ENVIRONMENT/bin"; cp "${root}/python" "$UV_PROJECT_ENVIRONMENT/bin/python"`);
  await new Promise<void>((r) => ollama.listen(0, "127.0.0.1", r));
  lab = await import(new URL("../../../agent/lab.mjs", import.meta.url).href);
  lab.init({
    Bad,
    DEV,
    ROOTS: [{ label: "Notes", path: NOTES }],
    git: async (repo: string, args: string[]) => ({ ok: true, stdout: execFileSync("git", ["-C", join(DEV, repo), ...args], { encoding: "utf8" }) }),
    env: { PATH: process.env.PATH, AGENT_LAB_DIR: SRC, AGENT_LAB_HOME: HOME, AGENT_UV: join(root, "uv"), AGENT_OLLAMA_URL: `http://127.0.0.1:${(ollama.address() as AddressInfo).port}` },
    // No systemd here: the job is started directly. The card is made up, "du" says one byte.
    run: async (cmd: string, args: string[]) => (cmd === "nvidia-smi" ? { ok: true, stdout: args[0]!.startsWith("--query-gpu") ? `Carte, 50, ${usedMb}, 8192, 12\n` : "41, 5000, /usr/bin/ollama\n42, 120, /opt/jeu/jeu, x\n" } : cmd === "du" ? { ok: true, stdout: "1\tx\n" } : { ok: false, stdout: "" }),
  });
});
after(async () => {
  await post("/lab/stop");
  ollama.close();
  rmSync(root, { recursive: true, force: true });
});

test("nothing can be trained before the tools are there, and their installation runs once", async () => {
  await assert.rejects(post("/lab/train", job(1, "test-un")), status(409));
  const both = await Promise.allSettled([post("/lab/setup"), post("/lab/setup")]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal((await state()).env.installing, true);
  const s = await until((s) => !s.env.installing);
  assert.equal(s.env.ready, true);
  await assert.rejects(post("/lab/setup"), status(409));
});

test("only listed models and values within bounds are accepted", async () => {
  for (const o of [{ base: "someone/else" }, { name: "../x" }, { name: "A b" }, { id: "../../etc" }, { steps: 1e6 }, { steps: 5.5 }, { lr: 1 }, { rank: 7 }, { train: rows(2) }, { train: [{ prompt: "", answer: "x" }] }])
    await assert.rejects(async () => post("/lab/train", job(1, "test-un", o)), status(400), JSON.stringify(o).slice(0, 60));
});

test("a training frees the card, runs alone and ends", async () => {
  await post("/lab/train", job(1, "test-un"));
  assert.ok(calls.some((c) => c.path === "/api/generate" && c.body.model === "big:latest" && c.body.keep_alive === 0));
  const run = (await until((s) => !s.job)).runs[0];
  assert.deepEqual([run.status, run.step, run.rows], ["done", 5, { train: 8, test: 2 }]);
  await assert.rejects(post("/lab/train", job(1, "test-un")), status(409));
});

test("a running training refuses a second one and stops cleanly", async () => {
  await post("/lab/train", job(2, "long"));
  await until((s) => s.runs.find((r: any) => r.id === id(2))?.step === 1);
  await assert.rejects(post("/lab/train", job(3, "autre")), status(409));
  await assert.rejects(post(`/lab/runs/${id(2)}/delete`), status(409));
  const { pid } = JSON.parse(readFileSync(join(HOME, "job.json"), "utf8"));
  await post(`/lab/runs/${id(2)}/stop`);
  const s = await state();
  assert.equal(s.job, null);
  assert.deepEqual([s.runs.find((r: any) => r.id === id(2)).status, s.runs.find((r: any) => r.id === id(2)).error], ["stopped", null]);
  assert.throws(() => process.kill(-pid, 0), "nothing of the job is left");
});

test("a training that was cut goes on, once there is something to go on from", async () => {
  await assert.rejects(post(`/lab/runs/${id(2)}/resume`), status(409));
  writeFileSync(join(HOME, "runs", id(2), "rest.pt"), "x");
  assert.equal((await state()).runs.find((r: any) => r.id === id(2)).resume, 1);
  await post(`/lab/runs/${id(2)}/resume`);
  const s = await state();
  assert.deepEqual([s.job.kind, s.runs.find((r: any) => r.id === id(2)).status], ["train", "running"]);
  await post(`/lab/runs/${id(2)}/stop`);
  await assert.rejects(post(`/lab/runs/${id(1)}/resume`), status(409), "a finished one has nothing to go on with");
});

test("the file to take elsewhere", async () => {
  await assert.rejects(post(`/lab/runs/${id(2)}/export`), status(409));
  await post(`/lab/runs/${id(1)}/export`);
  const s = await until((s) => !s.job);
  assert.match(s.runs.find((r: any) => r.id === id(1)).exported.file, /export\/nocturne-test-un\.gguf$/);
});

test("a training that dies without a word is told as failed", async () => {
  await post("/lab/train", job(4, "crash"));
  const run = (await until((s) => !s.job)).runs.find((r: any) => r.id === id(4));
  assert.equal(run.status, "failed");
  assert.match(run.error, /sans prévenir/);
});

const kernelThread = existsSync("/proc/2/cmdline") && readFileSync("/proc/2/cmdline", "utf8") === "";
test("a job is not lost while its launcher becomes the program", { skip: !kernelThread }, async () => {
  // Under systemd the command line reads empty for an instant: a kernel thread shows the same thing.
  const file = join(HOME, "job.json");
  writeFileSync(file, JSON.stringify({ kind: "train", id: id(1), pid: 2, mark: "x", at: "" }));
  assert.equal((await state()).job?.id, id(1));
  rmSync(file);
});

test("a full card is refused", async () => {
  usedMb = 7000;
  await assert.rejects(post("/lab/train", job(5, "plein")), (e: any) => e.status === 409 && /Go libres/.test(e.message));
  assert.ok(!existsSync(join(HOME, "runs", id(5))));
  usedMb = 500;
});

test("install, ask, delete: only our own model is ever removed", async () => {
  await assert.rejects(post(`/lab/runs/${id(4)}/install`), status(409));
  await assert.rejects(post(`/lab/runs/${id(1)}/ask`, { prompt: "Bonjour" }), status(409));
  await post(`/lab/runs/${id(1)}/install`);
  models.add("nocturne-test-un:latest");
  assert.equal((await until((s) => !s.job)).runs.find((r: any) => r.id === id(1)).installed, "nocturne-test-un");
  assert.equal((await post(`/lab/runs/${id(1)}/ask`, { prompt: "Bonjour" })).answer, "Bonjour.");
  await post(`/lab/runs/${id(1)}/delete`);
  assert.deepEqual([...models], ["mine:latest"]);
  assert.ok(!existsSync(join(HOME, "runs", id(1))));
  assert.equal(await lab.handle("POST", "/lab/runs/../../x/delete"), undefined);
});

test("a question answered word by word, with the words it hesitated between", async () => {
  const p = await post("/lab/play", { model: "mine", prompt: "Salut" });
  let got: any = { words: [], done: false };
  const words: any[] = [];
  while (!got.done) words.push(...(got = await lab.handle("GET", `/lab/play/${p.id}`, { from: String(words.length) })).words);
  assert.deepEqual(words, [{ t: "Bon", p: 0.8, alt: [["Bon", 0.8], ["Sa", 0.1]] }, { t: "jour" }]);
  assert.deepEqual([got.error, got.stats.tokens, got.stats.evalMs], [null, 2, 500]);
  await assert.rejects(post("/lab/play", { model: "../x", prompt: "Salut" }), status(400));
  await assert.rejects(async () => lab.handle("GET", `/lab/play/${id(9)}`, {}), status(404));
});

test("the card: who holds its memory, and giving it back", async () => {
  loaded.add("big:latest");
  const s = await state();
  assert.deepEqual(s.gpu.by.map((x: any) => [x.kind, x.name]), [["ollama", "ollama"], ["other", "jeu,x"]]);
  assert.equal(s.gpu.busy, 0.12);
  assert.equal(s.ollama.loaded[0].name, "big:latest");
  await post("/lab/unload");
  assert.equal((await state()).ollama.loaded.length, 0);
});

test("own commits and notes are read, and nothing outside the open folder", async () => {
  const git = (...a: string[]) => execFileSync("git", ["-C", join(DEV, "jeu"), "-c", "commit.gpgsign=false", ...a], { env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } });
  mkdirSync(join(DEV, "jeu"), { recursive: true });
  git("init", "-q");
  git("config", "user.email", "moi@example.com");
  git("config", "user.name", "Moi");
  const commit = (text: string, message: string, ...o: string[]) => (writeFileSync(join(DEV, "jeu", "a.txt"), text), git("add", "."), git("commit", "-q", "-m", message, ...o));
  commit("un\n", "feat: premier");
  commit("deux\n", "feat: d'un autre", "--author=Autre <autre@example.com>");
  const r = await lab.handle("GET", "/lab/commits", {});
  assert.deepEqual([r.repos, r.commits.map((c: any) => c.message)], [["jeu"], ["feat: premier"]]);
  assert.match(r.commits[0].patch, /\+un/);
  mkdirSync(join(NOTES, "Cours"), { recursive: true });
  writeFileSync(join(NOTES, "Cours", "Suites.md"), "---\ntags: [maths]\n---\nUne suite est une liste.");
  assert.deepEqual((await lab.handle("GET", "/lab/notes", { root: "Notes", folder: "" })).notes, [{ folder: "Cours", title: "Suites", head: "tags: [maths]", body: "Une suite est une liste." }]);
  await assert.rejects(lab.handle("GET", "/lab/notes", { root: "Notes", folder: "../home" }), status(400));
  symlinkSync(DEV, join(NOTES, "Dehors"));
  await assert.rejects(lab.handle("GET", "/lab/notes", { root: "Notes", folder: "Dehors" }), status(400));
  await assert.rejects(lab.handle("GET", "/lab/notes", { root: "Ailleurs" }), status(404));
});
