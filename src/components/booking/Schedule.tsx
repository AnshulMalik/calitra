"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CaretLeft, CaretRight, PlusCircle, Warning } from "@phosphor-icons/react";
import type { ScheduleBooking } from "@/lib/data";
import {
  addDays,
  addMinutes,
  dayKey,
  formatDate,
  formatDayRange,
  formatMinutes,
  formatRange,
  formatRelativeDate,
  formatWeekdayShort,
  startOfDay,
  startOfWeek,
  zonedParts,
  type Locale,
} from "@/lib/time";
import { bookerName, dayBounds, freeGaps, toInterval, type Me, type SheetEquipment } from "./util";

export type View = "day" | "week";
export type Draft = { start: Date; end: Date; bad: boolean; label: string };

type Props = {
  mode: View;
  eq: SheetEquipment;
  tz: string;
  me: Me;
  weekStart: "mon" | "sun";
  date: string;
  now: Date;
  bookings: ScheduleBooking[];
  /** The chosen window of the booking panel, drawn as an outlined block. */
  draft: Draft | null;
  /** Booking being edited in the panel (drawn faded under the draft). */
  editingId: string | null;
  pending: boolean;
  onNav: (p: { date?: string; view?: View | null }) => void;
  onSlot: (start: Date) => void;
  onEdit: (b: ScheduleBooking) => void;
};

const H0 = 8;
const H1 = 18;

const BLOCK: React.CSSProperties = {
  position: "absolute", overflow: "hidden", display: "flex", flexDirection: "column", gap: 1,
  borderRadius: 10, textAlign: "left", font: "inherit", border: 0, boxSizing: "border-box",
};
const HATCH: React.CSSProperties = {
  position: "absolute", pointerEvents: "none", borderRadius: 12,
  backgroundImage: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-text) 7%, transparent) 0 1.5px, transparent 1.5px 7px)",
};

/** Minutes from a day's lab-local midnight (can be <0 or >1440 for other days). */
function minsFrom(dayStart: Date, d: Date): number {
  return (+d - +dayStart) / 60_000;
}

