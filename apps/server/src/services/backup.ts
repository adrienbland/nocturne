import type Database from "better-sqlite3";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The nightly backup: the database copied live (SQLite's online backup), the key that decrypts
 * the stored secrets, the code projects and the logos, in one dated folder; the last 14 are kept.
 */
export async function backup(db: Database.Database, dataDir: string, dest: string, keep = 14, now = new Date()) {
  const stamp = now.toISOString().slice(0, 10);
  const dir = join(dest, `nocturne-${stamp}`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  await db.backup(join(dir, "nocturne.db"));
  for (const f of ["secret.key"]) if (existsSync(join(dataDir, f))) (cpSync(join(dataDir, f), join(dir, f)), chmodSync(join(dir, f), 0o600));
  for (const d of ["code", "logos"]) if (existsSync(join(dataDir, d))) cpSync(join(dataDir, d), join(dir, d), { recursive: true });
  const size = statSync(join(dir, "nocturne.db")).size;
  const old = readdirSync(dest)
    .filter((n) => /^nocturne-\d{4}-\d{2}-\d{2}$/.test(n) && n !== `nocturne-${stamp}`)
    .sort()
    .reverse()
    .slice(keep - 1);
  for (const n of old) rmSync(join(dest, n), { recursive: true, force: true });
  return { dir, size, removed: old.length };
}
