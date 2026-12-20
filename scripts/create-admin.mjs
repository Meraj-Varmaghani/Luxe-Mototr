#!/usr/bin/env node
/**
 * Create or rotate an admin account in the local SQLite database.
 *
 *   npm run db:admin -- --phone 09121234567 --password "a-long-password"
 *   npm run db:admin -- --email you@example.com --password "a-long-password"
 *   npm run db:admin -- --phone 09121234567 --email you@example.com --password "a-long-password"
 *
 * Password may also come from ADMIN_PASSWORD, phone from ADMIN_PHONE, email from ADMIN_EMAIL.
 * Phone numbers are normalized to `09xxxxxxxxx` with the same helper the login API uses.
 * Passing both attaches/updates both identifiers on one account; an existing account found by
 * either identifier gets its password rotated and its sessions revoked.
 * The password is never printed; only a hash (Argon2id) is stored.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hash } from "@node-rs/argon2";
import { normalizeIranPhone } from "../src/lib/phone.ts";

const args = process.argv.slice(2);

function arg(name) {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = args[index + 1];
  return value !== undefined && !value.startsWith("--") ? value : undefined;
}

const rawPhone = (arg("phone") ?? process.env.ADMIN_PHONE ?? "").trim();
const rawEmail = (arg("email") ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = arg("password") ?? process.env.ADMIN_PASSWORD ?? "";

const USAGE =
  'usage: npm run db:admin -- (--phone 09121234567 | --email you@example.com) --password "a-long-password"';

if ((!rawPhone && !rawEmail) || !password) {
  console.error(USAGE);
  process.exit(1);
}

const phone = rawPhone ? normalizeIranPhone(rawPhone) : null;
if (rawPhone && !phone) {
  console.error("phone is not a valid Iranian mobile number (e.g. 09121234567 or +989121234567)");
  process.exit(1);
}
if (rawEmail && !rawEmail.includes("@")) {
  console.error("email is not valid");
  process.exit(1);
}
if (password.length < 12) {
  console.error("password must be at least 12 characters");
  process.exit(1);
}

const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "luxe.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA busy_timeout = 5000;");

db.exec(`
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
`);

// Additive migration for databases created before phone login existed.
const adminColumns = new Set(
  db
    .prepare("PRAGMA table_info(admin_users)")
    .all()
    .map((row) => row.name),
);
if (!adminColumns.has("phone")) db.exec("ALTER TABLE admin_users ADD COLUMN phone TEXT");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_phone ON admin_users (phone);");

const byPhone = phone
  ? db.prepare("SELECT id, email, phone FROM admin_users WHERE phone = ?").get(phone)
  : undefined;
const byEmail = rawEmail
  ? db.prepare("SELECT id, email, phone FROM admin_users WHERE email = ?").get(rawEmail)
  : undefined;

if (byPhone && byEmail && byPhone.id !== byEmail.id) {
  console.error("phone and email belong to two different admin accounts; refusing to merge them");
  db.close();
  process.exit(1);
}

const existing = byPhone ?? byEmail;

const passwordHash = await hash(password, {
  algorithm: 2, // Argon2id
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
});

const label = (email, phoneNumber) => `${email}${phoneNumber ? ` (phone ${phoneNumber})` : ""}`;

db.exec("BEGIN IMMEDIATE");
try {
  if (existing) {
    const nextEmail = rawEmail || existing.email;
    const nextPhone = phone ?? existing.phone ?? null;
    db.prepare("UPDATE admin_users SET email = ?, phone = ?, password_hash = ? WHERE id = ?").run(
      nextEmail,
      nextPhone,
      passwordHash,
      existing.id,
    );
    db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").run(existing.id);
    db.exec("COMMIT");
    console.log(`updated admin ${label(nextEmail, nextPhone)}; existing sessions revoked`);
  } else {
    // email is NOT NULL in the existing schema; a phone-only admin gets an
    // unroutable internal placeholder that can later be replaced with --email.
    const storedEmail = rawEmail || `${phone}@admin.luxe-motors.local`;
    db.prepare(
      "INSERT INTO admin_users (id, email, phone, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'owner', ?)",
    ).run(crypto.randomUUID(), storedEmail, phone, passwordHash, new Date().toISOString());
    db.exec("COMMIT");
    console.log(`created admin ${label(storedEmail, phone)}`);
  }
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.close();
}
