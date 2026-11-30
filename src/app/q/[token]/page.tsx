import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CheckCircle, HourglassMedium, QrCode, Wrench } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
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
import { dayBounds, type SheetEquipment } from "@/components/booking/util";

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
    tone = ["var(--color-neutral-200)", "var(--color-neutral-800)"];
    bigLabel = status.until ? t("detail.maintUntil", { d: formatDate(status.until, locale, tz) }) : t("status.maint");
    bigSub = pick(eq, "maintenance_note", locale);
  } else if (status.kind === "inuse") {
    StatusIcon = HourglassMedium;
    tone = ["var(--color-accent-2-100)", "var(--color-accent-2-700)"];
    bigLabel = t("status.inUseUntil", { t: formatTime(status.until, tz) });
    const holder = bookings.find((b) => b.id === status.bookingId);
    bigSub = holder ? who(holder.userId, holder) : "";
  } else {
    tone = ["var(--color-ok-100)", "var(--color-ok-800)"];
    bigLabel = status.freeUntil ? t("detail.availUntil", { t: formatTime(status.freeUntil, tz) }) : t("detail.availAllDay");
    bigSub = "";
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
        {t("qr.noSlot")}
      </button>
    );
  }

  // ── today’s bookings ──
  const { start: ds, end: de } = dayBounds(today, tz);
  const todays = bookings.filter((b) => new Date(b.start) < de && new Date(b.end) > ds);

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <AppHeader session={session} />
      <main style={{ flex: 1, display: "flex", flexDirection: "column", width: "100%", maxWidth: 640, margin: "0 auto" }}>
        <div className="px-[18px] pt-1" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {location && (
            <span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 999, background: "var(--color-surface)", fontSize: 12.5, color: "var(--color-neutral-800)", boxShadow: "var(--shadow-sm)" }}>
              <QrCode size={14} weight="bold" aria-hidden />
              {t("qr.scanned", { l: location })}
            </span>
          )}
          <div>
            <h1 style={{ fontSize: 30, margin: 0, lineHeight: 1.1, textWrap: "pretty" }}>{name}</h1>
            <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6 }}>{[eq.code, eq.model].filter(Boolean).join(" · ")}</div>
          </div>
          <div role="status" className="card" style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16 }}>
            <span style={{ width: 48, height: 48, borderRadius: 14, background: tone[0], color: tone[1], display: "grid", placeItems: "center", flex: "none" }}>
              <StatusIcon size={24} weight="duotone" aria-hidden />
            </span>
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span className="tabular" style={{ fontWeight: 700, fontSize: 18, lineHeight: 1.25 }}>{bigLabel}</span>
              {bigSub && <span style={{ fontSize: 13.5, color: "var(--muted)" }}>{bigSub}</span>}
            </div>
          </div>
          {action}
          <Link href={`/equipment/${eq.id}`} style={{ textAlign: "center", fontWeight: 600, fontSize: 14.5, textDecoration: "none", minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {t("qr.pickOther")}
          </Link>
        </div>

        <div style={{ flex: 1, marginTop: 12, background: "var(--color-surface)", borderRadius: "24px 24px 0 0", padding: "18px 18px 32px", display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>
            {t("qr.schedule")} <span style={{ fontWeight: 400, fontSize: 13.5, color: "var(--muted)" }}>{formatDate(now, locale, tz)}</span>
          </h2>
          {maint ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t("status.maint")}</p>
          ) : todays.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t("qr.noneToday")}</p>
          ) : (
            <ul style={{ display: "flex", flexDirection: "column", gap: 6, listStyle: "none", margin: 0, padding: 0 }}>
              {todays.map((b) => {
                const s = new Date(b.start);
                const e = new Date(b.end);
                const running = s <= now && e > now;
                const mine = b.userId === me.id;
                const past = e <= now;
                const [bg, fg] = running
                  ? ["var(--color-accent-2-100)", "var(--color-accent-2-800)"]
                  : mine
                    ? ["var(--color-accent-100)", "var(--color-accent-800)"]
                    : ["var(--color-neutral-100)", "var(--color-neutral-800)"];
                const n = who(b.userId, b);
                return (
                  <li key={b.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: bg, color: past ? "var(--muted)" : fg }}>
                    <span className="tabular" style={{ fontWeight: 600, fontSize: 14, width: 100, flex: "none" }}>{formatRange(s, e, tz)}</span>
                    <span style={{ fontSize: 13.5, minWidth: 0 }}>{running ? t("qr.nowSuffix", { n }) : n}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {notes.length > 0 && (
            <>
              <h2 style={{ margin: "6px 0 0", fontSize: 16 }}>{t("qr.notes")}</h2>
              {notes.map((n, i) => (
                <p key={i} style={{ fontSize: 13.5, margin: 0, color: "var(--color-neutral-800)", lineHeight: 1.55 }}>{n}</p>
              ))}
            </>
          )}
          <p style={{ fontSize: 13, margin: 0, color: "var(--muted)" }}>
            {t("detail.range", { a: formatDuration(eq.min_slot_minutes, locale), b: formatDuration(eq.max_slot_minutes, locale) })}
          </p>
        </div>
      </main>
    </div>
  );
}
