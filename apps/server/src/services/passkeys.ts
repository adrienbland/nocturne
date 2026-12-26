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
  /** Challenges given out, each good once; `who` is the session that asked, "" to log in. */
  private challenges = new Map<string, { until: number; who: string }>();

  constructor(private db: Database.Database) {}

  private remember(challenge: string, who: string) {
    const now = Date.now();
    for (const [c, v] of this.challenges) if (v.until <= now || this.challenges.size >= MAX_CHALLENGES) this.challenges.delete(c);
    this.challenges.set(challenge, { until: now + CHALLENGE_MS, who });
  }
  /** True once, for the one who asked. */
  private take = (who: string) => (challenge: string) => {
    const c = this.challenges.get(challenge);
    if (!c || c.who !== who) return false;
    this.challenges.delete(challenge);
    return c.until > Date.now();
  };

  /** Browsers refuse passkeys on a bare IP address. */
  static possible = (host: string) => !!host && !isIP(host.replace(/^\[|\]$/g, ""));

  list() {
    return (this.db.prepare("SELECT * FROM passkeys ORDER BY created_at").all() as Row[]).map((r) => ({ id: r.id, name: r.name, host: r.rp_id, createdAt: r.created_at, usedAt: r.used_at }));
  }

  remove(id: string) {
    return this.db.prepare("DELETE FROM passkeys WHERE id = ?").run(id).changes > 0;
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
    this.remember(options.challenge, who);
    return options;
  }

  async add(response: RegistrationResponseJSON, origin: string, who: string, name: string) {
    if ((this.db.prepare("SELECT COUNT(*) FROM passkeys").pluck().get() as number) >= MAX_KEYS) return false;
    const rpId = new URL(origin).hostname;
    const res = await verifyRegistrationResponse({ response, expectedChallenge: this.take(who), expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true }).catch(() => null);
    if (!res?.verified) return false;
    const c = res.registrationInfo.credential;
    this.db
      .prepare("INSERT INTO passkeys (id, public_key, counter, transports, rp_id, origin, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(c.id, Buffer.from(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), rpId, origin, name, new Date().toISOString());
    return true;
  }

  /** Null when no key was made on this address: the page then asks for the password as usual. */
  async startLogin(host: string) {
    if (!this.db.prepare("SELECT 1 FROM passkeys WHERE rp_id = ?").get(host)) return null;
    // No list of keys: the device finds its own, and nothing is told to a stranger.
    const options = await generateAuthenticationOptions({ rpID: host, userVerification: "required", allowCredentials: [] });
    this.remember(options.challenge, "");
    return options;
  }

  /** The name of the key, or null. */
  async check(response: AuthenticationResponseJSON): Promise<string | null> {
    const key = this.db.prepare("SELECT * FROM passkeys WHERE id = ?").get(response.id) as Row | undefined;
    if (!key) return null;
    const res = await verifyAuthenticationResponse({
      response,
      expectedChallenge: this.take(""),
      expectedOrigin: key.origin,
      expectedRPID: key.rp_id,
      requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    }).catch(() => null);
    if (!res?.verified) return null;
    this.db.prepare("UPDATE passkeys SET counter = ?, used_at = ? WHERE id = ?").run(res.authenticationInfo.newCounter, new Date().toISOString(), key.id);
    return key.name;
  }
}
