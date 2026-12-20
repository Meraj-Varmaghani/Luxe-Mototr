import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { isSameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getClientIp, hashIp, jsonError, sanitizeForLog, validationError } from "@/lib/http";
import { baseUrl, contactNotificationEmail, flushOutbox, queueEmail, salesEmail, smtpConfigured, verificationEmail } from "@/lib/mailer";
import { POLICY_VERSION } from "@/lib/policy";
import { emailKey, newPublicRef, rateLimit, uniquePublicRef } from "@/lib/rate-limit";
import { scoreContent } from "@/lib/spam";
import { contactPayloadSchema, looksAutomated } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;
const VERIFY_TTL_MS = 48 * HOUR;

function hashCode(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function POST(request: Request): Promise<NextResponse> {
  // A cross-site form could otherwise spend the visitor's message allowance.
  if (!isSameOrigin(request)) {
    return jsonError(403, "forbidden_origin", "درخواست از این مبدأ مجاز نیست.");
  }

  const ip = getClientIp(request);

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "حجم درخواست بیش از حد مجاز است.")
      : jsonError(400, "invalid_json", "بدنهٔ درخواست معتبر نیست.");
  }

  const parsed = contactPayloadSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const data = parsed.data;

  // Honeypot or impossible fill time: accept silently, store nothing. This runs
  // before the limiter so a bot's submission never spends a real visitor's quota.
  if (data.website.trim() !== "" || looksAutomated(data.startedAt)) {
    return NextResponse.json({ id: newPublicRef("LM"), status: "new" }, { status: 201 });
  }

  // Without a trusted proxy address every caller shares one bucket, so the
  // shared allowance is wider and the per-email/spam checks carry the load.
  const perIpCap = ip === "unknown" ? 60 : 10;
  const perIp = rateLimit(`contact:ip:${hashIp(ip)}`, perIpCap, HOUR);
  if (!perIp.ok) {
    return jsonError(429, "rate_limited", "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.", {
      "Retry-After": String(perIp.retryAfter),
    });
  }

  const perEmail = rateLimit(`contact:email:${emailKey(data.email)}`, 5, HOUR);
  if (!perEmail.ok) {
    return jsonError(429, "rate_limited", "از این ایمیل اخیراً چند پیام ارسال شده است. کمی بعد تلاش کنید.", {
      "Retry-After": String(perEmail.retryAfter),
    });
  }

  const spam = scoreContent(data);
  const verificationRequired = smtpConfigured() && !spam.isSpam;
  const id = uniquePublicRef("LM", "contact_messages");
  const now = new Date();
  const nowIso = now.toISOString();
  const verifyToken = verificationRequired ? crypto.randomBytes(32).toString("base64url") : null;
  const verifyExpires = verificationRequired ? new Date(now.getTime() + VERIFY_TTL_MS).toISOString() : null;

  const db = getDb();
  db.prepare(
    `INSERT INTO contact_messages
       (id, name, email, phone, subject, message, status, consent_at, consent_version, ip_hash, user_agent,
        created_at, updated_at, verify_token_hash, verify_expires_at, verification_required,
        spam_score, time_trap_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    data.name,
    data.email,
    data.phone,
    data.subject,
    data.message,
    spam.isSpam ? "spam" : "new",
    nowIso,
    POLICY_VERSION,
    hashIp(ip),
    (request.headers.get("user-agent") ?? "").slice(0, 300),
    nowIso,
    nowIso,
    verifyToken ? hashCode(verifyToken) : null,
    verifyExpires,
    verificationRequired ? 1 : 0,
    spam.score,
    data.startedAt ? now.getTime() - data.startedAt : null,
  );

  if (spam.isSpam) {
    console.warn(`[spam] message ${id} scored ${spam.score} (${spam.reasons.join(",")})`);
  } else if (verificationRequired && verifyToken) {
    const verifyUrl = `${baseUrl()}/api/contact/verify?token=${encodeURIComponent(verifyToken)}`;
    const mail = verificationEmail({ name: data.name, verifyUrl });
    queueEmail({ kind: "contact_verify", to: data.email, relatedId: id, ...mail });
  } else if (salesEmail()) {
    const mail = contactNotificationEmail({ id, ...data });
    queueEmail({ kind: "contact_notify", to: salesEmail(), relatedId: id, ...mail });
  }

  void flushOutbox(5).catch((error) => {
    console.error(`[mail] background flush failed: ${sanitizeForLog(String(error))}`);
  });

  return NextResponse.json(
    {
      id,
      status: spam.isSpam ? "new" : verificationRequired ? "pending_verification" : "new",
    },
    { status: 201 },
  );
}
