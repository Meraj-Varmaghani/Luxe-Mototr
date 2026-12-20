import { NextResponse } from "next/server";
import { deleteSession, isSameOrigin, readCookie, SESSION_COOKIE } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError(403, "forbidden_origin", "درخواست از مبدأ نامعتبر رد شد.");
  }
  deleteSession(readCookie(request, SESSION_COOKIE));
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
