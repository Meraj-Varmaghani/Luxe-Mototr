import fs from "node:fs/promises";
import { carImageFilePath } from "@/lib/car-image-store";
import {
  CAR_IMAGE_CONTENT_TYPES,
  CAR_IMAGE_FILE_PATTERN,
  carImageKindFromFile,
} from "@/lib/car-upload";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public image bytes, outside the web root; names are generated and immutable. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> },
): Promise<Response> {
  const { name } = await context.params;
  const kind = CAR_IMAGE_FILE_PATTERN.test(name) ? carImageKindFromFile(name) : null;
  if (!kind) return jsonError(404, "not_found", "تصویر پیدا نشد.");

  try {
    const bytes = await fs.readFile(carImageFilePath(name));
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": CAR_IMAGE_CONTENT_TYPES[kind],
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${name}"`,
      },
    });
  } catch {
    return jsonError(404, "not_found", "تصویر پیدا نشد.");
  }
}
