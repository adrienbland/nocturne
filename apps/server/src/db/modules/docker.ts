/** What each container used, minute by minute for a week, and the last answer of the registries. */
export const DOCKER_SCHEMA = `
  CREATE TABLE docker_names (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  );
  -- at: minutes since 1970; cpu: thousandths of a core; mem: KiB.
  CREATE TABLE docker_samples (
    name_id INTEGER NOT NULL,
    at INTEGER NOT NULL,
    cpu INTEGER,
    mem INTEGER NOT NULL,
    PRIMARY KEY (name_id, at)
  ) WITHOUT ROWID;
  CREATE TABLE docker_updates (
    container TEXT PRIMARY KEY,
    image TEXT NOT NULL,
    image_id TEXT NOT NULL,
    state TEXT NOT NULL,
    newer TEXT,
    error TEXT,
    checked_at TEXT NOT NULL
  );
`;
