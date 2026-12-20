#!/usr/bin/env node
/**
 * Database maintenance for the self-hosted SQLite setup.
 *
 *   npm run db:backup     # one consistent snapshot + prune old copies
 *   npm run db:cleanup    # delete data older than RETENTION_DAYS (default 365)
 *   npm run db:maintain   # both, but only if 24h have passed since the last run
 *
 * The app also runs this automatically while it is running (see src/lib/jobs.ts),
 * so cron/Task Scheduler is only needed when you want backups while the site is
 * stopped.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const mode = process.argv[2] ?? "maintain";
const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "luxe.db");
const backupDir = path.resolve(process.cwd(), process.env.BACKUP_DIR ?? "backups");
const keep = clampInt(process.env.BACKUP_KEEP, 14, 1, 365);
const retention = clampInt(process.env.RETENTION_DAYS, 365, 30, 3650);
const DAY = 24 * 60 * 60 * 1000;

function clampInt(raw, fallback, min, max) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

if (!fs.existsSync(dbPath)) {
  console.error(`database not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);");

function meta(key) {
  return db.prepare("SELECT value FROM app_meta WHERE key = ?").get(key)?.value ?? null;
}

function setMeta(key, value) {
  db.prepare(
    `INSERT INTO app_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

function backup() {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[:]/g, "-");
  const target = path.join(backupDir, `luxe-${stamp}.db`);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

  const files = fs
    .readdirSync(backupDir)
    .filter((name) => /^luxe-\d{4}-\d{2}-\d{2}T[\d-]+Z?\.db$/.test(name))
    .sort();
  let removed = 0;
  for (const name of files.slice(0, Math.max(0, files.length - keep))) {
    try {
      fs.unlinkSync(path.join(backupDir, name));
      removed += 1;
    } catch {
      // retried next run
    }
  }
  setMeta("last_backup_at", new Date().toISOString());
  console.log(`backup: ${target}`);
  console.log(`pruned: ${removed} (keeping ${keep})`);
}

function cleanup() {
  const cutoff = new Date(Date.now() - retention * DAY).toISOString();
  const outboxCutoff = new Date(Date.now() - 30 * DAY).toISOString();
  const messages = Number(db.prepare("DELETE FROM contact_messages WHERE created_at < ?").run(cutoff).changes);
  const reservations = Number(db.prepare("DELETE FROM reservations WHERE created_at < ?").run(cutoff).changes);
  const outbox = Number(
    db.prepare("DELETE FROM email_outbox WHERE created_at < ?").run(outboxCutoff).changes,
  );
  const sessions = Number(db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(new Date().toISOString()).changes);
  db.prepare("DELETE FROM rate_limits WHERE window_start < ?").run(Date.now() - DAY);
  const audit = Number(db.prepare("DELETE FROM audit_log WHERE created_at < ?").run(cutoff).changes);
  const loginFailures = Number(
    db.prepare("DELETE FROM login_failures WHERE updated_at < ?").run(
      new Date(Date.now() - 7 * DAY).toISOString(),
    ).changes,
  );
  const newsletterPending = Number(
    db
      .prepare(
        "DELETE FROM newsletter_subscribers WHERE status = 'pending' AND token_expires_at IS NOT NULL AND token_expires_at < ?",
      )
      .run(new Date(Date.now() - 30 * DAY).toISOString()).changes,
  );
  // Present only after the MFA release has migrated the database once.
  const hasMfaChallenges = Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'admin_mfa_challenges'").get(),
  );
  const mfaChallenges = hasMfaChallenges
    ? Number(
        db
          .prepare("DELETE FROM admin_mfa_challenges WHERE used_at IS NOT NULL OR expires_at < ?")
          .run(new Date().toISOString()).changes,
      )
    : 0;
  setMeta("last_cleanup_at", new Date().toISOString());
  console.log(
    `cleanup: messages=${messages} reservations=${reservations} outbox=${outbox} sessions=${sessions} ` +
      `audit=${audit} loginFailures=${loginFailures} newsletterPending=${newsletterPending} ` +
      `mfaChallenges=${mfaChallenges} (older than ${retention} days)`,
  );
}

function isDue(key) {
  const last = Date.parse(meta(key) ?? "");
  return !Number.isFinite(last) || Date.now() - last >= DAY;
}

if (mode === "backup") {
  backup();
} else if (mode === "cleanup") {
  cleanup();
} else if (mode === "maintain") {
  if (isDue("last_backup_at")) backup();
  else console.log("backup: skipped (already ran today)");
  if (isDue("last_cleanup_at")) cleanup();
  else console.log("cleanup: skipped (already ran today)");
} else {
  console.error(`unknown mode: ${mode} (use backup, cleanup or maintain)`);
  process.exitCode = 1;
}

db.close();
