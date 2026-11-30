import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarDots, CheckCircle, CircleDashed, HourglassMedium, QrCode, User, Wrench } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { EquipmentPhoto } from "@/components/EquipmentPhoto";
import { requireSession } from "@/lib/session";
import { bookingsBetween, getEquipmentByToken, toInterval } from "@/lib/data";
import { inMaintenance, liveStatus, nextFreeSlot } from "@/lib/availability";
import { pick, pickLines } from "@/lib/content";
import {
  addMinutes,
  dayKey,
  floorToStep,
  formatDate,
  formatDuration,
  formatRange,
  formatTime,
  startOfDay,
  type Locale,
} from "@/lib/time";
import { QrBook } from "@/components/booking/QrBook";
import { dayBounds, freeGaps, type SheetEquipment } from "@/components/booking/util";

export async function generateMetadata({ params }: PageProps<"/q/[token]">) {
  const { token } = await params;
  const eq = await getEquipmentByToken(token);
  if (!eq) return {};
  return { title: pick(eq, "name", (await getLocale()) as Locale) };
}

/**
 * Screen 05 · QR landing (FR-7.1–7.3). Outside the (app) group: its own shell,
 * and sign-in returns here. Built for one-handed, gloved use.
 */
export default async function QrLandingPage({ params }: PageProps<"/q/[token]">) {
  const { token } = await params;
  const session = await requireSession(`/q/${token}`);
  const eq = await getEquipmentByToken(token);
  if (!eq || eq.status === "inactive") notFound();

  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();
  const today = dayKey(now, tz);
  const me = { id: session.user.id, isAdmin: session.user.role === "admin" };

  const horizon = Math.min(14, eq.advance_days ?? 14);
  const bookings = await bookingsBetween([eq.id], startOfDay(today, tz), addMinutes(now, (horizon + 1) * 1440));
  const iv = bookings.map(toInterval);
  const status = liveStatus(eq, iv, now, tz);
  const next = nextFreeSlot(eq, iv.filter((b) => b.end > floorToStep(now, eq.slot_step_minutes, tz)), now, tz);
  const maint = inMaintenance(eq, now);

  const name = pick(eq, "name", locale);
  const location = pick(eq, "location", locale);
  const notes = pickLines(eq, "usage_notes", locale);
  const who = (userId: string, n: { userName: string }) => (userId === me.id ? t("detail.you") : n.userName);

  // ── big status ──
  let bigLabel: string;
  let bigSub: string;
  let tone: [string, string];
  let StatusIcon = CheckCircle;
  if (status.kind === "maintenance") {
    StatusIcon = Wrench;
    tone = ["var(--color-neutral-200)", "var(--color-neutral-900)"];
    bigLabel = t("status.maint");
    const note = pick(eq, "maintenance_note", locale);
    bigSub = [status.until ? t("status.maintUntil", { d: formatDate(status.until, locale, tz) }) : "", note].filter(Boolean).join(" · ");
  } else if (status.kind === "inuse") {
    StatusIcon = HourglassMedium;
    tone = ["var(--color-accent-2-100)", "var(--color-accent-2-800)"];
    bigLabel = t("status.inUseUntil", { t: formatTime(status.until, tz) });
    const holder = bookings.find((b) => b.id === status.bookingId);
    bigSub = [
      holder ? t("status.by", { n: who(holder.userId, holder) }) : "",
      next ? t("status.nextFree", { t: formatTime(next.start, tz) }) : "",
    ].filter(Boolean).join(" · ");
  } else {
    tone = ["var(--color-accent-100)", "var(--color-accent-800)"];
    bigLabel = t("status.available");
    bigSub = status.freeUntil ? t("status.freeUntil", { t: formatTime(status.freeUntil, tz) }) : t("status.freeRest");
  }

  // ── primary action ──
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
  let action: React.ReactNode;
  if (maint) {
    action = (
      <button type="button" className="btn btn-primary btn-block" disabled style={{ minHeight: 76, fontSize: 19 }}>
        {eq.maintenance_until ? t("qr.unavailable", { d: formatDate(new Date(eq.maintenance_until), locale, tz) }) : t("qr.unavailableNoDate")}
      </button>
    );
  } else if (next) {
    const r = formatRange(next.start, next.end, tz);
    const d = formatDuration((+next.end - +next.start) / 60_000, locale);
    const sub = dayKey(next.start, tz) === today ? t("qr.slot", { r, d }) : t("qr.slotDay", { day: formatDate(next.start, locale, tz), r, d });
    action = (
      <QrBook
        eq={sheetEq}
        tz={tz}
        me={me}
        bookings={bookings}
        slot={{ start: next.start.toISOString(), end: next.end.toISOString() }}
        label={next.start <= now ? t("qr.bookNow") : t("qr.bookNext")}
        sub={sub}
      />
    );
  } else {
    action = (
      <button type="button" className="btn btn-primary btn-block" disabled style={{ minHeight: 76, fontSize: 19 }}>
        {t("qr.noFree")}
      </button>
    );
  }

  // ── today’s schedule with free gaps ──
  const { start: ds, end: de } = dayBounds(today, tz);
  const todays = bookings.filter((b) => new Date(b.start) < de && new Date(b.end) > ds);
  let w0 = addMinutes(ds, 8 * 60);
  let w1 = addMinutes(ds, 20 * 60);
  for (const b of todays) {
    const s = new Date(b.start);
    const e = new Date(b.end);
    if (s < w0) w0 = s < ds ? ds : s;
    if (e > w1) w1 = e > de ? de : e;
  }
  type Row = { key: string; start: Date; end: Date; who: string; kind: "free" | "booking" | "now" | "maint" };
  const rows: Row[] = [];
  if (maint) {
    rows.push({ key: "maint", start: w0, end: w1, who: t("status.maint"), kind: "maint" });
  } else {
    const ivToday = todays.map(toInterval);
    // Free gaps from the start of the window (past gaps shown muted).
    const gaps = freeGaps(eq, ivToday, w0, w1, w0 < now ? addMinutes(w0, -eq.slot_step_minutes) : now, tz);
    for (const g of gaps) rows.push({ key: `f${+g.start}`, start: g.start, end: g.end, who: t("qr.free"), kind: "free" });
    for (const b of todays) {
      const s = new Date(b.start);
      const e = new Date(b.end);
      const running = s <= now && e > now;
      const n = who(b.userId, b);
      rows.push({ key: b.id, start: s, end: e, who: running ? t("qr.nowSuffix", { n }) : n, kind: running ? "now" : "booking" });
    }
    rows.sort((a, b) => +a.start - +b.start);
  }

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <AppHeader session={session} />
      <main className="px-4 pt-2 pb-10 md:px-8" style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)", width: "100%", maxWidth: 640, margin: "0 auto" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {location && (
            <span style={{ fontSize: 13, color: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}>
              <QrCode size={16} weight="duotone" aria-hidden />
              {t("qr.scanned", { l: location })}
            </span>
          )}
          <h1 style={{ fontSize: 34, margin: 0, lineHeight: 1.1, textWrap: "pretty" }}>{name}</h1>
          <span style={{ fontSize: 14, color: "var(--muted)" }}>{[eq.code, eq.model].filter(Boolean).join(" · ")}</span>
        </div>
        {eq.photo_url && <EquipmentPhoto url={eq.photo_url} code={eq.code} alt={name} height={160} style={{ borderRadius: "var(--radius-md)" }} />}

        <div role="status" style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", padding: "var(--space-3) var(--space-4)", borderRadius: "var(--radius-md)", background: tone[0], color: tone[1] }}>
          <StatusIcon size={34} weight="duotone" style={{ flex: "none" }} aria-hidden />
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 24, lineHeight: 1.15 }}>{bigLabel}</span>
            {bigSub && <span style={{ fontSize: 15 }}>{bigSub}</span>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          {action}
          <Link href={`/equipment/${eq.id}`} className="btn btn-secondary btn-block" style={{ minHeight: 52, fontSize: 16 }}>
            <CalendarDots size={19} weight="duotone" aria-hidden />
            {t("qr.fullCal")}
          </Link>
        </div>

        <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <h2 style={{ fontSize: 20, margin: 0 }}>
            {t("qr.schedule")} <span style={{ fontWeight: 400, fontSize: 15, color: "var(--muted)" }}>{formatDate(now, locale, tz)}</span>
          </h2>
          <ul style={{ display: "flex", flexDirection: "column", listStyle: "none", margin: 0, padding: 0 }}>
            {rows.map((r) => {
              const past = r.end <= now;
              const Icon = r.kind === "free" ? CircleDashed : r.kind === "now" ? HourglassMedium : r.kind === "maint" ? Wrench : User;
              return (
                <li
                  key={r.key}
                  style={{
                    display: "flex", alignItems: "center", gap: "var(--space-3)", minHeight: 48, padding: "6px 0",
                    borderBottom: "1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
                    color: past ? "var(--color-neutral-700)" : r.kind === "free" ? "var(--color-accent-700)" : "var(--color-text)",
                    fontWeight: r.kind === "now" ? 600 : 400,
                  }}
                >
                  <span className="tabular" style={{ minWidth: 96, flex: "none", fontSize: 15 }}>{formatRange(r.start, r.end, tz)}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon size={17} weight="duotone" aria-hidden style={{ flex: "none" }} />
                    {r.who}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          {notes.length > 0 && (
            <>
              <h2 style={{ fontSize: 17, margin: 0 }}>{t("qr.notes")}</h2>
              {notes.map((n, i) => (
                <p key={i} style={{ fontSize: 14, margin: 0, color: "var(--color-neutral-800)", paddingLeft: 14, textIndent: -14, textWrap: "pretty" }}>
                  –&ensp;{n}
                </p>
              ))}
            </>
          )}
          <p style={{ fontSize: 13, margin: "var(--space-1) 0 0", color: "var(--muted)" }}>
            {[t("detail.min", { x: formatDuration(eq.min_slot_minutes, locale) }), t("detail.max", { x: formatDuration(eq.max_slot_minutes, locale) })].join(" · ")}
          </p>
        </section>
      </main>
    </div>
  );
}
