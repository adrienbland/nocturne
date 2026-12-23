// The containers, without "docker ps". Listing them makes containerd read every image again (seconds of
// processor for fifty containers, on every core); "docker inspect" of the same fifty is free. So the
// identifiers are kept, and asked again only when Docker says that a container came or went.
import { spawn } from "node:child_process";

let ctx;
export const init = (c) => (ctx = c);

/** Docker always says when a container comes or goes; this is for the day it does not. */
const KEEP = 10 * 60_000;
let ids = null;
let since = 0;
let asked = null;
let turn = 0;
let ear = null;
let heard = 0;

function listen() {
  if (ear || Date.now() - heard < 30_000) return;
  heard = Date.now();
  const me = (ear = spawn("docker", ["events", "--filter", "type=container", "--filter", "event=create", "--filter", "event=destroy", "--format", "{{.Action}}"], { env: ctx.env, stdio: ["ignore", "pipe", "ignore"] }));
  const lost = () => {
    if (ear === me) ear = null;
    forget();
  };
  me.on("error", lost);
  me.on("close", lost);
  me.stdout.on("data", forget);
  // It never keeps the agent alive, and does not outlive it.
  me.unref();
  me.stdout.unref();
  process.once("exit", () => me.kill());
}
function forget() {
  ids = null;
  turn++;
}

async function list() {
  listen();
  if (ids && Date.now() - since < KEEP) return ids;
  // One listing at a time, whoever asks; but never the answer to a question older than the last change.
  if (asked?.turn === turn) return asked.p;
  const mine = turn;
  const p = (async () => {
    const ps = () => ctx.run("docker", ["ps", "-aq", "--no-trunc"], { timeout: 30_000 });
    // "ps" itself fails when a container goes away while it lists them: asked a second time then.
    let r = await ps();
    if (!r.ok) r = await ps();
    if (!r.ok) throw new ctx.Bad((r.stderr || "docker failed").trim().slice(0, 1500), 502);
    const got = r.stdout.split("\n").filter(Boolean);
    // Kept only if someone listens for what comes next, and has had the time to begin.
    if (ear && Date.now() - heard > 3000 && turn === mine) ((ids = got), (since = Date.now()));
    return got;
  })();
  asked = { turn: mine, p };
  try {
    return await p;
  } finally {
    if (asked?.p === p) asked = null;
  }
}

/** Every container, as "docker inspect" tells it. */
export async function inspectAll() {
  const all = await list();
  if (!all.length) return [];
  const r = await ctx.run("docker", ["inspect", "--type", "container", ...all], { timeout: 30_000 });
  // One that left meanwhile makes inspect fail, but the others are still printed.
  if (!r.ok) forget();
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new ctx.Bad("docker inspect failed", 502);
  }
}

const ago = (iso, now) => {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  const [n, unit] = s < 120 ? [s, "second"] : s < 7200 ? [s / 60, "minute"] : s < 172_800 ? [s / 3600, "hour"] : s < 1_209_600 ? [s / 86_400, "day"] : s < 5_184_000 ? [s / 604_800, "week"] : s < 63_072_000 ? [s / 2_592_000, "month"] : [s / 31_536_000, "year"];
  return `${Math.floor(n)} ${unit}${Math.floor(n) === 1 ? "" : "s"}`;
};
/** The words of the STATUS column of "docker ps". */
export function statusOf(st, now = Date.now()) {
  const health = st.Health?.Status;
  if (st.Status === "restarting") return `Restarting (${st.ExitCode}) ${ago(st.FinishedAt, now)} ago`;
  if (st.Status === "paused") return `Up ${ago(st.StartedAt, now)} (Paused)`;
  if (st.Running) return `Up ${ago(st.StartedAt, now)}${health && health !== "none" ? ` (${health === "starting" ? "health: starting" : health})` : ""}`;
  if (st.Status === "exited") return `Exited (${st.ExitCode}) ${ago(st.FinishedAt, now)} ago`;
  return st.Status.charAt(0).toUpperCase() + st.Status.slice(1);
}
/** What "docker ps -a" shows of each. */
export const rows = async () =>
  (await inspectAll()).map((c) => ({
    id: c.Id,
    name: c.Name.slice(1),
    image: c.Config.Image,
    state: c.State.Status,
    status: statusOf(c.State),
    ports: Object.entries(c.NetworkSettings?.Ports ?? {})
      .flatMap(([p, binds]) => (binds?.length ? binds.map((b) => `${b.HostIp || "0.0.0.0"}:${b.HostPort}->${p}`) : [p]))
      .join(", "),
    labels: c.Config.Labels ?? {},
  }));
