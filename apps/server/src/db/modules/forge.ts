/** Projects, their tasks, and the development journal. */
export const FORGE_SCHEMA = `
  CREATE TABLE forge_projects (
    name TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    goal TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
    hidden INTEGER NOT NULL DEFAULT 0,
    links_json TEXT NOT NULL DEFAULT '[]',
    preview_json TEXT,
    summary TEXT,
    summary_at TEXT
  );
  CREATE TABLE forge_tasks (
    id TEXT PRIMARY KEY,
    project TEXT NOT NULL REFERENCES forge_projects(name) ON DELETE CASCADE,
    title TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
    done INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    done_at TEXT
  );
  CREATE INDEX forge_tasks_project ON forge_tasks(project, done, position);
  CREATE TABLE forge_journal (
    date TEXT PRIMARY KEY,
    root TEXT NOT NULL,
    path TEXT NOT NULL,
    commits INTEGER NOT NULL,
    projects_json TEXT NOT NULL,
    written_at TEXT NOT NULL
  );
`;

/**
 * Second step: a board (to do, doing, done), dates and milestones, notes of the vault, focus time,
 * quick commands, the journal's protection of what was edited by hand, its weeks, and the
 * playground's runs.
 */
export const FORGE_MORE_SCHEMA = `
  ALTER TABLE forge_projects ADD COLUMN commands_json TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE forge_projects ADD COLUMN outdated_json TEXT;
  CREATE TABLE forge_milestones (
    id TEXT PRIMARY KEY,
    project TEXT NOT NULL REFERENCES forge_projects(name) ON DELETE CASCADE,
    title TEXT NOT NULL,
    due TEXT,
    done_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX forge_milestones_project ON forge_milestones(project);
  ALTER TABLE forge_tasks ADD COLUMN doing INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE forge_tasks ADD COLUMN due TEXT;
  ALTER TABLE forge_tasks ADD COLUMN notes TEXT NOT NULL DEFAULT '';
  ALTER TABLE forge_tasks ADD COLUMN milestone TEXT REFERENCES forge_milestones(id) ON DELETE SET NULL;
  ALTER TABLE forge_tasks ADD COLUMN touched_at TEXT;
  CREATE TABLE forge_notes (
    project TEXT NOT NULL REFERENCES forge_projects(name) ON DELETE CASCADE,
    path TEXT NOT NULL,
    title TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (project, path)
  );
  CREATE TABLE forge_focus (
    session TEXT PRIMARY KEY,
    project TEXT NOT NULL REFERENCES forge_projects(name) ON DELETE CASCADE
  );
  ALTER TABLE forge_journal ADD COLUMN body_sha TEXT;
  ALTER TABLE forge_journal ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE forge_weeks (
    week TEXT PRIMARY KEY,
    root TEXT NOT NULL,
    path TEXT NOT NULL,
    summary TEXT,
    body_sha TEXT,
    edited INTEGER NOT NULL DEFAULT 0,
    written_at TEXT NOT NULL
  );
  CREATE TABLE forge_code_runs (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    at TEXT NOT NULL,
    lang TEXT NOT NULL,
    entry TEXT NOT NULL,
    stdin TEXT NOT NULL,
    exit_code INTEGER,
    ms INTEGER NOT NULL,
    output TEXT NOT NULL,
    files_json TEXT NOT NULL
  );
  CREATE INDEX forge_code_runs_code ON forge_code_runs(code, at);
`;
