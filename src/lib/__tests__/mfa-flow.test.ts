import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generateTotp } from "../mfa";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-mfa-flow-"));
const dbGlobal = globalThis as typeof globalThis & { __luxeDb?: DatabaseSync };
const savedEnv = {
  DATABASE_PATH: process.env.DATABASE_PATH,
  MFA_ENCRYPTION_KEY: process.env.MFA_ENCRYPTION_KEY,
  MFA_ENFORCEMENT: process.env.MFA_ENFORCEMENT,
  TRUST_PROXY_HOPS: process.env.TRUST_PROXY_HOPS,
  IP_HASH_SALT: process.env.IP_HASH_SALT,
  RATE_LIMIT_SALT: process.env.RATE_LIMIT_SALT,
};

let db: DatabaseSync;
let auth: typeof import("../auth");
let service: typeof import("../mfa-service");
let loginRoute: typeof import("@/app/api/auth/login/route");
let mfaRoute: typeof import("@/app/api/auth/mfa/route");
let adminStatusRoute: typeof import("@/app/api/admin/mfa/route");
let adminEnrollRoute: typeof import("@/app/api/admin/mfa/enroll/route");
let adminConfirmRoute: typeof import("@/app/api/admin/mfa/confirm/route");
let adminRecoveryRoute: typeof import("@/app/api/admin/mfa/recovery-codes/route");
let authRateLimitModule: typeof import("../auth-rate-limit");
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

function post(url: string, body: unknown, options: { cookie?: string; ip?: string } = {}): Request {
  return new Request(`http://localhost:3000${url}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": options.ip ?? nextIp(),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function get(url: string, options: { cookie?: string; ip?: string } = {}): Request {
  return new Request(`http://localhost:3000${url}`, {
    headers: {
      "x-forwarded-for": options.ip ?? nextIp(),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
  });
}

function cookieFrom(response: Response, name: string): string | undefined {
  for (const header of response.headers.getSetCookie()) {
    const [pair] = header.split(";");
    const [key, ...rest] = pair.split("=");
    if (key.trim() === name) return rest.join("=");
  }
  return undefined;
}

function setCookieHeader(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((header) => header.startsWith(`${name}=`));
}

async function createAdmin(
  email: string,
  password = "a-very-long-password-1",
  role: "owner" | "agent" = "owner",
  phone: string | null = null,
): Promise<{ id: string; password: string }> {
  const id = crypto.randomUUID();
  const passwordHash = await auth.hashPassword(password);
  db.prepare(
    "INSERT INTO admin_users (id, email, phone, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, email, phone, passwordHash, role, new Date().toISOString());
  return { id, password };
}

function wrongTotp(secret: string, now = Date.now()): string {
  return generateTotp(secret, now) === "000000" ? "000001" : "000000";
}

async function enableMfa(id: string): Promise<{ secret: string; recoveryCodes: string[] }> {
  const { secret } = service.beginEnrollment(id);
  const now = Date.now();
  const result = await service.confirmEnrollment(id, generateTotp(secret, now), now);
  if (!result.ok) throw new Error(`enrolment failed: ${result.reason}`);
  return { secret, recoveryCodes: result.recoveryCodes };
}

async function login(email: string, password: string, ip?: string) {
  const response = await loginRoute.POST(post("/api/auth/login", { email, password }, { ip }));
  const body = (await response.json()) as {
    ok?: boolean;
    mfaRequired?: boolean;
    expiresInSeconds?: number;
    user?: { email: string };
    error?: { code: string };
  };
  return { response, body };
}

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(tmpRoot, "mfa.db");
  process.env.MFA_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
  process.env.MFA_ENFORCEMENT = "optional";
  process.env.TRUST_PROXY_HOPS = "1";
  process.env.IP_HASH_SALT = crypto.randomBytes(32).toString("hex");
  process.env.RATE_LIMIT_SALT = crypto.randomBytes(32).toString("hex");
  vi.resetModules();
  const dbModule = await import("../db");
  db = dbModule.getDb();
  auth = await import("../auth");
  service = await import("../mfa-service");
  authRateLimitModule = await import("../auth-rate-limit");
  loginRoute = await import("@/app/api/auth/login/route");
  mfaRoute = await import("@/app/api/auth/mfa/route");
  adminStatusRoute = await import("@/app/api/admin/mfa/route");
  adminEnrollRoute = await import("@/app/api/admin/mfa/enroll/route");
  adminConfirmRoute = await import("@/app/api/admin/mfa/confirm/route");
  adminRecoveryRoute = await import("@/app/api/admin/mfa/recovery-codes/route");
});

