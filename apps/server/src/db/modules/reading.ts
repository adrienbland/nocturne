/** Readings: what the catalogue said (kept), what is followed, read, and the user's own files. */
export const READING_SCHEMA = `
  -- "id" is the catalogue's. detail 0: only seen in a list, the rest is not known.
  CREATE TABLE reading_catalog (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    url TEXT,
    type TEXT,
    year TEXT,
    description TEXT NOT NULL DEFAULT '',
    rating REAL,
    votes INTEGER NOT NULL DEFAULT 0,
    genres_json TEXT NOT NULL DEFAULT '[]',
    tags_json TEXT NOT NULL DEFAULT '[]',
    alt_json TEXT NOT NULL DEFAULT '[]',
    authors_json TEXT NOT NULL DEFAULT '[]',
    publishers_json TEXT NOT NULL DEFAULT '[]',
    related_json TEXT NOT NULL DEFAULT '[]',
    recs_json TEXT NOT NULL DEFAULT '[]',
    state TEXT NOT NULL DEFAULT '',
    latest REAL,
    completed INTEGER,
    cover_url TEXT,
    detail INTEGER NOT NULL DEFAULT 0,
    fetched_at TEXT NOT NULL,
    used_at TEXT NOT NULL
  );
  -- Answers of the catalogue to a search, for a day or so.
  CREATE TABLE reading_asked (
    key TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    total INTEGER NOT NULL,
    ids_json TEXT NOT NULL
  );
  CREATE TABLE reading_series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id INTEGER UNIQUE,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    chapter REAL NOT NULL DEFAULT 0,
    score INTEGER,
    mood TEXT,
    notes TEXT NOT NULL DEFAULT '',
    link TEXT,
    mute INTEGER NOT NULL DEFAULT 0,
    official_only INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    last_read_at TEXT,
    finished_on TEXT
  );
  -- read 0: put in its place, not read that day. "before" is what undoing gives back.
  CREATE TABLE reading_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id INTEGER NOT NULL REFERENCES reading_series(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    day TEXT NOT NULL,
    from_ch REAL NOT NULL,
    to_ch REAL NOT NULL,
    read INTEGER NOT NULL,
    before_json TEXT NOT NULL
  );
  CREATE INDEX reading_log_day ON reading_log(day);
  CREATE INDEX reading_log_series ON reading_log(series_id, id);
  CREATE TABLE reading_releases (
    catalog_id INTEGER NOT NULL,
    to_ch REAL NOT NULL,
    official INTEGER NOT NULL,
    from_ch REAL NOT NULL,
    day TEXT NOT NULL,
    PRIMARY KEY (catalog_id, to_ch, official)
  ) WITHOUT ROWID;
  CREATE TABLE reading_shelves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE reading_shelved (
    shelf_id INTEGER NOT NULL REFERENCES reading_shelves(id) ON DELETE CASCADE,
    series_id INTEGER NOT NULL REFERENCES reading_series(id) ON DELETE CASCADE,
    PRIMARY KEY (shelf_id, series_id)
  ) WITHOUT ROWID;
  -- Pages one has said belong to a series: only their address, never their content.
  CREATE TABLE reading_pages (
    key TEXT PRIMARY KEY,
    series_id INTEGER NOT NULL REFERENCES reading_series(id) ON DELETE CASCADE,
    at TEXT NOT NULL
  );
  CREATE TABLE reading_refused (
    catalog_id INTEGER PRIMARY KEY,
    at TEXT NOT NULL
  );
  CREATE TABLE reading_import (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    chapter REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    score INTEGER,
    state TEXT NOT NULL DEFAULT 'waiting',
    choices_json TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE reading_files (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    chapter REAL,
    series_id INTEGER REFERENCES reading_series(id) ON DELETE SET NULL,
    size INTEGER NOT NULL,
    -- [extension, width, height] of each picture, in order
    pages_json TEXT NOT NULL,
    added_at TEXT NOT NULL,
    page INTEGER NOT NULL DEFAULT 0,
    offset REAL NOT NULL DEFAULT 0,
    read_at TEXT
  );
`;
