/**
 * Prints an AUTH_PASSWORD_HASH value for `.env`.
 * Usage: pnpm --filter @nocturne/server hash-password   (then type the password)
 */
import { createInterface } from "node:readline/promises";
import { hashPassword } from "./lib/password.js";

const rl = createInterface({ input: process.stdin, output: process.stderr });
const password = await rl.question("Password (min 12 chars): ");
rl.close();
if (password.length < 12) {
  console.error("Too short: use at least 12 characters.");
  process.exit(1);
}
console.log(`AUTH_PASSWORD_HASH=${hashPassword(password)}`);
