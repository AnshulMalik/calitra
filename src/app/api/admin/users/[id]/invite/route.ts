import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { displayName, localize } from "@/lib/content";
import { inviteStates, sendMemberInvite, tooSoon } from "@/lib/invites";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/i18n/locales";

/** Admin: send someone in their lab the invitation again (e.g. the first one expired or got lost). */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/users/[id]/invite">) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  // Read as the admin: row-level security keeps this to their own lab.
  const supabase = await createClient();
  const { data: u } = await supabase.from("users").select("*").eq("id", id).maybeSingle();
  if (!u || u.lab_id !== g.session.lab.id) return apiError("NOT_FOUND", 404);
  if (!u.is_active) return apiError("VALIDATION", 422);
  if (tooSoon((await inviteStates([u.id]))[u.id])) return apiError("RATE_LIMITED", 429);

  const lang = u.preferred_language as Locale;
  const ok = await sendMemberInvite({
    userId: u.id, email: u.email, lang,
    labName: localize(g.session.lab.name, lang) || "Calitra",
    name: displayName(u, lang),
    inviterName: displayName(g.session.user, lang),
    appUrl: process.env.APP_URL ?? request.nextUrl.origin,
  });
  if (!ok) return apiError("UNKNOWN", 502);
  return NextResponse.json({ sent: u.email });
}
