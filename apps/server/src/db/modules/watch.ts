/** The machine over time, the apps' availability, and rules that run at a given hour. */
export const WATCH_SCHEMA = `
  -- One line a minute, kept a week. "at" counts minutes since 1970.
  CREATE TABLE host_minutes (
    at INTEGER PRIMARY KEY,
    cpu REAL, mem REAL, gpu REAL, cpu_temp REAL, gpu_temp REAL
  );
  -- One line a day, kept for good.
  CREATE TABLE host_days (
    date TEXT PRIMARY KEY,
    cpu REAL, mem REAL, gpu REAL, cpu_temp REAL, gpu_temp REAL,
    disks_json TEXT NOT NULL DEFAULT '{}',
    battery REAL,
    cycles INTEGER
  );
  CREATE TABLE portal_checks (
    portal TEXT NOT NULL,
    at INTEGER NOT NULL,
    ok INTEGER NOT NULL,
    ms INTEGER,
    PRIMARY KEY (portal, at)
  ) WITHOUT ROWID;
  -- Rules of type "schedule": local time "HH:MM" and days of the week ("12345", Monday is 1).
  ALTER TABLE hub_rules ADD COLUMN at_time TEXT;
  ALTER TABLE hub_rules ADD COLUMN days TEXT;
`;
