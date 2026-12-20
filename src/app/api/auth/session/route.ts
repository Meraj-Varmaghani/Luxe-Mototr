import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { authenticated: true, user: { email: user.email, role: user.role } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
