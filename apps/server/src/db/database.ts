import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { migrate } from "./migrations.js";

/** Opens (or creates) the database. Pass ":memory:" for tests. */
export function openDatabase(dataDir: string): Database.Database {
  let dbPath = ":memory:";
  if (dataDir !== ":memory:") {
    const absDir = resolve(process.cwd(), dataDir);
    mkdirSync(absDir, { recursive: true });
    dbPath = join(absDir, "nocturne.db");
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  migrate(db);
  db.prepare("INSERT OR IGNORE INTO rpg_profile (id) VALUES (1)").run();
  return db;
}
