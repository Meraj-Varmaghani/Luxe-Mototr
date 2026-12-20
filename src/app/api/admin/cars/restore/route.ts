import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { restoreDefaultCars } from "@/lib/cars-repo";
import { jsonError, sanitizeForLog } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Replaces the whole inventory with the shipped samples; the panel asks first. */
export function POST(request: Request): NextResponse {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای بازنشانی موجودی باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "بازنشانی موجودی فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  try {
    const items = restoreDefaultCars();
    recordAudit({
      actor: user,
      action: "car.restore_defaults",
      targetType: "car",
      targetId: "*",
      detail: `${items.length} cars`,
      request,
    });
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    console.error(`[cars] restore failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "server_error", "بازنشانی موجودی ممکن نشد.");
  }
}
