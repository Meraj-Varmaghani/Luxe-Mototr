import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { csvCell } from "@/lib/csv-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای گرفتن خروجی باید وارد شوید.");
  if (!isOwner(user)) {
    return jsonError(403, "forbidden_role", "خروجی کامل داده‌ها فقط با حساب مدیر اصلی ممکن است.");
  }

  const type = new URL(request.url).searchParams.get("type");
  const db = getDb();
  const stamp = new Date().toISOString().slice(0, 10);

  let header: string[];
  let rows: string[][];
  let filename: string;

  if (type === "reservations") {
    header = ["کد", "نوع", "خودرو", "نام مشتری", "تماس", "تاریخ", "روش تحویل", "قیمت", "وضعیت", "تاریخ ثبت"];
    const data = db
      .prepare(
        `SELECT id, type, car_name, customer_name, customer_contact, preferred_date,
                fulfillment, price, status, created_at
           FROM reservations WHERE deleted_at IS NULL ORDER BY created_at DESC`,
      )
      .all() as Array<Record<string, string | number>>;
    rows = data.map((row) => [
      String(row.id),
      row.type === "reserve" ? "رزرو" : "تست درایو",
      String(row.car_name),
      String(row.customer_name),
      String(row.customer_contact),
      String(row.preferred_date),
      String(row.fulfillment),
      String(row.price),
      String(row.status),
      String(row.created_at),
    ]);
    filename = `luxe-reservations-${stamp}.csv`;
  } else if (type === "messages") {
    header = ["کد", "نام", "ایمیل", "تلفن", "موضوع", "متن", "وضعیت", "تاریخ ثبت"];
    const data = db
      .prepare(
        `SELECT id, name, email, phone, subject, message, status, created_at
           FROM contact_messages WHERE deleted_at IS NULL ORDER BY created_at DESC`,
      )
      .all() as Array<Record<string, string>>;
    rows = data.map((row) => [
      row.id,
      row.name,
      row.email,
      row.phone,
      row.subject,
      row.message,
      row.status,
      row.created_at,
    ]);
    filename = `luxe-messages-${stamp}.csv`;
  } else if (type === "newsletter") {
    header = ["ایمیل", "وضعیت", "زمان رضایت", "زمان تأیید", "تاریخ عضویت"];
    const data = db
      .prepare(
        `SELECT email, status, consent_at, confirmed_at, created_at
           FROM newsletter_subscribers WHERE status <> 'unsubscribed' ORDER BY created_at DESC`,
      )
      .all() as Array<Record<string, string | null>>;
    rows = data.map((row) => [
      String(row.email),
      String(row.status),
      String(row.consent_at),
      row.confirmed_at ?? "",
      String(row.created_at),
    ]);
    filename = `luxe-newsletter-${stamp}.csv`;
  } else {
    return jsonError(400, "invalid_type", "نوع خروجی باید messages یا reservations یا newsletter باشد.");
  }

  recordAudit({
    actor: user,
    action: "data.export",
    targetType: type,
    targetId: filename,
    detail: `${rows.length} rows`,
    request,
  });

  const csv = "\uFEFF" + [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
