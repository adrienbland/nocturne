import type Database from "better-sqlite3";

/** Small JSON values kept in app_state (settings, last positions). */
export const getState = <T>(db: Database.Database, key: string, fallback: T): T => {
  const r = db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as T) : fallback;
};
export const setState = (db: Database.Database, key: string, v: unknown) =>
  void db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, JSON.stringify(v));
