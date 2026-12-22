// The machine: battery and power, what listens on the network, the intrusion logs, search in
// the notes, and the spoken briefing. Files are only read, except the battery limit.
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { open, readdir, readFile, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { stacksRoot } from "./docker.mjs";

let ctx;
let VOICE;
export function init(c) {
  ctx = c;
  VOICE = ctx.env.AGENT_VOICE_DIR ?? join(homedir(), ".local", "share", "nocturne-voice");
}
const text = async (p) => (await readFile(p, "utf8").catch(() => "")).trim();
const num = async (p) => {
  const t = await text(p);
  return t === "" ? null : Number(t);
};

/* ── Power ── */

const SUPPLY = "/sys/class/power_supply";
async function batteryDir() {
  const names = await readdir(SUPPLY).catch(() => []);
  const n = names.find((x) => /^BAT/.test(x));
  return n ? join(SUPPLY, n) : null;
}
const writable = (p) => {
  try {
    accessSync(p, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};
async function power() {
  const d = await batteryDir();
  const limit = d && join(d, "charge_control_end_threshold");
  const full = d && ((await num(join(d, "energy_full"))) ?? (await num(join(d, "charge_full"))));
  const design = d && ((await num(join(d, "energy_full_design"))) ?? (await num(join(d, "charge_full_design"))));
  const ac = (await readdir(SUPPLY).catch(() => [])).find((x) => /^(AC|ADP)/.test(x));
  const prof = await ctx.run("powerprofilesctl", ["get"], { timeout: 5000 });
  const all = await ctx.run("powerprofilesctl", ["list"], { timeout: 5000 });
  return {
    battery: d
      ? {
          level: await num(join(d, "capacity")),
          status: await text(join(d, "status")),
          cycles: await num(join(d, "cycle_count")),
          health: full && design ? full / design : null,
          limit: existsSync(limit) ? await num(limit) : null,
          limitWritable: existsSync(limit) && writable(limit),
        }
      : null,
    onMains: ac ? (await num(join(SUPPLY, ac, "online"))) === 1 : null,
    profile: prof.ok ? prof.stdout.trim() : null,
    profiles: all.ok ? [...all.stdout.matchAll(/^[* ] ([\w-]+):$/gm)].map((m) => m[1]) : [],
  };
}
async function setPower(b) {
  if (b.limit !== undefined) {
    if (!Number.isInteger(b.limit) || b.limit < 50 || b.limit > 100) throw new ctx.Bad("limit between 50 and 100");
    const d = await batteryDir();
    const f = d && join(d, "charge_control_end_threshold");
    if (!f || !existsSync(f)) throw new ctx.Bad("no charge limit on this machine", 404);
    if (!writable(f)) throw new ctx.Bad("the charge limit is not writable: run scripts/host-setup.sh", 403);
    writeFileSync(f, String(b.limit));
  }
  if (b.profile !== undefined) {
    const p = await power();
    if (!p.profiles.includes(b.profile)) throw new ctx.Bad("unknown profile");
    const r = await ctx.run("powerprofilesctl", ["set", b.profile], { timeout: 5000 });
    if (!r.ok) throw new ctx.Bad(r.stderr.trim().slice(0, 300) || "refused", 502);
  }
  return power();
}

/* ── Network ── */

async function listening() {
  const [ss, dk] = await Promise.all([
    ctx.run("ss", ["-H", "-tulnp"], { timeout: 5000 }),
    ctx.run("docker", ["ps", "--format", "{{.Names}}\t{{.Ports}}"], { timeout: 10_000 }),
  ]);
  const byPort = new Map();
  for (const l of dk.stdout.split("\n")) {
    const [name, ports] = l.split("\t");
    for (const m of (ports ?? "").matchAll(/:(\d+)(?:-(\d+))?->[\d-]+\/(tcp|udp)/g))
      for (let p = +m[1]; p <= +(m[2] ?? m[1]); p++) byPort.set(`${m[3]}:${p}`, name);
  }
  const out = new Map();
  for (const l of ss.stdout.split("\n")) {
    const f = l.trim().split(/\s+/);
    if (f.length < 5) continue;
    const proto = f[0];
    const i = f[4].lastIndexOf(":");
    const address = f[4].slice(0, i).replace(/^\[|\]$/g, "").replace(/%.*/, "");
    const port = Number(f[4].slice(i + 1));
    const reach = /^(127\.|::1$|::ffff:127\.)/.test(address)
      ? "local"
      : /^(0\.0\.0\.0|\*|::)$/.test(address)
        ? "all"
        : /^172\.(1[6-9]|2\d|3[01])\./.test(address)
          ? "docker"
          : /^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|fd7a:115c:)/.test(address)
            ? "tailscale"
            : "lan";
    // Throwaway client sockets of the browsers and of mDNS say nothing.
    if (proto === "udp" && port > 32768) continue;
    const who = byPort.get(`${proto}:${port}`) ?? /users:\(\("([^"]+)"/.exec(l)?.[1] ?? null;
    const k = `${proto}:${port}:${reach}`;
    if (!out.has(k)) out.set(k, { proto, port, reach, who, container: byPort.has(`${proto}:${port}`) });
  }
  return [...out.values()].sort((a, b) => a.port - b.port);
}

/** The last lines of a JSON-per-line log, without reading gigabytes. */
async function tailJson(file, bytes = 12_000_000) {
  if (!existsSync(file)) return null;
  const { size } = await stat(file);
  const h = await open(file, "r");
  try {
    const n = Math.min(size, bytes);
    const buf = Buffer.alloc(n);
    await h.read(buf, 0, n, size - n);
    const lines = buf.toString("utf8").split("\n");
    if (n < size) lines.shift();
    const out = [];
    for (const l of lines)
      if (l)
        try {
          out.push(JSON.parse(l));
        } catch {}
    return out;
  } finally {
    await h.close();
  }
}
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));
const bump = (m, k, by = 1) => k && m.set(k, (m.get(k) ?? 0) + by);

