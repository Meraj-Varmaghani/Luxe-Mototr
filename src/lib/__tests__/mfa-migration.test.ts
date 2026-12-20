import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-mfa-migration-"));
const dbFile = path.join(tmpRoot, "legacy.db");
const originalDbPath = process.env.DATABASE_PATH;
const dbGlobal = globalThis as typeof globalThis & { __luxeDb?: DatabaseSync };

function closeDb(): void {
  try {
    dbGlobal.__luxeDb?.close();
  } catch {
    // already closed
  }
  delete dbGlobal.__luxeDb;
}

afterAll(() => {
  closeDb();
  if (originalDbPath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDbPath;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("MFA schema migration", () => {
  it("adds MFA columns and tables to an existing database without touching existing accounts", async () => {
    // Database exactly as the previous release left it: no MFA columns or tables.
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE admin_users (
        id            TEXT PRIMARY KEY,
        email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone         TEXT,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'agent')),
        created_at    TEXT NOT NULL,
        last_login_at TEXT
      );
      CREATE UNIQUE INDEX idx_admin_users_phone ON admin_users (phone);
      INSERT INTO admin_users (id, email, phone, password_hash, role, created_at, last_login_at)
      VALUES ('legacy-admin', 'legacy@example.ir', '09121234567', '$argon2id$existing-hash', 'owner',
              '2026-12-15T00:00:00.000Z', '2026-12-15T10:00:00.000Z');
    `);
    legacy.close();

    process.env.DATABASE_PATH = dbFile;
    vi.resetModules();
    const first = await import("../db");
    const db = first.getDb();

    const columns = new Set(
      (db.prepare("PRAGMA table_info(admin_users)").all() as Array<{ name: string }>).map((row) => row.name),
    );
    for (const column of ["totp_secret_enc", "mfa_enabled", "totp_last_used_step", "mfa_enrolled_at"]) {
      expect(columns.has(column)).toBe(true);
    }
    const tables = new Set(
      (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map(
        (row) => row.name,
      ),
    );
    expect(tables.has("admin_mfa_challenges")).toBe(true);
    expect(tables.has("admin_recovery_codes")).toBe(true);

    const row = db
      .prepare(
        "SELECT id, email, phone, password_hash, role, last_login_at, totp_secret_enc, mfa_enabled FROM admin_users WHERE id = ?",
      )
      .get("legacy-admin") as Record<string, unknown>;
    expect(row).toEqual({
      id: "legacy-admin",
      email: "legacy@example.ir",
      phone: "09121234567",
      password_hash: "$argon2id$existing-hash",
      role: "owner",
      last_login_at: "2026-12-15T10:00:00.000Z",
      totp_secret_enc: null,
      mfa_enabled: 0,
    });

    // Running the migration again on the same file is a no-op.
    closeDb();
    vi.resetModules();
    const second = await import("../db");
    const reopened = second.getDb();
    expect(
      (reopened.prepare("SELECT COUNT(*) AS n FROM admin_users").get() as { n: number }).n,
    ).toBe(1);
    const mfaRow = reopened.prepare("SELECT email FROM admin_users WHERE id = 'legacy-admin'").get() as {
      email: string;
    };
    expect(mfaRow.email).toBe("legacy@example.ir");
  });
});
