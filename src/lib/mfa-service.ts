import { hashPassword, verifyPassword, type AdminRole } from "./auth";
import { getDb } from "./db";
import { accountLockKey, clearFailures, lockState, recordFailure } from "./login-guard";
import {
  MFA_CHALLENGE_TTL_SECONDS,
  challengeDigest,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  newChallengeToken,
  normalizeRecoveryCode,
  otpauthUri,
  toAsciiDigits,
  verifyTotp,
} from "./mfa";

export const MFA_CHALLENGE_COOKIE = "luxe_mfa";

export type MfaStatus = {
  enabled: boolean;
  pending: boolean;
  recoveryCodesRemaining: number;
};

export type EnrollmentConfirmResult =
  | { ok: true; recoveryCodes: string[] }
  | { ok: false; reason: "not_started" | "already_enabled" | "invalid" | "replayed" | "expired" };

export type MfaUser = { id: string; email: string; phone: string | null; role: AdminRole };

export type MfaVerifyOutcome =
  | { ok: true; user: MfaUser; method: "totp" | "recovery" }
  | {
      ok: false;
      error: "challenge_invalid" | "account_locked" | "invalid_code" | "mfa_unavailable";
      userId?: string;
      method?: "totp" | "recovery";
      locked?: boolean;
      retryAfter?: number;
    };

type UserMfaRow = {
  id: string;
  email: string;
  phone: string | null;
  role: AdminRole;
  totp_secret_enc: string | null;
  mfa_enabled: number;
  totp_last_used_step: number | null;
};

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

async function hashRecoveryCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map((code) => hashPassword(normalizeRecoveryCode(code))));
}

export function getMfaStatus(userId: string): MfaStatus {
  const db = getDb();
  const row = db
    .prepare("SELECT totp_secret_enc, mfa_enabled FROM admin_users WHERE id = ?")
    .get(userId) as { totp_secret_enc: string | null; mfa_enabled: number } | undefined;
  const remaining = db
    .prepare("SELECT COUNT(*) AS total FROM admin_recovery_codes WHERE user_id = ? AND used_at IS NULL")
    .get(userId) as { total: number };
  return {
    enabled: Boolean(row?.mfa_enabled),
    pending: Boolean(row?.totp_secret_enc) && !row?.mfa_enabled,
    recoveryCodesRemaining: remaining.total,
  };
}

/** Generates a new secret and stores it encrypted as a pending enrolment. */
export function beginEnrollment(userId: string): { secret: string; otpauthUri: string } {
  const db = getDb();
  const row = db.prepare("SELECT email, mfa_enabled FROM admin_users WHERE id = ?").get(userId) as
    | { email: string; mfa_enabled: number }
    | undefined;
  if (!row) throw new Error("admin account not found");
  if (row.mfa_enabled) throw new Error("MFA is already enabled");
  const secret = generateTotpSecret();
  const encrypted = encryptSecret(secret);
  const updated = db
    .prepare(
      `UPDATE admin_users
          SET totp_secret_enc = ?, mfa_enabled = 0, totp_last_used_step = NULL, mfa_enrolled_at = NULL
        WHERE id = ? AND mfa_enabled = 0`,
    )
    .run(encrypted, userId);
  if (Number(updated.changes) !== 1) throw new Error("MFA is already enabled");
  return { secret, otpauthUri: otpauthUri(row.email, secret) };
}

