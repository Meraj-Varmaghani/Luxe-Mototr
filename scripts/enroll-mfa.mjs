#!/usr/bin/env node
/**
 * Enrol an admin account in TOTP two-factor login from the command line.
 *
 *   npm run db:mfa -- --email you@example.com
 *   npm run db:mfa -- --phone 09121234567
 *   npm run db:mfa -- --email you@example.com --code 123456   # non-interactive
 *   npm run db:mfa -- --email you@example.com --reset          # replace a lost authenticator
 *
 * Prints a provisioning URI (the QR payload) and the Base32 secret, asks for
 * the current 6-digit code to confirm the first factor is working, then turns
 * MFA on, prints 10 single-use recovery codes once, and revokes old sessions.
 * The secret is stored encrypted with MFA_ENCRYPTION_KEY (set it in .env).
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { DatabaseSync } from "node:sqlite";
import { hash } from "@node-rs/argon2";
import {
  decodeMfaKey,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  otpauthUri,
  verifyTotp,
} from "../src/lib/mfa.ts";
import { normalizeIranPhone } from "../src/lib/phone.ts";

try {
  process.loadEnvFile?.();
} catch {
  // No .env file: the shell environment is used as-is.
}

const args = process.argv.slice(2);

function arg(name) {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = args[index + 1];
  return value !== undefined && !value.startsWith("--") ? value : undefined;
}

const rawPhone = (arg("phone") ?? process.env.ADMIN_PHONE ?? "").trim();
const rawEmail = (arg("email") ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const providedCode = arg("code");
const reset = args.includes("--reset");

const USAGE =
  'usage: npm run db:mfa -- (--email you@example.com | --phone 09121234567) [--code 123456] [--reset]';

if (!rawPhone && !rawEmail) {
  console.error(USAGE);
  process.exit(1);
}

const phone = rawPhone ? normalizeIranPhone(rawPhone) : null;
if (rawPhone && !phone) {
  console.error("phone is not a valid Iranian mobile number (e.g. 09121234567)");
  process.exit(1);
}

const rawKey = process.env.MFA_ENCRYPTION_KEY?.trim() ?? "";
const encryptionKey = rawKey ? decodeMfaKey(rawKey) : null;
if (!encryptionKey) {
  console.error(
    "MFA_ENCRYPTION_KEY is missing or invalid. Set a 32-byte key in .env before enrolling MFA.\n" +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
  );
  process.exit(1);
}

const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "luxe.db");
if (!fs.existsSync(dbPath)) {
  console.error(`database not found at ${dbPath}; create an admin first with npm run db:admin`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA busy_timeout = 5000;");

const hasAdminTable = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admin_users'")
  .get();
if (!hasAdminTable) {
  console.error("admin_users table does not exist; create an admin first with npm run db:admin");
  db.close();
  process.exit(1);
}

// Additive schema, identical to src/lib/db.ts, so the script also works before the server restarts.
const adminColumns = new Set(db.prepare("PRAGMA table_info(admin_users)").all().map((row) => row.name));
for (const [name, ddl] of [
  ["totp_secret_enc", "totp_secret_enc TEXT"],
  ["mfa_enabled", "mfa_enabled INTEGER NOT NULL DEFAULT 0"],
  ["totp_last_used_step", "totp_last_used_step INTEGER"],
  ["mfa_enrolled_at", "mfa_enrolled_at TEXT"],
]) {
  if (!adminColumns.has(name)) db.exec(`ALTER TABLE admin_users ADD COLUMN ${ddl}`);
}
db.exec(`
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

const user = phone
  ? db.prepare("SELECT id, email, phone, mfa_enabled FROM admin_users WHERE phone = ?").get(phone)
  : db.prepare("SELECT id, email, phone, mfa_enabled FROM admin_users WHERE email = ?").get(rawEmail);

if (!user) {
  console.error(phone ? `no admin account found with phone ${phone}` : `no admin account found with email ${rawEmail}`);
  db.close();
  process.exit(1);
}

if (user.mfa_enabled && !reset) {
  console.error(
    `MFA is already enabled for ${user.email}. Use --reset to replace the authenticator secret and recovery codes.`,
  );
  db.close();
  process.exit(1);
}

const secret = generateTotpSecret();

console.log(`MFA enrolment started for ${user.email}`);
console.log("Add this account to an authenticator app (Google Authenticator, Aegis, 1Password, ...):");
console.log(`  URI (QR payload): ${otpauthUri(user.email, secret)}`);
console.log(`  Secret (manual):  ${secret}`);

let code = providedCode;
if (!code) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    code = await rl.question("Enter the current 6-digit code from the app: ");
  } finally {
    rl.close();
  }
}

const verified = verifyTotp(secret, code ?? "", { now: Date.now() });
if (!verified.ok) {
  console.error(
    `The code was ${verified.reason === "replayed" ? "already used" : "not valid"}; ` +
      `${user.mfa_enabled ? "existing MFA settings were left unchanged" : "MFA is not enabled"}. Run the command again.`,
  );
  db.close();
  process.exit(1);
}

// Only write the new secret after the user proved the authenticator works, so a
// failed `--reset` can never downgrade an already-protected account.
const encrypted = encryptSecret(secret, encryptionKey);
const recoveryCodes = generateRecoveryCodes();
const hashes = await Promise.all(
  recoveryCodes.map((recoveryCode) =>
    hash(normalizeRecoveryCode(recoveryCode), {
      algorithm: 2, // Argon2id
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    }),
  ),
);
const now = new Date().toISOString();

db.exec("BEGIN IMMEDIATE");
try {
  const updated = user.mfa_enabled
    ? db
        .prepare(
          `UPDATE admin_users
              SET totp_secret_enc = ?, mfa_enabled = 1, totp_last_used_step = ?, mfa_enrolled_at = ?
            WHERE id = ?`,
        )
        .run(encrypted, verified.step, now, user.id)
    : db
        .prepare(
          `UPDATE admin_users
              SET totp_secret_enc = ?, mfa_enabled = 1, totp_last_used_step = ?, mfa_enrolled_at = ?
            WHERE id = ? AND mfa_enabled = 0`,
        )
        .run(encrypted, verified.step, now, user.id);
  if (Number(updated.changes) !== 1) throw new Error("MFA state changed while enrolling; try again");
  db.prepare("DELETE FROM admin_recovery_codes WHERE user_id = ?").run(user.id);
  const insert = db.prepare(
    "INSERT INTO admin_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)",
  );
  for (const digest of hashes) insert.run(user.id, digest, now);
  db.prepare("DELETE FROM admin_mfa_challenges WHERE user_id = ?").run(user.id);
  db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").run(user.id);
  db.exec("COMMIT");
} catch (error) {
  try {
    db.exec("ROLLBACK");
  } catch {
    // transaction already rolled back by SQLite
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  db.close();
}
if (process.exitCode) process.exit(1);

console.log("");
console.log(`MFA enabled for ${user.email}. Existing sessions were revoked.`);
console.log("Recovery codes (shown once; store them offline, each works once):");
for (const recoveryCode of recoveryCodes) console.log(`  ${recoveryCode}`);
