// Nocturne's code runner. The only piece that talks to Docker: it takes {lang, files, entry, stdin}
// and runs them in a throwaway container with fixed images and fixed limits. No user input ever
// becomes a docker flag. Reached only from Nocturne, on the compose network, with a shared token.
import { spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const TOKEN = process.env.RUNNER_TOKEN ?? "";
if (TOKEN.length < 32) throw new Error("RUNNER_TOKEN missing or too short");

const LANGS = {
  python: { image: "python:3.12-slim", cmd: ["python3", "-u"] },
  node: { image: "node:22-slim", cmd: ["node"] },
  bash: { image: "debian:bookworm-slim", cmd: ["bash"] },
  powershell: { image: "mcr.microsoft.com/powershell:lts-debian-12", cmd: ["pwsh", "-NoLogo", "-NoProfile", "-NonInteractive", "-File"] },
};
const TIMEOUT_MS = 20_000;
const MAX_OUT = 100_000;
const MAX_BODY = 1_000_000;
const MAX_RUNNING = 2;
let running = 0;

/** A minimal ustar archive of the files (regular files only, paths checked beforehand). */
function tar(files) {
  const blocks = [];
  const enc = new TextEncoder();
  for (const [path, content] of Object.entries(files)) {
    const data = Buffer.from(content, "utf8");
    const h = Buffer.alloc(512);
    const name = enc.encode(path);
    if (name.length > 100) {
      const cut = path.lastIndexOf("/", 155);
      h.write(path.slice(cut + 1), 0, 100, "utf8");
      h.write(path.slice(0, cut), 345, 155, "utf8");
    } else h.write(path, 0, 100, "utf8");
    h.write("0000644\0", 100);
    h.write("0000000\0", 108);
    h.write("0000000\0", 116);
    h.write(data.length.toString(8).padStart(11, "0") + "\0", 124);
    h.write(
      Math.floor(Date.now() / 1000)
        .toString(8)
        .padStart(11, "0") + "\0",
      136,
    );
    h.write("        ", 148);
    h.write("0", 156);
    h.write("ustar\0" + "00", 257);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

const safePath = (p) =>
  typeof p === "string" &&
  p.length > 0 &&
  p.length <= 240 &&
  !p.startsWith("/") &&
  !p.split("/").some((s) => s === ".." || s === "" || s === ".") &&
  !/[\0\\]/.test(p);

function validate(b) {
  if (!b || typeof b !== "object") return "bad body";
  if (!Object.hasOwn(LANGS, b.lang)) return "unknown language";
  if (!b.files || typeof b.files !== "object") return "no files";
  const entries = Object.entries(b.files);
  if (!entries.length || entries.length > 200) return "1 to 200 files";
  for (const [p, c] of entries) if (!safePath(p) || typeof c !== "string") return `bad file: ${String(p).slice(0, 60)}`;
  if (!safePath(b.entry) || !Object.hasOwn(b.files, b.entry)) return "bad entry";
  if (b.stdin !== undefined && (typeof b.stdin !== "string" || b.stdin.length > 100_000)) return "bad stdin";
  return null;
}

function run(b) {
  return new Promise((resolve) => {
    const lang = LANGS[b.lang];
    const name = `nocturne-run-${randomUUID()}`;
    const files = { ...b.files, ".nocturne-stdin": b.stdin ?? "" };
    const args = [
      "run",
      "--rm",
      "-i",
      "--name",
      name,
      "--label",
      "nocturne.run=1",
      "--pull",
      "never",
      "--network",
      "none",
      "--read-only",
      "--tmpfs",
      "/tmp:rw,size=64m,mode=1777",
      "--user",
      "65534:65534",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--memory",
      "384m",
      "--memory-swap",
      "384m",
      "--cpus",
      "1",
      "--pids-limit",
      "128",
      "--ulimit",
      "nofile=256:256",
      "--ulimit",
      "fsize=33554432",
      "-e",
      "HOME=/tmp",
      "-e",
      "PYTHONDONTWRITEBYTECODE=1",
      "-e",
      "DOTNET_CLI_TELEMETRY_OPTOUT=1",
      "-e",
      "POWERSHELL_TELEMETRY_OPTOUT=1",
      "-e",
      "NO_COLOR=1",
      "-e",
      "TERM=dumb",
      "-w",
      "/tmp",
      lang.image,
      "sh",
      "-c",
      'mkdir w && tar -xf - -C w && cd w && exec "$@" < .nocturne-stdin',
      "sh",
      ...lang.cmd,
      b.entry,
    ];
    const started = Date.now();
    const p = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    let truncated = false;
    const take = (cur, chunk) => {
      if (cur.length >= MAX_OUT) return ((truncated = true), cur);
      const next = cur + chunk.toString("utf8");
      if (next.length > MAX_OUT) truncated = true;
      return next.slice(0, MAX_OUT);
    };
    p.stdout.on("data", (c) => (out = take(out, c)));
    p.stderr.on("data", (c) => (err = take(err, c)));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      spawn("docker", ["kill", name], { stdio: "ignore" });
    }, TIMEOUT_MS);
    p.on("close", (code) => {
      clearTimeout(timer);
      // Colour codes (PowerShell errors) would show as noise in the page.
      const plain = (x) => x.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
      resolve({ exitCode: code, stdout: plain(out), stderr: plain(err), timedOut, truncated, ms: Date.now() - started });
    });
    p.stdin.on("error", () => {});
    p.stdin.end(tar(files));
  });
}

const authOk = (h) => {
  const got = Buffer.from(String(h ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && timingSafeEqual(got, want);
};

createServer((req, res) => {
  const send = (code, body) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(body)));
  if (req.method === "GET" && req.url === "/health") return send(200, { ok: true, langs: Object.keys(LANGS) });
  if (req.method !== "POST" || req.url !== "/run") return send(404, { error: "not found" });
  if (!authOk(req.headers.authorization)) return send(401, { error: "unauthorized" });
  let size = 0;
  const chunks = [];
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_BODY) return (send(413, { error: "too big" }), req.destroy());
    chunks.push(c);
  });
  req.on("end", async () => {
    if (size > MAX_BODY) return;
    let b;
    try {
      b = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return send(400, { error: "bad json" });
    }
    const bad = validate(b);
    if (bad) return send(400, { error: bad });
    if (running >= MAX_RUNNING) return send(429, { error: "busy" });
    running++;
    try {
      send(200, await run(b));
    } catch (e) {
      send(500, { error: String(e?.message ?? e) });
    } finally {
      running--;
    }
  });
}).listen(8080, () => console.log("runner on :8080"));

// Leftovers from a crash: kill any sandbox older than a minute.
setInterval(() => {
  const p = spawn("docker", ["ps", "-q", "--filter", "label=nocturne.run=1", "--filter", "status=running", "--format", "{{.ID}} {{.RunningFor}}"]);
  let s = "";
  p.stdout.on("data", (c) => (s += c));
  p.on("close", () => {
    for (const line of s.split("\n")) {
      const [id, ...when] = line.split(" ");
      if (id && /minute|hour|day/.test(when.join(" "))) spawn("docker", ["kill", id], { stdio: "ignore" });
    }
  });
}, 30_000).unref();