afterAll(() => {
  try {
    dbGlobal.__luxeDb?.close();
  } catch {
    // already closed
  }
  delete dbGlobal.__luxeDb;
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("password-only accounts", () => {
  it("still sign in with one step and receive a session cookie", async () => {
    const admin = await createAdmin("plain@example.ir");
    const { response, body } = await login("plain@example.ir", admin.password);
    expect(response.status).toBe(200);
    expect(body.mfaRequired).toBeUndefined();
    expect(body.user?.email).toBe("plain@example.ir");
    expect(cookieFrom(response, "luxe_admin")).toBeTruthy();
    const sessions = db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number };
    expect(sessions.n).toBe(1);
  });
});

describe("MFA enrolment and two-step login", () => {
  it("stores the secret encrypted and the recovery codes hashed", async () => {
    const admin = await createAdmin("owner-mfa@example.ir");
    const { secret } = service.beginEnrollment(admin.id);
    const pending = service.getMfaStatus(admin.id);
    expect(pending).toEqual({ enabled: false, pending: true, recoveryCodesRemaining: 0 });

    const now = Date.now();
    const wrong = generateTotp(secret, now) === "000000" ? "000001" : "000000";
    expect(await service.confirmEnrollment(admin.id, wrong, now)).toEqual({ ok: false, reason: "invalid" });
    expect(service.getMfaStatus(admin.id).enabled).toBe(false);

    const result = await service.confirmEnrollment(admin.id, generateTotp(secret, now), now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.recoveryCodes).toHaveLength(10);

    const row = db
      .prepare("SELECT totp_secret_enc, mfa_enabled, totp_last_used_step, mfa_enrolled_at FROM admin_users WHERE id = ?")
      .get(admin.id) as { totp_secret_enc: string; mfa_enabled: number; totp_last_used_step: number; mfa_enrolled_at: string };
    expect(row.mfa_enabled).toBe(1);
    expect(row.totp_secret_enc).not.toContain(secret);
    expect(row.totp_secret_enc.startsWith("v1.")).toBe(true);
    expect(row.totp_last_used_step).toBe(Math.floor(now / 1000 / 30));
    expect(row.mfa_enrolled_at).toBeTruthy();

    const stored = db
      .prepare("SELECT code_hash FROM admin_recovery_codes WHERE user_id = ?")
      .all(admin.id) as Array<{ code_hash: string }>;
    expect(stored).toHaveLength(10);
    for (const entry of stored) {
      expect(entry.code_hash.startsWith("$argon2id$")).toBe(true);
      expect(result.recoveryCodes).not.toContain(entry.code_hash);
    }
    expect(service.getMfaStatus(admin.id)).toEqual({ enabled: true, pending: false, recoveryCodesRemaining: 10 });
  });

  it("creates a session only after a valid code; challenge and TOTP are single use", async () => {
    const admin = await createAdmin("two-step@example.ir");
    const { secret, recoveryCodes } = await enableMfa(admin.id);
    const ip = nextIp();

    const first = await login("two-step@example.ir", admin.password, ip);
    expect(first.response.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, mfaRequired: true, expiresInSeconds: 300 });
    expect(cookieFrom(first.response, "luxe_admin")).toBeUndefined();
    const challengeToken = cookieFrom(first.response, "luxe_mfa");
    expect(challengeToken).toBeTruthy();
    expect(cookieFrom(first.response, "luxe_mfa")).not.toContain(admin.id);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number }).n,
    ).toBe(0);
    const before = db.prepare("SELECT last_login_at FROM admin_users WHERE id = ?").get(admin.id) as { last_login_at: string | null };
    expect(before.last_login_at).toBeNull();

    // No challenge cookie: rejected.
    const noCookie = await mfaRoute.POST(post("/api/auth/mfa", { code: "123456" }, { ip }));
    expect(noCookie.status).toBe(401);
    expect(((await noCookie.json()) as { error: { code: string } }).error.code).toBe("mfa_expired");

    // Wrong code counts as a failure and keeps the challenge alive.
    const wrong = generateTotp(secret) === "000000" ? "000001" : "000000";
    const wrongResponse = await mfaRoute.POST(
      post("/api/auth/mfa", { code: wrong }, { cookie: `luxe_mfa=${challengeToken}`, ip }),
    );
    expect(wrongResponse.status).toBe(401);
    expect(((await wrongResponse.json()) as { error: { code: string } }).error.code).toBe("invalid_code");

    // Correct code creates the session and clears the challenge cookie. The
    // enrolment confirmation already spent the current step, so use the next.
    const goodCode = generateTotp(secret, Date.now() + 30_000);
    const okResponse = await mfaRoute.POST(
      post("/api/auth/mfa", { code: goodCode }, { cookie: `luxe_mfa=${challengeToken}`, ip }),
    );
    expect(okResponse.status).toBe(200);
    const okBody = (await okResponse.json()) as { ok: boolean; user: { email: string } };
    expect(okBody).toMatchObject({ ok: true, user: { email: "two-step@example.ir" } });
    expect(cookieFrom(okResponse, "luxe_admin")).toBeTruthy();
    expect(setCookieHeader(okResponse, "luxe_mfa")).toMatch(/Max-Age=0/i);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number }).n,
    ).toBe(1);
    const after = db.prepare("SELECT last_login_at FROM admin_users WHERE id = ?").get(admin.id) as { last_login_at: string | null };
    expect(after.last_login_at).toBeTruthy();

    // Same challenge again: single use fails even with a fresh valid code.
    const replayChallenge = await mfaRoute.POST(
      post("/api/auth/mfa", { code: generateTotp(secret) }, { cookie: `luxe_mfa=${challengeToken}`, ip }),
    );
    expect(replayChallenge.status).toBe(401);
    expect(((await replayChallenge.json()) as { error: { code: string } }).error.code).toBe("mfa_expired");

    // New challenge with the already-spent TOTP code: replay rejected.
    const second = await login("two-step@example.ir", admin.password, ip);
    const secondChallenge = cookieFrom(second.response, "luxe_mfa");
    const replayCode = await mfaRoute.POST(
      post("/api/auth/mfa", { code: goodCode }, { cookie: `luxe_mfa=${secondChallenge}`, ip }),
    );
    expect(replayCode.status).toBe(401);
    expect(((await replayCode.json()) as { error: { code: string } }).error.code).toBe("invalid_code");

    // Recovery code (16 symbols, lowercase with spaces instead of dashes) works once.
    const recovery = recoveryCodes[0];
    expect(recovery).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    const typedRecovery = recovery.toLowerCase().replace(/-/g, " ");
    const recoveryResponse = await mfaRoute.POST(
      post("/api/auth/mfa", { code: typedRecovery }, { cookie: `luxe_mfa=${secondChallenge}`, ip }),
    );
    expect(recoveryResponse.status).toBe(200);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number }).n,
    ).toBe(2);
    expect(service.getMfaStatus(admin.id).recoveryCodesRemaining).toBe(9);

    // The same recovery code fails on a fresh challenge.
    const third = await login("two-step@example.ir", admin.password, ip);
    const thirdChallenge = cookieFrom(third.response, "luxe_mfa");
    const reused = await mfaRoute.POST(
      post("/api/auth/mfa", { code: recovery }, { cookie: `luxe_mfa=${thirdChallenge}`, ip }),
    );
    expect(reused.status).toBe(401);
    expect(((await reused.json()) as { error: { code: string } }).error.code).toBe("invalid_code");

    const audits = db
      .prepare("SELECT action, detail FROM audit_log WHERE target_id = ? ORDER BY id")
      .all(admin.id) as Array<{ action: string; detail: string }>;
    expect(audits.filter((entry) => entry.action === "auth.mfa_failed").length).toBe(3);
    expect(audits.map((entry) => entry.action).sort()).toEqual([
      "auth.login",
      "auth.login",
      "auth.mfa_failed",
      "auth.mfa_failed",
      "auth.mfa_failed",
    ]);
    expect(audits.filter((entry) => entry.action === "auth.login").map((entry) => entry.detail)).toEqual([
      "mfa:totp",
      "mfa:recovery",
    ]);
    // Codes and secrets never reach the audit trail.
    for (const entry of audits) {
      expect(entry.detail).not.toContain(recovery);
      expect(entry.detail).not.toContain(secret);
    }
  });

  it("rejects an expired challenge", async () => {
    const admin = await createAdmin("expired@example.ir");
    const { secret } = await enableMfa(admin.id);
    const ip = nextIp();
    const started = await login("expired@example.ir", admin.password, ip);
    const challenge = cookieFrom(started.response, "luxe_mfa");
    db.prepare("UPDATE admin_mfa_challenges SET expires_at = ? WHERE user_id = ?").run(
      new Date(Date.now() - 1000).toISOString(),
      admin.id,
    );
    const response = await mfaRoute.POST(
      post("/api/auth/mfa", { code: generateTotp(secret) }, { cookie: `luxe_mfa=${challenge}`, ip }),
    );
    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("mfa_expired");
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number }).n,
    ).toBe(0);
  });

  it("locks the account after repeated wrong codes and audits every failure", async () => {
    const admin = await createAdmin("locked@example.ir");
    const { secret } = await enableMfa(admin.id);
    const ip = nextIp();
    const started = await login("locked@example.ir", admin.password, ip);
    const challenge = cookieFrom(started.response, "luxe_mfa");
    const cookie = `luxe_mfa=${challenge}`;

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const wrong = generateTotp(secret) === "000000" ? "000001" : "000000";
      const response = await mfaRoute.POST(post("/api/auth/mfa", { code: wrong }, { cookie, ip }));
      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_code");
    }

    // The challenge is bound to the resolved account id, not the email used.
    const challengeRow = db
      .prepare("SELECT account_key FROM admin_mfa_challenges WHERE user_id = ?")
      .get(admin.id) as { account_key: string };
    expect(challengeRow.account_key).toBe(`user:${admin.id}`);

    // The account is locked for the same key the password step uses.
    const locked = await mfaRoute.POST(
      post("/api/auth/mfa", { code: generateTotp(secret) }, { cookie, ip }),
    );
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe("account_locked");

    // From another IP the password step also reports the lock, not a wrong password.
    const freshIp = nextIp();
    const passwordStep = await login("locked@example.ir", admin.password, freshIp);
    expect(passwordStep.response.status).toBe(429);
    expect(passwordStep.body.error?.code).toBe("account_locked");

    const auditRows = db
      .prepare("SELECT action, detail FROM audit_log WHERE target_id = ? AND action = 'auth.mfa_failed' ORDER BY id")
      .all(admin.id) as Array<{ action: string; detail: string }>;
    expect(auditRows).toHaveLength(8);
    expect(auditRows[7]?.detail).toBe("totp locked");
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?").get(admin.id) as { n: number }).n,
    ).toBe(0);
  });

  it("rejects malformed or unknown-field payloads", async () => {
    const admin = await createAdmin("strict@example.ir");
    await enableMfa(admin.id);
    const started = await login("strict@example.ir", admin.password);
    const challenge = cookieFrom(started.response, "luxe_mfa");
    const extra = await mfaRoute.POST(
      post("/api/auth/mfa", { code: "123456", remember: true }, { cookie: `luxe_mfa=${challenge}` }),
    );
    expect(extra.status).toBe(422);
    const empty = await mfaRoute.POST(post("/api/auth/mfa", { code: "" }, { cookie: `luxe_mfa=${challenge}` }));
    expect(empty.status).toBe(422);
    const crossSite = await mfaRoute.POST(
      new Request("http://localhost:3000/api/auth/mfa", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://evil.example",
          "x-forwarded-for": nextIp(),
        },
        body: JSON.stringify({ code: "123456" }),
      }),
    );
    expect(crossSite.status).toBe(403);
  });
});

