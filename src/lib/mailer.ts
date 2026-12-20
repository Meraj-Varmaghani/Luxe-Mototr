import crypto from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { getDb } from "./db";

export type MailKind = "contact_verify" | "contact_notify" | "reservation_notify" | "newsletter_confirm";

export type MailInput = {
  kind: MailKind;
  to: string;
  subject: string;
  text: string;
  html?: string;
  relatedId?: string;
};

function maskAddress(address: string): string {
  const at = address.lastIndexOf("@");
  return at > 0 ? `${address.slice(0, 1)}***@${address.slice(at + 1)}` : "***";
}

export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM);
}

export function baseUrl(): string {
  const raw =
    process.env.PUBLIC_BASE_URL ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function salesEmail(): string {
  return process.env.SALES_EMAIL ?? process.env.MAIL_FROM ?? "";
}

let transporter: Transporter | null = null;

function getTransport(): Transporter | null {
  if (!smtpConfigured()) return null;
  if (transporter) return transporter;

  const port = Number(process.env.SMTP_PORT ?? 587);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    // 465 is implicit TLS; everything else negotiates STARTTLS when offered.
    secure: process.env.SMTP_SECURE === "1" || port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" }
      : undefined,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    tls: { rejectUnauthorized: process.env.SMTP_TLS_STRICT !== "0" },
  });
  return transporter;
}

/** Always writes to the outbox first: a mail outage must never break a form. */
export function queueEmail(input: MailInput): string {
  const id = crypto.randomUUID();
  getDb()
    .prepare(
      `INSERT INTO email_outbox
         (id, kind, to_email, subject, body_text, body_html, related_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
    )
    .run(
      id,
      input.kind,
      input.to,
      input.subject,
      input.text,
      input.html ?? null,
      input.relatedId ?? null,
      new Date().toISOString(),
    );
  console.info(`[mail] queued ${input.kind} -> ${maskAddress(input.to)}`);
  return id;
}

let flushing = false;

export async function flushOutbox(limit = 20): Promise<{ sent: number; failed: number; skipped: boolean }> {
  const transport = getTransport();
  if (!transport) return { sent: 0, failed: 0, skipped: true };
  // One flush at a time: the scheduler and a form submission may overlap.
  if (flushing) return { sent: 0, failed: 0, skipped: false };
  flushing = true;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, to_email, subject, body_text, body_html FROM email_outbox
        WHERE status = 'queued' OR (status = 'failed' AND attempts < 5)
        ORDER BY created_at LIMIT ?`,
    )
    .all(limit) as Array<{
    id: string;
    to_email: string;
    subject: string;
    body_text: string;
    body_html: string | null;
  }>;

  let sent = 0;
  let failed = 0;

  try {
    for (const row of rows) {
      try {
        await transport.sendMail({
          from: process.env.MAIL_FROM,
          to: row.to_email,
          subject: row.subject,
          text: row.body_text,
          html: row.body_html ?? undefined,
        });
        db.prepare(
          "UPDATE email_outbox SET status = 'sent', attempts = attempts + 1, sent_at = ?, last_error = NULL WHERE id = ?",
        ).run(new Date().toISOString(), row.id);
        sent += 1;
      } catch (error) {
        failed += 1;
        const message = error instanceof Error ? error.message.slice(0, 300) : "unknown error";
        db.prepare(
          "UPDATE email_outbox SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?",
        ).run(message, row.id);
        console.error(`[mail] send failed for ${row.id}: ${message}`);
      }
    }
  } finally {
    flushing = false;
  }

  return { sent, failed, skipped: false };
}

type ContactMailData = {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
};

type ReservationMailData = {
  id: string;
  type: string;
  carName: string;
  customerName: string;
  customerContact: string;
  preferredDate: string;
  fulfillment: string;
};

