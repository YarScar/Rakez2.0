/**
 * Ordered, append-only migrations. PRAGMA user_version tracks how many have run.
 * Never edit a migration that has shipped; add a new one.
 */
export const MIGRATIONS: string[] = [
  /* 1: core schema */ `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE workspaces (
    id INTEGER PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL,
    color TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('inc','job2','contracting','jobhunt','personal')),
    income_type TEXT NOT NULL CHECK (income_type IN ('1099','w2','none')),
    default_rate_cents INTEGER NOT NULL DEFAULT 0 CHECK (default_rate_cents >= 0),
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE projects (
    id INTEGER PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    invoice_label TEXT NOT NULL,
    billing_type TEXT NOT NULL DEFAULT 'hourly' CHECK (billing_type IN ('hourly','fixed')),
    rate_cents INTEGER CHECK (rate_cents IS NULL OR rate_cents >= 0),
    fixed_price_cents INTEGER CHECK (fixed_price_cents IS NULL OR fixed_price_cents >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','done')),
    sheet_tab TEXT,
    sheet_layout TEXT NOT NULL DEFAULT 'standard' CHECK (sheet_layout IN ('standard','with-project')),
    sheet_project_value TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (workspace_id, name)
  );

  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
    priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
    due_date TEXT,
    estimate_min INTEGER CHECK (estimate_min IS NULL OR estimate_min > 0),
    created_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE INDEX idx_tasks_status ON tasks(status, due_date);

  CREATE TABLE invoices (
    id INTEGER PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
    number TEXT NOT NULL UNIQUE,
    project_ref TEXT NOT NULL,
    year_ref TEXT NOT NULL,
    month TEXT NOT NULL,
    issued_on TEXT NOT NULL,
    bill_to TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','paid')),
    lines_json TEXT NOT NULL,
    subtotal_cents INTEGER NOT NULL,
    total_sec INTEGER NOT NULL,
    paid_on TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE time_entries (
    id INTEGER PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
    activity TEXT NOT NULL,
    tag TEXT,
    notes TEXT NOT NULL DEFAULT '',
    work_date TEXT NOT NULL,
    started_at TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
    is_running INTEGER NOT NULL DEFAULT 0 CHECK (is_running IN (0,1)),
    rate_cents_override INTEGER CHECK (rate_cents_override IS NULL OR rate_cents_override >= 0),
    sheet_pushed_at TEXT,
    invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX one_running_timer ON time_entries(is_running) WHERE is_running = 1;
  CREATE INDEX idx_time_date ON time_entries(work_date);
  CREATE INDEX idx_time_project ON time_entries(project_id);

  CREATE TABLE sheet_pushes (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL,
    target TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    detail_json TEXT NOT NULL
  );

  CREATE TABLE sandbox_sheet_rows (
    tab TEXT NOT NULL,
    row_number INTEGER NOT NULL,
    values_json TEXT NOT NULL,
    PRIMARY KEY (tab, row_number)
  );

  CREATE TABLE incomes (
    id INTEGER PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
    received_on TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('1099','w2')),
    gross_cents INTEGER NOT NULL CHECK (gross_cents >= 0),
    withheld_cents INTEGER NOT NULL DEFAULT 0 CHECK (withheld_cents >= 0),
    note TEXT NOT NULL DEFAULT '',
    invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_income_date ON incomes(received_on);

  CREATE TABLE transactions (
    id INTEGER PRIMARY KEY,
    occurred_on TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    merchant TEXT NOT NULL,
    category TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('need','want','business')),
    note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    account TEXT,
    external_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX uq_txn_external ON transactions(source, external_id) WHERE external_id IS NOT NULL;
  CREATE INDEX idx_txn_date ON transactions(occurred_on);

  CREATE TABLE contacts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    company TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    linkedin TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    last_contacted_on TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE resume_versions (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE applications (
    id INTEGER PRIMARY KEY,
    company TEXT NOT NULL,
    role TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    stage TEXT NOT NULL DEFAULT 'saved' CHECK (stage IN ('saved','applied','screen','interview','offer','rejected','withdrawn')),
    applied_on TEXT,
    follow_up_on TEXT,
    contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
    resume_id INTEGER REFERENCES resume_versions(id) ON DELETE SET NULL,
    location TEXT NOT NULL DEFAULT '',
    salary_note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    cover_letter TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_app_stage ON applications(stage);

  CREATE TABLE application_events (
    id INTEGER PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    occurred_on TEXT NOT NULL,
    kind TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE interviews (
    id INTEGER PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    scheduled_on TEXT NOT NULL,
    scheduled_time TEXT,
    kind TEXT NOT NULL DEFAULT 'Interview',
    prep_notes TEXT NOT NULL DEFAULT '',
    debrief TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_interviews_date ON interviews(scheduled_on);

  CREATE TABLE networking_events (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    event_date TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
    people_met TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    time_entry_id INTEGER REFERENCES time_entries(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE recurring_blocks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    weekdays TEXT NOT NULL,
    start_time TEXT NOT NULL,
    duration_min INTEGER NOT NULL CHECK (duration_min > 0),
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    activity TEXT NOT NULL DEFAULT '',
    calendar_event_id TEXT,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE google_tokens (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    refresh_token_enc TEXT NOT NULL,
    scope TEXT NOT NULL,
    connected_at TEXT NOT NULL
  );
  `,
  /* 2: paw breaks (hand-tracking games) and the cat album */ `
  CREATE TABLE play_sessions (
    id INTEGER PRIMARY KEY,
    activity TEXT NOT NULL CHECK (activity IN ('candles','notes','calm')),
    points INTEGER NOT NULL CHECK (points >= 0 AND points <= 500),
    duration_sec INTEGER NOT NULL CHECK (duration_sec > 0 AND duration_sec <= 3600),
    input TEXT NOT NULL CHECK (input IN ('hand','pointer')),
    played_on TEXT NOT NULL,
    played_at TEXT NOT NULL,
    reward_key TEXT
  );
  CREATE INDEX play_sessions_day ON play_sessions (played_on);

  CREATE TABLE cat_collection (
    reward_key TEXT PRIMARY KEY,
    first_won_at TEXT NOT NULL,
    times_won INTEGER NOT NULL DEFAULT 1 CHECK (times_won >= 1)
  );
  `,
  /* 3: more paw-break games. The activity list is validated in the service layer now, so adding a game never needs another migration. */ `
  CREATE TABLE play_sessions_new (
    id INTEGER PRIMARY KEY,
    activity TEXT NOT NULL CHECK (length(activity) BETWEEN 1 AND 24),
    points INTEGER NOT NULL CHECK (points >= 0 AND points <= 500),
    duration_sec INTEGER NOT NULL CHECK (duration_sec > 0 AND duration_sec <= 3600),
    input TEXT NOT NULL CHECK (input IN ('hand','pointer')),
    played_on TEXT NOT NULL,
    played_at TEXT NOT NULL,
    reward_key TEXT
  );
  INSERT INTO play_sessions_new SELECT id, activity, points, duration_sec, input, played_on, played_at, reward_key FROM play_sessions;
  DROP TABLE play_sessions;
  ALTER TABLE play_sessions_new RENAME TO play_sessions;
  CREATE INDEX play_sessions_day ON play_sessions (played_on);
  `,
];
