// A picture of one of the web apps of the machine, taken with the Chrome that is installed there.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let ctx;
let CHROME;
let HOST;
export function init(c) {
  ctx = c;
  // Where the previews listen, not the name shown to the user (AGENT_PREVIEW_HOST may point elsewhere).
  HOST = c.env.AGENT_PREVIEW_BIND || "127.0.0.1";
  if (HOST === "0.0.0.0") HOST = "127.0.0.1";
  CHROME = [c.env.AGENT_CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
}

let turn = Promise.resolve();
/** `url`, or the `port` of a preview. */
async function shoot({ url, port, width, height }) {
  if (Number.isInteger(port) && port > 0 && port < 65536) url = `http://${HOST}:${port}`;
  if (!CHROME) throw new ctx.Bad("Chrome n'est pas installé sur le serveur.", 503);
  let u;
  try {
    u = new URL(String(url));
  } catch {
    throw new ctx.Bad("Bad address.");
  }
  if (!/^https?:$/.test(u.protocol)) throw new ctx.Bad("Bad address.");
  // Chrome would gladly photograph its own error page.
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000), redirect: "manual" });
    await r.body?.cancel();
  } catch {
    throw new ctx.Bad("Cette app ne répond pas.", 502);
  }
  const size = (v, d) => Math.min(2000, Math.max(300, Number(v) || d));
  const dir = mkdtempSync(join(tmpdir(), "nct-shot-"));
  try {
    const out = join(dir, "page.png");
    // A new empty profile each time: nobody's session is in the picture.
    const r = await ctx.run(
      CHROME,
      ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--mute-audio", `--user-data-dir=${join(dir, "profile")}`, `--window-size=${size(width, 1280)},${size(height, 800)}`, "--virtual-time-budget=8000", `--screenshot=${out}`, u.href],
      { timeout: 45_000 },
    );
    if (!existsSync(out)) throw new ctx.Bad(r.stderr?.trim().split("\n").at(-1)?.slice(0, 200) || "La page n'a pas pu être photographiée.", 502);
    return { url: u.href, png: readFileSync(out).toString("base64") };
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

export async function handle(method, path, _query, readBody) {
  if (method !== "POST" || path !== "/shot") return undefined;
  const body = await readBody();
  // One at a time: a browser is heavy.
  const mine = turn.then(() => shoot(body));
  turn = mine.catch(() => undefined);
  return mine;
}