/** Confirms a pending enrolment with the first valid code and issues recovery codes. */
export async function confirmEnrollment(
  userId: string,
  code: string,
  now = Date.now(),
): Promise<EnrollmentConfirmResult> {
  const db = getDb();
  const row = db
    .prepare("SELECT email, totp_secret_enc, mfa_enabled FROM admin_users WHERE id = ?")
    .get(userId) as { email: string; totp_secret_enc: string | null; mfa_enabled: number } | undefined;
  if (!row) return { ok: false, reason: "not_started" };
  if (row.mfa_enabled) return { ok: false, reason: "already_enabled" };
  if (!row.totp_secret_enc) return { ok: false, reason: "not_started" };

  const secret = decryptSecret(row.totp_secret_enc);
  const verified = verifyTotp(secret, code, { now });
  if (!verified.ok) return { ok: false, reason: verified.reason };

  const recoveryCodes = generateRecoveryCodes();
  const hashes = await hashRecoveryCodes(recoveryCodes);
  const stamp = iso(now);

  db.exec("BEGIN IMMEDIATE");
  try {
    const updated = db
      .prepare(
        `UPDATE admin_users
            SET mfa_enabled = 1, totp_last_used_step = ?, mfa_enrolled_at = ?
          WHERE id = ? AND mfa_enabled = 0`,
      )
      .run(verified.step, stamp, userId);
    if (Number(updated.changes) !== 1) {
      db.exec("ROLLBACK");
      return { ok: false, reason: "already_enabled" };
    }
    db.prepare("DELETE FROM admin_recovery_codes WHERE user_id = ?").run(userId);
    const insert = db.prepare(
      "INSERT INTO admin_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)",
    );
    for (const hash of hashes) insert.run(userId, hash, stamp);
    db.prepare("DELETE FROM admin_mfa_challenges WHERE user_id = ?").run(userId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { ok: true, recoveryCodes };
}

/** Replaces every unused recovery code; old codes stop working immediately. */
export async function regenerateRecoveryCodes(userId: string, now = Date.now()): Promise<string[]> {
  const db = getDb();
  const recoveryCodes = generateRecoveryCodes();
  const hashes = await hashRecoveryCodes(recoveryCodes);
  const stamp = iso(now);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM admin_recovery_codes WHERE user_id = ?").run(userId);
    const insert = db.prepare(
      "INSERT INTO admin_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)",
    );
    for (const hash of hashes) insert.run(userId, hash, stamp);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return recoveryCodes;
}

/** Starts a 5-minute, single-use challenge bound to one resolved account. */
export function startChallenge(
  user: { id: string },
  now = Date.now(),
): { token: string; expiresInSeconds: number } {
  const db = getDb();
  const token = newChallengeToken();
  const createdAt = iso(now);
  const expiresAt = iso(now + MFA_CHALLENGE_TTL_SECONDS * 1000);
  db.prepare("DELETE FROM admin_mfa_challenges WHERE expires_at <= ? OR used_at IS NOT NULL").run(createdAt);
  db.prepare("DELETE FROM admin_mfa_challenges WHERE user_id = ?").run(user.id);
  db.prepare(
    `INSERT INTO admin_mfa_challenges (id, user_id, account_key, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(challengeDigest(token), user.id, accountLockKey(user.id), createdAt, expiresAt);
  return { token, expiresInSeconds: MFA_CHALLENGE_TTL_SECONDS };
}

/**
 * Verifies a TOTP or recovery code against a live challenge. A wrong code
 * counts toward the same per-account lockout as the password step; the caller
 * is responsible for writing the audit row for failures.
 */
export async function verifyMfaChallenge(
  token: string | undefined,
  code: string,
  now = Date.now(),
): Promise<MfaVerifyOutcome> {
  if (!token) return { ok: false, error: "challenge_invalid" };
  const db = getDb();
  const nowIso = iso(now);
  const challenge = db
    .prepare(
      `SELECT id, user_id, account_key, expires_at, used_at
         FROM admin_mfa_challenges WHERE id = ?`,
    )
    .get(challengeDigest(token)) as
    | { id: string; user_id: string; account_key: string; expires_at: string; used_at: string | null }
    | undefined;
  if (!challenge || challenge.used_at || challenge.expires_at <= nowIso) {
    return { ok: false, error: "challenge_invalid", userId: challenge?.user_id };
  }

  // Keyed by the resolved account, never by the submitted email/phone, so both
  // identifiers of one admin share a single second-factor allowance.
  const lockKey = accountLockKey(challenge.user_id);
  const lock = lockState(lockKey, now);
  if (lock.locked) {
    return {
      ok: false,
      error: "account_locked",
      userId: challenge.user_id,
      retryAfter: lock.retryAfter,
    };
  }

  const user = db
    .prepare(
      `SELECT id, email, phone, role, totp_secret_enc, mfa_enabled, totp_last_used_step
         FROM admin_users WHERE id = ?`,
    )
    .get(challenge.user_id) as UserMfaRow | undefined;
  if (!user || !user.mfa_enabled || !user.totp_secret_enc) {
    return { ok: false, error: "challenge_invalid", userId: challenge.user_id };
  }

  const compact = toAsciiDigits(code.trim()).replace(/\s+/g, "");
  const method: "totp" | "recovery" = /^\d{6}$/.test(compact) ? "totp" : "recovery";
  let valid = false;

  if (method === "totp") {
    let secret: string;
    try {
      secret = decryptSecret(user.totp_secret_enc);
    } catch {
      return { ok: false, error: "mfa_unavailable", userId: user.id, method };
    }
    const verified = verifyTotp(secret, code, { now, lastUsedStep: user.totp_last_used_step });
    if (verified.ok) {
      const spent = db
        .prepare(
          `UPDATE admin_users SET totp_last_used_step = ?
            WHERE id = ? AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)`,
        )
        .run(verified.step, user.id, verified.step);
      valid = Number(spent.changes) === 1;
    }
  } else {
    const normalized = normalizeRecoveryCode(code);
    if (normalized.length >= 8 && normalized.length <= 32) {
      const rows = db
        .prepare("SELECT id, code_hash FROM admin_recovery_codes WHERE user_id = ? AND used_at IS NULL")
        .all(user.id) as Array<{ id: number; code_hash: string }>;
      for (const row of rows) {
        if (await verifyPassword(row.code_hash, normalized)) {
          const spent = db
            .prepare("UPDATE admin_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL")
            .run(nowIso, row.id);
          if (Number(spent.changes) === 1) {
            valid = true;
            break;
          }
        }
      }
    }
  }

  if (!valid) {
    const state = recordFailure(lockKey, now);
    return {
      ok: false,
      error: "invalid_code",
      userId: user.id,
      method,
      locked: state.locked,
      retryAfter: state.retryAfter,
    };
  }

  const consumed = db
    .prepare(
      `UPDATE admin_mfa_challenges SET used_at = ?
        WHERE id = ? AND used_at IS NULL AND expires_at > ?`,
    )
    .run(nowIso, challenge.id, nowIso);
  if (Number(consumed.changes) !== 1) {
    return { ok: false, error: "challenge_invalid", userId: user.id };
  }
  clearFailures(lockKey);
  return {
    ok: true,
    user: { id: user.id, email: user.email, phone: user.phone, role: user.role },
    method,
  };
}

export type MfaCodeCheck = "ok" | "invalid" | "not_enabled" | "unavailable";

/**
 * Step-up check for a current TOTP code, used by credential-replacement routes.
 * The verified step is spent atomically, so the same code cannot be replayed.
 */
export function verifyMfaCodeForUser(userId: string, code: string, now = Date.now()): MfaCodeCheck {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT totp_secret_enc, mfa_enabled, totp_last_used_step FROM admin_users WHERE id = ?",
    )
    .get(userId) as
    | { totp_secret_enc: string | null; mfa_enabled: number; totp_last_used_step: number | null }
    | undefined;
  if (!row) return "invalid";
  if (!row.mfa_enabled || !row.totp_secret_enc) return "not_enabled";

  let secret: string;
  try {
    secret = decryptSecret(row.totp_secret_enc);
  } catch {
    return "unavailable";
  }

  const verified = verifyTotp(secret, code, { now, lastUsedStep: row.totp_last_used_step });
  if (!verified.ok) return "invalid";
  const spent = db
    .prepare(
      `UPDATE admin_users SET totp_last_used_step = ?
        WHERE id = ? AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)`,
    )
    .run(verified.step, userId, verified.step);
  return Number(spent.changes) === 1 ? "ok" : "invalid";
}
