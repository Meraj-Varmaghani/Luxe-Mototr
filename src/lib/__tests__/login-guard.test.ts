import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-login-guard-"));
const originalDbPath = process.env.DATABASE_PATH;
const dbGlobal = globalThis as typeof globalThis & { __luxeDb?: DatabaseSync };

type Guard = typeof import("../login-guard");

let guard: Guard;

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(tmpRoot, "guard.db");
  vi.resetModules();
  guard = await import("../login-guard");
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
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("login guard", () => {
  it("locks an account after the maximum number of failures", () => {
    const key = "account-a";
    for (let attempt = 1; attempt < guard.LOGIN_MAX_FAILURES; attempt += 1) {
      expect(guard.recordFailure(key).locked).toBe(false);
    }
    const locked = guard.recordFailure(key);
    expect(locked.locked).toBe(true);
    expect(locked.retryAfter).toBeGreaterThan(0);
    expect(guard.lockState(key).locked).toBe(true);
  });

  it("keeps separate counters per account", () => {
    const other = "account-b";
    expect(guard.lockState(other).locked).toBe(false);
    guard.recordFailure(other);
    expect(guard.lockState(other).locked).toBe(false);
  });

  it("clears the counter after a successful sign-in", () => {
    const key = "account-c";
    guard.recordFailure(key);
    guard.recordFailure(key);
    guard.clearFailures(key);
    // A cleared account needs the full allowance again.
    for (let attempt = 1; attempt < guard.LOGIN_MAX_FAILURES; attempt += 1) {
      expect(guard.recordFailure(key).locked).toBe(false);
    }
    expect(guard.recordFailure(key).locked).toBe(true);
  });

  it("treats an expired lock as a fresh count", () => {
    const key = "account-d";
    const past = Date.now() - 60 * 60 * 1000;
    for (let attempt = 0; attempt < guard.LOGIN_MAX_FAILURES; attempt += 1) {
      guard.recordFailure(key, past);
    }
    expect(guard.lockState(key).locked).toBe(false);
    expect(guard.recordFailure(key).locked).toBe(false);
  });
});
