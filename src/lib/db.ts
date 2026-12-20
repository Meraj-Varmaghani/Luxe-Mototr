import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { seedCarsIfEmpty } from "./cars-seed";

/**
 * Local SQLite database (Node's built-in driver, no native build step).
 * The file is never served: it lives outside `public/` and is gitignored.
 */
const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "luxe.db");

type GlobalWithDb = typeof globalThis & { __luxeDb?: DatabaseSync };
const globalCache = globalThis as GlobalWithDb;

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      email        TEXT NOT NULL,
      phone        TEXT NOT NULL DEFAULT '',
      subject      TEXT NOT NULL DEFAULT '',
      message      TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'spam', 'deleted')),
      consent_at   TEXT NOT NULL,
      ip_hash      TEXT NOT NULL DEFAULT '',
      user_agent   TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      deleted_at   TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_messages_created ON contact_messages (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_status  ON contact_messages (status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_email   ON contact_messages (email);

    CREATE TABLE IF NOT EXISTS email_outbox (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      to_email    TEXT NOT NULL,
      subject     TEXT NOT NULL,
      body_text   TEXT NOT NULL,
      body_html   TEXT,
      related_id  TEXT,
      status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
      attempts    INTEGER NOT NULL DEFAULT 0,
      last_error  TEXT,
      created_at  TEXT NOT NULL,
      sent_at     TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_outbox_status ON email_outbox (status, created_at);

    CREATE TABLE IF NOT EXISTS rate_limits (
      key          TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,
      count        INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id               TEXT PRIMARY KEY,
      type             TEXT NOT NULL CHECK (type IN ('reserve', 'test-drive')),
      car_slug         TEXT NOT NULL,
      car_name         TEXT NOT NULL,
      price            INTEGER NOT NULL DEFAULT 0,
      customer_name    TEXT NOT NULL,
      customer_contact TEXT NOT NULL,
      preferred_date   TEXT NOT NULL,
      fulfillment      TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'spam', 'deleted')),
      consent_at       TEXT NOT NULL,
      ip_hash          TEXT NOT NULL DEFAULT '',
      user_agent       TEXT NOT NULL DEFAULT '',
      created_at       TEXT NOT NULL,
      deleted_at       TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_reservations_created ON reservations (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reservations_contact ON reservations (customer_contact);

    CREATE TABLE IF NOT EXISTS admin_users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone         TEXT,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'agent')),
      created_at    TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS cars (
      slug          TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      brand         TEXT NOT NULL,
      body_type     TEXT NOT NULL CHECK (body_type IN ('coupe', 'sedan', 'suv')),
      price         INTEGER NOT NULL,
      discount      INTEGER NOT NULL DEFAULT 0,
      featured      INTEGER NOT NULL DEFAULT 0,
      image         TEXT NOT NULL,
      description   TEXT NOT NULL DEFAULT '',
      specs_json    TEXT NOT NULL DEFAULT '{}',
      features_json TEXT NOT NULL DEFAULT '[]',
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_cars_order ON cars (featured DESC, created_at DESC, slug ASC);

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id                TEXT PRIMARY KEY,
      email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
      status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
      consent_at        TEXT NOT NULL,
      consent_version   TEXT NOT NULL DEFAULT '',
      confirmed_at      TEXT,
      token_hash        TEXT,
      token_expires_at  TEXT,
      ip_hash           TEXT NOT NULL DEFAULT '',
      created_at        TEXT NOT NULL,
      updated_at        TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscribers (status, created_at DESC);

    CREATE TABLE IF NOT EXISTS login_failures (
      identifier    TEXT PRIMARY KEY,
      failures      INTEGER NOT NULL DEFAULT 0,
      locked_until  INTEGER NOT NULL DEFAULT 0,
      updated_at    TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_login_failures_updated ON login_failures (updated_at);

    CREATE TABLE IF NOT EXISTS audit_log (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id     TEXT NOT NULL DEFAULT '',
      actor_email  TEXT NOT NULL DEFAULT '',
      actor_role   TEXT NOT NULL DEFAULT '',
      action       TEXT NOT NULL,
      target_type  TEXT NOT NULL DEFAULT '',
      target_id    TEXT NOT NULL DEFAULT '',
      detail       TEXT NOT NULL DEFAULT '',
      ip_hash      TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_action  ON audit_log (action, created_at DESC);

    CREATE TABLE IF NOT EXISTS admin_mfa_challenges (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      account_key TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      expires_at  TEXT NOT NULL,
      used_at     TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_mfa_challenges_user    ON admin_mfa_challenges (user_id);
    CREATE INDEX IF NOT EXISTS idx_mfa_challenges_expires ON admin_mfa_challenges (expires_at);

    CREATE TABLE IF NOT EXISTS admin_recovery_codes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      code_hash  TEXT NOT NULL,
      used_at    TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recovery_user ON admin_recovery_codes (user_id, used_at);
  `);

  // Additive migrations: new columns for databases created by earlier versions.
  ensureColumns(db, "contact_messages", [
    ["verify_token_hash", "verify_token_hash TEXT"],
    ["verify_expires_at", "verify_expires_at TEXT"],
    ["verified_at", "verified_at TEXT"],
    ["verification_required", "verification_required INTEGER NOT NULL DEFAULT 0"],
    ["spam_score", "spam_score INTEGER NOT NULL DEFAULT 0"],
    ["time_trap_ms", "time_trap_ms INTEGER"],
  ]);
  ensureColumns(db, "reservations", [["spam_score", "spam_score INTEGER NOT NULL DEFAULT 0"]]);
  ensureColumns(db, "contact_messages", [["consent_version", "consent_version TEXT NOT NULL DEFAULT ''"]]);
  ensureColumns(db, "reservations", [["consent_version", "consent_version TEXT NOT NULL DEFAULT ''"]]);
  ensureColumns(db, "admin_users", [["phone", "phone TEXT"]]);
  ensureColumns(db, "admin_users", [
    ["totp_secret_enc", "totp_secret_enc TEXT"],
    ["mfa_enabled", "mfa_enabled INTEGER NOT NULL DEFAULT 0"],
    ["totp_last_used_step", "totp_last_used_step INTEGER"],
    ["mfa_enrolled_at", "mfa_enrolled_at TEXT"],
  ]);
  // Unique index instead of a UNIQUE column so existing databases migrate
  // with a plain ALTER TABLE; SQLite allows several NULLs in a unique index.
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_phone ON admin_users (phone);");

  seedCarsIfEmpty(db);
}

function ensureColumns(
  db: DatabaseSync,
  table: string,
  columns: Array<[string, string]>,
): void {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name),
  );
  for (const [name, ddl] of columns) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

function open(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalCache.__luxeDb) {
    globalCache.__luxeDb = open();
  }
  return globalCache.__luxeDb;
}

export function databasePath(): string {
  return DB_PATH;
}
