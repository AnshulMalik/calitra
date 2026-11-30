"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { ScheduleBooking } from "@/lib/data";
import { validateBooking } from "@/lib/availability";
import { addDays, addMinutes, dayKey, formatDate, startOfWeek, type Locale } from "@/lib/time";
import { BookingForm, BookingSheet, type SheetPhase } from "./BookingSheet";
import { PhoneDay } from "./PhoneDay";
import { Schedule, type Draft, type View } from "./Schedule";
import { useIsPhone, useNow } from "./hooks";
import { dayBounds, freeGaps, toInterval, type Me, type SheetEquipment, type SheetInit } from "./util";

type Sel = { key: number; init: SheetInit; start: string; end: string };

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
  /** Maintenance in effect now. */
  maintenance: { until: string | null } | null;
  initialSheet: SheetInit | null;
  notes: string[];
  horizon: number;
  /** /equipment without an id: phones show the list only. */
  listOnPhone: boolean;
  list: React.ReactNode;
  header: React.ReactNode;
  phoneTop: React.ReactNode;
};

const newSel = (key: number, start: string, end: string): Sel => ({ key, init: { mode: "new", start, end }, start, end });

/**
 * The equipment workspace: instrument list | instrument + schedule | booking
 * panel on the web; the instrument day with a bottom booking sheet on phones.
 * The panel's chosen window is drawn live on the schedule.
 */
