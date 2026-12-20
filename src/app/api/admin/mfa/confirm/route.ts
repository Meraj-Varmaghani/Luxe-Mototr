import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import {
  cookieSecure,
  getSessionFromRequest,
  isOwner,
  isSameOrigin,
  revokeUserSessions,
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";
import { clearFailures, lockState, recordFailure, reauthLockKey } from "@/lib/login-guard";
import { confirmEnrollment } from "@/lib/mfa-service";
import { mfaConfirmPayloadSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function lockedResponse(retryAfter: number): NextResponse {
  return jsonError(
    429,
    "account_locked",
    "تأیید هویت برای این حساب موقتاً قفل شده است. لطفاً چند دقیقه بعد دوباره امتحان کنید.",
    { "Retry-After": String(retryAfter) },
  );
}

export async function POST(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای مدیریت ورود دومرحله‌ای باید وارد شوید.");
  if (!isOwner(user)) {
    return jsonError(403, "forbidden_role", "مدیریت ورود دومرحله‌ای فقط با حساب مدیر اصلی ممکن است.");
  }
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const lockKey = reauthLockKey(user.id, "confirm");
  const lock = lockState(lockKey);
  if (lock.locked) return lockedResponse(lock.retryAfter);

  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "ساختار درخواست معتبر نیست.");
  }
  const parsed = mfaConfirmPayloadSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const row = getDb()
    .prepare("SELECT password_hash FROM admin_users WHERE id = ?")
    .get(user.id) as { password_hash: string } | undefined;
  const passwordOk = row ? await verifyPassword(row.password_hash, parsed.data.password) : false;
  if (!passwordOk) {
    const state = recordFailure(lockKey);
    recordAudit({
      actor: user,
      action: "mfa.reauth_failed",
      targetType: "admin_user",
      targetId: user.id,
      detail: state.locked ? "confirm locked" : "confirm",
      request,
    });
    if (state.locked) return lockedResponse(state.retryAfter);
    return jsonError(403, "invalid_password", "رمز عبور فعلی اشتباه است.");
  }

  let result;
  try {
    result = await confirmEnrollment(user.id, parsed.data.code);
  } catch (error) {
    console.error(`[mfa] confirmation failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "mfa_unavailable", "فعال‌سازی ورود دومرحله‌ای ممکن نشد. تنظیمات سرور را بررسی کنید.");
  }

  if (!result.ok) {
    recordAudit({
      actor: user,
      action: "mfa.confirm_failed",
      targetType: "admin_user",
      targetId: user.id,
      detail: result.reason,
      request,
    });
    if (result.reason === "not_started") {
      return jsonError(409, "mfa_not_started", "ابتدا مرحلهٔ فعال‌سازی را شروع کنید.");
    }
    if (result.reason === "already_enabled") {
      return jsonError(409, "mfa_already_enabled", "ورود دومرحله‌ای از قبل فعال است.");
    }
    const state = recordFailure(lockKey);
    if (state.locked) return lockedResponse(state.retryAfter);
    return jsonError(422, "invalid_code", "کد تأییدکننده درست نیست یا منقضی شده است.");
  }

  clearFailures(lockKey);

  // Enabling MFA changes the account's security posture: every pre-enrolment
  // session, including the one making this request, is revoked. The browser is
  // sent back to /login for a fresh two-step sign-in.
  revokeUserSessions(user.id);
  recordAudit({
    actor: user,
    action: "mfa.enrolled",
    targetType: "admin_user",
    targetId: user.id,
    detail: "totp",
    request,
  });
  const response = NextResponse.json(
    { ok: true, enabled: true, recoveryCodes: result.recoveryCodes },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: 0,
  });
  return response;
}