/** What the network sensor (Suricata) saw in the last day. */
async function traffic() {
  const ev = await tailJson(ctx.env.AGENT_SURICATA_LOG ?? join(stacksRoot(), "suricata", "logs", "eve.json"));
  if (!ev) return null;
  const since = Date.now() - 86_400_000;
  const [hosts, names, talkers, protos] = [new Map(), new Map(), new Map(), new Map()];
  const alerts = [];
  const hours = new Map();
  let last = null;
  for (const e of ev) {
    const t = Date.parse(e.timestamp);
    if (!(t >= since)) continue;
    last = e.timestamp;
    if (e.event_type === "stats") continue;
    bump(protos, e.event_type);
    const h = new Date(t).toISOString().slice(0, 13);
    if (!hours.has(h)) hours.set(h, { at: `${h}:00:00Z`, events: 0, alerts: 0 });
    hours.get(h).events++;
    if (e.event_type === "tls") (bump(hosts, e.tls?.sni), bump(talkers, e.src_ip));
    if (e.event_type === "http") bump(hosts, e.http?.hostname);
    if (e.event_type === "dns") bump(names, e.dns?.rrname ?? e.dns?.queries?.[0]?.rrname);
    if (e.event_type === "alert") {
      hours.get(h).alerts++;
      alerts.push({ at: e.timestamp, title: e.alert.signature, category: e.alert.category, severity: e.alert.severity, from: `${e.src_ip}`, to: `${e.dest_ip}:${e.dest_port ?? ""}` });
    }
  }
  // The same alert repeated is one line with a count.
  const groups = new Map();
  for (const a of alerts) {
    const k = `${a.title}|${a.from}`;
    const g = groups.get(k);
    if (g) (g.count++, (g.at = a.at), (g.to = a.to));
    else groups.set(k, { ...a, count: 1 });
  }
  return {
    last,
    hosts: top(hosts, 15),
    names: top(names, 15),
    talkers: top(talkers, 10),
    protocols: top(protos, 8),
    alerts: [...groups.values()].sort((a, b) => a.severity - b.severity || b.at.localeCompare(a.at)).slice(0, 60),
    hours: [...hours.values()].sort((a, b) => a.at.localeCompare(b.at)),
  };
}

/** Who knocked on the honeypot (Cowrie), what they tried. */
async function honeypot() {
  const ev = await tailJson(ctx.env.AGENT_COWRIE_LOG ?? join(stacksRoot(), "cowrie", "logs", "cowrie.json"));
  if (!ev) return null;
  const sessions = new Map();
  const [users, passwords, commands] = [new Map(), new Map(), new Map()];
  for (const e of ev) {
    const s = sessions.get(e.session) ?? { id: e.session, ip: e.src_ip, at: e.timestamp, tries: 0, inside: false, commands: [], files: [] };
    sessions.set(e.session, s);
    s.last = e.timestamp;
    if (e.eventid?.startsWith("cowrie.login")) {
      s.tries++;
      if (e.eventid.endsWith("success")) s.inside = true;
      bump(users, e.username);
      bump(passwords, e.password);
    }
    if (e.eventid === "cowrie.command.input" && e.input) (s.commands.length < 40 && s.commands.push(String(e.input).slice(0, 400)), bump(commands, String(e.input).slice(0, 200)));
    if (e.eventid === "cowrie.session.file_download") s.files.push(String(e.url ?? "").slice(0, 300));
  }
  const list = [...sessions.values()].filter((s) => s.ip).sort((a, b) => b.at.localeCompare(a.at));
  const ips = new Map();
  for (const s of list) bump(ips, s.ip);
  return { sessions: list.slice(0, 60), total: list.length, ips: top(ips, 12), users: top(users, 12), passwords: top(passwords, 12), commands: top(commands, 12) };
}

/* ── Search in text files (notes, code) under a root ── */