export function WorkspaceClient(props: Props) {
  const { eq, tz, me, date, bookings, nextFree, maintenance, initialSheet } = props;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const now = useNow(props.nowIso);
  const phone = useIsPhone();
  const panelTitle = useId();
  const keyRef = useRef(1);
  const nextKey = () => ++keyRef.current;

  const [sel, setSel] = useState<Sel | null>(() => {
    if (initialSheet?.mode === "edit") {
      const b = initialSheet.booking;
      return { key: 0, init: initialSheet, start: b.start, end: b.end };
    }
    if (initialSheet) return newSel(0, initialSheet.start, initialSheet.end);
    return nextFree ? newSel(0, nextFree.start, nextFree.end) : null;
  });
  const [phase, setPhase] = useState<SheetPhase>("form");
  const [sheetOpenState, setSheetOpen] = useState(false);
  // A sheet requested by the URL opens on phones (the web shows it in the panel).
  const [urlSheet, setUrlSheet] = useState(!!initialSheet);
  const sheetOpen = sheetOpenState || urlSheet;

  const view: View = props.view ?? "week";
  const weekFirst = startOfWeek(date, props.weekStart);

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

  // book=next / start= / edit= are read once (initial state above); drop them
  // so a refresh after booking doesn’t reopen the sheet.
  const initialDone = useRef(false);
  useEffect(() => {
    if (initialDone.current || !initialSheet) return;
    initialDone.current = true;
    go({});
  }, [initialSheet, go]);

  const onChanged = useCallback(() => router.refresh(), [router]);

  /** Keep the schedule showing the chosen day. */
  const follow = useCallback(
    (startIso: string) => {
      const d = dayKey(new Date(startIso), tz);
      const shown = phone || view === "day" ? d === date : d >= weekFirst && d <= addDays(weekFirst, 6);
      if (!shown) go({ date: d });
    },
    [tz, phone, view, date, weekFirst, go],
  );

  const onRangeChange = useCallback(
    (s: string, e: string) => {
      setSel((cur) => (cur ? { ...cur, start: s, end: e } : cur));
      follow(s);
    },
    [follow],
  );

  const resetPanel = useCallback(() => {
    setPhase("form");
    setSel(nextFree ? newSel(nextKey(), nextFree.start, nextFree.end) : null);
  }, [nextFree]);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    setUrlSheet(false);
    setPhase("form");
  }, []);

  // Web: clicking an empty slot moves the panel's start there (keeping the length).
  const onSlot = (s: Date) => {
    const keep = sel && sel.init.mode === "new" && phase === "form";
    const len = keep ? (+new Date(sel.end) - +new Date(sel.start)) / 60_000 : eq.min_slot_minutes;
    const e = addMinutes(s, len);
    if (keep) setSel({ ...sel, start: s.toISOString(), end: e.toISOString() });
    else {
      setPhase("form");
      setSel(newSel(nextKey(), s.toISOString(), e.toISOString()));
    }
  };
  const openNew = (s: Date, e: Date) => {
    setPhase("form");
    setSel(newSel(nextKey(), s.toISOString(), e.toISOString()));
    setSheetOpen(true);
  };
  const onEdit = (b: ScheduleBooking) => {
    setPhase("form");
    setSel({ key: nextKey(), init: { mode: "edit", booking: b }, start: b.start, end: b.end });
    if (phone) setSheetOpen(true);
  };

  // The panel's window, drawn on the schedule.
  const draft: Draft | null = useMemo(() => {
    if (!sel || phase !== "form") return null;
    const s = new Date(sel.start);
    const e = new Date(sel.end);
    const editing = sel.init.mode === "edit" ? sel.init.booking : null;
    if (editing && new Date(editing.start) <= now) return null; // running: nothing to move
    const others = bookings.filter((b) => b.id !== editing?.id).map(toInterval);
    const bad = !!validateBooking(eq, s, e, now, tz, others);
    return { start: s, end: e, bad, label: editing ? t("book.editTitle") : t("book.newB") };
  }, [sel, phase, bookings, eq, now, tz, t]);

  // Phone floating button: the first bookable slot of the shown day, else the next one.
  const quick = useMemo(() => {
    const { start: ds, end: de } = dayBounds(date, tz);
    const g = freeGaps(eq, bookings.map(toInterval), ds, de, now, tz)[0];
    if (g) return { start: g.start, end: addMinutes(g.start, eq.min_slot_minutes) };
    if (nextFree) return { start: new Date(nextFree.start), end: new Date(nextFree.end) };
    if (maintenance) {
      return { disabled: maintenance.until ? t("detail.unavailable", { d: formatDate(new Date(maintenance.until), locale, tz) }) : t("detail.unavailableNoDate") };
    }
    return { disabled: t("detail.noSlot") };
  }, [date, tz, eq, bookings, now, nextFree, maintenance, t, locale]);

  const unavailable = maintenance
    ? maintenance.until
      ? t("detail.unavailable", { d: formatDate(new Date(maintenance.until), locale, tz) })
      : t("detail.unavailableNoDate")
    : t("detail.noSlot");

  const formProps = sel && {
    eq, tz, me, bookings,
    init: sel.init,
    start: sel.start,
    end: sel.end,
    onRangeChange,
    onPhase: setPhase,
    onChanged,
  };

  const notes = props.notes.length > 0 && (
    <div style={{ borderTop: "1px solid var(--color-neutral-200)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
      <h3 style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", margin: 0, letterSpacing: 0, fontFamily: "var(--font-body)" }}>{t("detail.notes")}</h3>
      {props.notes.map((n, i) => (
        <p key={i} style={{ fontSize: 13, color: "var(--color-neutral-800)", lineHeight: 1.5, margin: 0 }}>{n}</p>
      ))}
    </div>
  );

  return (
    <div className="grid gap-[18px] px-4 pb-8 md:grid-cols-[minmax(240px,280px)_minmax(0,1fr)] md:items-start md:px-7 md:pt-1 xl:grid-cols-[280px_minmax(0,1fr)_330px]">
      <div className={`${props.listOnPhone ? "flex" : "hidden md:flex"} min-w-0 flex-col md:row-span-2 xl:row-span-1`}>{props.list}</div>

      <div className={`${props.listOnPhone ? "hidden md:flex" : "flex"} min-w-0 flex-col gap-4`}>
        <div className="hidden md:block">{props.header}</div>
        <div className="flex flex-col gap-3 md:hidden">
          {props.phoneTop}
          <PhoneDay
            eq={eq}
            tz={tz}
            me={me}
            date={date}
            now={now}
            bookings={bookings}
            pending={pending}
            horizon={props.horizon}
            onDay={(k) => go({ date: k })}
            onGap={(s) => openNew(s, addMinutes(s, eq.min_slot_minutes))}
            onEdit={onEdit}
            quick={quick}
            onQuick={openNew}
            hideQuick={sheetOpen}
            notes={props.notes}
          />
        </div>
        <div className="hidden md:block">
          <Schedule
            mode={view}
            eq={eq}
            tz={tz}
            me={me}
            weekStart={props.weekStart}
            date={date}
            now={now}
            bookings={bookings}
            draft={draft}
            editingId={sel?.init.mode === "edit" ? sel.init.booking.id : null}
            pending={pending}
            onNav={go}
            onSlot={onSlot}
            onEdit={onEdit}
          />
        </div>
      </div>

      <div className="hidden md:block md:col-start-2 xl:sticky xl:top-4 xl:col-start-3 xl:row-start-1">
      <aside
        aria-labelledby={sel && !phone ? panelTitle : undefined}
        aria-label={sel && !phone ? undefined : t("book.title")}
        className="card"
        style={{ padding: 20, gap: 16, boxShadow: "0 8px 28px rgb(60 45 30 / .10)" }}
      >
        {!phone && sel && formProps ? (
          <BookingForm key={sel.key} {...formProps} variant="panel" titleId={panelTitle} onClose={resetPanel} />
        ) : (
          !phone && (
            <>
              <h2 style={{ fontSize: 12, fontWeight: 600, color: "var(--color-accent)", margin: 0, fontFamily: "var(--font-body)", letterSpacing: 0 }}>{t("book.title")}</h2>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{unavailable}</p>
            </>
          )
        )}
        {notes}
      </aside>
      </div>

      {phone && sheetOpen && sel && formProps && <BookingSheet key={sel.key} {...formProps} notes={props.notes} onClose={closeSheet} />}
    </div>
  );
}
