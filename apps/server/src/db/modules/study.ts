/** The notebook of mistakes: quiz questions missed, kept whole until they are answered right twice in a row. */
export const STUDY_SCHEMA = `
  CREATE TABLE quiz_misses (
    id TEXT PRIMARY KEY,
    unit_id TEXT NOT NULL,
    text TEXT NOT NULL,          -- the question alone, to know it again
    question TEXT NOT NULL,      -- JSON, as the quiz asked it
    misses INTEGER NOT NULL DEFAULT 1,
    right_in_row INTEGER NOT NULL DEFAULT 0,
    last_at TEXT NOT NULL,
    UNIQUE (unit_id, text)
  );
`;
