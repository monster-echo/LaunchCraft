PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 1,
  display_name TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  google_sub TEXT UNIQUE,
  firebase_uid TEXT UNIQUE,
  default_developer_name TEXT NOT NULL DEFAULT '',
  default_support_email TEXT NOT NULL DEFAULT '',
  default_marketing_url TEXT NOT NULL DEFAULT '',
  default_privacy_url TEXT NOT NULL DEFAULT '',
  granted_cents INTEGER NOT NULL DEFAULT 100 CHECK (granted_cents >= 0),
  balance_cents INTEGER NOT NULL DEFAULT 100 CHECK (balance_cents >= 0),
  spent_cents INTEGER NOT NULL DEFAULT 0 CHECK (spent_cents >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  request_ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email_normalized, created_at DESC);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  product_type TEXT NOT NULL CHECK (product_type IN ('game', 'app')),
  visual_track TEXT NOT NULL CHECK (visual_track IN ('game_popout', 'app_editorial')),
  repo_url TEXT NOT NULL DEFAULT '',
  selected_template_id TEXT NOT NULL DEFAULT '',
  mcp_package_id TEXT NOT NULL UNIQUE,
  data_json TEXT NOT NULL,
  is_published_mcp INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_mcp_pkg ON projects(mcp_package_id);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source_app_name TEXT NOT NULL DEFAULT '',
  track TEXT NOT NULL CHECK (track IN ('game_popout', 'app_editorial')),
  palette_json TEXT NOT NULL,
  typography_style TEXT NOT NULL,
  layout_notes TEXT NOT NULL,
  prompt_recipe TEXT NOT NULL,
  preview_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_templates_owner ON templates(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS mcp_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  key_encrypted TEXT NOT NULL,
  call_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcp_keys_user_active ON mcp_keys(user_id, revoked, created_at DESC);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mcp_key_id TEXT,
  action TEXT NOT NULL,
  cost_cents INTEGER NOT NULL,
  balance_after_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON credit_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS processed_topups (
  idempotency_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  sku_id TEXT NOT NULL,
  add_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
