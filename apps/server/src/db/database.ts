import Database from "better-sqlite3";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function openDatabase(dataDir: string): Database.Database {
  const absDir = resolve(process.cwd(), dataDir);
  mkdirSync(absDir, { recursive: true });

  const dbPath = join(absDir, "nocturne.db");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  const schemaPath = join(__dirname, "schema.sql");
  const schemaSql = readFileSync(schemaPath, "utf-8");
  db.exec(schemaSql);

  // Ensure singleton RPG profile row exists
  db.prepare("INSERT OR IGNORE INTO rpg_profile (id) VALUES (1)").run();

  return db;
}
