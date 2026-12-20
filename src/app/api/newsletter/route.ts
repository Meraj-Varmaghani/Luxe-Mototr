import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { isSameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getClientIp, hashIp, jsonError, sanitizeForLog } from "@/lib/http";
import { baseUrl, flushOutbox, newsletterConfirmEmail, queueEmail, smtpConfigured } from "@/lib/mailer";
import { POLICY_VERSION } from "@/lib/policy";
import { emailKey, newPublicRef, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;
const TOKEN_TTL_MS = 48 * HOUR;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function tokenHash(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Newsletter sign-up with double opt-in; nothing is sent until the address confirms. */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return jsonError(403, "forbidden_origin", "درخواست از این مبدأ مجاز نیست.");
  }

  if (!smtpConfigured()) {
    return jsonError(
      503,
      "email_disabled",
      "سرویس ایمیل نمایشگاه هنوز فعال نشده است و عضویت در خبرنامه ممکن نیست.",
    );
  }

  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "بدنهٔ درخواست معتبر نیست.");
  }

  const raw = body.value as { email?: unknown } | null;
  const email = typeof raw?.email === "string" ? raw.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) {
    return jsonError(422, "invalid_email", "ایمیل معتبر وارد کنید.");
  }

  const ip = getClientIp(request);
  const perIpCap = ip === "unknown" ? 60 : 10;
  const perIp = rateLimit(`newsletter:ip:${hashIp(ip)}`, perIpCap, HOUR);
  if (!perIp.ok) {
    return jsonError(429, "rate_limited", "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.", {
      "Retry-After": String(perIp.retryAfter),
    });
  }
  const perEmail = rateLimit(`newsletter:email:${emailKey(email)}`, 3, HOUR);
  if (!perEmail.ok) {
    return jsonError(429, "rate_limited", "برای این ایمیل اخیراً چند درخواست ثبت شده است.", {
      "Retry-After": String(perEmail.retryAfter),
    });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id, status FROM newsletter_subscribers WHERE email = ?")
    .get(email) as { id: string; status: string } | undefined;

  const id = existing?.id ?? newPublicRef("NL");
  const now = new Date();
  const nowIso = now.toISOString();
  const expires = new Date(now.getTime() + TOKEN_TTL_MS).toISOString();
  const token = crypto.randomBytes(32).toString("base64url");

  if (existing?.status === "confirmed") {
    // Re-submitting a confirmed address is not an error; no second email.
    return NextResponse.json({ ok: true, status: "confirmed" }, { status: 200 });
  }

  if (existing) {
    db.prepare(
      `UPDATE newsletter_subscribers
          SET status = 'pending', consent_at = ?, consent_version = ?, token_hash = ?,
              token_expires_at = ?, ip_hash = ?, updated_at = ?
        WHERE id = ?`,
    ).run(nowIso, POLICY_VERSION, tokenHash(token), expires, hashIp(ip), nowIso, id);
  } else {
    db.prepare(
      `INSERT INTO newsletter_subscribers
         (id, email, status, consent_at, consent_version, confirmed_at, token_hash, token_expires_at,
          ip_hash, created_at, updated_at)
       VALUES (?, ?, 'pending', ?, ?, NULL, ?, ?, ?, ?, ?)`,
    ).run(id, email, nowIso, POLICY_VERSION, tokenHash(token), expires, hashIp(ip), nowIso, nowIso);
  }

  const verifyUrl = `${baseUrl()}/api/newsletter/verify?token=${encodeURIComponent(token)}`;
  const unsubscribeUrl = `${baseUrl()}/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
  const mail = newsletterConfirmEmail({ confirmUrl: verifyUrl, unsubscribeUrl });
  queueEmail({ kind: "newsletter_confirm", to: email, relatedId: id, ...mail });

  void flushOutbox(5).catch((error) => {
    console.error(`[mail] newsletter flush failed: ${sanitizeForLog(String(error))}`);
  });

  return NextResponse.json({ ok: true, status: "pending" }, { status: 201 });
}
