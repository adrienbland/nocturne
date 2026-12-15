import type Database from "better-sqlite3";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A small HTTP "browser" for school single sign-on (CAS, SAML, ADFS-style login forms):
 * follows redirects with cookies, submits the auto-post forms (SAML), picks the identity
 * provider matching the username on a chooser page, and fills the one form with a password field.
 * No JavaScript, no real browser. Works as long as the login has no second factor.
 */

type Fetch = typeof fetch;

export class SsoError extends Error {
  constructor(
    message: string,
    public code: "login" | "flow" | "network",
  ) {
    super(message);
  }
}

class Jar {
  private cookies = new Map<string, Map<string, string>>(); // domain → name → value
  set(url: URL, headers: Headers) {
    const list = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
    for (const c of list) {
      const [pair, ...attrs] = c.split(";");
      const eq = pair!.indexOf("=");
      if (eq < 1) continue;
      const name = pair!.slice(0, eq).trim();
      const value = pair!.slice(eq + 1).trim();
      const dom = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a));
      const domain = (dom ? dom.slice(7) : url.hostname).replace(/^\./, "").toLowerCase();
      const m = this.cookies.get(domain) ?? new Map<string, string>();
      const expired = attrs.some((a) => /^max-age=0$/i.test(a.trim()) || (/^expires=/i.test(a.trim()) && Date.parse(a.trim().slice(8)) < Date.now()));
      if (expired) m.delete(name);
      else m.set(name, value);
      this.cookies.set(domain, m);
    }
  }
  header(url: URL): string {
    const host = url.hostname.toLowerCase();
    const out: string[] = [];
    for (const [d, m] of this.cookies) if (host === d || host.endsWith(`.${d}`)) for (const [k, v] of m) out.push(`${k}=${v}`);
    return out.join("; ");
  }
}

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
};

interface Form {
  action: string;
  method: string;
  fields: { name: string; type: string; value: string }[];
}
function forms(html: string): Form[] {
  const out: Form[] = [];
  for (const m of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const fields = [...m[2]!.matchAll(/<input\b[^>]*>/gi)]
      .map((t) => ({ name: attr(t[0], "name") ?? "", type: (attr(t[0], "type") ?? "text").toLowerCase(), value: attr(t[0], "value") ?? "" }))
      .filter((f) => f.name);
    out.push({ action: attr(m[1]!, "action") ?? "", method: (attr(m[1]!, "method") ?? "get").toLowerCase(), fields });
  }
  return out;
}

export interface SsoSession {
  /** GET (or POST a form) and follow everything: redirects, auto-post forms, the login form. */
  open(url: string): Promise<{ url: string; status: number; html: string; location: string | null }>;
  fetch(url: string, init?: RequestInit): Promise<Response>;
  /** Every step (method, host, path, status, where it led, page title): no query strings, no form values. */
  trace: string[];
}

/**
 * Logs in by opening `start` (any page protected by the SSO). Stops at the first non-http
 * redirect (e.g. "moodlemobile://…"), which is returned as `location`.
 */
