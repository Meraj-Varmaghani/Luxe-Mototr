import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import { cookieSecure, createSession, isSameOrigin, readCookie, SESSION_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { authRateLimit } from "@/lib/auth-rate-limit";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";
import { MFA_CHALLENGE_COOKIE, verifyMfaChallenge } from "@/lib/mfa-service";
import { mfaVerifyPayloadSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clearChallengeCookie(response: NextResponse): void {
  response.cookies.set(MFA_CHALLENGE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/api/auth",
    maxAge: 0,
  });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError(403, "forbidden_origin", "درخواست از این مبدأ مجاز نیست.");
  }

  const limit = authRateLimit("mfa", request);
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

  const parsed = mfaVerifyPayloadSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const token = readCookie(request, MFA_CHALLENGE_COOKIE);
  let outcome;
  try {
    outcome = await verifyMfaChallenge(token, parsed.data.code);
  } catch (error) {
    console.error(`[auth] mfa verification failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "mfa_unavailable", "ورود دومرحله‌ای موقتاً در دسترس نیست.");
  }

  if (outcome.ok) {
    const { user } = outcome;
    getDb().prepare("UPDATE admin_users SET last_login_at = ? WHERE id = ?").run(new Date().toISOString(), user.id);
    const { token: sessionToken, maxAge } = createSession(user.id, request.headers.get("user-agent") ?? "");
    recordAudit({
      actor: { id: user.id, email: user.email, role: user.role },
      action: "auth.login",
      targetType: "admin_user",
      targetId: user.id,
      detail: `mfa:${outcome.method}`,
      request,
    });
    const response = NextResponse.json({
      ok: true,
      user: { email: user.email, phone: user.phone, role: user.role },
    });
    response.cookies.set(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: cookieSecure(),
      path: "/",
      maxAge,
    });
    clearChallengeCookie(response);
    return response;
  }

  if (outcome.error === "challenge_invalid") {
    const response = jsonError(401, "mfa_expired", "زمان تأیید ورود به پایان رسیده است. لطفاً دوباره وارد شوید.");
    clearChallengeCookie(response);
    return response;
  }

  if (outcome.error === "account_locked") {
    const response = jsonError(
      429,
      "account_locked",
      "این حساب موقتاً قفل شده است. لطفاً چند دقیقه بعد دوباره امتحان کنید.",
      { "Retry-After": String(outcome.retryAfter ?? 60) },
    );
    clearChallengeCookie(response);
    return response;
  }

  if (outcome.error === "mfa_unavailable") {
    recordAudit({
      actor: null,
      action: "auth.mfa_failed",
      targetType: "admin_user",
      targetId: outcome.userId ?? "",
      detail: "unavailable",
      request,
    });
    console.error("[auth] mfa secret could not be decrypted; check MFA_ENCRYPTION_KEY");
    return jsonError(500, "mfa_unavailable", "ورود دومرحله‌ای موقتاً در دسترس نیست.");
  }

  recordAudit({
    actor: null,
    action: "auth.mfa_failed",
    targetType: "admin_user",
    targetId: outcome.userId ?? "",
    detail: `${outcome.method ?? "unknown"}${outcome.locked ? " locked" : ""}`,
    request,
  });
  return jsonError(401, "invalid_code", "کد تأیید یا کد بازیابی اشتباه است.");
}
