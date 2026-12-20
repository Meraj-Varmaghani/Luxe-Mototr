import { NextResponse } from "next/server";
import { listCars } from "@/lib/cars-repo";
import { parseCarQuery } from "@/lib/cars-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public inventory read: the browser store hydrates from here. */
export function GET(request: Request): NextResponse {
  const query = parseCarQuery(new URL(request.url).searchParams);
  return NextResponse.json(listCars(query), { headers: { "Cache-Control": "no-store" } });
}
