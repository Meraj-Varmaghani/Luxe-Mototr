import { getDb } from "./db";

/** Per-account brute-force guard, separate from the per-IP request limiter. */
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;

export type LockState = { locked: boolean; retryAfter: number };

let lastCleanup = 0;

function cleanup(now: number): void {
  if (now - lastCleanup < 60 * 60 * 1000) return;
  lastCleanup = now;
  getDb().prepare("DELETE FROM login_failures WHERE updated_at < ?").run(
    new Date(now - 24 * 60 * 60 * 1000).toISOString(),
  );
}

export function lockState(identifier: string, now = Date.now()): LockState {
  const row = getDb()
    .prepare("SELECT locked_until FROM login_failures WHERE identifier = ?")
    .get(identifier) as { locked_until: number } | undefined;
  if (!row || row.locked_until <= now) return { locked: false, retryAfter: 0 };
  return { locked: true, retryAfter: Math.max(1, Math.ceil((row.locked_until - now) / 1000)) };
}

export function recordFailure(identifier: string, now = Date.now()): LockState {
  cleanup(now);
  const db = getDb();
  const row = db
    .prepare("SELECT failures, locked_until FROM login_failures WHERE identifier = ?")
    .get(identifier) as { failures: number; locked_until: number } | undefined;

  // An expired lock starts a fresh count; the route never calls this while locked.
  const previous = !row || (row.locked_until > 0 && row.locked_until <= now) ? 0 : row.failures;
  const failures = previous + 1;
  const lockedUntil = failures >= MAX_FAILURES ? now + LOCK_MS : 0;

  db.prepare(
    `INSERT INTO login_failures (identifier, failures, locked_until, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(identifier) DO UPDATE SET
       failures = excluded.failures,
       locked_until = excluded.locked_until,
       updated_at = excluded.updated_at`,
  ).run(identifier, failures, lockedUntil, new Date(now).toISOString());

  return lockedUntil > now
    ? { locked: true, retryAfter: Math.ceil(LOCK_MS / 1000) }
    : { locked: false, retryAfter: 0 };
}

export function clearFailures(identifier: string): void {
  getDb().prepare("DELETE FROM login_failures WHERE identifier = ?").run(identifier);
}

/**
 * Lockout keys. Once the account row is resolved, every identifier (email or
 * phone) maps to the same counter so an attacker cannot get two allowances.
 * Hashed identifiers are only a fallback for accounts that do not exist.
 */
export function accountLockKey(userId: string): string {
  return `user:${userId}`;
}

export function identifierLockKey(subjectHash: string): string {
  return `identifier:${subjectHash}`;
}

/** Step-up re-authentication counters, separate per management operation. */
export type ReauthPurpose = "enroll" | "confirm" | "recovery";

export function reauthLockKey(userId: string, purpose: ReauthPurpose): string {
  return `reauth:${purpose}:user:${userId}`;
}

export const LOGIN_MAX_FAILURES = MAX_FAILURES;
export const LOGIN_LOCK_MS = LOCK_MS;