/** Web schedule card: week (default) or day grid with bookings, empty slots to click, and the draft. */
export function Schedule(p: Props) {
  const { mode, tz, date, now, bookings, weekStart } = p;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [allHours, setAllHours] = useState(false);
  const today = dayKey(now, tz);
  const weekFirst = startOfWeek(date, weekStart);
  const days = mode === "day" ? [date] : Array.from({ length: 7 }, (_, i) => addDays(weekFirst, i));
  const HH = mode === "day" ? 52 : 46;

  // Visible hours: daytime by default, grown to cover bookings, now and the draft.
  let h0 = H0;
  let h1 = H1;
  if (allHours) {
    h0 = 0;
    h1 = 24;
  } else {
    for (const k of days) {
      const ds = startOfDay(k, tz);
      const cover = (s: Date, e: Date) => {
        const a = Math.max(0, minsFrom(ds, s));
        const b = Math.min(1440, minsFrom(ds, e));
        if (b <= a) return;
        h0 = Math.min(h0, Math.floor(a / 60));
        h1 = Math.max(h1, Math.ceil(b / 60));
      };
      for (const b of bookings) cover(new Date(b.start), new Date(b.end));
      if (k === today) cover(now, addMinutes(now, 60));
      if (p.draft) cover(p.draft.start, addMinutes(p.draft.end, 30));
    }
  }
  const gridH = (h1 - h0) * HH;
  const yOf = (ds: Date, d: Date) => ((Math.min(Math.max(minsFrom(ds, d), h0 * 60), h1 * 60) - h0 * 60) / 60) * HH;

  const title =
    mode === "day"
      ? formatRelativeDate(startOfDay(date, tz), now, locale, tz, { today: t("day.today"), tomorrow: t("day.tomorrow") })
      : formatDayRange(startOfDay(weekFirst, tz), startOfDay(addDays(weekFirst, 6), tz), locale, tz);
  const shift = mode === "day" ? 1 : 7;
  const compact = mode === "week";

  const renderColumn = (k: string) => {
    const { start: ds, end: de } = dayBounds(k, tz);
    const winStart = addMinutes(ds, h0 * 60);
    const winEnd = addMinutes(ds, h1 * 60);
    const dayBookings = bookings.filter((b) => new Date(b.start) < de && new Date(b.end) > ds);
    const gaps = freeGaps(p.eq, dayBookings.map(toInterval), winStart, winEnd, now, tz);
    const pastEnd = k < today ? winEnd : k === today ? now : null;
    const step = p.eq.slot_step_minutes;
    const min = p.eq.min_slot_minutes;
    const showNow = k === today && now > winStart && now < winEnd;
    const inset = compact ? 3 : 6;

    return (
      <div
        key={k}
        style={{
          position: "relative",
          height: gridH,
          borderRadius: 12,
          backgroundColor: k === today ? "var(--color-neutral-100)" : "var(--color-surface)",
          backgroundImage: `linear-gradient(var(--color-neutral-200) 1px, transparent 1px)`,
          backgroundSize: `100% ${HH}px`,
        }}
      >
        {pastEnd && pastEnd > winStart && <div aria-hidden style={{ ...HATCH, left: 0, right: 0, top: 0, height: yOf(ds, pastEnd) }} />}
        {gaps.map((g) => {
          const top = yOf(ds, g.start);
          const h = yOf(ds, g.end) - top;
          const label = formatMinutes(Math.round(minsFrom(ds, g.start)));
          return (
            <button
              key={+g.start}
              type="button"
              className="bg-transparent text-transparent hover:bg-accent-100 hover:text-accent-700 focus-visible:bg-accent-100 focus-visible:text-accent-700"
              aria-label={t("detail.bookFrom", { t: label })}
              onClick={(ev) => {
                let s = g.start;
                if (ev.detail !== 0) {
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const dm = ((ev.clientY - rect.top) / HH) * 60;
                  const off = Math.floor(dm / step) * step;
                  const maxOff = Math.max(0, Math.floor((minsFrom(g.start, g.end) - min) / step) * step);
                  s = addMinutes(g.start, Math.min(Math.max(0, off), maxOff));
                }
                p.onSlot(s);
              }}
              style={{
                position: "absolute", left: 0, right: 0, top, height: h, border: 0, font: "inherit", textAlign: "left",
                cursor: "pointer", borderRadius: 10, display: "flex", alignItems: "flex-start",
                fontSize: compact ? 11 : 13, fontWeight: 600, padding: compact ? "3px 6px" : "5px 10px",
              }}
            >
              <span className="tabular" style={{ lineHeight: 1.2 }}>+ {label}</span>
            </button>
          );
        })}
        {dayBookings.map((b) => {
          const s = new Date(b.start);
          const e = new Date(b.end);
          const top = yOf(ds, s) + 2;
          const h = Math.max(yOf(ds, e) - yOf(ds, s) - 4, 16);
          const mine = b.userId === p.me.id;
          const editable = (mine || p.me.isAdmin) && e > now;
          const name = mine ? t("detail.you") : bookerName(b, locale);
          const range = formatRange(s, e, tz);
          const style: React.CSSProperties = {
            left: inset, right: inset, top, height: h, zIndex: 1,
            padding: compact ? "4px 7px" : "6px 10px",
            background: mine ? "var(--color-accent)" : "var(--color-neutral-200)",
            color: mine ? "#fff" : "var(--color-neutral-800)",
            opacity: p.editingId === b.id && p.draft ? 0.45 : 1,
          };
          const content = (
            <>
              <span style={{ fontWeight: 600, fontSize: compact ? 11.5 : 14, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
              <span className="tabular" style={{ fontSize: compact ? 11 : 12.5, lineHeight: 1.25 }}>{range}</span>
              {b.purpose && h >= (compact ? 54 : 64) && (
                <span style={{ fontSize: compact ? 11 : 13, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: compact ? "nowrap" : "normal" }}>{b.purpose}</span>
              )}
            </>
          );
          const tip = [name, range, b.purpose].filter(Boolean).join(" · ");
          return editable ? (
            <button key={b.id} type="button" className="hover:brightness-95" style={{ ...BLOCK, cursor: "pointer", ...style }} title={mine ? t("detail.editAria", { r: range }) : tip} onClick={() => p.onEdit(b)}>
              {content}
            </button>
          ) : (
            <div key={b.id} style={{ ...BLOCK, ...style }} title={tip}>
              {content}
            </div>
          );
        })}
        {p.draft && p.draft.start < de && p.draft.end > ds && (() => {
          const d = p.draft;
          const top = yOf(ds, d.start) + 2;
          const h = Math.max(yOf(ds, d.end) - yOf(ds, d.start) - 4, 22);
          return (
            <div
              aria-hidden
              style={{
                ...BLOCK,
                left: inset, right: inset, top, height: h, zIndex: 3, padding: compact ? "4px 7px" : "6px 10px", pointerEvents: "none",
                background: d.bad ? "var(--color-accent-2-100)" : "var(--color-accent-100)",
                color: d.bad ? "var(--color-accent-2-800)" : "var(--color-accent-800)",
                border: `2px solid ${d.bad ? "var(--color-accent-2-600)" : "var(--color-accent)"}`,
                boxShadow: "var(--shadow-md)",
              }}
            >
              <span style={{ fontWeight: 700, fontSize: compact ? 11.5 : 14, lineHeight: 1.25, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                {d.bad ? <Warning size={13} weight="bold" /> : <PlusCircle size={13} weight="bold" />}
                {d.label}
              </span>
              <span className="tabular" style={{ fontSize: compact ? 11 : 12.5 }}>{formatRange(d.start, d.end, tz)}</span>
            </div>
          );
        })()}
        {showNow && (
          <div role="presentation" title={t("detail.now")} style={{ position: "absolute", left: 0, right: 0, top: yOf(ds, now), height: 2, background: "var(--color-accent-2)", zIndex: 2, pointerEvents: "none" }}>
            <span style={{ position: "absolute", left: -4, top: -4, width: 9, height: 9, borderRadius: "50%", background: "var(--color-accent-2)" }} />
          </div>
        )}
      </div>
    );
  };

  const hourLabels = (
    <div style={{ position: "relative", height: gridH }} aria-hidden>
      {Array.from({ length: h1 - h0 }, (_, i) => (
        <span key={i} className="tabular" style={{ position: "absolute", right: 6, top: i * HH - 7, fontSize: 11, color: "var(--muted)", lineHeight: 1.3 }}>
          {formatMinutes((h0 + i) * 60)}
        </span>
      ))}
    </div>
  );

  const navBtn: React.CSSProperties = { width: 36, height: 36, minHeight: 36, borderRadius: 10 };

  return (
    <section className="card" aria-labelledby="schedule-title" aria-busy={p.pending} style={{ padding: "18px 20px", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 id="schedule-title" className="tabular" aria-live="polite" style={{ margin: 0, fontSize: 17, opacity: p.pending ? 0.6 : 1 }}>
          <span className="sr-only">{t("detail.schedule")} · </span>
          {title}
        </h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-soft btn-icon" style={navBtn} aria-label={mode === "day" ? t("detail.prevDay") : t("detail.prevWeek")} onClick={() => p.onNav({ date: addDays(date, -shift), view: mode })}>
            <CaretLeft size={16} weight="bold" />
          </button>
          <button type="button" className="btn btn-soft btn-icon" style={navBtn} aria-label={mode === "day" ? t("detail.nextDay") : t("detail.nextWeek")} onClick={() => p.onNav({ date: addDays(date, shift), view: mode })}>
            <CaretRight size={16} weight="bold" />
          </button>
        </div>
        {date !== today && (
          <button type="button" className="btn btn-ghost" style={{ minHeight: 36, fontSize: 13 }} onClick={() => p.onNav({ date: today, view: mode })}>
            {t("day.today")}
          </button>
        )}
        <div className="seg" role="radiogroup" aria-label={t("detail.view")} style={{ marginLeft: "auto", background: "var(--color-field)", boxShadow: "none" }}>
          {(["day", "week"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} className="seg-opt" style={{ minHeight: 32, padding: "5px 14px" }} onClick={() => mode !== v && p.onNav({ view: v })}>
              {t(`detail.${v}`)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))`, gap: compact ? "0 6px" : "0 8px", opacity: p.pending ? 0.6 : 1, transition: "opacity .15s" }}>
        <span />
        {days.map((k) => {
          const ds = startOfDay(k, tz);
          const isToday = k === today;
          const label = `${formatWeekdayShort(ds, locale, tz)} ${zonedParts(ds, tz).d}`;
          return (
            <button
              key={k}
              type="button"
              onClick={() => p.onNav({ date: k, view: "day" })}
              title={formatDate(ds, locale, tz)}
              aria-current={isToday ? "date" : undefined}
              className="tabular"
              style={{
                padding: "4px 2px 8px", border: 0, background: "transparent", font: "inherit", cursor: mode === "week" ? "pointer" : "default",
                textAlign: "left", fontSize: 12.5, minHeight: 32, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                color: isToday ? "var(--color-accent)" : "var(--color-neutral-700)", fontWeight: isToday ? 650 : 500,
              }}
            >
              {label}
              {isToday && (compact ? <span className="sr-only"> · {t("day.today")}</span> : ` · ${t("day.today")}`)}
            </button>
          );
        })}
        {hourLabels}
        {days.map((k) => renderColumn(k))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{t("detail.tap")}</span>
        <button type="button" className="btn btn-ghost" onClick={() => setAllHours(!allHours)} style={{ marginLeft: "auto", minHeight: 36, fontSize: 13 }}>
          {allHours ? t("detail.dayHours") : t("detail.allHours")}
        </button>
      </div>
    </section>
  );
}
