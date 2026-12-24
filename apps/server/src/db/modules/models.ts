/**
 * Small models of the processor, trainings that wait their turn, examples already read over.
 * Part of LAB_MORE_SCHEMA: only new tables, created when missing.
 */
export const MODELS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lab_small (
    id TEXT PRIMARY KEY,
    recipe TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    dataset_id TEXT REFERENCES lab_datasets(id) ON DELETE SET NULL,
    option TEXT,
    model_json TEXT NOT NULL,
    report_json TEXT NOT NULL,
    rows INTEGER NOT NULL,
    changes INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL,
    rival TEXT,
    rival_score REAL,
    ms INTEGER NOT NULL,
    trained_at TEXT NOT NULL,
    watch INTEGER NOT NULL DEFAULT 0,
    job TEXT UNIQUE,
    seen_json TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS lab_small_past (
    small_id TEXT NOT NULL REFERENCES lab_small(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    rows INTEGER NOT NULL,
    score REAL NOT NULL,
    rival REAL
  );
  CREATE INDEX IF NOT EXISTS lab_small_past_id ON lab_small_past(small_id, at);
  CREATE TABLE IF NOT EXISTS lab_queue (
    id TEXT PRIMARY KEY,
    order_json TEXT NOT NULL,
    line_id TEXT,
    night INTEGER NOT NULL DEFAULT 0,
    at TEXT NOT NULL,
    error TEXT
  );
  CREATE TABLE IF NOT EXISTS lab_row_checks (
    row_id INTEGER PRIMARY KEY REFERENCES lab_rows(id) ON DELETE CASCADE,
    at TEXT NOT NULL
  );
`;
