import crypto from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { getDb } from "./db";

export const SESSION_COOKIE = "luxe_admin";

// @node-rs/argon2 exposes Argon2id as a const enum, which is erased at runtime
// under `isolatedModules`; 2 is the documented numeric value.
const ARGON2ID = 2;

const ttlHours = Number(process.env.SESSION_TTL_HOURS ?? 12);
export const SESSION_TTL_SECONDS = Math.min(72, Math.max(1, Number.isFinite(ttlHours) ? ttlHours : 12)) * 3600;

export type AdminRole = "owner" | "agent";
export type AdminUser = { id: string; email: string; role: AdminRole };

export async function hashPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: ARGON2ID,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Runs a real Argon2 verification when the account does not exist so that
 * response time does not reveal which phone numbers or emails are admins.
 */
let dummyHash: string | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= await hashPassword("timing-equalizer-placeholder");
  await verifyPassword(dummyHash, password);
}

function tokenDigest(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function cookieSecure(): boolean {
  if (process.env.COOKIE_SECURE === "1") return true;
  if (process.env.COOKIE_SECURE === "0") return false;
  return process.env.NODE_ENV === "production";
}

export function createSession(userId: string, userAgent: string): { token: string; maxAge: number } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  db.prepare(
    "INSERT INTO admin_sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)",
  ).run(tokenDigest(token), userId, now.toISOString(), expires.toISOString(), userAgent.slice(0, 300));
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now.toISOString());
  return { token, maxAge: SESSION_TTL_SECONDS };
}

export function getSessionUser(token: string | undefined): AdminUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.role, s.expires_at
         FROM admin_sessions s
         JOIN admin_users u ON u.id = s.user_id
        WHERE s.id = ?`,
    )
    .get(tokenDigest(token)) as { id: string; email: string; role: AdminRole; expires_at: string } | undefined;
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare("DELETE FROM admin_sessions WHERE id = ?").run(tokenDigest(token));
    return null;
  }
  return { id: row.id, email: row.email, role: row.role };
}

export function deleteSession(token: string | undefined): void {
  if (!token) return;
  getDb().prepare("DELETE FROM admin_sessions WHERE id = ?").run(tokenDigest(token));
}

/** Revokes every session of a user, optionally keeping the caller's current one. */
export function revokeUserSessions(userId: string, exceptToken?: string): void {
  const db = getDb();
  if (exceptToken) {
    db.prepare("DELETE FROM admin_sessions WHERE user_id = ? AND id <> ?").run(userId, tokenDigest(exceptToken));
    return;
  }
  db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").run(userId);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function getSessionFromRequest(request: Request): AdminUser | null {
  return getSessionUser(readCookie(request, SESSION_COOKIE));
}

/** True when the account may change or export data. Agents can only read. */
export function isOwner(user: AdminUser | null): boolean {
  return user?.role === "owner";
}

/**
 * CSRF guard for cookie-authenticated mutations. Browsers always send either
 * `Sec-Fetch-Site` or `Origin` on a state-changing request, so a mismatch is
 * rejected; a non-browser client that sends neither is still accepted, with
 * `SameSite=Lax` as the second barrier.
 */
export function isSameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