async function search(q) {
  const words = String(q.q ?? "").trim().slice(0, 100);
  if (words.length < 2) return [];
  const root = ctx.ROOTS.find((r) => r.label === (q.root ?? "Obsidian"));
  if (!root) return [];
  // Fixed strings, every word somewhere in the file: grep the first, then filter.
  const [first, ...rest] = words.split(/\s+/).sort((a, b) => b.length - a.length);
  const r = await ctx.run("grep", ["-rilF", "--include=*.md", "--exclude-dir=.obsidian", "--exclude-dir=.trash", "--exclude-dir=.nocturne-trash", "-e", first, "--", root.path], { timeout: 10_000 });
  const files = r.stdout.split("\n").filter(Boolean).slice(0, 400);
  const low = [first, ...rest].map((w) => w.toLowerCase());
  const hits = [];
  for (const f of files) {
    const body = await readFile(f, "utf8").catch(() => "");
    const l = body.toLowerCase();
    if (!low.every((w) => l.includes(w))) continue;
    const name = basename(f, ".md");
    const at = l.indexOf(low[0]);
    hits.push({
      path: f.slice(root.path.length + 1),
      title: name,
      excerpt: body.slice(Math.max(0, at - 50), at + 110).replace(/\s+/g, " ").trim(),
      score: low.filter((w) => name.toLowerCase().includes(w)).length * 10 + Math.min(5, l.split(low[0]).length - 1),
    });
  }
  // A note whose name matches counts even when its text does not hold the words.
  const n = await ctx.run("find", [root.path, "-name", ".*", "-prune", "-o", "-iname", `*${first.replace(/[*?[\]\\]/g, "")}*.md`, "-print"], { timeout: 10_000 });
  for (const f of n.stdout.split("\n").filter(Boolean)) {
    const path = f.slice(root.path.length + 1);
    if (!hits.some((h) => h.path === path) && low.every((w) => path.toLowerCase().includes(w))) hits.push({ path, title: basename(f, ".md"), excerpt: "", score: 12 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 20);
}

/* ── Spoken briefing (Piper, on this machine) ── */

const MODEL = "fr_FR-siwis-medium";
const piper = () => join(VOICE, "venv", "bin", "python");
const voiceReady = () => existsSync(piper()) && existsSync(join(VOICE, `${MODEL}.onnx`));
let installing = null;
async function installVoice() {
  mkdirSync(VOICE, { recursive: true });
  const uv = existsSync(join(homedir(), ".local/bin/uv")) ? join(homedir(), ".local/bin/uv") : "uv";
  for (const [cmd, args] of [
    [uv, ["venv", "--allow-existing", join(VOICE, "venv")]],
    [uv, ["pip", "install", "--python", piper(), "piper-tts==1.3.0"]],
    [piper(), ["-m", "piper.download_voices", MODEL, "--data-dir", VOICE]],
  ]) {
    const r = await ctx.run(cmd, args, { timeout: 900_000 });
    if (!r.ok) throw new Error(r.stderr.trim().slice(-500));
  }
}
async function speak(b) {
  if (typeof b.text !== "string" || !b.text.trim() || b.text.length > 20_000) throw new ctx.Bad("text required");
  if (!voiceReady()) throw new ctx.Bad("voice not installed", 409);
  const out = join(VOICE, `out-${process.pid}-${Date.now()}.wav`);
  try {
    await new Promise((res, rej) => {
      const p = spawn(piper(), ["-m", "piper", "-m", MODEL, "--data-dir", VOICE, "-f", out, "--sentence-silence", "0.35"], { stdio: ["pipe", "ignore", "pipe"] });
      let err = "";
      const t = setTimeout(() => p.kill(), 300_000);
      p.stderr.on("data", (d) => (err += d));
      p.on("error", rej);
      p.on("close", (c) => (clearTimeout(t), c === 0 ? res() : rej(new ctx.Bad(err.slice(-400) || "piper failed", 502))));
      p.stdin.end(b.text.replace(/\s*\n\s*/g, "\n"));
    });
    return { wav: (await readFile(out)).toString("base64"), size: statSync(out).size };
  } finally {
    await rm(out, { force: true });
  }
}

export async function handle(method, path, query, readBody) {
  if (method === "GET") {
    if (path === "/power") return power();
    if (path === "/net/listening") return listening();
    if (path === "/net/traffic") return { traffic: await traffic() };
    if (path === "/net/honeypot") return { honeypot: await honeypot() };
    if (path === "/search") return search(query);
    if (path === "/voice") return { ready: voiceReady(), installing: installing === true, error: typeof installing === "string" ? installing : null };
  }
  if (method === "POST") {
    if (path === "/power") return setPower(await readBody());
    if (path === "/voice/speak") return speak(await readBody());
    if (path === "/voice/install") {
      if (installing !== true && !voiceReady()) {
        installing = true;
        installVoice().then(
          () => (installing = null),
          (e) => (installing = String(e.message)),
        );
      }
      return { installing: installing === true };
    }
  }
  return undefined;
}
