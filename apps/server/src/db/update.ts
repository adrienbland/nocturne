import type Database from "better-sqlite3";

/**
 * `UPDATE table SET col = ? ... WHERE id = ?` for the defined entries of `cols`
 * (table/column names are trusted literals). Returns null when there is nothing to set.
 */
export function updateRow(db: Database.Database, table: string, id: string, cols: Record<string, unknown>): number | null {
  const entries = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return null;
  const sets = entries.map(([c]) => `${c} = ?`).join(", ");
  return db.prepare(`UPDATE ${table} SET ${sets} WHERE id = ?`).run(...entries.map(([, v]) => v), id).changes;
}
