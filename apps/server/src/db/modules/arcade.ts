/** The runs of the small games (page /games). */
export const ARCADE_SCHEMA = `
  CREATE TABLE arcade_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gate TEXT NOT NULL,
    score INTEGER NOT NULL,
    red INTEGER NOT NULL DEFAULT 0,
    -- The day of the challenge it was played for, or null.
    day TEXT,
    pace TEXT NOT NULL DEFAULT '[]',
    at TEXT NOT NULL
  );
  CREATE INDEX arcade_runs_gate ON arcade_runs(gate, red, score);
  CREATE INDEX arcade_runs_day ON arcade_runs(day);
`;
