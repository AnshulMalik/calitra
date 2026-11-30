import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CaretLeft, MapPin, Timer } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { EquipmentPhoto } from "@/components/EquipmentPhoto";
import { StatusTag } from "@/components/StatusTag";
import { requireSession } from "@/lib/session";
import { bookingsBetween, getBooking, getEquipment, toInterval, type ScheduleBooking } from "@/lib/data";
import { inMaintenance, liveStatus, nextFreeSlot, toStatusView } from "@/lib/availability";
import { pick, pickLines } from "@/lib/content";
import { addDays, addMinutes, dayKey, floorToStep, formatDuration, startOfDay, startOfWeek, type Locale } from "@/lib/time";
import { EquipmentDetailClient } from "@/components/booking/EquipmentDetailClient";
import { mergeBookings, type SheetEquipment, type SheetInit } from "@/components/booking/util";

export async function generateMetadata({ params }: PageProps<"/equipment/[id]">) {
  const { id } = await params;
  const eq = await getEquipment(id);
  if (!eq) return {};
  const locale = (await getLocale()) as Locale;
  return { title: pick(eq, "name", locale) };
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Screen 03 · Equipment detail + calendar (FR-3.2, FR-3.3, FR-4.1).
 * URL: ?date=YYYY-MM-DD &view=day|week &book=next &start=<ISO> &edit=<bookingId>
 */
export default async function EquipmentPage({ params, searchParams }: PageProps<"/equipment/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  const session = await requireSession(`/equipment/${id}${qs ? `?${qs}` : ""}`);
  const eq = await getEquipment(id);
  if (!eq) notFound();
  const isAdmin = session.user.role === "admin";
  if (eq.status === "inactive" && !isAdmin) notFound();

  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();
  const today = dayKey(now, tz);
  const me = { id: session.user.id, isAdmin };

  // Today’s and upcoming bookings: status, next free slot, instant validation.
  const horizon = Math.min(14, eq.advance_days ?? 14);
  const upcoming = await bookingsBetween([eq.id], startOfDay(today, tz), addMinutes(now, (horizon + 1) * 1440));
  const upcomingIv = upcoming.map(toInterval);

  // Sheet requested by the URL.
  let initialSheet: SheetInit | null = null;
  const editId = str(sp.edit);
  const startParam = str(sp.start);
  if (editId) {
    const b = await getBooking(editId);
    if (b && b.equipmentId === eq.id && b.status === "confirmed" && new Date(b.end) > now && (b.userId === me.id || isAdmin)) {
      initialSheet = { mode: "edit", booking: b };
    }
  } else if (startParam && !isNaN(Date.parse(startParam))) {
    const s = floorToStep(new Date(startParam), eq.slot_step_minutes, tz);
    initialSheet = { mode: "new", start: s.toISOString(), end: addMinutes(s, eq.min_slot_minutes).toISOString() };
  }
  const next = nextFreeSlot(eq, upcomingIv.filter((b) => b.end > floorToStep(now, eq.slot_step_minutes, tz)), now, tz);
  if (!initialSheet && str(sp.book) === "next" && next) {
    initialSheet = { mode: "new", start: next.start.toISOString(), end: next.end.toISOString() };
  }

  const dateParam = str(sp.date);
  const date =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && !isNaN(Date.parse(dateParam))
      ? dateParam
      : initialSheet
        ? dayKey(new Date(initialSheet.mode === "edit" ? initialSheet.booking.start : initialSheet.start), tz)
        : today;
  const viewParam = str(sp.view);
  const view = viewParam === "day" || viewParam === "week" ? viewParam : null;
  const weekStart = session.user.week_start === "sun" ? "sun" : "mon";

  // The whole week around `date` (covers both day and week views).
  const wk = startOfWeek(date, weekStart);
  const week = await bookingsBetween([eq.id], startOfDay(wk, tz), startOfDay(addDays(wk, 7), tz));
  const bookings: ScheduleBooking[] = mergeBookings(upcoming, week);

  // Status (FR-3.1)
  const status = toStatusView(liveStatus(eq, upcomingIv, now, tz));
  const holder = status.kind === "inuse" ? upcoming.find((b) => b.userId === status.userId && new Date(b.start) <= now && new Date(b.end) > now) : undefined;
  const byName = holder
    ? t("status.by", { n: holder.userId === me.id ? t("detail.you") : holder.userName })
    : undefined;
  const maint = inMaintenance(eq, now) ? { until: eq.maintenance_until } : null;
  const maintNote = maint ? pick(eq, "maintenance_note", locale) : "";

  const name = pick(eq, "name", locale);
  const location = pick(eq, "location", locale);
  const area = pick(eq, "area", locale);
  const notes = pickLines(eq, "usage_notes", locale);
  const rules = [
    t("detail.min", { x: formatDuration(eq.min_slot_minutes, locale) }),
    t("detail.max", { x: formatDuration(eq.max_slot_minutes, locale) }),
    ...(eq.advance_days != null ? [t("detail.adv", { n: eq.advance_days })] : []),
  ].join(" · ");

  const sheetEq: SheetEquipment = {
    id: eq.id,
    code: eq.code,
    name,
    location,
    status: eq.status,
    maintenance_until: eq.maintenance_until,
    min_slot_minutes: eq.min_slot_minutes,
    max_slot_minutes: eq.max_slot_minutes,
    slot_step_minutes: eq.slot_step_minutes,
    advance_days: eq.advance_days,
  };

  const info = (
    <>
      <Link href="/" className="hidden md:flex" style={{ alignItems: "center", gap: 6, fontSize: 15, textDecoration: "none", minHeight: 44, alignSelf: "flex-start" }}>
        <CaretLeft size={16} weight="duotone" />
        {t("detail.back")}
      </Link>
      <EquipmentPhoto url={eq.photo_url} code={eq.code} alt={name} height={200} style={{ borderRadius: "var(--radius-md)" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{[eq.code, eq.model].filter(Boolean).join(" · ")}</span>
        <h1 style={{ fontSize: 30, margin: 0, textWrap: "pretty" }}>{name}</h1>
        <StatusTag status={status} tz={tz} byName={byName} size="lg" />
        {maintNote && <p style={{ fontSize: 14, margin: 0, color: "var(--color-neutral-800)" }}>{maintNote}</p>}
      </div>
    </>
  );

  const details = (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", fontSize: 15 }}>
        {(location || area) && (
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "flex-start" }}>
            <MapPin size={20} weight="duotone" style={{ color: "var(--color-accent-700)", flex: "none" }} aria-hidden />
            <div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{t("detail.location")}</div>
              {[location, area].filter(Boolean).join(" · ")}
            </div>
          </div>
        )}
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "flex-start" }}>
          <Timer size={20} weight="duotone" style={{ color: "var(--color-accent-700)", flex: "none" }} aria-hidden />
          <div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{t("detail.rules")}</div>
            {rules}
          </div>
        </div>
      </div>
      {notes.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          <h2 style={{ fontSize: 17, margin: 0 }}>{t("detail.notes")}</h2>
          {notes.map((n, i) => (
            <p key={i} style={{ fontSize: 14, margin: 0, color: "var(--color-neutral-800)", textWrap: "pretty", paddingLeft: 14, textIndent: -14 }}>
              –&ensp;{n}
            </p>
          ))}
        </div>
      )}
    </>
  );

  return (
    <>
      <AppHeader session={session} back={{ href: "/", label: t("detail.back") }} />
      <main style={{ flex: 1 }}>
        <EquipmentDetailClient
          eq={sheetEq}
          tz={tz}
          me={me}
          weekStart={weekStart}
          nowIso={now.toISOString()}
          date={date}
          view={view}
          bookings={bookings}
          nextFree={eq.status === "inactive" || !next ? null : { start: next.start.toISOString(), end: next.end.toISOString() }}
          maintenance={maint}
          initialSheet={initialSheet}
          info={info}
          details={details}
        />
      </main>
    </>
  );
}
