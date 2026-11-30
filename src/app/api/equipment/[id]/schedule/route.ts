import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireUser } from "@/lib/api";
import { bookingsBetween } from "@/lib/data";
import { addDays, startOfDay } from "@/lib/time";

/** Confirmed bookings for one instrument from a lab-local date, for `days` days (max 14). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/equipment/[id]/schedule">) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const from = request.nextUrl.searchParams.get("from");
  const days = Math.min(14, Math.max(1, Number(request.nextUrl.searchParams.get("days") ?? 1)));
  if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return apiError("VALIDATION", 422);
  const tz = g.session.lab.timezone;
  const bookings = await bookingsBetween([id], startOfDay(from, tz), startOfDay(addDays(from, days), tz));
  return NextResponse.json({ bookings });
}