describe("admin MFA management routes", () => {
  it("requires authentication, an owner session and re-authentication with the current password", async () => {
    const owner = await createAdmin("manage-owner@example.ir");
    const agent = await createAdmin("manage-agent@example.ir", "agent-long-password-1", "agent");
    const ownerSession = auth.createSession(owner.id, "test");
    const ownerOtherSession = auth.createSession(owner.id, "other-device");
    const agentSession = auth.createSession(agent.id, "test");
    const ownerCookie = `luxe_admin=${ownerSession.token}`;
    const agentCookie = `luxe_admin=${agentSession.token}`;

    expect((await adminStatusRoute.GET(get("/api/admin/mfa"))).status).toBe(401);
    expect((await adminStatusRoute.GET(get("/api/admin/mfa", { cookie: agentCookie }))).status).toBe(403);
    const statusResponse = await adminStatusRoute.GET(get("/api/admin/mfa", { cookie: ownerCookie }));
    expect(statusResponse.status).toBe(200);
    expect(await statusResponse.json()).toEqual({ enabled: false, pending: false, recoveryCodesRemaining: 0 });

    // Enrol: owner only, no session for an agent.
    const agentEnroll = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password }, { cookie: agentCookie }),
    );
    expect(agentEnroll.status).toBe(403);
    const outsiderOrigin = await adminEnrollRoute.POST(
      new Request("http://localhost:3000/api/admin/mfa/enroll", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: ownerCookie,
          origin: "http://evil.example",
          "x-forwarded-for": nextIp(),
        },
        body: JSON.stringify({ password: owner.password }),
      }),
    );
    expect(outsiderOrigin.status).toBe(403);

    const strict = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password, extra: "x" }, { cookie: ownerCookie }),
    );
    expect(strict.status).toBe(422);

    const wrongPassword = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: "not-the-password" }, { cookie: ownerCookie }),
    );
    expect(wrongPassword.status).toBe(403);
    expect(((await wrongPassword.json()) as { error: { code: string } }).error.code).toBe("invalid_password");

    const enrolled = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password }, { cookie: ownerCookie }),
    );
    expect(enrolled.status).toBe(200);
    const enrollment = (await enrolled.json()) as { secret: string; otpauthUri: string; issuer: string };
    expect(enrollment.secret).toMatch(/^[A-Z2-7]+$/);
    expect(enrollment.otpauthUri).toContain(`secret=${enrollment.secret}`);
    expect(enrollment.issuer).toBe("Luxe Motors");
    expect(enrolled.headers.get("cache-control")).toBe("no-store");
    expect(
      (await (await adminStatusRoute.GET(get("/api/admin/mfa", { cookie: ownerCookie }))).json()) as object,
    ).toMatchObject({ enabled: false, pending: true });

    // Cannot start again while enabled? Currently pending: starting again rotates the secret.
    const wrongCode = generateTotp(enrollment.secret) === "000000" ? "000001" : "000000";
    const badConfirm = await adminConfirmRoute.POST(
      post("/api/admin/mfa/confirm", { password: owner.password, code: wrongCode }, { cookie: ownerCookie }),
    );
    expect(badConfirm.status).toBe(422);

    const confirmed = await adminConfirmRoute.POST(
      post(
        "/api/admin/mfa/confirm",
        { password: owner.password, code: generateTotp(enrollment.secret) },
        { cookie: ownerCookie },
      ),
    );
    expect(confirmed.status).toBe(200);
    const confirmedBody = (await confirmed.json()) as { ok: boolean; enabled: boolean; recoveryCodes: string[] };
    expect(confirmedBody).toMatchObject({ ok: true, enabled: true });
    expect(confirmedBody.recoveryCodes).toHaveLength(10);

    // M-3: enabling MFA revokes every session, including the pre-enrolment
    // session that made the request, and clears the session cookie.
    expect(auth.getSessionUser(ownerOtherSession.token)).toBeNull();
    expect(auth.getSessionUser(ownerSession.token)).toBeNull();
    expect(setCookieHeader(confirmed, "luxe_admin")).toMatch(/Max-Age=0/i);
    expect((await adminStatusRoute.GET(get("/api/admin/mfa", { cookie: ownerCookie }))).status).toBe(401);

    // A fresh session created after confirmation (or a fresh MFA login) works.
    const postConfirmSession = auth.createSession(owner.id, "after-confirm");
    const postConfirmCookie = `luxe_admin=${postConfirmSession.token}`;
    const afterConfirm = (await (
      await adminStatusRoute.GET(get("/api/admin/mfa", { cookie: postConfirmCookie }))
    ).json()) as { enabled: boolean; pending: boolean; recoveryCodesRemaining: number };
    expect(afterConfirm).toEqual({ enabled: true, pending: false, recoveryCodesRemaining: 10 });

    const alreadyEnabled = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password }, { cookie: postConfirmCookie }),
    );
    expect(alreadyEnabled.status).toBe(409);

    // Regenerating recovery codes requires session, owner role, the current
    // password AND a current TOTP code (M-2).
    expect(
      (await adminRecoveryRoute.POST(post("/api/admin/mfa/recovery-codes", { password: owner.password, code: "123456" }))).status,
    ).toBe(401);
    expect(
      (
        await adminRecoveryRoute.POST(
          post("/api/admin/mfa/recovery-codes", { password: owner.password, code: "123456" }, { cookie: agentCookie }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminRecoveryRoute.POST(
          post("/api/admin/mfa/recovery-codes", { password: "wrong-password-123", code: "123456" }, { cookie: postConfirmCookie }),
        )
      ).status,
    ).toBe(403);
    const passwordOnly = await adminRecoveryRoute.POST(
      post("/api/admin/mfa/recovery-codes", { password: owner.password }, { cookie: postConfirmCookie }),
    );
    expect(passwordOnly.status).toBe(422);
    const wrongCodeRegen = await adminRecoveryRoute.POST(
      post(
        "/api/admin/mfa/recovery-codes",
        { password: owner.password, code: wrongTotp(enrollment.secret, Date.now() + 30_000) },
        { cookie: postConfirmCookie },
      ),
    );
    expect(wrongCodeRegen.status).toBe(422);
    expect(((await wrongCodeRegen.json()) as { error: { code: string } }).error.code).toBe("invalid_code");

    const oldCode = confirmedBody.recoveryCodes[0];
    const regenerated = await adminRecoveryRoute.POST(
      post(
        "/api/admin/mfa/recovery-codes",
        { password: owner.password, code: generateTotp(enrollment.secret, Date.now() + 30_000) },
        { cookie: postConfirmCookie },
      ),
    );
    expect(regenerated.status).toBe(200);
    const fresh = (await regenerated.json()) as { recoveryCodes: string[] };
    expect(fresh.recoveryCodes).toHaveLength(10);
    expect(fresh.recoveryCodes).not.toContain(oldCode);
    for (const code of fresh.recoveryCodes) {
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
    }

    const challenge = service.startChallenge({ id: owner.id });
    expect(await service.verifyMfaChallenge(challenge.token, oldCode)).toMatchObject({ ok: false, error: "invalid_code" });
    const rotatedChallenge = service.startChallenge({ id: owner.id });
    expect(await service.verifyMfaChallenge(rotatedChallenge.token, fresh.recoveryCodes[0])).toMatchObject({
      ok: true,
      method: "recovery",
    });

    const audits = db
      .prepare("SELECT action, detail FROM audit_log WHERE target_id = ? ORDER BY id")
      .all(owner.id) as Array<{ action: string; detail: string }>;
    const actions = audits.map((entry) => entry.action);
    expect(actions).toContain("mfa.reauth_failed");
    expect(actions).toContain("mfa.enroll_started");
    expect(actions).toContain("mfa.confirm_failed");
    expect(actions).toContain("mfa.enrolled");
    expect(actions).toContain("mfa.recovery_regenerated");
    for (const entry of audits) {
      expect(entry.detail).not.toContain(enrollment.secret);
      expect(entry.detail).not.toContain(fresh.recoveryCodes[0]);
    }
  });
});

