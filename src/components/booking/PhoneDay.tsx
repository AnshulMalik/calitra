"use client";
import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Plus } from "@phosphor-icons/react";
import type { ScheduleBooking } from "@/lib/data";
import {
  addDays,
  addMinutes,
  dayKey,
  diffDays,
  formatDate,
  formatRange,
  formatTime,
  formatWeekdayShort,
  startOfDay,
  zonedParts,
  type Locale,
} from "@/lib/time";
import { bookerName, dayBounds, freeGaps, toInterval, type Me, type SheetEquipment } from "./util";

type Props = {
  eq: SheetEquipment;
  tz: string;
  me: Me;
  date: string;
  now: Date;
  bookings: ScheduleBooking[];
  pending: boolean;
  /** Days ahead that can be booked (strip length). */
  horizon: number;
  onDay: (k: string) => void;
  onGap: (start: Date) => void;
  onEdit: (b: ScheduleBooking) => void;
  /** The floating primary action (next bookable slot), or a disabled reason. */
  quick: { start: Date; end: Date } | { disabled: string } | null;
  onQuick: (start: Date, end: Date) => void;
  hideQuick: boolean;
  notes: string[];
};

/**
 * Phone instrument day (Final-Phone-Equipment): a strip of days with a dot
 * where you have a booking, the day as a list of booked blocks and dashed
 * "+ Book from" gaps, and a floating Book button for the next slot.
 */
