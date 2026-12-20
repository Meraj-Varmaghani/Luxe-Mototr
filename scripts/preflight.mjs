#!/usr/bin/env node
/**
 * Pre-start / pre-deploy gate.
 *
 *   NODE_ENV=production npm run db:preflight
 *
 * Exits non-zero when:
 *   - MFA_ENFORCEMENT resolves to `required` and any admin still has
 *     `mfa_enabled=0` (the password step will refuse those accounts), or
 *   - production secrets are missing or still published placeholder values:
 *     MFA_ENCRYPTION_KEY (32-byte key), IP_HASH_SALT and RATE_LIMIT_SALT.
 *
 * Read-only: opens the database read-only and never prints a secret.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { decodeMfaKey } from "../src/lib/mfa.ts";
import { resolveMfaEnforcement } from "../src/lib/mfa-policy.ts";
import { isPlaceholderSalt } from "../src/lib/secrets.ts";

try {
  process.loadEnvFile?.();
} catch {
  // No .env file: the shell environment is used as-is.
}

const issues = [];
const enforcement = resolveMfaEnforcement();
const production = process.env.NODE_ENV === "production";

function maskEmail(value) {
  const at = value.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${value.slice(0, 1)}***${value.slice(at)}`;
}

if (production || enforcement === "required") {
  const encryptionKey = process.env.MFA_ENCRYPTION_KEY?.trim() ?? "";
  if (!decodeMfaKey(encryptionKey)) {
    issues.push("MFA_ENCRYPTION_KEY is missing, a placeholder, or not a 32-byte key (64 hex or base64)");
  }
  for (const name of ["IP_HASH_SALT", "RATE_LIMIT_SALT"]) {
    const value = process.env[name]?.trim() ?? "";
    if (!value || isPlaceholderSalt(value)) {
      issues.push(`${name} is missing or still a published placeholder value`);
    }
  }
}

const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "luxe.db");
let adminCount = 0;
let unenrolled = [];

if (!fs.existsSync(dbPath)) {
  issues.push(`database not found at ${dbPath}; run npm run db:admin first`);
} else {
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const hasTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admin_users'")
      .get();
    if (!hasTable) {
      issues.push("admin_users table is missing; create an admin first with npm run db:admin");
    } else {
      const columns = new Set(
        db
          .prepare("PRAGMA table_info(admin_users)")
          .all()
          .map((row) => row.name),
      );
      if (!columns.has("mfa_enabled")) {
        issues.push(
          "admin_users.mfa_enabled is missing; apply the additive migration with the app or npm run db:mfa once",
        );
      } else {
        const rows = db
          .prepare("SELECT email, COALESCE(mfa_enabled, 0) AS mfa_enabled FROM admin_users ORDER BY email")
          .all();
        adminCount = rows.length;
        unenrolled = rows.filter((row) => Number(row.mfa_enabled) !== 1);
        if (enforcement === "required" && unenrolled.length > 0) {
          issues.push(
            `${unenrolled.length} admin account(s) still have MFA disabled: ` +
              `${unenrolled.map((row) => maskEmail(String(row.email))).join(", ")}. ` +
              "Enrol each one with npm run db:mfa before starting.",
          );
        }
      }
    }
  } catch (error) {
    issues.push(`could not read the database: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try {
      db?.close();
    } catch {
      // already closed
    }
  }
}

console.log(
  `[preflight] NODE_ENV=${process.env.NODE_ENV ?? "unset"} MFA_ENFORCEMENT=${enforcement} ` +
    `admins=${adminCount} enrolled=${adminCount - unenrolled.length} unenrolled=${unenrolled.length}`,
);

if (issues.length > 0) {
  for (const issue of issues) console.error(`[preflight] FAIL: ${issue}`);
  process.exit(1);
}

if (!production && enforcement !== "required") {
  console.log(
    "[preflight] OK (development/optional mode: production secrets and MFA enrolment are not enforced; run with NODE_ENV=production for the deployment gate).",
  );
} else if (enforcement === "optional" && unenrolled.length > 0) {
  console.log(
    `[preflight] OK with override: MFA_ENFORCEMENT=optional leaves ${unenrolled.length} admin(s) on password-only login until enrolled.`,
  );
} else {
  console.log("[preflight] OK: MFA enrolment and production secrets are ready.");
}
