import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apiError, dbError, readJson, requireUser, withDeadlockRetry } from "@/lib/api";
import { translateNote } from "@/lib/translate";
import type { Locale } from "@/i18n/locales";

type Body = { equipmentId?: string; start?: string; end?: string; purpose?: string | null };

/**
 * Create a booking for the signed-in user. All rules (overlap, min/max,
 * past, maintenance, step alignment) are enforced by the database (FR-4.3/4.4);
 * errors come back as codes for the client to translate.
 */
export async function POST(request: NextRequest) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const body = await readJson<Body>(request);
  const start = body?.start ? new Date(body.start) : null;
  const end = body?.end ? new Date(body.end) : null;
  if (!body?.equipmentId || !start || !end || isNaN(+start) || isNaN(+end)) return apiError("VALIDATION", 422);

  const supabase = await createClient();
  const note = await translateNote(body.purpose, g.session.user.preferred_language as Locale);
  const { data, error } = await withDeadlockRetry(() => supabase
    .from("bookings")
    .insert({
      equipment_id: body.equipmentId,
      user_id: g.session.user.id,
      lab_id: g.session.lab.id, // overwritten from the equipment by the trigger
      time_range: `[${start.toISOString()},${end.toISOString()})`,
      ...note,
    })
    .select("id, starts_at, ends_at")
    .single());
  if (error) return dbError(error);
  return NextResponse.json({ booking: data }, { status: 201 });
}
