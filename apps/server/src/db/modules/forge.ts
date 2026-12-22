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
