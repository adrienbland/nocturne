/**
 * Accounts, operations, envelopes and subscriptions. Every amount is an integer number of cents,
 * negative when money leaves the account; every date is a local day (YYYY-MM-DD).
 */
export const BUDGET_SCHEMA = `
  CREATE TABLE budget_accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('current', 'savings', 'cash', 'credit')),
    opening_cents INTEGER NOT NULL DEFAULT 0,
    opening_date TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    import_map_json TEXT,
    bank_balance_cents INTEGER,
    bank_balance_date TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE budget_categories (
    id TEXT PRIMARY KEY,
    grp TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE budget_ops (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES budget_accounts(id),
    date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    label TEXT NOT NULL,
    raw_label TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    search TEXT NOT NULL DEFAULT '',
    category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
    cat_source TEXT CHECK (cat_source IN ('user', 'rule', 'guess')),
    confidence REAL,
    kind TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'adjust')),
    origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'import')),
    transfer_id TEXT,
    no_transfer INTEGER NOT NULL DEFAULT 0,
    is_split INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX budget_ops_date ON budget_ops(date);
  CREATE INDEX budget_ops_account ON budget_ops(account_id, date);
  CREATE INDEX budget_ops_category ON budget_ops(category_id, date);
  CREATE INDEX budget_ops_amount ON budget_ops(amount_cents, date);
  CREATE INDEX budget_ops_transfer ON budget_ops(transfer_id);
  CREATE TABLE budget_splits (
    op_id TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    pos INTEGER NOT NULL,
    category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
    amount_cents INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (op_id, pos)
  );
  CREATE TABLE budget_imports (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES budget_accounts(id),
    at TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('csv', 'ofx', 'qif', 'bank')),
    filename TEXT NOT NULL DEFAULT '',
    added INTEGER NOT NULL DEFAULT 0,
    known INTEGER NOT NULL DEFAULT 0,
    -- The opening balance before the first import replaced it, to put it back on undo.
    prev_opening_cents INTEGER,
    prev_opening_date TEXT
  );
  -- Which operations each import held, new or already known: undoing one keeps what another also brought.
  CREATE TABLE budget_import_ops (
    import_id TEXT NOT NULL REFERENCES budget_imports(id) ON DELETE CASCADE,
    op_id TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    PRIMARY KEY (import_id, op_id)
  );
  CREATE INDEX budget_import_ops_op ON budget_import_ops(op_id);
  -- How an operation is recognised when it comes again. Deleted operations keep theirs, so they stay deleted.
  CREATE TABLE budget_op_keys (
    account_id TEXT NOT NULL,
    key TEXT NOT NULL,
    op_id TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    PRIMARY KEY (account_id, key)
  );
  CREATE INDEX budget_op_keys_op ON budget_op_keys(op_id);
  CREATE TABLE budget_rules (
    id TEXT PRIMARY KEY,
    contains TEXT NOT NULL UNIQUE,
    category_id TEXT NOT NULL REFERENCES budget_categories(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  -- An amount holds from its month until the next row; NULL ends the envelope.
  CREATE TABLE budget_envelope_amounts (
    category_id TEXT NOT NULL REFERENCES budget_categories(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    amount_cents INTEGER,
    PRIMARY KEY (category_id, month)
  );
  CREATE TABLE budget_envelopes (
    category_id TEXT PRIMARY KEY REFERENCES budget_categories(id) ON DELETE CASCADE,
    carry INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE budget_goals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    target_cents INTEGER NOT NULL,
    target_date TEXT,
    account_id TEXT REFERENCES budget_accounts(id) ON DELETE SET NULL,
    saved_cents INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE budget_recurring (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    match TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    any_amount INTEGER NOT NULL DEFAULT 0,
    set_on TEXT NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('week', 'month', 'quarter', 'year')),
    anchor TEXT NOT NULL,
    day INTEGER NOT NULL,
    category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('confirmed', 'ignored')),
    manual INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE budget_alerts (key TEXT PRIMARY KEY, at TEXT NOT NULL);
  CREATE TABLE budget_bank_sessions (
    id TEXT PRIMARY KEY,
    bank TEXT NOT NULL,
    country TEXT NOT NULL,
    valid_until TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'expired')),
    last_sync_at TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE budget_bank_accounts (
    hash TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    session_id TEXT NOT NULL REFERENCES budget_bank_sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    iban_end TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL,
    currency TEXT NOT NULL,
    account_id TEXT REFERENCES budget_accounts(id) ON DELETE SET NULL,
    synced_to TEXT
  );
  -- One line per category touched: the operation itself, or each part of a split one.
  -- neutral: money moved between one's own accounts, or a correction; neither spent nor earned.
  CREATE VIEW budget_lines AS
    SELECT o.id AS op_id, 0 AS pos, o.account_id, o.date, o.amount_cents, o.category_id,
           (o.transfer_id IS NOT NULL OR (o.kind = 'adjust' AND o.category_id IS NULL) OR COALESCE(c.kind, '') = 'transfer') AS neutral,
           COALESCE(c.kind, CASE WHEN o.amount_cents < 0 THEN 'expense' ELSE 'income' END) AS flow
      FROM budget_ops o LEFT JOIN budget_categories c ON c.id = o.category_id
     WHERE o.deleted_at IS NULL AND o.is_split = 0
    UNION ALL
    SELECT o.id, s.pos, o.account_id, o.date, s.amount_cents, s.category_id,
           (o.transfer_id IS NOT NULL OR COALESCE(c.kind, '') = 'transfer'),
           COALESCE(c.kind, CASE WHEN s.amount_cents < 0 THEN 'expense' ELSE 'income' END)
      FROM budget_splits s JOIN budget_ops o ON o.id = s.op_id LEFT JOIN budget_categories c ON c.id = s.category_id
     WHERE o.deleted_at IS NULL AND o.is_split = 1;
`;

