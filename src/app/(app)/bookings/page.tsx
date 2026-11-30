import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/lib/session";
import { listEquipment, myBookings, type ScheduleBooking } from "@/lib/data";
import { pick } from "@/lib/content";
import { dayKey, formatDate, formatRange, formatRelativeDate, type Locale } from "@/lib/time";
import { BookingsList, type BookingRowView } from "./BookingsList";
import { CalendarFeed } from "./CalendarFeed";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("my");
  return { title: t("title") };
}

/** Screen · My bookings (FR-5.1): upcoming by day, soonest first; past most recent first. */
export default async function MyBookingsPage({ searchParams }: PageProps<"/bookings">) {
  const session = await requireSession("/bookings");
  const sp = await searchParams;
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();

  const supabase = await createClient();
  const [equipment, mine, { data: feed }] = await Promise.all([
    // Include deactivated instruments: their bookings are kept and flagged (FR-2.3).
    listEquipment({ includeInactive: true }),
    myBookings(session.user.id, now),
    supabase.from("calendar_feeds").select("token").eq("user_id", session.user.id).maybeSingle(),
  ]);
  const h = await headers();
  const appUrl = (process.env.APP_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`).replace(/\/$/, "");
  const feedUrl = feed ? `${appUrl}/cal/${feed.token}.ics` : null;
  const eqById = new Map(equipment.map((e) => [e.id, e]));
  const labels = { today: t("day.today"), tomorrow: t("day.tomorrow") };

  const view = (b: ScheduleBooking, past: boolean): BookingRowView => {
    const e = eqById.get(b.equipmentId);
    const start = new Date(b.start);
    const end = new Date(b.end);
    const name = e ? pick(e, "name", locale) || e.code : "";
    const loc = e ? pick(e, "location", locale) : "";
    const day = dayKey(start, tz);
    return {
      id: b.id,
      equipmentId: b.equipmentId,
      start: b.start,
      end: b.end,
      purpose: b.purpose,
      day,
      when: formatRelativeDate(start, now, locale, tz, labels),
      date: formatDate(start, locale, tz),
      range: formatRange(start, end, tz),
      name,
      code: e?.code ?? "",
      loc,
      inactive: e?.status === "inactive",
      running: !past && start <= now && end > now,
      state: past ? (b.status === "cancelled" ? "cancelled" : "completed") : "upcoming",
    };
  };

  const upcoming = mine.upcoming.map((b) => view(b, false));
  const past = mine.past.map((b) => view(b, true));
  const tab = sp.tab === "past" ? "past" : "upcoming";

  return (
    <>
      <AppHeader session={session} />
      <main
        className="px-[var(--space-4)] pt-[var(--space-2)] pb-28 md:px-[var(--space-8)] md:pt-[var(--space-4)] md:pb-10"
        style={{ display: "flex", flexDirection: "column", maxWidth: 1264, width: "100%", marginInline: "auto" }}
      >
        <BookingsList upcoming={upcoming} past={past} initialTab={tab} />
        <div style={{ marginTop: "var(--space-8)", maxWidth: 640 }}>
          <CalendarFeed initialUrl={feedUrl} />
        </div>
      </main>
    </>
  );
}
