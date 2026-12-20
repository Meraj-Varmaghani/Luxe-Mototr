import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api-request";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { removeCarImage } from "@/lib/car-image-store";
import { findCar, isImageReferenced, removeCar, replaceCar } from "@/lib/cars-repo";
import { carInputSchema, carSlugSchema } from "@/lib/cars-schema";
import { jsonError, sanitizeForLog, validationError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

const UPLOADED_PREFIX = "/media/cars/";

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای ویرایش خودرو باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "تغییر موجودی فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const { slug } = await context.params;
  if (!carSlugSchema.safeParse(slug).success) return jsonError(404, "not_found", "خودرو پیدا نشد.");

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.status === 413
      ? jsonError(413, "payload_too_large", "بدنهٔ درخواست بیش از حد بزرگ است.")
      : jsonError(400, "invalid_json", "بدنهٔ درخواست معتبر نیست.");
  }

  const parsed = carInputSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const car = replaceCar(slug, parsed.data);
    if (!car) return jsonError(404, "not_found", "خودرو پیدا نشد.");
    recordAudit({
      actor: user,
      action: "car.update",
      targetType: "car",
      targetId: car.slug,
      request,
    });
    return NextResponse.json({ car });
  } catch (error) {
    console.error(`[cars] update failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "server_error", "ذخیرهٔ تغییرات خودرو ممکن نشد.");
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای حذف خودرو باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "حذف خودرو فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const { slug } = await context.params;
  if (!carSlugSchema.safeParse(slug).success) return jsonError(404, "not_found", "خودرو پیدا نشد.");

  const car = findCar(slug);
  if (!car) return jsonError(404, "not_found", "خودرو پیدا نشد.");

  try {
    if (!removeCar(slug)) return jsonError(404, "not_found", "خودرو پیدا نشد.");
  } catch (error) {
    console.error(`[cars] delete failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "server_error", "حذف خودرو ممکن نشد.");
  }

  console.info(`[cars] deleted ${slug} by ${user.role}`);
  recordAudit({
    actor: user,
    action: "car.delete",
    targetType: "car",
    targetId: slug,
    request,
  });

  if (car.image.startsWith(UPLOADED_PREFIX)) {
    const name = car.image.slice(UPLOADED_PREFIX.length);
    if (!isImageReferenced(car.image)) {
      // Best effort: the row is already gone and the file is unreachable.
      void removeCarImage(name);
    }
  }

  return new NextResponse(null, { status: 204 });
}
