import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ReservationRow = {
  id: string;
  type: string;
  car_slug: string;
  car_name: string;
  price: number;
  customer_name: string;
  customer_contact: string;
  preferred_date: string;
  fulfillment: string;
  status: string;
  created_at: string;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن درخواست باید وارد شوید.");

  const { id } = await context.params;
  const row = getDb()
    .prepare(
      `SELECT id, type, car_slug, car_name, price, customer_name, customer_contact,
              preferred_date, fulfillment, status, created_at
         FROM reservations
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .get(id) as ReservationRow | undefined;

  if (!row) return jsonError(404, "not_found", "درخواست پیدا نشد.");

  return NextResponse.json(
    {
      id: row.id,
      type: row.type,
      carSlug: row.car_slug,
      carName: row.car_name,
      price: row.price,
      customerName: row.customer_name,
      customerContact: row.customer_contact,
      preferredDate: row.preferred_date,
      fulfillment: row.fulfillment,
      status: row.status,
      createdAt: row.created_at,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای حذف درخواست باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "حذف داده‌ها فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const { id } = await context.params;
  const now = new Date().toISOString();

  const result = getDb()
    .prepare(
      `UPDATE reservations
          SET deleted_at = ?, status = 'deleted',
              customer_name = 'حذف‌شده', customer_contact = '', ip_hash = ''
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .run(now, id);

  if (result.changes === 0) return jsonError(404, "not_found", "درخواست پیدا نشد.");

  recordAudit({
    actor: user,
    action: "reservation.delete",
    targetType: "reservation",
    targetId: id,
    request,
  });

  return new NextResponse(null, { status: 204 });
}
