import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { localize } from "@/lib/content";
import { buildCalendar, type CalEvent } from "@/lib/ical";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/locales";

/** How far back the feed reaches; later bookings are all included. */
const PAST_DAYS = 60;

/**
 * A person's bookings as a calendar feed (`/cal/<token>.ics`), for Google,
 * Outlook or Apple Calendar to subscribe to. The unguessable token is the only
 * key, so this route is public; it serves exactly one person's own bookings,
 * in their language. Cancelled bookings drop out, and calendar apps remove them.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/cal/[file]">) {
  const { file } = await ctx.params;
  const token = file.replace(/\.ics$/i, "");
  if (token.length < 32) return new NextResponse("Not found", { status: 404 });

  const admin = createAdminClient();
  const { data: feed } = await admin.from("calendar_feeds").select("user_id").eq("token", token).maybeSingle();
  if (!feed) return new NextResponse("Not found", { status: 404 });
  const { data: user } = await admin.from("users").select("id, lab_id, is_active, preferred_language").eq("id", feed.user_id).maybeSingle();
  if (!user?.is_active) return new NextResponse("Not found", { status: 404 });
  const { data: lab } = await admin.from("labs").select("name, is_active").eq("id", user.lab_id).maybeSingle();
  if (!lab?.is_active) return new NextResponse("Not found", { status: 404 });

  const lang = isLocale(user.preferred_language) ? user.preferred_language : DEFAULT_LOCALE;
  const since = new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString();
  const { data: bookings } = await admin
    .from("bookings")
    .select("id, equipment_id, starts_at, ends_at, purpose_note, purpose_i18n, updated_at")
    .eq("user_id", user.id)
    .eq("status", "confirmed")
    .gte("ends_at", since)
    .order("starts_at")
    .limit(1000);
  const ids = [...new Set((bookings ?? []).map((b) => b.equipment_id))];
  const { data: equipment } = ids.length
    ? await admin.from("equipment").select("id, code, name, location, area").in("id", ids)
    : { data: [] };
  const eq = new Map((equipment ?? []).map((e) => [e.id, e]));

  const appUrl = (process.env.APP_URL ?? request.nextUrl.origin).replace(/\/$/, "");
  const events: CalEvent[] = (bookings ?? []).map((b) => {
    const e = eq.get(b.equipment_id);
    const name = e ? localize(e.name, lang) || e.code : "Calitra";
    const where = e ? [localize(e.location, lang), localize(e.area, lang)].filter(Boolean).join(" · ") : "";
    const note = localize(b.purpose_i18n, lang) || b.purpose_note || "";
    const link = `${appUrl}/equipment/${b.equipment_id}`;
    return {
      uid: `${b.id}@calitra.app`,
      start: new Date(b.starts_at!),
      end: new Date(b.ends_at!),
      summary: e ? `${name} (${e.code})` : name,
      location: where || undefined,
      description: [note, link].filter(Boolean).join("\n\n"),
      url: link,
      stamp: new Date(b.updated_at),
    };
  });

  const body = buildCalendar({ name: `Calitra · ${localize(lab.name, lang) || "Calitra"}`, events });
  return new NextResponse(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="calitra.ics"',
      "cache-control": "private, max-age=300",
    },
  });
}
