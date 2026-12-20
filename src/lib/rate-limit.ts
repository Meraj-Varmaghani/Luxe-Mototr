import crypto from "node:crypto";
import { getDb } from "./db";
import { isPlaceholderSalt } from "./secrets";

export type RateLimitResult = { ok: boolean; retryAfter: number; remaining: number };

let lastCleanup = 0;

/**
 * Fixed-window limiter persisted in SQLite, so restarts and deploys do not
 * reset counters. Redis becomes worthwhile only with multiple app servers.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const db = getDb();
  const now = Date.now();

  if (now - lastCleanup > 10 * 60 * 1000) {
    lastCleanup = now;
    db.prepare("DELETE FROM rate_limits WHERE window_start < ?").run(now - 24 * 60 * 60 * 1000);
  }

  const row = db.prepare("SELECT window_start, count FROM rate_limits WHERE key = ?").get(key) as
    | { window_start: number; count: number }
    | undefined;

  if (!row || row.window_start + windowMs <= now) {
    db.prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1`,
    ).run(key, now);
    return { ok: true, retryAfter: 0, remaining: Math.max(0, limit - 1) };
  }

  const next = row.count + 1;
  db.prepare("UPDATE rate_limits SET count = ? WHERE key = ?").run(next, key);

  if (next > limit) {
    return {
      ok: false,
      retryAfter: Math.max(1, Math.ceil((row.window_start + windowMs - now) / 1000)),
      remaining: 0,
    };
  }
  return { ok: true, retryAfter: 0, remaining: Math.max(0, limit - next) };
}

/**
 * Stable, non-reversible key for per-email/per-phone limits (never keep raw PII
 * in memory or in the counter table). The salt stops an attacker who can read
 * the table from testing guessed addresses against the hashes.
 */
const DEV_KEY_SALT = "local-dev-key-salt";

function keySalt(): string {
  const salt = process.env.RATE_LIMIT_SALT?.trim() || process.env.IP_HASH_SALT?.trim();
  if (salt && !isPlaceholderSalt(salt)) return salt;
  if (process.env.NODE_ENV !== "production") return DEV_KEY_SALT;
  return "";
}

export function subjectKey(value: string): string {
  const normalized = value.trim().toLowerCase();
  return crypto.createHash("sha256").update(`${keySalt()}:${normalized}`).digest("hex").slice(0, 32);
}

export function emailKey(email: string): string {
  return subjectKey(email);
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomRefSuffix(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let result = "";
  for (const byte of bytes) result += REF_ALPHABET[byte % REF_ALPHABET.length];
  return result;
}

/** Human-friendly public reference used instead of exposing internal ids. */
export function newPublicRef(prefix: "LM" | "RS" | "NL"): string {
  return `${prefix}-${randomRefSuffix()}`;
}

export function uniquePublicRef(prefix: "LM" | "RS", table: "contact_messages" | "reservations"): string {
  const db = getDb();
  const statement = db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = newPublicRef(prefix);
    if (!statement.get(candidate)) return candidate;
  }
  return `${prefix}-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}