describe("M-1 account lockout keyed by resolved account", () => {
  it("locks both email and phone logins after eight wrong second-factor codes", async () => {
    const password = "dual-identifier-pass-1";
    const admin = await createAdmin("dual@example.ir", password, "owner", "09121234567");
    const { secret } = await enableMfa(admin.id);
    const ip = nextIp();

    const started = await login("dual@example.ir", password, ip);
    const challenge = cookieFrom(started.response, "luxe_mfa");
    expect(challenge).toBeTruthy();
    const challengeRow = db
      .prepare("SELECT account_key FROM admin_mfa_challenges WHERE user_id = ?")
      .get(admin.id) as { account_key: string };
    expect(challengeRow.account_key).toBe(`user:${admin.id}`);

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const response = await mfaRoute.POST(
        post("/api/auth/mfa", { code: wrongTotp(secret) }, { cookie: `luxe_mfa=${challenge}`, ip }),
      );
      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_code");
    }

    const byEmail = await login("dual@example.ir", password, nextIp());
    expect(byEmail.response.status).toBe(429);
    expect(byEmail.body.error?.code).toBe("account_locked");

    const byPhoneResponse = await loginRoute.POST(
      post("/api/auth/login", { phone: "09121234567", password }, { ip: nextIp() }),
    );
    expect(byPhoneResponse.status).toBe(429);
    const byPhoneBody = (await byPhoneResponse.json()) as { error: { code: string } };
    expect(byPhoneBody.error.code).toBe("account_locked");
  });

  it("uses a hashed identifier fallback only for unknown accounts", async () => {
    const email = "ghost-account@example.ir";
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const response = await loginRoute.POST(
        post("/api/auth/login", { email, password: "wrong-password-123" }, { ip: nextIp() }),
      );
      expect(response.status).toBe(401);
    }

    const { subjectKey } = await import("../rate-limit");
    const key = `identifier:${subjectKey(`email:${email}`)}`;
    const row = db
      .prepare("SELECT failures, locked_until FROM login_failures WHERE identifier = ?")
      .get(key) as { failures: number; locked_until: number } | undefined;
    expect(row?.failures).toBe(8);
    expect(row?.locked_until).toBeGreaterThan(Date.now());
    expect(key).not.toContain(email);

    const locked = await loginRoute.POST(
      post("/api/auth/login", { email, password: "wrong-password-123" }, { ip: nextIp() }),
    );
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe("account_locked");
  });
});

