import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { likePattern } from "@/lib/cars-schema";
import { getDb } from "@/lib/db";
import { normalizeFa } from "@/lib/format";
import { jsonError, maskEmail, maskPhone, parseIntegerParam } from "@/lib/http";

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

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن پیام‌ها باید وارد شوید.");

  const url = new URL(request.url);
  const q = normalizeFa(url.searchParams.get("q") ?? "").slice(0, 80);
  const limit = parseIntegerParam(url.searchParams.get("limit"), 50, 1, 100);
  const offset = parseIntegerParam(url.searchParams.get("offset"), 0, 0, 1_000_000);

  const db = getDb();
  const search = q
    ? " AND (id LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR subject LIKE ? ESCAPE '\\' OR message LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')"
    : "";
  const params = q ? Array<string>(6).fill(likePattern(q)) : [];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM contact_messages WHERE deleted_at IS NULL${search}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT id, name, email, phone, subject, message, status, created_at, verified_at
         FROM contact_messages
        WHERE deleted_at IS NULL${search}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as MessageRow[];

  return NextResponse.json(
    {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        // PII is masked in list responses; full values only from the detail route.
        email: maskEmail(row.email),
        phone: row.phone ? maskPhone(row.phone) : "",
        subject: row.subject,
        message: row.message,
        status: row.status,
        createdAt: row.created_at,
        verifiedAt: row.verified_at,
      })),
      total: totalRow.total,
      limit,
      offset,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
