-- ============================================================================
-- NOCTURNE — Initial SQLite Schema (Skeleton)
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS rpg_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rank TEXT NOT NULL DEFAULT 'Neophyte',
  level INTEGER NOT NULL DEFAULT 1,
  essence INTEGER NOT NULL DEFAULT 0,
  streak_days INTEGER NOT NULL DEFAULT 0,
  arcana_xp INTEGER NOT NULL DEFAULT 0,
  forge_xp INTEGER NOT NULL DEFAULT 0,
  dominion_xp INTEGER NOT NULL DEFAULT 0,
  vitality_xp INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rpg_events (
  id TEXT PRIMARY KEY,
  stat TEXT NOT NULL,
  delta_xp INTEGER NOT NULL,
  source TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS daily_contracts (
  id TEXT PRIMARY KEY,
  priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 5),
  title TEXT NOT NULL,
  stat TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  linked_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS deadlines (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  due_at TEXT NOT NULL,
  url TEXT,
  linked_note TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS boss_fights (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  max_hp INTEGER NOT NULL DEFAULT 100,
  current_hp INTEGER NOT NULL DEFAULT 100,
  stat TEXT NOT NULL,
  due_at TEXT,
  defeated INTEGER NOT NULL DEFAULT 0,
  subtasks_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stat TEXT NOT NULL DEFAULT 'vitality',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS habit_logs (
  habit_id TEXT NOT NULL,
  log_date TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (habit_id, log_date),
  FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  source_note TEXT,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days INTEGER NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  next_review_at TEXT NOT NULL DEFAULT (datetime('now'))
);
