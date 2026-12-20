import { NextResponse } from "next/server";
import { getSessionFromRequest, isOwner } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { getMfaStatus } from "@/lib/mfa-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return jsonError(401, "unauthenticated", "برای دیدن وضعیت ورود دومرحله‌ای باید وارد شوید.");
  if (!isOwner(user)) {
    return jsonError(403, "forbidden_role", "مدیریت ورود دومرحله‌ای فقط با حساب مدیر اصلی ممکن است.");
  }
  return NextResponse.json(getMfaStatus(user.id), { headers: { "Cache-Control": "no-store" } });
}
