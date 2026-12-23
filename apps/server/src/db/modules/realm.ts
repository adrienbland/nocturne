/** Relics found, secrets told, and counts that must outlive the 60 days of the event log. */
export const REALM_SCHEMA = `
  CREATE TABLE realm_relics (
    id TEXT PRIMARY KEY,
    found_at TEXT NOT NULL,
    how TEXT NOT NULL CHECK (how IN ('history', 'deed', 'secret')),
    -- Its scene was played, on any device.
    seen_at TEXT,
    -- 1 to 3: shown next to the rank.
    worn INTEGER
  );
  CREATE TABLE realm_secrets (
    id TEXT PRIMARY KEY,
    first_at TEXT NOT NULL,
    times INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE realm_tally (
    key TEXT PRIMARY KEY,
    n INTEGER NOT NULL
  ) WITHOUT ROWID;
`;
