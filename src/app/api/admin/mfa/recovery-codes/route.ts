import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";
import { clearFailures, lockState, recordFailure, reauthLockKey } from "@/lib/login-guard";
import { getMfaStatus, regenerateRecoveryCodes, verifyMfaCodeForUser } from "@/lib/mfa-service";
import { mfaRecoveryCodesPayloadSchema } from "@/lib/validation";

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

  const lockKey = reauthLockKey(user.id, "recovery");
  const lock = lockState(lockKey);
  if (lock.locked) return lockedResponse(lock.retryAfter);

  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "ساختار درخواست معتبر نیست.");
  }
  const parsed = mfaRecoveryCodesPayloadSchema.safeParse(body.value);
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
      detail: state.locked ? "recovery locked" : "recovery",
      request,
    });
    if (state.locked) return lockedResponse(state.retryAfter);
    return jsonError(403, "invalid_password", "رمز عبور فعلی اشتباه است.");
  }

  if (!getMfaStatus(user.id).enabled) {
    return jsonError(409, "mfa_not_enabled", "ابتدا ورود دومرحله‌ای را فعال کنید.");
  }

  // Recovery codes are a credential-replacement operation: require a current
  // TOTP code as well as the password, and count wrong codes in the lockout.
  const codeCheck = verifyMfaCodeForUser(user.id, parsed.data.code);
  if (codeCheck === "unavailable") {
    recordAudit({
      actor: user,
      action: "mfa.reauth_failed",
      targetType: "admin_user",
      targetId: user.id,
      detail: "recovery unavailable",
      request,
    });
    console.error("[mfa] recovery-code step-up could not decrypt the stored secret");
    return jsonError(500, "mfa_unavailable", "تولید مجدد کدهای بازیابی ممکن نشد.");
  }
  if (codeCheck !== "ok") {
    const state = recordFailure(lockKey);
    recordAudit({
      actor: user,
      action: "mfa.reauth_failed",
      targetType: "admin_user",
      targetId: user.id,
      detail: state.locked ? "recovery_code locked" : "recovery_code",
      request,
    });
    if (state.locked) return lockedResponse(state.retryAfter);
    if (codeCheck === "not_enabled") {
      return jsonError(409, "mfa_not_enabled", "ابتدا ورود دومرحله‌ای را فعال کنید.");
    }
    return jsonError(422, "invalid_code", "کد ۶ رقمی برنامهٔ احراز هویت درست نیست یا قبلاً استفاده شده است.");
  }
  clearFailures(lockKey);

  try {
    const recoveryCodes = await regenerateRecoveryCodes(user.id);
    recordAudit({
      actor: user,
      action: "mfa.recovery_regenerated",
      targetType: "admin_user",
      targetId: user.id,
      detail: `${recoveryCodes.length} codes`,
      request,
    });
    return NextResponse.json(
      { ok: true, recoveryCodes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(`[mfa] recovery code regeneration failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "mfa_unavailable", "تولید مجدد کدهای بازیابی ممکن نشد.");
  }
}
