import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api";
import { displayName, localize } from "@/lib/content";
import { inviteStates, sendLabWelcome, tooSoon } from "@/lib/invites";
import { getOperatorEmail } from "@/lib/operator";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Locale } from "@/i18n/locales";

/**
 * Operator: send the lab-setup invitation again to the lab's admins who
 * haven't signed in yet. Admins who already joined are left alone.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/operator/labs/[id]/invite">) {
  if (!(await getOperatorEmail())) return apiError("FORBIDDEN", 403);
  const { id } = await ctx.params;
  const admin = createAdminClient();
  const { data: lab } = await admin.from("labs").select("id, name, is_active").eq("id", id).maybeSingle();
  if (!lab) return apiError("NOT_FOUND", 404);
  if (!lab.is_active) return apiError("VALIDATION", 422);

  const { data: admins } = await admin.from("users").select("*").eq("lab_id", id).eq("role", "admin").eq("is_active", true);
  const states = await inviteStates((admins ?? []).map((a) => a.id));
  const pending = (admins ?? []).filter((a) => !states[a.id]?.joined);
  if (!pending.length) return NextResponse.json({ sent: [] });
  const due = pending.filter((a) => !tooSoon(states[a.id]));
  if (!due.length) return apiError("RATE_LIMITED", 429);

  const appUrl = process.env.APP_URL ?? request.nextUrl.origin;
  const sent: string[] = [];
  for (const a of due) {
    const lang = a.preferred_language as Locale;
    const ok = await sendLabWelcome({
      userId: a.id, email: a.email, lang,
      labName: localize(lab.name, lang) || "Calitra",
      adminName: displayName(a, lang),
      via: "operator",
      appUrl,
    });
    if (ok) sent.push(a.email);
  }
  if (!sent.length) return apiError("UNKNOWN", 502);
  return NextResponse.json({ sent });
}
