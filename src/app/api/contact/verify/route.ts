import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { contactNotificationEmail, flushOutbox, queueEmail, salesEmail } from "@/lib/mailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hashCode(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function back(request: Request, reason: string): NextResponse {
  return NextResponse.redirect(new URL(`/contact?verified=${reason}`, request.url), 303);
}

/**
 * Double opt-in target. The token is single-use and stored only as a SHA-256
 * hash, so a database leak cannot be used to confirm other people's messages.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";

  if (token.length < 20 || token.length > 200) return back(request, "invalid");

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, name, email, phone, subject, message, verified_at, verify_expires_at
         FROM contact_messages
        WHERE verify_token_hash = ? AND deleted_at IS NULL`,
    )
    .get(hashCode(token)) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string;
        subject: string;
        message: string;
        verified_at: string | null;
        verify_expires_at: string | null;
      }
    | undefined;

  if (!row) return back(request, "invalid");
  if (row.verified_at) return back(request, "already");
  if (!row.verify_expires_at || Date.parse(row.verify_expires_at) <= Date.now()) {
    return back(request, "expired");
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE contact_messages
        SET verified_at = ?, verify_token_hash = NULL, verify_expires_at = NULL, updated_at = ?
      WHERE id = ?`,
  ).run(now, now, row.id);

  // Only a confirmed address is forwarded to sales, so the inbox never
  // receives mail for addresses the visitor does not control.
  if (salesEmail()) {
    const mail = contactNotificationEmail({
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      subject: row.subject,
      message: row.message,
    });
    queueEmail({ kind: "contact_notify", to: salesEmail(), relatedId: row.id, ...mail });
    void flushOutbox(5).catch((error) => {
      console.error(`[mail] verify flush failed: ${error instanceof Error ? error.message : "unknown"}`);
    });
  }

  console.info(`[contact] ${row.id} verified`);
  return back(request, "1");
}
