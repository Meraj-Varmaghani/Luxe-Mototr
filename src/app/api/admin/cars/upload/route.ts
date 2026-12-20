import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { getSessionFromRequest, isOwner, isSameOrigin } from "@/lib/auth";
import { writeCarImage } from "@/lib/car-image-store";
import {
  CAR_IMAGE_EXTENSIONS,
  detectCarImageKind,
  MAX_CAR_IMAGE_BYTES,
  stripImageMetadata,
} from "@/lib/car-upload";
import { jsonError, sanitizeForLog } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** multipart overhead on top of the bytes themselves. */
const MULTIPART_SLACK_BYTES = 64 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای بارگذاری تصویر باید وارد شوید.");
  if (!isOwner(user)) return jsonError(403, "forbidden_role", "بارگذاری تصویر فقط با حساب مدیر اصلی ممکن است.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_CAR_IMAGE_BYTES + MULTIPART_SLACK_BYTES) {
    return jsonError(413, "payload_too_large", "حجم تصویر باید کمتر از ۵ مگابایت باشد.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "invalid_body", "بدنهٔ درخواست معتبر نیست.");
  }

  const file = form.get("file");
  if (!(file instanceof File)) return jsonError(400, "missing_file", "فایلی برای بارگذاری ارسال نشده است.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) return jsonError(400, "empty_file", "فایل ارسال‌شده خالی است.");
  if (bytes.byteLength > MAX_CAR_IMAGE_BYTES) {
    return jsonError(413, "payload_too_large", "حجم تصویر باید کمتر از ۵ مگابایت باشد.");
  }

  // The declared MIME type and file name are ignored: bytes decide.
  const kind = detectCarImageKind(bytes);
  if (!kind) {
    return jsonError(415, "unsupported_type", "فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.");
  }

  let cleaned: Uint8Array;
  try {
    cleaned = stripImageMetadata(bytes, kind);
  } catch {
    return jsonError(422, "invalid_image", "تصویر ارسال‌شده سالم نیست.");
  }

  try {
    const name = await writeCarImage(cleaned, CAR_IMAGE_EXTENSIONS[kind]);
    recordAudit({
      actor: user,
      action: "car.image_upload",
      targetType: "car_image",
      targetId: name,
      detail: `${kind}, ${cleaned.byteLength} bytes`,
      request,
    });
    return NextResponse.json({ path: `/media/cars/${name}` }, { status: 201 });
  } catch (error) {
    console.error(`[cars] image write failed: ${sanitizeForLog(String(error))}`);
    return jsonError(500, "server_error", "ذخیرهٔ تصویر ممکن نشد.");
  }
}
