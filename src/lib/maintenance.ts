import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";

/**
 * Daily SQLite snapshot + 12-month retention cleanup.
 *
 * The snapshot uses `VACUUM INTO`, which writes a consistent copy even while
 * WAL is active (a plain file copy of a WAL database can be torn). Backups are
 * plain `.db` files: to restore, stop the server and copy one over DATABASE_PATH.
 */

// Runtime data directory, not part of the build: the `turbopackIgnore` hints
// below stop the bundler from tracing the whole project (and every backup) into
// the output just because these paths are computed at runtime.
const BACKUP_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  process.env.BACKUP_DIR ?? "backups",
);

function envInt(name: string, fallback: number, min = 1, max = 10_000): number {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function backupDir(): string {
  return BACKUP_DIR;
}

export function retentionDays(): number {
  return envInt("RETENTION_DAYS", 365, 30, 3650);
}

function getMeta(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function setMeta(key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO app_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

function pruneBackups(keep: number): number {
  let entries: string[];
  try {
    entries = fs
      .readdirSync(/*turbopackIgnore: true*/ BACKUP_DIR)
      .filter((name) => /^luxe-\d{4}-\d{2}-\d{2}T[\d-]+Z?\.db$/.test(name))
      .sort()
      .reverse();
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of entries.slice(keep)) {
    try {
      fs.unlinkSync(/*turbopackIgnore: true*/ path.join(BACKUP_DIR, name));
      removed += 1;
    } catch {
      // A locked file is retried on the next run.
    }
  }
  return removed;
}

export type BackupResult = { file: string; removed: number };

export function backupDatabase(): BackupResult {
  const db = getDb();
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[:]/g, "-");
  const target = path.join(BACKUP_DIR, `luxe-${stamp}.db`);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

  const removed = pruneBackups(envInt("BACKUP_KEEP", 14, 1, 365));
  setMeta("last_backup_at", new Date().toISOString());
  console.info(`[backup] wrote ${target} (kept ${envInt("BACKUP_KEEP", 14, 1, 365)}, removed ${removed})`);
  return { file: target, removed };
}

export type CleanupResult = {
  days: number;
  messages: number;
  reservations: number;
  outbox: number;
  sessions: number;
  audit: number;
  loginFailures: number;
  newsletterPending: number;
  mfaChallenges: number;
};

export function cleanupOldData(days = retentionDays()): CleanupResult {
  const db = getDb();
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const cutoff = new Date(now - days * day).toISOString();
  const outboxCutoff = new Date(now - 30 * day).toISOString();

  const messages = Number(db.prepare("DELETE FROM contact_messages WHERE created_at < ?").run(cutoff).changes);
  const reservations = Number(db.prepare("DELETE FROM reservations WHERE created_at < ?").run(cutoff).changes);
  const outbox = Number(
    db.prepare("DELETE FROM email_outbox WHERE created_at < ?").run(outboxCutoff).changes,
  );
  const sessions = Number(db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(new Date(now).toISOString()).changes);
  db.prepare("DELETE FROM rate_limits WHERE window_start < ?").run(now - day);

  // The audit trail keeps a documented one-year window (same as the rest of
  // the data), so it does not grow without bound on a long-lived server.
  const audit = Number(
    db.prepare("DELETE FROM audit_log WHERE created_at < ?").run(cutoff).changes,
  );
  // Lockout rows only matter for minutes; a week of history is plenty.
  const loginFailures = Number(
    db.prepare("DELETE FROM login_failures WHERE updated_at < ?").run(
      new Date(now - 7 * day).toISOString(),
    ).changes,
  );
  // A sign-up that was never confirmed stops being useful 30 days after its
  // link expired; delete the address instead of keeping it forever.
  const newsletterPending = Number(
    db
      .prepare(
        "DELETE FROM newsletter_subscribers WHERE status = 'pending' AND token_expires_at IS NOT NULL AND token_expires_at < ?",
      )
      .run(new Date(now - 30 * day).toISOString()).changes,
  );

  const mfaChallenges = Number(
    db
      .prepare("DELETE FROM admin_mfa_challenges WHERE used_at IS NOT NULL OR expires_at < ?")
      .run(new Date(now).toISOString()).changes,
  );

  setMeta("last_cleanup_at", new Date().toISOString());
  const result = {
    days,
    messages,
    reservations,
    outbox,
    sessions,
    audit,
    loginFailures,
    newsletterPending,
    mfaChallenges,
  };
  console.info(`[cleanup] ${JSON.stringify(result)}`);
  return result;
}

/** Runs the daily backup and the retention job at most once per 24h. */
export function runMaintenanceIfDue(): { backedUp: boolean; cleaned: boolean } {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  let backedUp = false;
  let cleaned = false;

  const lastBackup = Date.parse(getMeta("last_backup_at") ?? "");
  if (!Number.isFinite(lastBackup) || now - lastBackup >= day) {
    try {
      backupDatabase();
      backedUp = true;
    } catch (error) {
      console.error(`[backup] failed: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }

  const lastCleanup = Date.parse(getMeta("last_cleanup_at") ?? "");
  if (!Number.isFinite(lastCleanup) || now - lastCleanup >= day) {
    try {
      cleanupOldData();
      cleaned = true;
    } catch (error) {
      console.error(`[cleanup] failed: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }

  return { backedUp, cleaned };
}
