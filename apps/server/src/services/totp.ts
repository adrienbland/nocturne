import type Database from "better-sqlite3";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { secretKey } from "./sso.js";

/**
 * Two-step login (RFC 6238 TOTP, the codes of Google Authenticator, Aegis…), with one-time
 * recovery codes. The secret is kept encrypted, the recovery codes hashed.
 */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30;

export function base32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(s: string): Buffer {
  const clean = s.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) continue;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The 6-digit code of a time step. */
export function totp(secret: Buffer, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, "0");
}

/** The step the code matches (now, or one step either side for clock drift), or null. */
export function matchStep(secret: Buffer, code: string, now = Date.now()): number | null {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(now / 1000 / STEP);
  for (const s of [step, step - 1, step + 1]) {
    const want = Buffer.from(totp(secret, s));
    if (timingSafeEqual(want, Buffer.from(c))) return s;
  }
  return null;
}

/* ── Storage ── */

const get = (db: Database.Database, key: string) => (db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined)?.value;
const put = (db: Database.Database, key: string, value: string | null) =>
  value === null
    ? db.prepare("DELETE FROM app_state WHERE key = ?").run(key)
    : db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, value);

function seal(dataDir: string, plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretKey(dataDir), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
function open(dataDir: string, sealed: string | undefined): string | null {
  if (!sealed) return null;
  try {
    const [iv, tag, enc] = sealed.split(".").map((x) => Buffer.from(x, "base64"));
    const d = createDecipheriv("aes-256-gcm", secretKey(dataDir), iv!);
    d.setAuthTag(tag!);
    return Buffer.concat([d.update(enc!), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const sha = (s: string) => createHash("sha256").update(s.replace(/[\s-]/g, "").toLowerCase()).digest("hex");

export class TwoFactor {
  constructor(
    private db: Database.Database,
    private dataDir: string,
  ) {}

  enabled() {
    return !!get(this.db, "auth.totp");
  }
  recoveryLeft() {
    return (JSON.parse(get(this.db, "auth.recovery") ?? "[]") as string[]).length;
  }

  /** A new secret to scan; it only counts once a code from it is entered. */
  async setup(label = "Nocturne") {
    const secret = base32(randomBytes(20));
    put(this.db, "auth.totp.pending", seal(this.dataDir, secret));
    const uri = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=Nocturne&algorithm=SHA1&digits=6&period=30`;
    const qr = await QRCode.toString(uri, { type: "svg", margin: 1, color: { dark: "#0b0a0e", light: "#efe9dc" } });
    return { secret: secret.replace(/(.{4})/g, "$1 ").trim(), uri, qr };
  }

  /** Turns it on with a code from the pending secret; returns the recovery codes (shown once). */
  enable(code: string): string[] | null {
    const s = open(this.dataDir, get(this.db, "auth.totp.pending"));
    if (!s || matchStep(fromBase32(s), code) === null) return null;
    put(this.db, "auth.totp", seal(this.dataDir, s));
    put(this.db, "auth.totp.pending", null);
    put(this.db, "auth.totp.last", null);
    const codes = Array.from({ length: 10 }, () => {
      const r = base32(randomBytes(6)).toLowerCase().slice(0, 10);
      return `${r.slice(0, 5)}-${r.slice(5)}`;
    });
    put(this.db, "auth.recovery", JSON.stringify(codes.map(sha)));
    return codes;
  }

  disable() {
    for (const k of ["auth.totp", "auth.totp.pending", "auth.totp.last", "auth.recovery"]) put(this.db, k, null);
  }

  /** A code from the app (each used once) or a recovery code (then gone). */
  check(code: string, now = Date.now()): "totp" | "recovery" | null {
    const s = open(this.dataDir, get(this.db, "auth.totp"));
    if (!s) return null;
    const step = matchStep(fromBase32(s), code, now);
    if (step !== null) {
      const last = Number(get(this.db, "auth.totp.last") ?? -1);
      if (step <= last) return null; // replayed
      put(this.db, "auth.totp.last", String(step));
      return "totp";
    }
    const hashes = JSON.parse(get(this.db, "auth.recovery") ?? "[]") as string[];
    const i = hashes.indexOf(sha(code));
    if (i < 0) return null;
    hashes.splice(i, 1);
    put(this.db, "auth.recovery", JSON.stringify(hashes));
    return "recovery";
  }
}
