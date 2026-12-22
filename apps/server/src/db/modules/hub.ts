/** Events (what happened on the server and in the app), the rules they trigger, and the API keys. */
export const HUB_SCHEMA = `
  CREATE TABLE hub_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'success', 'warn', 'error')),
    data_json TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX hub_events_at ON hub_events(at);
  CREATE INDEX hub_events_type ON hub_events(type, at);
  CREATE TABLE hub_rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    on_type TEXT NOT NULL,
    contains TEXT,
    action TEXT NOT NULL,
    params_json TEXT NOT NULL DEFAULT '{}',
    cooldown_s INTEGER NOT NULL DEFAULT 0,
    last_run_at TEXT,
    last_result TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    scopes_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    last_ip TEXT
  );
  CREATE TABLE hub_shares (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('file', 'text')),
    label TEXT NOT NULL,
    meta TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    max_downloads INTEGER,
    downloads INTEGER NOT NULL DEFAULT 0
  );
`;