export function PhoneDay(p: Props) {
  const { tz, date, now, bookings } = p;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const today = dayKey(now, tz);

  // Strip: today … the booking horizon (at least a week), plus the selected day if outside.
  const first = date < today ? date : today;
  const last = addDays(today, Math.max(6, p.horizon));
  const count = Math.min(Math.max(diffDays(first, date < last ? last : date) + 1, 7), 31);
  const strip = Array.from({ length: count }, (_, i) => addDays(first, i));
  const myDays = new Set(bookings.filter((b) => b.userId === p.me.id && new Date(b.end) > now).map((b) => dayKey(new Date(b.start), tz)));

  const selRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [date]);

  // The day: bookings + bookable gaps, in time order.
  const { start: ds, end: de } = dayBounds(date, tz);
  const dayBookings = bookings.filter((b) => new Date(b.start) < de && new Date(b.end) > ds);
  let w0 = addMinutes(ds, 8 * 60);
  for (const b of dayBookings) if (new Date(b.start) < w0) w0 = new Date(b.start) < ds ? ds : new Date(b.start);
  const gaps = freeGaps(p.eq, dayBookings.map(toInterval), w0, de, now, tz);
  type Row = { key: string; at: Date; gap?: { start: Date; end: Date }; b?: ScheduleBooking };
  const rows: Row[] = [
    ...dayBookings.map((b) => ({ key: b.id, at: new Date(b.start) < ds ? ds : new Date(b.start), b })),
    ...gaps.map((g) => ({ key: `g${+g.start}`, at: g.start, gap: g })),
  ].sort((a, b) => +a.at - +b.at);

  const quick = p.quick;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <div
        role="group"
        aria-label={t("detail.days")}
        style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "calc((100% - 36px) / 7)", gap: 6, overflowX: "auto", scrollbarWidth: "none", scrollSnapType: "x mandatory", padding: "2px 16px 6px", margin: "0 -16px", scrollPaddingInline: 16 }}
      >
        {strip.map((k) => {
          const d = startOfDay(k, tz);
          const sel = k === date;
          const mine = myDays.has(k);
          return (
            <button
              key={k}
              ref={sel ? selRef : undefined}
              type="button"
              aria-pressed={sel}
              title={formatDate(d, locale, tz)}
              onClick={() => p.onDay(k)}
              style={{
                minHeight: 58, border: 0, borderRadius: 14, cursor: "pointer", font: "inherit", scrollSnapAlign: "start",
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
                background: sel ? "var(--color-accent)" : "var(--color-surface)",
                color: sel ? "#fff" : k < today ? "var(--muted)" : "var(--color-text)",
                boxShadow: sel ? "none" : "var(--shadow-sm)",
              }}
            >
              <span style={{ fontSize: 11 }}>{formatWeekdayShort(d, locale, tz)}</span>
              <span className="tabular" style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.1 }}>{zonedParts(d, tz).d}</span>
              <span aria-hidden style={{ width: 5, height: 5, borderRadius: "50%", background: mine ? (sel ? "#fff" : "var(--color-accent)") : "transparent" }} />
              {(k === today || mine) && <span className="sr-only">{[k === today ? t("day.today") : "", mine ? t("detail.youBooked") : ""].filter(Boolean).join(" · ")}</span>}
            </button>
          );
        })}
      </div>

      <section
        aria-labelledby="day-title"
        aria-busy={p.pending}
        style={{ background: "var(--color-surface)", borderRadius: "24px 24px 0 0", margin: "0 -16px", padding: "16px 16px 120px", display: "flex", flexDirection: "column", gap: 8, flex: 1, opacity: p.pending ? 0.6 : 1 }}
      >
        <h2 id="day-title" style={{ fontSize: 15, margin: "0 0 4px" }}>
          {date === today ? `${t("day.today")} · ${formatDate(ds, locale, tz)}` : formatDate(ds, locale, tz)}
        </h2>
        {rows.length === 0 && <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{t("detail.nothingDay")}</p>}
        {rows.map((r) => {
          const at = formatTime(r.at, tz);
          if (r.gap) {
            return (
              <div key={r.key} style={{ display: "flex", gap: 12, alignItems: "stretch" }}>
                <span className="tabular" style={{ width: 44, flex: "none", fontSize: 12, color: "var(--muted)", paddingTop: 14 }}>{at}</span>
                <button
                  type="button"
                  onClick={() => p.onGap(r.gap!.start)}
                  style={{
                    flex: 1, minHeight: 48, borderRadius: 14, border: "1.5px dashed var(--color-accent-300)", background: "transparent", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "var(--color-accent)", fontWeight: 600, fontSize: 14, font: "inherit",
                  }}
                >
                  <Plus size={16} weight="bold" aria-hidden />
                  <span className="tabular" style={{ fontWeight: 600 }}>{t("detail.bookFrom", { t: at })}</span>
                </button>
              </div>
            );
          }
          const b = r.b!;
          const s = new Date(b.start);
          const e = new Date(b.end);
          const mine = b.userId === p.me.id;
          const past = e <= now;
          const editable = (mine || p.me.isAdmin) && !past;
          const mins = (Math.min(+e, +de) - Math.max(+s, +ds)) / 60_000;
          const name = mine ? t("detail.you") : bookerName(b, locale);
          const range = formatRange(s, e, tz);
          const style: React.CSSProperties = {
            flex: 1, minHeight: Math.round(Math.min(120, Math.max(56, mins * 0.4))), borderRadius: 14, padding: "10px 14px",
            display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "left", border: 0, font: "inherit",
            background: mine ? (past ? "var(--color-accent-700)" : "var(--color-accent)") : "var(--color-neutral-100)",
            color: mine ? "#fff" : past ? "var(--muted)" : "var(--color-neutral-800)",
          };
          const content = (
            <>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{name}</span>
              <span className="tabular" style={{ fontSize: 12.5 }}>
                {range}
                {b.purpose ? ` · ${b.purpose}` : ""}
              </span>
            </>
          );
          return (
            <div key={r.key} style={{ display: "flex", gap: 12, alignItems: "stretch" }}>
              <span className="tabular" style={{ width: 44, flex: "none", fontSize: 12, color: "var(--muted)", paddingTop: 12 }}>{at}</span>
              {editable ? (
                <button type="button" onClick={() => p.onEdit(b)} aria-label={mine ? t("detail.editAria", { r: range }) : undefined} style={{ ...style, cursor: "pointer" }}>
                  {content}
                </button>
              ) : (
                <div style={style}>{content}</div>
              )}
            </div>
          );
        })}
        {p.notes.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--color-neutral-200)", display: "flex", flexDirection: "column", gap: 6 }}>
            <h3 style={{ fontSize: 14, margin: 0, color: "var(--muted)" }}>{t("detail.notes")}</h3>
            {p.notes.map((n, i) => (
              <p key={i} style={{ fontSize: 13.5, margin: 0, color: "var(--color-neutral-800)", lineHeight: 1.55 }}>{n}</p>
            ))}
          </div>
        )}
      </section>

      {quick && !p.hideQuick && (
        <div style={{ position: "fixed", left: 16, right: 16, bottom: "calc(88px + env(safe-area-inset-bottom))", zIndex: 20 }}>
          {"disabled" in quick ? (
            <button type="button" className="btn btn-primary btn-block" disabled style={{ minHeight: 58, borderRadius: 18, fontSize: 16 }}>
              {quick.disabled}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block tabular"
              onClick={() => p.onQuick(quick.start, quick.end)}
              style={{ minHeight: 58, borderRadius: 18, fontSize: 16, fontWeight: 700, boxShadow: "var(--shadow-accent)" }}
            >
              {dayKey(quick.start, tz) === date
                ? t("detail.bookAt", { r: formatRange(quick.start, quick.end, tz) })
                : t("detail.bookAtDay", { day: formatDate(quick.start, locale, tz), r: formatRange(quick.start, quick.end, tz) })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