/** Second step: tags, receipts, duplicates left alone, moves between envelopes, ended subscriptions, shared expenses. */
export const BUDGET_MORE_SCHEMA = `
  -- key: the tag without case nor accents, what is compared.
  CREATE TABLE budget_op_tags (
    op_id TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    tag TEXT NOT NULL,
    PRIMARY KEY (op_id, key)
  );
  CREATE INDEX budget_op_tags_key ON budget_op_tags(key);
  -- Small files, kept in the database so the nightly backup holds them.
  CREATE TABLE budget_receipts (
    id TEXT PRIMARY KEY,
    op_id TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX budget_receipts_op ON budget_receipts(op_id);
  -- Two operations that look alike and are really two (a < b).
  CREATE TABLE budget_not_duplicates (
    a TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    b TEXT NOT NULL REFERENCES budget_ops(id) ON DELETE CASCADE,
    PRIMARY KEY (a, b)
  );
  -- Money moved from one envelope to another within a month.
  CREATE TABLE budget_envelope_moves (
    id TEXT PRIMARY KEY,
    month TEXT NOT NULL,
    from_id TEXT NOT NULL REFERENCES budget_categories(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES budget_categories(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    created_at TEXT NOT NULL
  );
  ALTER TABLE budget_goals ADD COLUMN monthly_cents INTEGER;
  -- ended_on: cancelled, nothing is expected from that day. remind_days: NULL follows the settings, 0 is never.
  ALTER TABLE budget_recurring ADD COLUMN ended_on TEXT;
  ALTER TABLE budget_recurring ADD COLUMN remind_days INTEGER;
  CREATE TABLE budget_people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  -- Who paid ('me' or a person) and for whom: an expense, a loan and a repayment all work the same way.
  CREATE TABLE budget_shared (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'loan', 'settlement')),
    date TEXT NOT NULL,
    label TEXT NOT NULL,
    total_cents INTEGER NOT NULL CHECK (total_cents > 0),
    payer TEXT NOT NULL,
    due_date TEXT,
    op_id TEXT REFERENCES budget_ops(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX budget_shared_op ON budget_shared(op_id);
  CREATE TABLE budget_shared_parts (
    shared_id TEXT NOT NULL REFERENCES budget_shared(id) ON DELETE CASCADE,
    person TEXT NOT NULL,
    cents INTEGER NOT NULL,
    PRIMARY KEY (shared_id, person)
  );
`;