describe("M-2 per-user re-auth lockout", () => {
  it("locks enrol re-auth per owner after eight wrong passwords, independently of IP and of normal login", async () => {
    const owner = await createAdmin("reauth-lock@example.ir");
    const other = await createAdmin("reauth-other@example.ir");
    const ownerSession = auth.createSession(owner.id, "test");
    const otherSession = auth.createSession(other.id, "test");
    const cookie = `luxe_admin=${ownerSession.token}`;
    const otherCookie = `luxe_admin=${otherSession.token}`;

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const response = await adminEnrollRoute.POST(
        post("/api/admin/mfa/enroll", { password: "wrong-password-123" }, { cookie, ip: nextIp() }),
      );
      if (attempt < 8) {
        expect(response.status).toBe(403);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_password");
      } else {
        expect(response.status).toBe(429);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("account_locked");
      }
    }

    // Even the correct password is refused for this owner from a fresh address.
    const locked = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password }, { cookie, ip: nextIp() }),
    );
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe("account_locked");

    // Another owner is not affected by this account's lockout.
    const otherOk = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: other.password }, { cookie: otherCookie, ip: nextIp() }),
    );
    expect(otherOk.status).toBe(200);

    // The confirm route has its own purpose key: it is not locked by enroll
    // failures and reaches the pending-enrolment check instead.
    const confirmNotLocked = await adminConfirmRoute.POST(
      post("/api/admin/mfa/confirm", { password: owner.password, code: "123456" }, { cookie, ip: nextIp() }),
    );
    expect(confirmNotLocked.status).toBe(409);
    expect(((await confirmNotLocked.json()) as { error: { code: string } }).error.code).toBe("mfa_not_started");

    // The password-step counter is separate: normal login still succeeds.
    const normalLogin = await login("reauth-lock@example.ir", owner.password, nextIp());
    expect(normalLogin.response.status).toBe(200);
    expect(cookieFrom(normalLogin.response, "luxe_admin")).toBeTruthy();

    const auditRows = db
      .prepare("SELECT detail FROM audit_log WHERE target_id = ? AND action = 'mfa.reauth_failed' ORDER BY id")
      .all(owner.id) as Array<{ detail: string }>;
    expect(auditRows).toHaveLength(8);
    expect(auditRows.slice(0, 7).every((row) => row.detail === "enroll")).toBe(true);
    expect(auditRows[7]?.detail).toBe("enroll locked");
  });

  it("counts wrong TOTP codes for recovery-code regeneration and returns account_locked", async () => {
    const owner = await createAdmin("reauth-code@example.ir");
    const { secret } = await enableMfa(owner.id);
    const session = auth.createSession(owner.id, "test");
    const cookie = `luxe_admin=${session.token}`;

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const response = await adminRecoveryRoute.POST(
        post(
          "/api/admin/mfa/recovery-codes",
          { password: owner.password, code: wrongTotp(secret, Date.now() + 30_000) },
          { cookie, ip: nextIp() },
        ),
      );
      if (attempt < 8) {
        expect(response.status).toBe(422);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_code");
      } else {
        expect(response.status).toBe(429);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("account_locked");
      }
    }

    const locked = await adminRecoveryRoute.POST(
      post(
        "/api/admin/mfa/recovery-codes",
        { password: owner.password, code: generateTotp(secret, Date.now() + 30_000) },
        { cookie, ip: nextIp() },
      ),
    );
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe("account_locked");

    const remaining = db
      .prepare("SELECT COUNT(*) AS n FROM admin_recovery_codes WHERE user_id = ? AND used_at IS NULL")
      .get(owner.id) as { n: number };
    expect(remaining.n).toBe(10);
  });

  it("locks confirm re-auth after eight wrong passwords without affecting enroll or another owner", async () => {
    const owner = await createAdmin("confirm-lock@example.ir");
    const other = await createAdmin("confirm-other@example.ir");
    const ownerCookie = `luxe_admin=${auth.createSession(owner.id, "test").token}`;
    const otherCookie = `luxe_admin=${auth.createSession(other.id, "test").token}`;

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const response = await adminConfirmRoute.POST(
        post(
          "/api/admin/mfa/confirm",
          { password: "wrong-password-123", code: "123456" },
          { cookie: ownerCookie, ip: nextIp() },
        ),
      );
      if (attempt < 8) {
        expect(response.status).toBe(403);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_password");
      } else {
        expect(response.status).toBe(429);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("account_locked");
      }
    }

    const locked = await adminConfirmRoute.POST(
      post("/api/admin/mfa/confirm", { password: owner.password, code: "123456" }, { cookie: ownerCookie, ip: nextIp() }),
    );
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe("account_locked");

    // Enrolment step-up has its own key for this owner.
    const enrollSeparate = await adminEnrollRoute.POST(
      post("/api/admin/mfa/enroll", { password: owner.password }, { cookie: ownerCookie, ip: nextIp() }),
    );
    expect(enrollSeparate.status).toBe(200);

    // Another owner's confirmation re-auth is untouched.
    const otherOk = await adminConfirmRoute.POST(
      post("/api/admin/mfa/confirm", { password: other.password, code: "123456" }, { cookie: otherCookie, ip: nextIp() }),
    );
    expect(otherOk.status).toBe(409);
    expect(((await otherOk.json()) as { error: { code: string } }).error.code).toBe("mfa_not_started");
  });
});

