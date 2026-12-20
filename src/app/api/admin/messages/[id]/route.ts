import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MessageRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
  verified_at: string | null;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن پیام باید وارد شوید.");

  const { id } = await context.params;
  const row = getDb()
    .prepare(
      `SELECT id, name, email, phone, subject, message, status, created_at, verified_at
         FROM contact_messages
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .get(id) as MessageRow | undefined;

  if (!row) return jsonError(404, "not_found", "پیام پیدا نشد.");

  recordAudit({
    actor: user,
    action: "message.view",
    targetType: "contact_message",
    targetId: row.id,
    request,
  });

  return NextResponse.json(
    {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      subject: row.subject,
      message: row.message,
      status: row.status,
      createdAt: row.created_at,
      verifiedAt: row.verified_at,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای حذف پیام باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "حذف داده‌ها فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const { id } = await context.params;
  const now = new Date().toISOString();

  // Erase the personal data, keep only an anonymous tombstone for counters/audit.
  const result = getDb()
    .prepare(
      `UPDATE contact_messages
          SET deleted_at = ?, updated_at = ?, status = 'deleted',
              name = 'حذف‌شده', email = '', phone = '', subject = '', message = '', ip_hash = ''
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .run(now, now, id);

  if (result.changes === 0) return jsonError(404, "not_found", "پیام پیدا نشد.");

  recordAudit({
    actor: user,
    action: "message.delete",
    targetType: "contact_message",
    targetId: id,
    request,
  });

  return new NextResponse(null, { status: 204 });
}
