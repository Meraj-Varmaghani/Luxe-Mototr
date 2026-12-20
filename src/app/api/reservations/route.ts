import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { isSameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { findCar } from "@/lib/cars-repo";
import { effectivePrice } from "@/lib/format";
import { flushOutbox, queueEmail, reservationNotificationEmail, salesEmail } from "@/lib/mailer";
import { getClientIp, hashIp, jsonError, validationError } from "@/lib/http";
import { POLICY_VERSION } from "@/lib/policy";
import { emailKey, rateLimit, uniquePublicRef } from "@/lib/rate-limit";
import { reservationPayloadSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;

export async function POST(request: Request): Promise<NextResponse> {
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

  const parsed = reservationPayloadSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const data = parsed.data;

  // Honeypot or impossible fill time: accept silently, store nothing, and do
  // not spend the visitor's request allowance on a bot.
  if (data.website.trim() !== "" || (data.startedAt && Date.now() - data.startedAt < 3_000)) {
    return NextResponse.json({ id: uniquePublicRef("RS", "reservations"), status: "new" }, { status: 201 });
  }

  const perIpCap = ip === "unknown" ? 60 : 10;
  const perIp = rateLimit(`reservation:ip:${hashIp(ip)}`, perIpCap, HOUR);
  if (!perIp.ok) {
    return jsonError(429, "rate_limited", "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.", {
      "Retry-After": String(perIp.retryAfter),
    });
  }

  const perContact = rateLimit(`reservation:contact:${emailKey(data.customerContact)}`, 5, HOUR);
  if (!perContact.ok) {
    return jsonError(429, "rate_limited", "از این شماره/ایمیل اخیراً چند درخواست ثبت شده است.", {
      "Retry-After": String(perContact.retryAfter),
    });
  }

  // Name and price come from the inventory, never from the browser.
  const car = findCar(data.carSlug);
  if (!car) {
    return jsonError(422, "car_not_found", "خودروی انتخاب‌شده در موجودی نیست. فهرست خودروها را تازه کنید.");
  }
  const price = effectivePrice(car.price, car.discount);

  const db = getDb();
  const id = uniquePublicRef("RS", "reservations");
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO reservations
       (id, type, car_slug, car_name, price, customer_name, customer_contact, preferred_date,
        fulfillment, status, consent_at, consent_version, ip_hash, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?)`,
  ).run(
    id,
    data.type,
    car.slug,
    car.name,
    price,
    data.customerName,
    data.customerContact,
    data.preferredDate,
    data.fulfillment,
    now,
    POLICY_VERSION,
    hashIp(ip),
    (request.headers.get("user-agent") ?? "").slice(0, 300),
    now,
  );

  // Always queue: with SMTP off the row stays in the outbox and is logged,
  // so the request still succeeds and nothing is silently dropped.
  if (salesEmail()) {
    const mail = reservationNotificationEmail({
      id,
      type: data.type,
      carName: car.name,
      customerName: data.customerName,
      customerContact: data.customerContact,
      preferredDate: data.preferredDate,
      fulfillment: data.fulfillment,
    });
    queueEmail({ kind: "reservation_notify", to: salesEmail(), relatedId: id, ...mail });
    void flushOutbox(5).catch((error) => {
      console.error(`[mail] reservation flush failed: ${error instanceof Error ? error.message : "unknown"}`);
    });
  }

  return NextResponse.json({ id, status: "new" }, { status: 201 });
}
