"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CaretLeft, CaretRight, PlusCircle, Warning } from "@phosphor-icons/react";
import type { ScheduleBooking } from "@/lib/data";
import { validateBooking } from "@/lib/availability";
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
import { BookingSheet, type SheetPhase } from "./BookingSheet";
import { useNow } from "./hooks";
import { bookerName, dayBounds, freeGaps, toInterval, type Me, type SheetEquipment, type SheetInit } from "./util";

type View = "day" | "week";
type SheetState = { key: number; init: SheetInit; start: string; end: string; phase: SheetPhase };

type Props = {
  eq: SheetEquipment;
  tz: string;
  me: Me;
  weekStart: "mon" | "sun";
  nowIso: string;
  date: string;
  view: View | null;
  bookings: ScheduleBooking[];
  nextFree: { start: string; end: string } | null;
  /** Maintenance in effect now (booking disabled until `until`). */
  maintenance: { until: string | null } | null;
  initialSheet: SheetInit | null;
  info: React.ReactNode;
  details: React.ReactNode;
};

const H0 = 8;

const SLOT: React.CSSProperties = {
  position: "absolute", border: 0, font: "inherit", textAlign: "left", cursor: "pointer",
  borderRadius: "var(--radius-md)", display: "flex", alignItems: "flex-start",
};
const BLOCK: React.CSSProperties = {
  position: "absolute", overflow: "hidden", display: "flex", flexDirection: "column", gap: 1,
  borderRadius: "var(--radius-md)", textAlign: "left", font: "inherit", border: 0,
};
const HATCH: React.CSSProperties = {
  position: "absolute", pointerEvents: "none",
  backgroundImage: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-text) 9%, transparent) 0 1.5px, transparent 1.5px 7px)",
};
const H1 = 20;