describe("H-1 authentication rate limits", () => {
  it("does not create a rejecting global bucket for unknown client addresses", async () => {
    const previous = process.env.TRUST_PROXY_HOPS;
    process.env.TRUST_PROXY_HOPS = "0";
    try {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const response = await loginRoute.POST(
          post(
            "/api/auth/login",
            { email: `nobody-${attempt}@example.ir`, password: "wrong-password-123" },
            { ip: nextIp() },
          ),
        );
        expect(response.status).toBe(401);
      }

      const victim = await createAdmin("untrusted-victim@example.ir");
      const ok = await login("untrusted-victim@example.ir", victim.password, nextIp());
      expect(ok.response.status).toBe(200);
      expect(cookieFrom(ok.response, "luxe_admin")).toBeTruthy();
    } finally {
      process.env.TRUST_PROXY_HOPS = previous;
    }
  });

  it("gives two trusted-proxy client addresses independent login buckets", async () => {
    const ipA = nextIp();
    const ipB = nextIp();
    const { limit } = authRateLimitModule.AUTH_RATE_LIMITS.login;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const response = await loginRoute.POST(
        post(
          "/api/auth/login",
          { email: `bucketed-${attempt}@example.ir`, password: "wrong-password-123" },
          { ip: ipA },
        ),
      );
      expect(response.status).toBe(401);
    }

    const blocked = await loginRoute.POST(
      post("/api/auth/login", { email: "bucketed-extra@example.ir", password: "wrong-password-123" }, { ip: ipA }),
    );
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe("rate_limited");

    const victim = await createAdmin("trusted-b@example.ir");
    const ok = await login("trusted-b@example.ir", victim.password, ipB);
    expect(ok.response.status).toBe(200);
    expect(cookieFrom(ok.response, "luxe_admin")).toBeTruthy();
  });

  it("keeps login and second-factor counters separate", async () => {
    const loginIp = nextIp();
    const mfaIp = nextIp();
    const challengeIp = nextIp();

    // Exhaust the login bucket for loginIp.
    const loginLimit = authRateLimitModule.AUTH_RATE_LIMITS.login.limit;
    for (let attempt = 0; attempt < loginLimit; attempt += 1) {
      await loginRoute.POST(
        post(
          "/api/auth/login",
          { email: `login-bucket-${attempt}@example.ir`, password: "wrong-password-123" },
          { ip: loginIp },
        ),
      );
    }
    const loginBlocked = await loginRoute.POST(
      post("/api/auth/login", { email: "login-bucket-extra@example.ir", password: "wrong-password-123" }, { ip: loginIp }),
    );
    expect(loginBlocked.status).toBe(429);

    // The second step from the same address still reaches code verification.
    const admin = await createAdmin("bucket-mfa@example.ir");
    const { secret } = await enableMfa(admin.id);
    const started = await login("bucket-mfa@example.ir", admin.password, challengeIp);
    const challenge = cookieFrom(started.response, "luxe_mfa");
    const mfaNotBlocked = await mfaRoute.POST(
      post("/api/auth/mfa", { code: wrongTotp(secret) }, { cookie: `luxe_mfa=${challenge}`, ip: loginIp }),
    );
    expect(mfaNotBlocked.status).toBe(401);
    expect(((await mfaNotBlocked.json()) as { error: { code: string } }).error.code).toBe("invalid_code");

    // Exhaust the second-factor bucket for mfaIp (account lockout may also
    // engage, but every request past the IP limit is rejected as rate_limited).
    const mfaLimit = authRateLimitModule.AUTH_RATE_LIMITS.mfa.limit;
    for (let attempt = 0; attempt < mfaLimit; attempt += 1) {
      await mfaRoute.POST(
        post("/api/auth/mfa", { code: wrongTotp(secret) }, { cookie: `luxe_mfa=${challenge}`, ip: mfaIp }),
      );
    }
    const mfaBlocked = await mfaRoute.POST(
      post("/api/auth/mfa", { code: wrongTotp(secret) }, { cookie: `luxe_mfa=${challenge}`, ip: mfaIp }),
    );
    expect(mfaBlocked.status).toBe(429);
    expect(((await mfaBlocked.json()) as { error: { code: string } }).error.code).toBe("rate_limited");

    // The password step from mfaIp has its own bucket and still works.
    const victim = await createAdmin("bucket-login@example.ir");
    const ok = await login("bucket-login@example.ir", victim.password, mfaIp);
    expect(ok.response.status).toBe(200);
  });

  it("rejects cross-site login requests before they can spend a victim's attempts or buckets", async () => {
    const victim = await createAdmin("csrf-victim@example.ir");
    const ip = nextIp();
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const crossSite = new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://evil.example",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email: "csrf-victim@example.ir", password: "wrong-password-123" }),
      });
      const response = await loginRoute.POST(crossSite);
      expect(response.status).toBe(403);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("forbidden_origin");
    }

    const failures = db
      .prepare("SELECT COUNT(*) AS n FROM login_failures WHERE identifier = ?")
      .get(`user:${victim.id}`) as { n: number };
    expect(failures.n).toBe(0);

    const ok = await login("csrf-victim@example.ir", victim.password, ip);
    expect(ok.response.status).toBe(200);
    expect(cookieFrom(ok.response, "luxe_admin")).toBeTruthy();
  });
});