export function ssoSession(username: string, password: string, f: Fetch = fetch): SsoSession {
  const jar = new Jar();
  let submitted = false;
  const identSent = new Set<string>();
  const trace: string[] = [];
  const short = (x: string | null) => {
    if (!x) return "";
    try {
      const u = new URL(x);
      return /^https?:$/.test(u.protocol) ? `${u.host}${u.pathname}` : `${u.protocol}…`;
    } catch {
      return x.slice(0, 40);
    }
  };

  const raw = async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const c = jar.header(u);
    if (c) headers.set("cookie", c);
    headers.set("user-agent", "Mozilla/5.0 (X11; Linux x86_64) Nocturne");
    headers.set("accept-language", "fr-FR,fr;q=0.9,en;q=0.8");
    let r: Response;
    try {
      r = await f(u, { ...init, headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new SsoError(`${u.hostname}: ${e instanceof Error ? e.message : e}`, "network");
    }
    jar.set(u, r.headers);
    trace.push(
      `${init.method ?? "GET"} ${u.host}${u.pathname} ${r.status}${r.headers.get("location") ? ` → ${short(new URL(r.headers.get("location")!, u).href)}` : ""}`,
    );
    return r;
  };

  const open: SsoSession["open"] = async (start) => {
    let url = start;
    let init: RequestInit = {};
    for (let hop = 0; hop < 30; hop++) {
      const r = await raw(url, init);
      init = {};
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const next = new URL(loc, url);
        if (!/^https?:$/.test(next.protocol)) return { url, status: r.status, html: "", location: next.href };
        url = next.href;
        continue;
      }
      const type = r.headers.get("content-type") ?? "";
      if (!type.includes("html")) return { url, status: r.status, html: await r.text(), location: null };
      const html = await r.text();
      const fs = forms(html);
      trace.push(
        `  page "${(/<title>([^<]*)/i.exec(html)?.[1] ?? "").trim().slice(0, 80)}" forms: ${fs.map((x) => `${x.method} ${short(new URL(x.action || url, url).href)} [${x.fields.map((y) => `${y.name}:${y.type}`).join(",")}]`).join(" | ") || "none"}`,
      );
      // 1. The login form: one password field.
      const login = fs.find((x) => x.fields.some((y) => y.type === "password"));
      if (login) {
        if (submitted) throw new SsoError("The school login refused the username or password.", "login");
        submitted = true;
        const body = new URLSearchParams();
        let userSet = false;
        for (const x of login.fields) {
          if (x.type === "password") body.set(x.name, password);
          else if (!userSet && (x.type === "text" || x.type === "email") && /user|login|mail|ident|name/i.test(x.name)) {
            body.set(x.name, username);
            userSet = true;
          } else if (x.type !== "checkbox" && x.type !== "submit") body.set(x.name, x.value);
        }
        if (!userSet) throw new SsoError("Login form without a username field.", "flow");
        url = new URL(login.action || url, url).href;
        init = { method: "POST", body };
        continue;
      }
      // 2. Auto-post forms (SAML, "Continue" without JavaScript): only hidden fields.
      const auto = fs.find(
        (x) =>
          x.method === "post" &&
          x.fields.length > 0 &&
          x.fields.every((y) => y.type === "hidden" || y.type === "submit") &&
          x.fields.some((y) => /SAML|RelayState|wresult|ticket|code|state|token/i.test(y.name)),
      );
      if (auto) {
        const body = new URLSearchParams();
        for (const x of auto.fields) if (x.type === "hidden") body.set(x.name, x.value);
        url = new URL(auto.action || url, url).href;
        init = { method: "POST", body };
        continue;
      }
      // 3. Identifier first ("enter your login, then the password on the next page"): one text field, no password.
      const ident = fs.find((x) => {
        const texts = x.fields.filter((y) => y.type === "text" || y.type === "email");
        return texts.length === 1 && /user|login|mail|ident/i.test(texts[0]!.name) && !x.fields.some((y) => y.type === "password");
      });
      const identKey = ident ? `${ident.method} ${new URL(ident.action || url, url).href}` : "";
      if (ident && !identSent.has(identKey)) {
        identSent.add(identKey);
        const body = new URLSearchParams();
        for (const x of ident.fields)
          if (x.type === "text" || x.type === "email") body.set(x.name, username);
          else if (x.type === "hidden") body.set(x.name, x.value);
        const action = new URL(ident.action || url, url);
        if (ident.method === "post") {
          url = action.href;
          init = { method: "POST", body };
        } else {
          for (const [k, v] of body) action.searchParams.set(k, v);
          url = action.href;
        }
        continue;
      }
      // 3. Identity provider chooser: the link whose mail pattern matches the username.
      const idp = [...html.matchAll(/<a\b[^>]*>/gi)]
        .map((t) => ({ href: attr(t[0], "href"), pattern: attr(t[0], "idpMailPattern") ?? attr(t[0], "data-mail-pattern") }))
        .find((a) => a.href && a.pattern && safeTest(a.pattern, username));
      if (idp?.href) {
        url = new URL(idp.href, url).href;
        continue;
      }
      return { url, status: r.status, html, location: null };
    }
    throw new SsoError("Too many redirects during the school login.", "flow");
  };

  return { open, fetch: (url, init) => raw(url, init), trace };
}

function safeTest(pattern: string, s: string): boolean {
  try {
    return new RegExp(pattern, "i").test(s);
  } catch {
    return false;
  }
}

/* ── The school account, encrypted at rest ─────────────────────── */

export function secretKey(dataDir: string): Buffer {
  const p = join(dataDir, "secret.key");
  if (!existsSync(p)) writeFileSync(p, randomBytes(32).toString("base64"), { mode: 0o600 });
  return Buffer.from(readFileSync(p, "utf8").trim(), "base64");
}

export function saveAccount(db: Database.Database, dataDir: string, account: { username: string; password: string } | null) {
  if (!account) {
    db.prepare("DELETE FROM app_state WHERE key = 'sso.account'").run();
    return;
  }
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretKey(dataDir), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(account), "utf8"), c.final()]);
  const value = [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('sso.account', ?)").run(value);
}

export function loadAccount(db: Database.Database, dataDir: string): { username: string; password: string } | null {
  const row = db.prepare("SELECT value FROM app_state WHERE key = 'sso.account'").get() as { value: string } | undefined;
  if (!row) return null;
  try {
    const [iv, tag, enc] = row.value.split(".").map((x) => Buffer.from(x, "base64"));
    const d = createDecipheriv("aes-256-gcm", secretKey(dataDir), iv!);
    d.setAuthTag(tag!);
    return JSON.parse(Buffer.concat([d.update(enc!), d.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

/** Moodle key through the SSO: the mobile-app launch page answers with "moodlemobile://token=…". */
export async function moodleTokenViaSso(
  moodleUrl: string,
  account: { username: string; password: string },
  f: Fetch = fetch,
  onTrace?: (trace: string[]) => void,
): Promise<string> {
  const s = ssoSession(account.username, account.password, f);
  try {
    return await tokenSteps(s, moodleUrl);
  } catch (e) {
    onTrace?.(s.trace);
    throw e;
  }
}

async function tokenSteps(s: SsoSession, moodleUrl: string): Promise<string> {
  await s.open(`${moodleUrl}/login/index.php?authCAS=CAS`);
  const r = await s.open(
    `${moodleUrl}/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${Math.floor(Math.random() * 1e9)}&urlscheme=moodlemobile`,
  );
  if (!r.location?.startsWith("moodlemobile://")) throw new SsoError("Moodle did not hand out a key after the school login.", "flow");
  return r.location;
}
