import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";
import { clearFailures, lockState, recordFailure, reauthLockKey } from "@/lib/login-guard";
import { MFA_ISSUER } from "@/lib/mfa";
import { beginEnrollment, getMfaStatus } from "@/lib/mfa-service";
import { mfaReauthPayloadSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای مدیریت ورود دومرحله‌ای باید وارد شوید.");
  if (!isOwner(user)) {
    return jsonError(403, "forbidden_role", "مدیریت ورود دومرحله‌ای فقط با حساب مدیر اصلی ممکن است.");
  }
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  // Re-auth failures use a per-owner, per-purpose lockout independent of the
  // client address; the old shared per-IP bucket is gone.
  const lockKey = reauthLockKey(user.id, "enroll");
  const lock = lockState(lockKey);
  if (lock.locked) {
    return jsonError(429, "account_locked", "تأیید هویت برای این حساب موقتاً قفل شده است. لطفاً چند دقیقه بعد دوباره امتحان کنید.", {
      "Retry-After": String(lock.retryAfter),
    });
  }

  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "ساختار درخواست معتبر نیست.");
  }
  const parsed = mfaReauthPayloadSchema.safeParse(body.value);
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
      detail: state.locked ? "enroll locked" : "enroll",
      request,
    });
    if (state.locked) {
      return jsonError(429, "account_locked", "تأیید هویت برای این حساب موقتاً قفل شده است. لطفاً چند دقیقه بعد دوباره امتحان کنید.", {
        "Retry-After": String(state.retryAfter),
      });
    }
    return jsonError(403, "invalid_password", "رمز عبور فعلی اشتباه است.");
  }
  clearFailures(lockKey);

  if (getMfaStatus(user.id).enabled) {
    return jsonError(409, "mfa_already_enabled", "ورود دومرحله‌ای از قبل فعال است.");
  }

  try {
    const enrollment = beginEnrollment(user.id);
    recordAudit({
      actor: user,
      action: "mfa.enroll_started",
      targetType: "admin_user",
      targetId: user.id,
      request,
    });
    return NextResponse.json(
      { secret: enrollment.secret, otpauthUri: enrollment.otpauthUri, issuer: MFA_ISSUER },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(`[mfa] enrollment failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "mfa_unavailable", "شروع فعال‌سازی ممکن نشد. تنظیمات سرور را بررسی کنید.");
  }
}
