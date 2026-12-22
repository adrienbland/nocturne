/** Languages (own cards, apart from the course flashcards) and typing. */
export const LEARN_SCHEMA = `
  CREATE TABLE learn_languages (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    level TEXT NOT NULL,
    why TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 10,
    new_per_day INTEGER NOT NULL DEFAULT 8,
    created_at TEXT NOT NULL
  );
  CREATE TABLE learn_words (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    term TEXT NOT NULL,
    translation TEXT NOT NULL,
    example TEXT NOT NULL DEFAULT '',
    example_translation TEXT NOT NULL DEFAULT '',
    gap TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,
    level TEXT,
    rank INTEGER NOT NULL DEFAULT 0,
    leech INTEGER NOT NULL DEFAULT 0,
    introduced_on TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX learn_words_language ON learn_words(language_id, introduced_on);
  CREATE UNIQUE INDEX learn_words_term ON learn_words(language_id, term COLLATE NOCASE);
  CREATE TABLE learn_cards (
    word_id TEXT NOT NULL REFERENCES learn_words(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('recognise', 'produce')),
    stability REAL NOT NULL DEFAULT 0,
    difficulty REAL NOT NULL DEFAULT 0,
    due_on TEXT NOT NULL,
    last_on TEXT,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (word_id, direction)
  );
  CREATE INDEX learn_cards_due ON learn_cards(due_on);
  CREATE TABLE learn_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    word_id TEXT NOT NULL,
    direction TEXT NOT NULL,
    exercise TEXT NOT NULL,
    grade INTEGER NOT NULL,
    elapsed_days INTEGER NOT NULL,
    at TEXT NOT NULL,
    local_date TEXT NOT NULL
  );
  CREATE INDEX learn_reviews_day ON learn_reviews(language_id, local_date);
  CREATE TABLE learn_sessions (
    id TEXT PRIMARY KEY,
    language_id TEXT NOT NULL REFERENCES learn_languages(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    steps_json TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    answered INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    missed_json TEXT NOT NULL DEFAULT '[]',
    started_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX learn_sessions_day ON learn_sessions(language_id, local_date);

  CREATE TABLE typing_runs (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    local_date TEXT NOT NULL,
    mode TEXT NOT NULL,
    lesson TEXT,
    lang TEXT,
    goal TEXT NOT NULL,
    wpm REAL NOT NULL,
    raw REAL NOT NULL,
    accuracy REAL NOT NULL,
    consistency REAL NOT NULL,
    duration_ms INTEGER NOT NULL,
    curve_json TEXT NOT NULL DEFAULT '[]',
    fingers INTEGER
  );
  CREATE INDEX typing_runs_day ON typing_runs(local_date);
  -- One line per day and key (or pair of keys), added up run after run.
  CREATE TABLE typing_keys (
    local_date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('key', 'pair')),
    key TEXT NOT NULL,
    hits INTEGER NOT NULL,
    misses INTEGER NOT NULL,
    ms INTEGER NOT NULL,
    timed INTEGER NOT NULL,
    PRIMARY KEY (local_date, kind, key)
  );
  CREATE TABLE typing_lessons (
    lesson TEXT PRIMARY KEY,
    runs INTEGER NOT NULL DEFAULT 0,
    best_accuracy REAL NOT NULL DEFAULT 0,
    best_wpm REAL NOT NULL DEFAULT 0,
    passed_at TEXT
  );
`;
