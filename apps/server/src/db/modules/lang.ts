/** Languages: exercises, guided sessions, mistakes, own texts and weekly goals (the cards are in learn.ts). */
export const LANG_SCHEMA = `
  CREATE TABLE lang_runs (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    -- The questions with their answers, then what was answered.
    items_json TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '[]',
    position INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    level TEXT,
    seconds INTEGER NOT NULL DEFAULT 0,
    touched_at TEXT NOT NULL,
    local_date TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX lang_runs_day ON lang_runs(language_id, local_date);
  CREATE INDEX lang_runs_ref ON lang_runs(language_id, kind, ref);
  CREATE TABLE lang_days (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    blocks_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX lang_days_day ON lang_days(language_id, local_date);
  CREATE TABLE lang_mistakes (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    item_json TEXT NOT NULL,
    kind TEXT NOT NULL,
    given TEXT NOT NULL DEFAULT '',
    times INTEGER NOT NULL DEFAULT 1,
    step INTEGER NOT NULL DEFAULT 0,
    due_on TEXT NOT NULL,
    missed_on TEXT NOT NULL,
    UNIQUE (language_id, item_key)
  );
  CREATE INDEX lang_mistakes_due ON lang_mistakes(language_id, due_on);
  CREATE TABLE lang_texts (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE lang_goals (
    language_id TEXT PRIMARY KEY REFERENCES learn_languages(id) ON DELETE CASCADE,
    days INTEGER NOT NULL,
    minutes INTEGER NOT NULL
  );
`;
