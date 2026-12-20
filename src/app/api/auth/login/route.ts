import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import {
  burnPasswordCheck,
  cookieSecure,
  createSession,
  isSameOrigin,
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/auth";
import { authRateLimit } from "@/lib/auth-rate-limit";
import { getDb } from "@/lib/db";
import { jsonError, validationError } from "@/lib/http";
import {
  accountLockKey,
  clearFailures,
  identifierLockKey,
  lockState,
  recordFailure,
} from "@/lib/login-guard";
import { resolveMfaEnforcement } from "@/lib/mfa-policy";
import { MFA_CHALLENGE_COOKIE, startChallenge } from "@/lib/mfa-service";
import { normalizeIranPhone } from "@/lib/phone";
import { subjectKey } from "@/lib/rate-limit";
import { loginPayloadSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AdminRow = {
  id: string;
  email: string;
  phone: string | null;
  password_hash: string;
  role: "owner" | "agent";
  totp_secret_enc: string | null;
  mfa_enabled: number;
};

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError(403, "forbidden_origin", "درخواست از این مبدأ مجاز نیست.");
  }

  const limit = authRateLimit("login", request);
  if (!limit.ok) {
    return jsonError(
      429,
      "rate_limited",
      "تعداد تلاش‌های ورود از این دستگاه زیاد است. لطفاً چند دقیقه بعد دوباره امتحان کنید.",
      { "Retry-After": String(limit.retryAfter) },
    );
  }

  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "ساختار درخواست معتبر نیست.");
  }

  const parsed = loginPayloadSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const email = parsed.data.email.trim().toLowerCase();
  const phone = parsed.data.phone ? normalizeIranPhone(parsed.data.phone) : null;

  const db = getDb();
  const user = (
    phone
      ? db
          .prepare(
            "SELECT id, email, phone, password_hash, role, totp_secret_enc, mfa_enabled FROM admin_users WHERE phone = ?",
          )
          .get(phone)
      : db
          .prepare(
            "SELECT id, email, phone, password_hash, role, totp_secret_enc, mfa_enabled FROM admin_users WHERE email = ?",
          )
          .get(email)
  ) as AdminRow | undefined;

  // Once the account exists, both email and phone resolve to one lockout key.
  const lockKey = user
    ? accountLockKey(user.id)
    : identifierLockKey(subjectKey(phone ? `phone:${phone}` : `email:${email}`));

  const lock = lockState(lockKey);
  if (lock.locked) {
    return jsonError(
      429,
      "account_locked",
      "این حساب موقتاً قفل شده است. لطفاً چند دقیقه بعد دوباره امتحان کنید.",
      { "Retry-After": String(lock.retryAfter) },
    );
  }

  const valid = user
    ? await verifyPassword(user.password_hash, parsed.data.password)
    : (await burnPasswordCheck(parsed.data.password), false);

  if (!user || !valid) {
    const state = recordFailure(lockKey);
    recordAudit({
      actor: null,
      action: "auth.login_failed",
      targetType: "admin_user",
      targetId: email || phone || "",
      detail: state.locked ? "locked" : "",
      request,
    });
    return jsonError(401, "invalid_credentials", "نام کاربری یا رمز عبور اشتباه است.");
  }

  if (user.mfa_enabled) {
    if (!user.totp_secret_enc) {
      console.error("[auth] account has MFA enabled but no stored secret");
      return jsonError(500, "mfa_unavailable", "ورود دومرحله‌ای در دسترس نیست. با مدیر سیستم تماس بگیرید.");
    }
    const challenge = startChallenge({ id: user.id });
    const response = NextResponse.json({
      ok: true,
      mfaRequired: true,
      expiresInSeconds: challenge.expiresInSeconds,
    });
    response.cookies.set(MFA_CHALLENGE_COOKIE, challenge.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: cookieSecure(),
      path: "/api/auth",
      maxAge: challenge.expiresInSeconds,
    });
    return response;
  }

  if (resolveMfaEnforcement() === "required") {
    // A correct password is not enough in production until the operator (or the
    // owner panel in optional/dev) confirms a TOTP enrolment. No session cookie,
    // no last_login_at and no admin API access are granted.
    clearFailures(lockKey);
    recordAudit({
      actor: null,
      action: "auth.mfa_enrollment_required",
      targetType: "admin_user",
      targetId: user.id,
      request,
    });
    return jsonError(
      403,
      "mfa_enrollment_required",
      "ورود دومرحله‌ای برای این حساب اجباری است اما هنوز فعال نشده است. با مدیر سیستم تماس بگیرید تا حساب شما را ثبت‌نام کند.",
    );
  }

  clearFailures(lockKey);
  db.prepare("UPDATE admin_users SET last_login_at = ? WHERE id = ?").run(new Date().toISOString(), user.id);

  const { token, maxAge } = createSession(user.id, request.headers.get("user-agent") ?? "");

  recordAudit({
    actor: { id: user.id, email: user.email, role: user.role },
    action: "auth.login",
    targetType: "admin_user",
    targetId: user.id,
    request,
  });

  const response = NextResponse.json({
    ok: true,
    user: { email: user.email, phone: user.phone, role: user.role },
  });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge,
  });
  return response;
}
