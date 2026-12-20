import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { createCar, listCars, SlugConflictError } from "@/lib/cars-repo";
import { carInputSchema, parseCarQuery } from "@/lib/cars-schema";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن موجودی باید وارد شوید.");

  const query = parseCarQuery(new URL(request.url).searchParams);
  return NextResponse.json(listCars(query), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای افزودن خودرو باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "تغییر موجودی فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "بدنهٔ درخواست بیش از حد بزرگ است.")
      : jsonError(400, "invalid_json", "بدنهٔ درخواست معتبر نیست.");
  }

  const parsed = carInputSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const car = createCar(parsed.data);
    recordAudit({
      actor: user,
      action: "car.create",
      targetType: "car",
      targetId: car.slug,
      request,
    });
    return NextResponse.json({ car }, { status: 201 });
  } catch (error) {
    if (error instanceof SlugConflictError) {
      return jsonError(409, "slug_conflict", "برای این نام خودرو شناسهٔ یکتا ساخته نشد؛ نام را تغییر دهید.");
    }
    console.error(`[cars] create failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "server_error", "ذخیرهٔ خودرو ممکن نشد.");
  }
}
