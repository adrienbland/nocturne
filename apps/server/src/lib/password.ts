import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Format: `scrypt:<salt-hex>:<hash-hex>` (Node built-in, no native deps).
 * No dollar sign on purpose: Docker Compose interpolates it in env files and would truncate the value.
 * The older dollar-separated form is still accepted.
 */
export const PASSWORD_HASH_RE = /^scrypt[:$][0-9a-f]{32}[:$][0-9a-f]{64,}$/;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [algo, saltHex, hashHex] = stored.trim().split(/[:$]/);
  if (algo !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}
