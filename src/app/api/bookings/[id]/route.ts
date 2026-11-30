import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apiError, dbError, readJson, requireUser, withDeadlockRetry } from "@/lib/api";
import { translateNote } from "@/lib/translate";
import { localize } from "@/lib/content";
import type { Locale } from "@/i18n/locales";

type Body =
  | { action: "cancel" }
  | { action: "end" } // end a running booking now (FR-4.6)
  | { action?: "update"; start?: string; end?: string; purpose?: string | null };

/**
 * Edit, cancel or end-early. Members may change only their own bookings;
 * admins any booking in the lab (FR-1.3). RLS enforces this too.
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/bookings/[id]">) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const body = await readJson<Body>(request);
  if (!body) return apiError("VALIDATION", 422);

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("bookings")
    .select("id, user_id, starts_at, ends_at, purpose_note, purpose_lang, purpose_i18n, status")
    .eq("id", id)
    .maybeSingle();
  if (!current) return apiError("NOT_FOUND", 404);
  if (current.user_id !== g.session.user.id && g.session.user.role !== "admin") return apiError("FORBIDDEN", 403);

  let patch: Record<string, unknown>;
  if (body.action === "cancel") {
    patch = { status: "cancelled" };
  } else if (body.action === "end") {
    const now = new Date();
    if (new Date(current.starts_at!) > now) return apiError("VALIDATION", 422);
    patch = { time_range: `[${new Date(current.starts_at!).toISOString()},${now.toISOString()})` };
  } else {
    const start = body.start ? new Date(body.start) : new Date(current.starts_at!);
    const end = body.end ? new Date(body.end) : new Date(current.ends_at!);
    if (isNaN(+start) || isNaN(+end)) return apiError("VALIDATION", 422);
    patch = { time_range: `[${start.toISOString()},${end.toISOString()})` };
    // The sheet sends the note back as the editor saw it: the original, or its
    // translation into the editor's language. Either way it's unchanged, and
    // re-saving it would replace the original with a translation of a translation.
    const editor = g.session.user.preferred_language as Locale;
    const sent = body.purpose?.trim() || null;
    const shown = current.purpose_lang && current.purpose_lang !== editor ? localize(current.purpose_i18n, editor) : null;
    if (body.purpose !== undefined && sent !== current.purpose_note && sent !== shown) {
      Object.assign(patch, await translateNote(body.purpose, editor));
    }
  }

  const { data, error } = await withDeadlockRetry(() =>
    supabase.from("bookings").update(patch).eq("id", id).select("id, starts_at, ends_at, status").single(),
  );
  if (error) return dbError(error);
  return NextResponse.json({ booking: data });
}