describe("H-2 MFA enforcement", () => {
  it("refuses password-only sessions for unenrolled owners and agents when required", async () => {
    const previous = process.env.MFA_ENFORCEMENT;
    process.env.MFA_ENFORCEMENT = "required";
    try {
      const owner = await createAdmin("enforce-owner@example.ir");
      const agent = await createAdmin("enforce-agent@example.ir", "agent-enforce-pass-1", "agent");

      for (const account of [
        { email: "enforce-owner@example.ir", admin: owner },
        { email: "enforce-agent@example.ir", admin: agent },
      ]) {
        const response = await loginRoute.POST(
          post("/api/auth/login", { email: account.email, password: account.admin.password }, { ip: nextIp() }),
        );
        expect(response.status).toBe(403);
        expect(cookieFrom(response, "luxe_admin")).toBeUndefined();
        expect(cookieFrom(response, "luxe_mfa")).toBeUndefined();
        expect(await response.json()).toEqual({
          error: {
            code: "mfa_enrollment_required",
            message:
              "ورود دومرحله‌ای برای این حساب اجباری است اما هنوز فعال نشده است. با مدیر سیستم تماس بگیرید تا حساب شما را ثبت‌نام کند.",
          },
        });
        const row = db
          .prepare("SELECT last_login_at FROM admin_users WHERE id = ?")
          .get(account.admin.id) as { last_login_at: string | null };
        expect(row.last_login_at).toBeNull();
        const sessions = db
          .prepare("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = ?")
          .get(account.admin.id) as { n: number };
        expect(sessions.n).toBe(0);
        expect((await adminStatusRoute.GET(get("/api/admin/mfa"))).status).toBe(401);
      }

      const enforcementAudit = db
        .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.mfa_enrollment_required'")
        .get() as { n: number };
      expect(enforcementAudit.n).toBe(2);

      // Once enrolled, the password step only issues a short-lived challenge.
      const { secret } = await enableMfa(agent.id);
      const challenged = await login("enforce-agent@example.ir", agent.password, nextIp());
      expect(challenged.response.status).toBe(200);
      expect(challenged.body).toMatchObject({ ok: true, mfaRequired: true });
      expect(cookieFrom(challenged.response, "luxe_admin")).toBeUndefined();
      const challenge = cookieFrom(challenged.response, "luxe_mfa");
      expect(challenge).toBeTruthy();

      const completed = await mfaRoute.POST(
        post(
          "/api/auth/mfa",
          { code: generateTotp(secret, Date.now() + 30_000) },
          { cookie: `luxe_mfa=${challenge}`, ip: nextIp() },
        ),
      );
      expect(completed.status).toBe(200);
      expect(cookieFrom(completed, "luxe_admin")).toBeTruthy();
    } finally {
      process.env.MFA_ENFORCEMENT = previous;
    }
  });

  it("does not treat a successful enrolment as allowed before the second step", async () => {
    const previous = process.env.MFA_ENFORCEMENT;
    process.env.MFA_ENFORCEMENT = "required";
    try {
      const admin = await createAdmin("enrolled-required@example.ir");
      const { secret } = await enableMfa(admin.id);

      // Password alone gets only a challenge and no session cookie.
      const challenged = await login("enrolled-required@example.ir", admin.password, nextIp());
      expect(challenged.response.status).toBe(200);
      expect(challenged.body).toMatchObject({ ok: true, mfaRequired: true });
      expect(cookieFrom(challenged.response, "luxe_admin")).toBeUndefined();
      expect(cookieFrom(challenged.response, "luxe_mfa")).toBeTruthy();

      const completed = await mfaRoute.POST(
        post(
          "/api/auth/mfa",
          { code: generateTotp(secret, Date.now() + 30_000) },
          { cookie: `luxe_mfa=${cookieFrom(challenged.response, "luxe_mfa")}`, ip: nextIp() },
        ),
      );
      expect(completed.status).toBe(200);
      expect(cookieFrom(completed, "luxe_admin")).toBeTruthy();
    } finally {
      process.env.MFA_ENFORCEMENT = previous;
    }
  });
});

describe("L-1 16-symbol recovery codes", () => {
  it("still accepts a legacy 10-symbol stored code once", async () => {
    const admin = await createAdmin("legacy-code@example.ir");
    await enableMfa(admin.id);
    db.prepare("DELETE FROM admin_recovery_codes WHERE user_id = ?").run(admin.id);
    const legacyHash = await auth.hashPassword("ABCDEFGHJK");
    db.prepare("INSERT INTO admin_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)").run(
      admin.id,
      legacyHash,
      new Date().toISOString(),
    );

    const started = await login("legacy-code@example.ir", admin.password, nextIp());
    const challenge = cookieFrom(started.response, "luxe_mfa");
    expect(challenge).toBeTruthy();
    const verified = await mfaRoute.POST(
      post("/api/auth/mfa", { code: "abcde fghjk" }, { cookie: `luxe_mfa=${challenge}`, ip: nextIp() }),
    );
    expect(verified.status).toBe(200);
    expect(cookieFrom(verified, "luxe_admin")).toBeTruthy();

    const used = db
      .prepare("SELECT used_at FROM admin_recovery_codes WHERE user_id = ?")
      .get(admin.id) as { used_at: string | null };
    expect(used.used_at).not.toBeNull();
  });
});