/** Third step: why a category was chosen, the local model's answers, savings accounts kept by themselves, the bank's daily limit, what a subscription asks for. */
export const BUDGET_AUTO_SCHEMA = `
  -- why: "kind|detail" (shop|Lidl, rule|LOYER, ai|…). mirror: 1 when written from the other half seen on the bank's account, 2 for computed interest.
  ALTER TABLE budget_ops ADD COLUMN why TEXT NOT NULL DEFAULT '';
  ALTER TABLE budget_ops ADD COLUMN mirror INTEGER NOT NULL DEFAULT 0;
  -- What the local model said of a shop, asked once. NULL category: it has no idea.
  CREATE TABLE budget_ai (
    key TEXT PRIMARY KEY,
    category_id TEXT REFERENCES budget_categories(id) ON DELETE CASCADE,
    confidence REAL NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL
  );
  -- known_*: the balance the user gave, and its day; the opening balance is worked out from it.
  CREATE TABLE budget_savings (
    account_id TEXT PRIMARY KEY REFERENCES budget_accounts(id) ON DELETE CASCADE,
    product TEXT NOT NULL CHECK (product IN ('livret_a', 'ldds', 'lep', 'livret_jeune', 'cel', 'pel', 'pea', 'other')),
    opened_on TEXT,
    percent REAL,
    follow INTEGER NOT NULL DEFAULT 1,
    match TEXT NOT NULL DEFAULT '',
    known_cents INTEGER,
    known_date TEXT
  );
  -- Rates typed by the user, over the official ones known by the app.
  CREATE TABLE budget_rates (
    product TEXT NOT NULL,
    from_date TEXT NOT NULL,
    percent REAL NOT NULL,
    PRIMARY KEY (product, from_date)
  );
  ALTER TABLE budget_bank_sessions ADD COLUMN reads_day TEXT;
  ALTER TABLE budget_bank_sessions ADD COLUMN reads INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE budget_bank_sessions ADD COLUMN retry_after TEXT;
  ALTER TABLE budget_bank_sessions ADD COLUMN last_added INTEGER NOT NULL DEFAULT 0;
  -- trial_end: free until then. notice_days: to cancel before the renewal. commit_until: bound until then. used_on: the user last said it was of use.
  ALTER TABLE budget_recurring ADD COLUMN commit_until TEXT;
  ALTER TABLE budget_recurring ADD COLUMN trial_end TEXT;
  ALTER TABLE budget_recurring ADD COLUMN notice_days INTEGER;
  ALTER TABLE budget_recurring ADD COLUMN used_on TEXT;
`;

/** Fourth step: money moved between one's own accounts is no longer mixed with what is put aside. A renamed category keeps its name. */
export const BUDGET_MOVES_SCHEMA = `
  INSERT OR IGNORE INTO budget_categories (id, grp, name, kind, sort)
    SELECT 'moves', grp, 'Virements internes', 'transfer', sort FROM budget_categories WHERE id = 'saving';
  UPDATE budget_categories SET name = 'Épargne' WHERE id = 'saving' AND name = 'Épargne et virements internes';
`;

/** Fifth step: what the family sends and what a loan costs have their place; what the public register of companies said of a shop, asked once. */
export const BUDGET_REGISTRY_SCHEMA = `
  -- Only where the first categories are already in: a new budget gets them with the others.
  INSERT OR IGNORE INTO budget_categories (id, grp, name, kind, sort)
    SELECT 'family', grp, 'Famille', 'income', sort FROM budget_categories WHERE id = 'other-income';
  INSERT OR IGNORE INTO budget_categories (id, grp, name, kind, sort)
    SELECT 'loans', grp, 'Crédits', 'expense', sort FROM budget_categories WHERE id = 'bank-fees';
  CREATE TABLE budget_registry (
    key TEXT PRIMARY KEY,
    category_id TEXT REFERENCES budget_categories(id) ON DELETE CASCADE,
    confidence REAL NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL
  );
`;

/** Sixth step: the user may say that a payment is already made, before the bank shows it. */
export const BUDGET_SETTLED_SCHEMA = `
  -- Nothing is expected up to that day, itself included.
  ALTER TABLE budget_recurring ADD COLUMN settled_until TEXT;
`;
