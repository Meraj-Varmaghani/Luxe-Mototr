import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-maintenance-"));
const originalDbPath = process.env.DATABASE_PATH;
const originalRetention = process.env.RETENTION_DAYS;
const dbGlobal = globalThis as typeof globalThis & { __luxeDb?: DatabaseSync };

type Maintenance = typeof import("../maintenance");
type DbModule = typeof import("../db");

let maintenance: Maintenance;
let getDb: DbModule["getDb"];

const DAY = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(tmpRoot, "maintenance.db");
  delete process.env.RETENTION_DAYS;
  vi.resetModules();
  maintenance = await import("../maintenance");
  ({ getDb } = await import("../db"));
  const db = getDb();

  // Two years of messages: only the fresh one may survive.
  db.prepare(
    `INSERT INTO contact_messages (id, name, email, message, consent_at, created_at, updated_at)
     VALUES ('old-msg', 'قدیمی', 'old@example.ir', 'متن', ?, ?, ?)`,
  ).run(iso(-400), iso(-400), iso(-400));
  db.prepare(
    `INSERT INTO contact_messages (id, name, email, message, consent_at, created_at, updated_at)
     VALUES ('new-msg', 'تازه', 'new@example.ir', 'متن', ?, ?, ?)`,
  ).run(iso(-1), iso(-1), iso(-1));

  db.prepare(
    "INSERT INTO audit_log (action, created_at) VALUES ('login.success', ?), ('car.update', ?)",
  ).run(iso(-400), iso(-1));

  db.prepare(
    "INSERT INTO login_failures (identifier, failures, locked_until, updated_at) VALUES ('stale', 3, 0, ?), ('recent', 1, 0, ?)",
  ).run(iso(-10), iso(-1));

  db.prepare(
    "INSERT INTO admin_users (id, email, password_hash, role, created_at) VALUES ('mfa-admin', 'mfa@example.ir', 'hash', 'owner', ?)",
  ).run(iso(-60));
  db.prepare(
    `INSERT INTO admin_mfa_challenges (id, user_id, account_key, created_at, expires_at, used_at)
     VALUES ('expired-challenge', 'mfa-admin', 'key', ?, ?, NULL),
            ('used-challenge', 'mfa-admin', 'key', ?, ?, ?)`,
  ).run(iso(-60), iso(-10), iso(-1), iso(1), iso(-1));

  db.prepare(
    `INSERT INTO newsletter_subscribers (id, email, status, consent_at, token_expires_at, created_at, updated_at)
     VALUES ('nl-old', 'old-sub@example.ir', 'pending', ?, ?, ?, ?),
            ('nl-live', 'live-sub@example.ir', 'pending', ?, ?, ?, ?),
            ('nl-confirmed', 'confirmed@example.ir', 'confirmed', ?, NULL, ?, ?)`,
  ).run(
    iso(-60), iso(-58), iso(-60), iso(-60),
    iso(-60), iso(2), iso(-60), iso(-60),
    iso(-60), iso(-60), iso(-60),
  );
});

afterAll(() => {
  try {
    dbGlobal.__luxeDb?.close();
  } catch {
    // already closed
  }
  delete dbGlobal.__luxeDb;
  if (originalDbPath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDbPath;
  if (originalRetention === undefined) delete process.env.RETENTION_DAYS;
  else process.env.RETENTION_DAYS = originalRetention;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("cleanupOldData", () => {
  it("applies the documented retention windows to every table", () => {
    const result = maintenance.cleanupOldData();

    expect(result.days).toBe(365);
    expect(result.messages).toBe(1);
    expect(result.audit).toBe(1);
    expect(result.loginFailures).toBe(1);
    expect(result.newsletterPending).toBe(1);
    expect(result.mfaChallenges).toBe(2);

    const db = getDb();
    const messageIds = db
      .prepare("SELECT id FROM contact_messages ORDER BY id")
      .all()
      .map((row) => (row as { id: string }).id);
    expect(messageIds).toEqual(["new-msg"]);

    const actions = db
      .prepare("SELECT action FROM audit_log")
      .all()
      .map((row) => (row as { action: string }).action);
    expect(actions).toEqual(["car.update"]);

    const locks = db
      .prepare("SELECT identifier FROM login_failures")
      .all()
      .map((row) => (row as { identifier: string }).identifier);
    expect(locks).toEqual(["recent"]);

    const subscribers = db
      .prepare("SELECT id FROM newsletter_subscribers ORDER BY id")
      .all()
      .map((row) => (row as { id: string }).id);
    // The confirmed subscriber and the sign-up whose link is still valid stay.
    expect(subscribers).toEqual(["nl-confirmed", "nl-live"]);
  });

  it("records the run so the daily job does not repeat it", () => {
    const row = getDb()
      .prepare("SELECT value FROM app_meta WHERE key = 'last_cleanup_at'")
      .get() as { value: string } | undefined;
    expect(row?.value).toBeTruthy();
    expect(Number.isFinite(Date.parse(row?.value ?? ""))).toBe(true);
  });

  it("is safe to run twice in a row", () => {
    const second = maintenance.cleanupOldData();
    expect(second.messages).toBe(0);
    expect(second.audit).toBe(0);
    expect(second.loginFailures).toBe(0);
    expect(second.newsletterPending).toBe(0);
    expect(second.mfaChallenges).toBe(0);
  });
});
