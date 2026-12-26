import type Database from "better-sqlite3";
import { GAMES_SCHEMA } from "./modules/games.js";
import { HUB_SCHEMA } from "./modules/hub.js";
import { DOCKER_SCHEMA } from "./modules/docker.js";
import { BUDGET_AUTO_SCHEMA, BUDGET_MORE_SCHEMA, BUDGET_MOVES_SCHEMA, BUDGET_REGISTRY_SCHEMA, BUDGET_SCHEMA, BUDGET_SETTLED_SCHEMA } from "./modules/budget.js";
import { FORGE_MORE_SCHEMA, FORGE_SCHEMA } from "./modules/forge.js";
import { LEARN_SCHEMA } from "./modules/learn.js";
import { WATCH_SCHEMA } from "./modules/watch.js";
import { LAB_SCHEMA } from "./modules/lab.js";
import { LANG_SCHEMA } from "./modules/lang.js";
import { REALM_SCHEMA } from "./modules/realm.js";
import { STUDY_SCHEMA } from "./modules/study.js";
import { ARCADE_SCHEMA } from "./modules/arcade.js";

/**
 * Ordered schema migrations. `PRAGMA user_version` stores how many have run.
 * Never edit a released migration: append a new one.
 */
export const MIGRATIONS: readonly string[] = [
  // 1 — initial schema
  `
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
  `,
  // 2 — idempotent XP (one award per action, revocable) + local day for streaks
  `
  ALTER TABLE rpg_events ADD COLUMN ref TEXT;
  ALTER TABLE rpg_events ADD COLUMN local_date TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS rpg_events_ref ON rpg_events(ref) WHERE ref IS NOT NULL;
  CREATE INDEX IF NOT EXISTS rpg_events_local_date ON rpg_events(local_date);
  `,
  // 3 — auth sessions (token stored hashed)
  `
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  `,
  // 4 — contract rollover (local creation/completion day), deadline XP, focus sessions, day plan, scratchpad
  `
  ALTER TABLE daily_contracts ADD COLUMN created_local_date TEXT;
  ALTER TABLE daily_contracts ADD COLUMN completed_local_date TEXT;
  UPDATE daily_contracts SET created_local_date = date(created_at, 'localtime');
  UPDATE daily_contracts SET completed_local_date = date(completed_at, 'localtime') WHERE completed_at IS NOT NULL;
  ALTER TABLE deadlines ADD COLUMN completed_local_date TEXT;
  CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY,
    minutes INTEGER NOT NULL,
    stat TEXT NOT NULL,
    contract_id TEXT,
    started_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    local_date TEXT
  );
  CREATE INDEX IF NOT EXISTS focus_sessions_status ON focus_sessions(status);
  CREATE TABLE IF NOT EXISTS day_blocks (
    id TEXT PRIMARY KEY,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    weekday INTEGER,
    block_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS scratchpad (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    content TEXT NOT NULL DEFAULT '',
    updated_at TEXT
  );
  `,
  // 5: course library inbox (imported files waiting to be filed) and links extracted from documents
  `
  CREATE TABLE IF NOT EXISTS library_inbox (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    links_json TEXT NOT NULL DEFAULT '[]',
    suggestion_json TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    filed_path TEXT
  );
  CREATE INDEX IF NOT EXISTS library_inbox_status ON library_inbox(status);
  CREATE TABLE IF NOT EXISTS library_links (
    id TEXT PRIMARY KEY,
    unit_id TEXT NOT NULL,
    url TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    source_path TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (unit_id, url)
  );
  CREATE INDEX IF NOT EXISTS library_links_unit ON library_links(unit_id);
  CREATE TABLE IF NOT EXISTS library_file_meta (
    path TEXT PRIMARY KEY,
    kind TEXT NOT NULL
  );
  `,
  // 6: exams, unit dates (prosit "aller" / "retour"), deliverables linked to a unit
  `
  ALTER TABLE deadlines ADD COLUMN unit_id TEXT;
  CREATE INDEX IF NOT EXISTS deadlines_unit ON deadlines(unit_id);
  CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'exam',
    starts_at TEXT NOT NULL,
    duration_min INTEGER,
    room TEXT,
    notes TEXT,
    group_num INTEGER,
    boss_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS exam_units (
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    unit_id TEXT NOT NULL,
    PRIMARY KEY (exam_id, unit_id)
  );
  CREATE TABLE IF NOT EXISTS unit_dates (
    unit_id TEXT PRIMARY KEY,
    starts_on TEXT,
    ends_on TEXT
  );
  `,
  // 7: exam notices read from a mailbox
  `
  CREATE TABLE IF NOT EXISTS mail_items (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL UNIQUE,
    received_at TEXT NOT NULL,
    from_addr TEXT NOT NULL,
    subject TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    parsed_json TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT,
    exam_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS mail_items_status ON mail_items(status);
  CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 8: what was taken from Moodle (so a sync never downloads or creates twice).
  `
  CREATE TABLE IF NOT EXISTS moodle_items (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    unit_id TEXT,
    path TEXT,
    size INTEGER,
    timemodified INTEGER,
    ref_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  // 9: what arrived by itself (notifications space), the school timetable
  `
  CREATE TABLE IF NOT EXISTS activity (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT,
    unit_id TEXT,
    link TEXT,
    read INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS activity_at ON activity(at);
  CREATE TABLE IF NOT EXISTS timetable (
    code TEXT PRIMARY KEY,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT,
    theme TEXT,
    room TEXT,
    teacher TEXT,
    fetched_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS timetable_start ON timetable(starts_at);
  `,
  // 10: grades from the school's semester reports
  `
  CREATE TABLE IF NOT EXISTS grade_units (
    semester INTEGER NOT NULL,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    grade TEXT,
    ects REAL,
    group_num INTEGER,
    PRIMARY KEY (semester, code)
  );
  CREATE TABLE IF NOT EXISTS grades (
    semester INTEGER NOT NULL,
    ue TEXT NOT NULL,
    pos INTEGER NOT NULL,
    title TEXT NOT NULL,
    kind TEXT,
    grade TEXT,
    note REAL,
    coeff REAL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (semester, ue, pos)
  );
  `,
  // 11: an exam's parts ("épreuves": two CCTL papers on one morning)
  `
  CREATE TABLE IF NOT EXISTS exam_parts (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    title TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS exam_parts_exam ON exam_parts(exam_id, position);
  `,
  // 12: revision material per unit, quiz results, what each exam paper covers
  `
  CREATE TABLE IF NOT EXISTS revision (
    unit_id TEXT PRIMARY KEY,
    source_hash TEXT NOT NULL,
    model TEXT NOT NULL,
    generated_at TEXT NOT NULL,
    fiche TEXT NOT NULL,
    quiz_json TEXT NOT NULL,
    exercises_json TEXT NOT NULL,
    sources_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS quiz_attempts (
    id TEXT PRIMARY KEY,
    unit_id TEXT NOT NULL,
    at TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS quiz_attempts_unit ON quiz_attempts(unit_id, at);
  CREATE INDEX IF NOT EXISTS flashcards_unit ON flashcards(source_note, next_review_at);
  CREATE TABLE IF NOT EXISTS exam_scope (
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    part_id TEXT NOT NULL DEFAULT '',
    unit_id TEXT NOT NULL,
    weight INTEGER NOT NULL,
    why TEXT,
    by_user INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (exam_id, part_id, unit_id)
  );
  `,
  // 13: where a unit's dates come from ("user" set by hand, "ent" timetable titles, "parcours" tab
  // unlocks); a whole block opened on one day is no date at all.
  `
  ALTER TABLE unit_dates ADD COLUMN origin TEXT NOT NULL DEFAULT 'parcours';
  DELETE FROM unit_dates WHERE starts_on = ends_on AND (substr(unit_id, 1, instr(unit_id, '-')), starts_on) IN (
    SELECT substr(unit_id, 1, instr(unit_id, '-')), starts_on FROM unit_dates GROUP BY 1, 2 HAVING COUNT(*) >= 3
  );
  `,
  // 14: every card review, for the study log (goals, streaks); quiz attempts get their local day.
  `
  CREATE TABLE IF NOT EXISTS card_reviews (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL,
    source TEXT,
    grade INTEGER NOT NULL,
    at TEXT NOT NULL,
    local_date TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS card_reviews_day ON card_reviews(local_date);
  ALTER TABLE quiz_attempts ADD COLUMN local_date TEXT;
  CREATE INDEX IF NOT EXISTS quiz_attempts_day ON quiz_attempts(local_date);
  UPDATE quiz_attempts SET local_date = substr(at, 1, 10) WHERE local_date IS NULL;
  `,
  // 15: admin mode (a fresh two-step code opens the sensitive tools for a while) and its log.
  `
  ALTER TABLE sessions ADD COLUMN elevated_until TEXT;
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    ip TEXT,
    action TEXT NOT NULL,
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log(at);
  `,
  // 16 to 20: the hub's areas, one file each in modules/.
  HUB_SCHEMA,
  BUDGET_SCHEMA,
  FORGE_SCHEMA,
  LEARN_SCHEMA,
  LAB_SCHEMA,
  // 21: budget, second step.
  BUDGET_MORE_SCHEMA,
  // 22: forge, second step.
  FORGE_MORE_SCHEMA,
  // 23: languages, second step.
  LANG_SCHEMA,
  // Next: the machine over time, availability of the apps, rules at a given hour.
  WATCH_SCHEMA,
  // Then: what each container uses, newer images.
  DOCKER_SCHEMA,
  // The realm: relics, secrets, counts kept for good.
  REALM_SCHEMA,
  // Budget, third step: sorted, followed and linked by itself.
  BUDGET_AUTO_SCHEMA,
  // The game servers: use over time, hours played.
  GAMES_SCHEMA,
  // The notebook of mistakes.
  STUDY_SCHEMA,
  // The small games: their runs.
  ARCADE_SCHEMA,
  // Budget, fourth step: own transfers apart from savings.
  BUDGET_MOVES_SCHEMA,
  // Budget, fifth step: family, loans, the register of companies.
  BUDGET_REGISTRY_SCHEMA,
  // Budget, sixth step: a payment said to be already made.
  BUDGET_SETTLED_SCHEMA,
  // Passkeys: Face ID, a fingerprint or Windows Hello instead of the password and its code.
  `
  CREATE TABLE passkeys (
    id TEXT PRIMARY KEY,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL,
    transports TEXT NOT NULL,
    rp_id TEXT NOT NULL,
    origin TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    used_at TEXT
  );
  `,

  // 35 — the passkey a session came from: removing the key ends it
  `
  ALTER TABLE sessions ADD COLUMN passkey_id TEXT;
  `,
];

export function migrate(db: Database.Database): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}
