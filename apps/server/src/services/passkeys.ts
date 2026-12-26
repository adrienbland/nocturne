import type Database from "better-sqlite3";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isIP } from "node:net";

/**
 * Passkeys (WebAuthn): Face ID, a fingerprint or Windows Hello in place of the password and its
 * code. The private key never leaves the device; the device must have recognised its owner
 * (user verification), so one passkey stands for both steps. A key only works on the address
 * where it was made: that address is kept with it, never taken from the request that logs in.
 */

const CHALLENGE_MS = 5 * 60_000;
const MAX_CHALLENGES = 1000;
/** Waiting for one address or one session: a crowd of requests pushes out its own, not those of others. */
const MAX_EACH = 10;
const MAX_KEYS = 20;

interface Row {
  id: string;
  public_key: Buffer;
  counter: number;
  transports: string;
  rp_id: string;
  origin: string;
  name: string;
  created_at: string;
  used_at: string | null;
}

export class Passkeys {
  /** Challenges given out, each good once. Strangers have their own, so they can't push out those of a session. */
  private strangers = new Map<string, { until: number; who: string }>();
  private sessions = new Map<string, { until: number; who: string }>();

  constructor(private db: Database.Database) {}

  private remember(from: Passkeys["sessions"], challenge: string, who: string) {
    const now = Date.now();
    for (const [c, v] of from) if (v.until <= now || from.size >= MAX_CHALLENGES) from.delete(c);
    const own = [...from].filter(([, v]) => v.who === who);
    for (const [c] of own.slice(0, Math.max(0, own.length - MAX_EACH + 1))) from.delete(c);
    from.set(challenge, { until: now + CHALLENGE_MS, who });
  }
  /** True once. `who`: only for the one who asked; left out to log in, a phone may change networks meanwhile. */
  private take = (from: Passkeys["sessions"], who?: string) => (challenge: string) => {
    const c = from.get(challenge);
    if (!c || (who !== undefined && c.who !== who)) return false;
    from.delete(challenge);
    return c.until > Date.now();
  };

  /** Browsers refuse passkeys on a bare IP address. */
  static possible = (host: string) => !!host && !isIP(host.replace(/^\[|\]$/g, ""));

  list() {
    return (this.db.prepare("SELECT * FROM passkeys ORDER BY created_at").all() as Row[]).map((r) => ({ id: r.id, name: r.name, host: r.rp_id, createdAt: r.created_at, usedAt: r.used_at }));
  }

  /** Its sessions end with it (a lost phone), except `keep`, the one that asks. */
  remove(id: string, keep: string) {
    return this.db.transaction(() => {
      if (!this.db.prepare("DELETE FROM passkeys WHERE id = ?").run(id).changes) return false;
      this.db.prepare("DELETE FROM sessions WHERE passkey_id = ? AND token_hash != ?").run(id, keep);
      return true;
    })();
  }

  async startAdding(host: string, who: string) {
    const known = this.db.prepare("SELECT id FROM passkeys WHERE rp_id = ?").all(host) as { id: string }[];
    const options = await generateRegistrationOptions({
      rpName: "Nocturne",
      rpID: host,
      userName: "Nocturne",
      // One user: always the same, so that a device replaces its key instead of piling them up.
      userID: new TextEncoder().encode("nocturne"),
      attestationType: "none",
      excludeCredentials: known,
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    this.remember(this.sessions, options.challenge, `add ${who}`);
    return options;
  }

  async add(response: RegistrationResponseJSON, origin: string, who: string, name: string) {
    const rpId = new URL(origin).hostname;
    const res = await verifyRegistrationResponse({ response, expectedChallenge: this.take(this.sessions, `add ${who}`), expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true }).catch(() => null);
    if (!res?.verified) return false;
    if ((this.db.prepare("SELECT COUNT(*) FROM passkeys").pluck().get() as number) >= MAX_KEYS) return false;
    const c = res.registrationInfo.credential;
    const done = this.db
      .prepare("INSERT OR IGNORE INTO passkeys (id, public_key, counter, transports, rp_id, origin, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(c.id, Buffer.from(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), rpId, origin, name, new Date().toISOString());
    if (done.changes) this.db.prepare("UPDATE sessions SET passkey_id = ? WHERE token_hash = ?").run(c.id, who);
    return done.changes > 0;
  }

  /**
   * Null when no key was made on this address: the page then asks for the password as usual.
   * `session` when it is to open the admin mode of that session, else the address of the stranger.
   */
  async start(host: string, by: { session: string } | { ip: string }) {
    if (!this.db.prepare("SELECT 1 FROM passkeys WHERE rp_id = ?").get(host)) return null;
    // No list of keys: the device finds its own, and nothing is told to a stranger.
    const options = await generateAuthenticationOptions({ rpID: host, userVerification: "required", allowCredentials: [] });
    if ("session" in by) this.remember(this.sessions, options.challenge, `admin ${by.session}`);
    else this.remember(this.strangers, options.challenge, by.ip);
    return options;
  }

  /** The key, or null. `session`: the one whose admin mode is to open; left out to log in. */
  async check(response: AuthenticationResponseJSON, session?: string): Promise<{ id: string; name: string } | null> {
    const key = this.db.prepare("SELECT * FROM passkeys WHERE id = ?").get(response.id) as Row | undefined;
    if (!key) return null;
    const res = await verifyAuthenticationResponse({
      response,
      expectedChallenge: session === undefined ? this.take(this.strangers) : this.take(this.sessions, `admin ${session}`),
      expectedOrigin: key.origin,
      expectedRPID: key.rp_id,
      requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    }).catch(() => null);
    if (!res?.verified) return null;
    // Removed while it was being checked: it opens nothing.
    if (!this.db.prepare("UPDATE passkeys SET counter = MAX(counter, ?), used_at = ? WHERE id = ?").run(res.authenticationInfo.newCounter, new Date().toISOString(), key.id).changes) return null;
    return { id: key.id, name: key.name };
  }
}
