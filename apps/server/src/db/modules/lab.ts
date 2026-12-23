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