/** Equipment detail: quick book, details, and the day/week calendar with the booking sheet. */
export function EquipmentDetailClient(props: Props) {
  const { eq, tz, me, weekStart, date, bookings, nextFree, maintenance, initialSheet } = props;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const now = useNow(props.nowIso);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [allHours, setAllHours] = useState(false);
  const keyRef = useRef(0);

  const go = useCallback(
    (next: { date?: string; view?: View | null }) => {
      const p = new URLSearchParams(search.toString());
      p.delete("book");
      p.delete("start");
      p.delete("edit");
      if (next.date !== undefined) p.set("date", next.date);
      if (next.view) p.set("view", next.view);
      const qs = p.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    },
    [router, pathname, search],
  );

  const openNew = useCallback((start: Date, end: Date) => {
    setSheet((cur) => {
      if (cur && cur.init.mode === "new" && cur.phase === "form") {
        return { ...cur, start: start.toISOString(), end: end.toISOString() };
      }
      keyRef.current += 1;
      const init: SheetInit = { mode: "new", start: start.toISOString(), end: end.toISOString() };
      return { key: keyRef.current, init, start: init.start, end: init.end, phase: "form" };
    });
  }, []);
  const openEdit = useCallback((b: ScheduleBooking) => {
    keyRef.current += 1;
    setSheet({ key: keyRef.current, init: { mode: "edit", booking: b }, start: b.start, end: b.end, phase: "form" });
  }, []);

  // book=next / start= / edit= from the URL: open once after mount, then drop
  // the params so a refresh after booking doesn’t reopen the sheet.
  const initialDone = useRef(false);
  useEffect(() => {
    if (initialDone.current || !initialSheet) return;
    initialDone.current = true;
    if (initialSheet.mode === "edit") openEdit(initialSheet.booking);
    else openNew(new Date(initialSheet.start), new Date(initialSheet.end));
    go({});
  }, [initialSheet, openEdit, openNew, go]);

  const onChanged = useCallback(() => router.refresh(), [router]);
  const closeSheet = useCallback(() => setSheet(null), []);
  const onRangeChange = useCallback((s: string, e: string) => {
    setSheet((cur) => (cur ? { ...cur, start: s, end: e } : cur));
    const d = dayKey(new Date(s), tz);
    if (d !== date) go({ date: d });
  }, [tz, date, go]);
  const onPhase = useCallback((p: SheetPhase) => setSheet((cur) => (cur ? { ...cur, phase: p } : cur)), []);

  // Draft block for a new booking on the phone day view.
  const draft = useMemo(() => {
    if (!sheet || sheet.init.mode !== "new" || sheet.phase !== "form") return null;
    const s = new Date(sheet.start);
    const e = new Date(sheet.end);
    const problem = validateBooking(eq, s, e, now, tz, bookings.map(toInterval));
    let label = t("book.newB");
    if (problem?.code === "BOOKING_CONFLICT" && problem.conflict) {
      const c = problem.conflict;
      const b = bookings.find((x) => x.id === c.id);
      const r = formatRange(c.start, c.end, tz);
      label = !b || b.userId === me.id ? t("book.conflictMine", { r }) : t("book.conflict", { n: bookerName(b, locale), r });
    }
    return { start: s, end: e, bad: !!problem, label };
  }, [sheet, eq, now, tz, bookings, t, me.id, locale]);

  const draftRef = useRef<HTMLDivElement | null>(null);
  const sheetKey = sheet?.key;
  useEffect(() => {
    if (sheetKey == null) return;
    const id = requestAnimationFrame(() => draftRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
    return () => cancelAnimationFrame(id);
  }, [sheetKey]);

  // ── quick book ──────────────────────────────────────────────────────────
  const today = dayKey(now, tz);
  let quick: React.ReactNode;
  if (maintenance) {
    quick = (
      <button type="button" className="btn btn-primary btn-block" disabled style={{ minHeight: 56, fontSize: 17 }}>
        {maintenance.until ? t("detail.unavailable", { d: formatDate(new Date(maintenance.until), locale, tz) }) : t("detail.unavailableNoDate")}
      </button>
    );
  } else if (nextFree) {
    const s = new Date(nextFree.start);
    const e = new Date(nextFree.end);
    const r = formatRange(s, e, tz);
    const d = dayKey(s, tz);
    quick = (
      <button
        type="button"
        className="btn btn-primary btn-block"
        style={{ minHeight: 56, fontSize: 17 }}
        onClick={() => {
          openNew(s, e);
          if (d !== date) go({ date: d });
        }}
      >
        {d === today ? t("detail.bookAt", { r }) : t("detail.bookAtDay", { day: formatDate(s, locale, tz), r })}
      </button>
    );
  } else {
    quick = (
      <button type="button" className="btn btn-primary btn-block" disabled style={{ minHeight: 56, fontSize: 17 }}>
        {t("detail.noFree")}
      </button>
    );
  }

  const cal = (mode: View) => (
    <Schedule
      mode={mode}
      eq={eq}
      tz={tz}
      me={me}
      weekStart={weekStart}
      date={date}
      now={now}
      bookings={bookings}
      allHours={allHours}
      setAllHours={setAllHours}
      draft={mode === "day" ? draft : null}
      draftRef={draftRef}
      pending={pending}
      onNav={go}
      onSlot={(s) => openNew(s, addMinutes(s, eq.min_slot_minutes))}
      onEdit={openEdit}
    />
  );

  const docked = sheet?.init.mode === "new";

  return (
    <>
      <div className="flex flex-col gap-8 px-4 pt-2 pb-10 md:grid md:grid-cols-[340px_minmax(0,1fr)] md:items-start md:px-8 md:pt-4">
        <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", minWidth: 0 }}>
          {props.info}
          {quick}
          {props.details}
        </section>
        <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", minWidth: 0 }} aria-busy={pending}>
          {props.view ? (
            cal(props.view)
          ) : (
            <>
              <div className="contents md:hidden">{cal("day")}</div>
              <div className="hidden md:contents">{cal("week")}</div>
            </>
          )}
        </section>
      </div>
      {docked && <div aria-hidden className="md:hidden" style={{ height: 380 }} />}
      {sheet && (
        <BookingSheet
          key={sheet.key}
          eq={eq}
          tz={tz}
          me={me}
          bookings={bookings}
          init={sheet.init}
          start={sheet.start}
          end={sheet.end}
          onRangeChange={onRangeChange}
          docked={docked}
          onPhase={onPhase}
          onChanged={onChanged}
          onClose={closeSheet}
        />
      )}
    </>
  );
}

// ─── calendar ────────────────────────────────────────────────────────────────

type ScheduleProps = {
  mode: View;
  eq: SheetEquipment;
  tz: string;
  me: Me;
  weekStart: "mon" | "sun";
  date: string;
  now: Date;
  bookings: ScheduleBooking[];
  allHours: boolean;
  setAllHours: (v: boolean) => void;
  draft: { start: Date; end: Date; bad: boolean; label: string } | null;
  draftRef: React.RefObject<HTMLDivElement | null>;
  pending: boolean;
  onNav: (p: { date?: string; view?: View | null }) => void;
  onSlot: (start: Date) => void;
  onEdit: (b: ScheduleBooking) => void;
};

/** Minutes from the day’s lab-local midnight (can be <0 or >1440 for other days). */
function minsFrom(dayStart: Date, d: Date): number {
  return (+d - +dayStart) / 60_000;
}

function Schedule(p: ScheduleProps) {
  const { mode, tz, date, now, bookings, weekStart } = p;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const today = dayKey(now, tz);
  const weekFirst = startOfWeek(date, weekStart);
  const days = mode === "day" ? [date] : Array.from({ length: 7 }, (_, i) => addDays(weekFirst, i));
  const HH = mode === "day" ? 56 : 46;

  // Visible hours: daytime by default, grown to cover bookings, now and the draft.
  let h0 = H0;
  let h1 = H1;
  if (p.allHours) {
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
      if (p.draft) cover(p.draft.start, p.draft.end);
    }
  }
  const gridH = (h1 - h0) * HH;
  const yOf = (ds: Date, d: Date) => ((Math.min(Math.max(minsFrom(ds, d), h0 * 60), h1 * 60) - h0 * 60) / 60) * HH;

  // ── header ──
  const dayStart = startOfDay(date, tz);
  const title =
    mode === "day"
      ? formatRelativeDate(dayStart, now, locale, tz, { today: t("day.today"), tomorrow: t("day.tomorrow") })
      : formatDayRange(startOfDay(weekFirst, tz), startOfDay(addDays(weekFirst, 6), tz), locale, tz);
  const shift = mode === "day" ? 1 : 7;

  const myDays = new Set(
    bookings.filter((b) => b.userId === p.me.id && new Date(b.end) > now).map((b) => dayKey(new Date(b.start), tz)),
  );

  const renderColumn = (k: string, compact: boolean) => {
    const { start: ds, end: de } = dayBounds(k, tz);
    const winStart = addMinutes(ds, h0 * 60);
    const winEnd = addMinutes(ds, h1 * 60);
    const dayBookings = bookings.filter((b) => new Date(b.start) < de && new Date(b.end) > ds);
    const gaps = freeGaps(p.eq, dayBookings.map(toInterval), winStart, winEnd, now, tz);
    const left = 0;
    const pastEnd = k < today ? winEnd : k === today ? now : null;
    const step = p.eq.slot_step_minutes;
    const min = p.eq.min_slot_minutes;
    const showNow = k === today && now > winStart && now < winEnd;

    return (
      <div
        key={k}
        style={{
          position: "relative",
          height: gridH,
          background: compact && k === today ? "color-mix(in srgb, var(--color-accent) 5%, transparent)" : undefined,
          backgroundImage: `repeating-linear-gradient(to bottom, var(--color-divider) 0 1px, transparent 1px ${HH}px)`,
          borderBottom: "1px solid var(--color-divider)",
        }}
      >
        {pastEnd && pastEnd > winStart && (
          <div aria-hidden style={{ ...HATCH, left, right: 0, top: 0, height: yOf(ds, pastEnd) }} />
        )}
        {gaps.map((g) => {
          const top = yOf(ds, g.start);
          const h = yOf(ds, g.end) - top;
          const label = formatMinutes(Math.round(minsFrom(ds, g.start)));
          return (
            <button
              key={+g.start}
              type="button"
              className={`bg-transparent hover:bg-accent-100 focus-visible:bg-accent-100 active:bg-accent-200 ${compact ? "text-transparent hover:text-accent-700 focus-visible:text-accent-700" : "text-accent-700"}`}
              aria-label={t("detail.bookFrom", { t: label })}
              onClick={(ev) => {
                let s = g.start;
                if (ev.detail !== 0) {
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const scale = rect.height / (ev.currentTarget.offsetHeight || rect.height) || 1;
                  const dm = ((ev.clientY - rect.top) / scale / HH) * 60;
                  const off = Math.floor(dm / step) * step;
                  const maxOff = Math.max(0, Math.floor((minsFrom(g.start, g.end) - min) / step) * step);
                  s = addMinutes(g.start, Math.min(Math.max(0, off), maxOff));
                }
                p.onSlot(s);
              }}
              style={{
                ...SLOT,
                left, right: 0, top, height: h,
                fontSize: compact ? 11 : 13,
                padding: compact ? "2px 4px" : "4px 10px",
                minHeight: 0,
              }}
            >
              <span className="tabular" style={{ lineHeight: 1.2 }}>+ {label}</span>
            </button>
          );
        })}
        {dayBookings.map((b) => {
          const s = new Date(b.start);
          const e = new Date(b.end);
          const top = yOf(ds, s) + 1;
          const h = Math.max(yOf(ds, e) - yOf(ds, s) - 2, 14);
          const mine = b.userId === p.me.id;
          const editable = (mine || p.me.isAdmin) && e > now;
          const name = mine ? t("detail.you") : bookerName(b, locale);
          const range = formatRange(s, e, tz);
          const style: React.CSSProperties = {
            left, right: 0, top, height: h, zIndex: 1,
            padding: compact ? "3px 5px" : "6px 10px",
            background: mine ? "var(--color-accent-200)" : "var(--color-neutral-200)",
            color: mine ? "var(--color-accent-900)" : "var(--color-text)",
            boxShadow: mine ? "inset 0 0 0 1.5px var(--color-accent)" : "none",
          };
          const content = (
            <>
              <span style={{ fontWeight: 600, fontSize: compact ? 12 : 14, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
              <span className="tabular" style={{ fontSize: compact ? 11 : 12 }}>{range}</span>
              {b.purpose && h >= (compact ? 52 : 64) && (
                <span style={{ fontSize: compact ? 11 : 13, color: mine ? "var(--color-accent-800)" : "var(--color-neutral-800)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: compact ? "nowrap" : "normal" }}>{b.purpose}</span>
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
        {p.draft && dayKey(p.draft.start, tz) === k && (() => {
          const d = p.draft;
          const top = yOf(ds, d.start) + 1;
          const h = Math.max(yOf(ds, d.end) - yOf(ds, d.start) - 2, 20);
          return (
            <div
              ref={p.draftRef}
              aria-hidden
              style={{
                ...BLOCK,
                left, right: 0, top, height: h, zIndex: 3, padding: "6px 10px", pointerEvents: "none",
                background: d.bad ? "color-mix(in srgb, var(--color-accent-2-100) 88%, transparent)" : "var(--color-accent)",
                color: d.bad ? "var(--color-accent-2-800)" : "var(--color-bg)",
                boxShadow: d.bad ? "inset 0 0 0 2px var(--color-accent-2)" : "var(--shadow-md)",
              }}
            >
              <span className="tabular" style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.25, display: "flex", alignItems: "center", gap: 5 }}>
                {d.bad ? <Warning size={15} weight="duotone" /> : <PlusCircle size={15} weight="duotone" />}
                {formatRange(d.start, d.end, tz)}
              </span>
              {h >= 50 && <span style={{ fontSize: 13 }}>{d.label}</span>}
            </div>
          );
        })()}
        {showNow && (
          <div role="presentation" title={t("detail.now")} style={{ position: "absolute", left, right: 0, top: yOf(ds, now), height: 2, background: "var(--color-accent-2)", zIndex: 2, pointerEvents: "none" }}>
            <span style={{ position: "absolute", left: -4, top: -4, width: 9, height: 9, borderRadius: "50%", background: "var(--color-accent-2)" }} />
          </div>
        )}
      </div>
    );
  };

  const hourLabels = (
    <div style={{ position: "relative", height: gridH }} aria-hidden>
      {Array.from({ length: h1 - h0 }, (_, i) => (
        <span
          key={i}
          className="tabular"
          style={{ position: "absolute", right: 6, top: i * HH - 8, fontSize: mode === "day" ? 12 : 11, color: "var(--muted)", lineHeight: 1.3 }}
        >
          {formatMinutes((h0 + i) * 60)}
        </span>
      ))}
    </div>
  );

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 22, margin: 0 }}>{t("detail.schedule")}</h2>
        <div className="seg" role="radiogroup" aria-label={t("detail.view")} style={{ marginLeft: "auto" }}>
          {(["day", "week"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={mode === v}
              className="seg-opt"
              style={{ padding: "8px 16px" }}
              onClick={() => mode !== v && p.onNav({ view: v })}
            >
              {t(`detail.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
        <button type="button" className="btn btn-secondary btn-icon" aria-label={mode === "day" ? t("detail.prevDay") : t("detail.prevWeek")} onClick={() => p.onNav({ date: addDays(date, -shift), view: mode })}>
          <CaretLeft size={18} weight="duotone" />
        </button>
        <span className="tabular" aria-live="polite" style={{ fontSize: 17, fontWeight: 600, flex: 1, textAlign: "center", opacity: p.pending ? 0.6 : 1 }}>
          {title}
        </span>
        <button type="button" className="btn btn-secondary btn-icon" aria-label={mode === "day" ? t("detail.nextDay") : t("detail.nextWeek")} onClick={() => p.onNav({ date: addDays(date, shift), view: mode })}>
          <CaretRight size={18} weight="duotone" />
        </button>
      </div>
      {mode === "day" && (
        <div className="grid md:hidden" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
          {Array.from({ length: 7 }, (_, i) => {
            const k = addDays(weekFirst, i);
            const ds = startOfDay(k, tz);
            const sel = k === date;
            const isToday = k === today;
            const past = k < today;
            const mine = myDays.has(k);
            return (
              <button
                key={k}
                type="button"
                title={formatDate(ds, locale, tz)}
                aria-current={sel ? "date" : undefined}
                onClick={() => p.onNav({ date: k, view: "day" })}
                style={{
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minHeight: 64, padding: "6px 0",
                  border: 0, font: "inherit", cursor: "pointer", borderRadius: "var(--radius-md)",
                  background: sel ? "var(--color-accent)" : "transparent",
                  color: sel ? "var(--color-bg)" : isToday ? "var(--color-accent-700)" : past ? "var(--color-neutral-700)" : "var(--color-text)",
                }}
              >
                <span style={{ fontSize: 12 }}>{formatWeekdayShort(ds, locale, tz)}</span>
                <span className="tabular" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.1 }}>{zonedParts(ds, tz).d}</span>
                <span aria-hidden style={{ width: 5, height: 5, borderRadius: "50%", background: mine ? (sel ? "var(--color-bg)" : "var(--color-accent-2)") : "transparent" }} />
              </button>
            );
          })}
        </div>
      )}
      <span style={{ fontSize: 13, color: "var(--muted)" }}>
        <span className="md:hidden">{t("detail.tapM")}</span>
        <span className="hidden md:inline">{t("detail.tap")}</span>
      </span>

      {mode === "day" ? (
        <div style={{ display: "grid", gridTemplateColumns: "48px minmax(0, 1fr)", marginTop: 10, opacity: p.pending ? 0.6 : 1, transition: "opacity .15s" }}>
          {hourLabels}
          {renderColumn(date, false)}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "40px repeat(7, minmax(0, 1fr))", gap: "0 4px", opacity: p.pending ? 0.6 : 1, transition: "opacity .15s" }}>
          <span />
          {days.map((k) => {
            const ds = startOfDay(k, tz);
            const isToday = k === today;
            return (
              <button
                key={k}
                type="button"
                onClick={() => p.onNav({ date: k, view: "day" })}
                title={formatDate(ds, locale, tz)}
                aria-current={isToday ? "date" : undefined}
                style={{
                  display: "flex", flexDirection: "column", alignItems: "flex-start", padding: "6px 6px", marginBottom: 8, minHeight: 44,
                  border: 0, font: "inherit", cursor: "pointer", borderRadius: "var(--radius-md)",
                  background: isToday ? "var(--color-accent-100)" : "transparent",
                  color: isToday ? "var(--color-accent-800)" : k < today ? "var(--color-neutral-700)" : "var(--color-text)",
                }}
              >
                <span style={{ fontSize: 12 }}>{formatWeekdayShort(ds, locale, tz)}</span>
                <span className="tabular" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.1 }}>{zonedParts(ds, tz).d}</span>
              </button>
            );
          })}
          {hourLabels}
          {days.map((k) => renderColumn(k, true))}
        </div>
      )}
      <button type="button" className="btn btn-ghost" onClick={() => p.setAllHours(!p.allHours)} style={{ alignSelf: "flex-start" }}>
        {p.allHours ? t("detail.dayHours") : t("detail.allHours")}
      </button>
    </>
  );
}
