import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { likePattern } from "@/lib/cars-schema";
import { getDb } from "@/lib/db";
import { normalizeFa } from "@/lib/format";
import { jsonError, maskContact, parseIntegerParam } from "@/lib/http";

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

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن درخواست‌ها باید وارد شوید.");

  const url = new URL(request.url);
  const q = normalizeFa(url.searchParams.get("q") ?? "").slice(0, 80);
  const limit = parseIntegerParam(url.searchParams.get("limit"), 50, 1, 100);
  const offset = parseIntegerParam(url.searchParams.get("offset"), 0, 0, 1_000_000);

  const db = getDb();
  const search = q
    ? " AND (id LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR car_name LIKE ? ESCAPE '\\' OR customer_contact LIKE ? ESCAPE '\\' OR fulfillment LIKE ? ESCAPE '\\')"
    : "";
  const params = q ? Array<string>(5).fill(likePattern(q)) : [];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM reservations WHERE deleted_at IS NULL${search}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT id, type, car_slug, car_name, price, customer_name, customer_contact,
              preferred_date, fulfillment, status, created_at
         FROM reservations
        WHERE deleted_at IS NULL${search}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as ReservationRow[];

  return NextResponse.json(
    {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        carSlug: row.car_slug,
        carName: row.car_name,
        price: row.price,
        customerName: row.customer_name,
        // Contact details are masked in list responses.
        customerContact: maskContact(row.customer_contact),
        preferredDate: row.preferred_date,
        fulfillment: row.fulfillment,
        status: row.status,
        createdAt: row.created_at,
      })),
      total: totalRow.total,
      limit,
      offset,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
