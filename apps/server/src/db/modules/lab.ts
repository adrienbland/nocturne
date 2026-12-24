import { MODELS_SCHEMA } from "./models.js";

/** Simulations (saved brains) and model trainings (datasets, runs). */
export const LAB_SCHEMA = `
  CREATE TABLE lab_brains (
    id TEXT PRIMARY KEY,
    world TEXT NOT NULL,
    name TEXT NOT NULL,
    score REAL NOT NULL,
    generation INTEGER NOT NULL,
    thumb TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX lab_brains_world ON lab_brains(world, created_at);
  CREATE TABLE lab_datasets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    system TEXT NOT NULL DEFAULT '',
    test_share REAL NOT NULL DEFAULT 0.1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE lab_rows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id TEXT NOT NULL REFERENCES lab_datasets(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    answer TEXT NOT NULL,
    split TEXT NOT NULL DEFAULT 'train' CHECK (split IN ('train', 'test'))
  );
  CREATE INDEX lab_rows_dataset ON lab_rows(dataset_id, id);
  CREATE TABLE lab_runs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    base TEXT NOT NULL,
    dataset_id TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    progress REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`;

/**
 * Second step: where the examples come from, versions of a model, what each one is plugged into, its
 * suggestions and what became of them, exams, records. Only new tables, so it can run at any time.
 */
export const LAB_MORE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lab_sources (
    dataset_id TEXT PRIMARY KEY REFERENCES lab_datasets(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    job TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lab_source_keys (
    dataset_id TEXT NOT NULL REFERENCES lab_datasets(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    PRIMARY KEY (dataset_id, key)
  );
  CREATE TABLE IF NOT EXISTS lab_changes (
    dataset_id TEXT PRIMARY KEY REFERENCES lab_datasets(id) ON DELETE CASCADE,
    n INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS lab_lines (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    dataset_id TEXT REFERENCES lab_datasets(id) ON DELETE SET NULL,
    base TEXT NOT NULL,
    steps INTEGER NOT NULL,
    lr REAL NOT NULL,
    rank INTEGER NOT NULL,
    active_run TEXT,
    nightly INTEGER NOT NULL DEFAULT 0,
    min_new INTEGER NOT NULL DEFAULT 20,
    tried_on TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lab_versions (
    run_id TEXT PRIMARY KEY REFERENCES lab_runs(id) ON DELETE CASCADE,
    line_id TEXT NOT NULL REFERENCES lab_lines(id) ON DELETE CASCADE,
    n INTEGER NOT NULL,
    rows INTEGER NOT NULL,
    changes INTEGER NOT NULL,
    auto INTEGER NOT NULL DEFAULT 0,
    model TEXT,
    metric TEXT NOT NULL,
    exam_json TEXT NOT NULL DEFAULT '[]',
    settled INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS lab_versions_line ON lab_versions(line_id, n);
  CREATE TABLE IF NOT EXISTS lab_scores (
    run_id TEXT NOT NULL REFERENCES lab_runs(id) ON DELETE CASCADE,
    who TEXT NOT NULL,
    model TEXT NOT NULL,
    score REAL NOT NULL,
    total INTEGER NOT NULL,
    done INTEGER NOT NULL,
    ms REAL,
    PRIMARY KEY (run_id, who)
  );
  CREATE TABLE IF NOT EXISTS lab_plugs (
    job TEXT PRIMARY KEY,
    line_id TEXT NOT NULL REFERENCES lab_lines(id) ON DELETE CASCADE,
    at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lab_suggestions (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    job TEXT NOT NULL,
    line_id TEXT,
    model TEXT NOT NULL,
    input TEXT NOT NULL,
    output TEXT NOT NULL,
    ms INTEGER NOT NULL,
    verdict TEXT,
    correction TEXT
  );
  CREATE INDEX IF NOT EXISTS lab_suggestions_job ON lab_suggestions(job, at);
  CREATE TABLE IF NOT EXISTS lab_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    world TEXT NOT NULL,
    score REAL NOT NULL,
    generation INTEGER NOT NULL,
    seed INTEGER NOT NULL,
    challenge TEXT,
    at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS lab_records_world ON lab_records(world, score);
  ${MODELS_SCHEMA}
`;