export function verificationEmail(data: { name: string; verifyUrl: string }): { subject: string; text: string; html: string } {
  const subject = "تأیید پیام شما — لوکس موتورز";
  const text = [
    `${data.name} عزیز،`,
    "",
    "پیام شما در سایت لوکس موتورز ثبت شد. برای اینکه مطمئن شویم این ایمیل متعلق به شماست، روی لینک زیر بزنید:",
    data.verifyUrl,
    "",
    "این لینک تا ۴۸ ساعت معتبر است. اگر شما این درخواست را نداده‌اید، این ایمیل را نادیده بگیرید.",
    "",
    "لوکس موتورز",
  ].join("\n");
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:2;color:#1a1a1a">
  <p>${escapeHtml(data.name)} عزیز،</p>
  <p>پیام شما در سایت لوکس موتورز ثبت شد. برای تأیید ایمیل خود روی دکمهٔ زیر بزنید:</p>
  <p><a href="${escapeHtml(data.verifyUrl)}" style="display:inline-block;padding:10px 18px;background:#b8860b;color:#fff;text-decoration:none;border-radius:8px">تأیید پیام</a></p>
  <p style="font-size:12px;color:#666">اگر دکمه کار نکرد: ${escapeHtml(data.verifyUrl)}</p>
  <p style="font-size:12px;color:#666">این لینک تا ۴۸ ساعت معتبر است. اگر شما این درخواست را نداده‌اید، این ایمیل را نادیده بگیرید.</p>
</div>`;
  return { subject, text, html };
}

export function newsletterConfirmEmail(data: {
  confirmUrl: string;
  unsubscribeUrl: string;
}): { subject: string; text: string; html: string } {
  const subject = "تأیید عضویت در خبرنامه — لوکس موتورز";
  const text = [
    "برای عضویت در خبرنامهٔ لوکس موتورز روی لینک زیر بزنید:",
    data.confirmUrl,
    "",
    "این لینک تا ۴۸ ساعت معتبر است. اگر عضو نشده‌اید، این ایمیل را نادیده بگیرید؛ تا کلیک نکنید هیچ ایمیلی برایتان فرستاده نمی‌شود.",
    "",
    `لغو عضویت: ${data.unsubscribeUrl}`,
    "لوکس موتورز",
  ].join("\n");
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:2;color:#1a1a1a">
  <p>برای عضویت در خبرنامهٔ لوکس موتورز روی دکمهٔ زیر بزنید:</p>
  <p><a href="${escapeHtml(data.confirmUrl)}" style="display:inline-block;padding:10px 18px;background:#b8860b;color:#fff;text-decoration:none;border-radius:8px">تأیید عضویت</a></p>
  <p style="font-size:12px;color:#666">اگر دکمه کار نکرد: ${escapeHtml(data.confirmUrl)}</p>
  <p style="font-size:12px;color:#666">این لینک تا ۴۸ ساعت معتبر است. اگر عضو نشده‌اید، این ایمیل را نادیده بگیرید؛ تا کلیک نکنید هیچ ایمیلی برایتان فرستاده نمی‌شود.</p>
  <p style="font-size:12px;color:#666">لغو عضویت: <a href="${escapeHtml(data.unsubscribeUrl)}">${escapeHtml(data.unsubscribeUrl)}</a></p>
</div>`;
  return { subject, text, html };
}

export function contactNotificationEmail(data: ContactMailData): { subject: string; text: string } {
  return {
    subject: `پیام جدید تماس — ${data.subject || data.id}`,
    text: [
      "پیام تأییدشدهٔ جدید از فرم تماس:",
      `کد: ${data.id}`,
      `نام: ${data.name}`,
      `ایمیل: ${data.email}`,
      `تلفن: ${data.phone || "-"}`,
      `موضوع: ${data.subject || "-"}`,
      "",
      data.message,
    ].join("\n"),
  };
}

export function reservationNotificationEmail(data: ReservationMailData): { subject: string; text: string } {
  return {
    subject: `درخواست ${data.type === "reserve" ? "رزرو" : "تست درایو"} — ${data.carName}`,
    text: [
      "درخواست جدید از سایت:",
      `کد: ${data.id}`,
      `نوع: ${data.type === "reserve" ? "رزرو" : "تست درایو"}`,
      `خودرو: ${data.carName}`,
      `نام: ${data.customerName}`,
      `تماس: ${data.customerContact}`,
      `تاریخ ترجیحی: ${data.preferredDate}`,
      `روش تحویل: ${data.fulfillment}`,
    ].join("\n"),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
