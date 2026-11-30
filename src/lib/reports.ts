/**
 * Usage reports: pure calculations over a lab's bookings, in the lab's time zone.
 * No database access here, so every number can be unit-tested.
 *
 * Definitions (shown to admins, keep in sync with the "rep" messages):
 * - Hours booked: confirmed booking time inside the period (a booking that
 *   crosses the period's edge counts only its part inside).
 * - Bookings / cancelled: bookings that START in the period.
 * - Share of working hours: booked time on weekdays 9:00–18:00 divided by all
 *   weekday 9:00–18:00 time in the period (per instrument; the lab figure sums
 *   over its active instruments). Never above 100%, even for 24/7 instruments.
 */
import { addDays, dayKey, diffDays, startOfWeek, weekday, zonedParts, zonedToUtc } from "./time";

export type PeriodKind = "week" | "month" | "quarter";

export type Period = {
  kind: PeriodKind;
  /** First day (lab-local) and the day after the last. */
  startKey: string;
  endKey: string;
  start: Date;
  end: Date;
  /** The same length immediately before, for comparisons. */
  prevStart: Date;
  prevEnd: Date;
  /** Day keys to step to with ‹ and ›. */
  prevAnchor: string;
  nextAnchor: string;
  /** False when the next period starts after today. */
  hasNext: boolean;
};

export const WORK_START_MIN = 9 * 60;
export const WORK_END_MIN = 18 * 60;
/** Hours shown in the busy-times grid: slots starting 8:00 … 20:00. */
export const HEAT_HOURS = Array.from({ length: 13 }, (_, i) => 8 + i);

const monthStart = (key: string) => key.slice(0, 8) + "01";
const addMonths = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

export function isPeriodKind(v: unknown): v is PeriodKind {
  return v === "week" || v === "month" || v === "quarter";
}

/** The period of `kind` containing `anchor` (a day key). "quarter" = the anchor's month and the two before it. */
export function periodOf(kind: PeriodKind, anchor: string, today: string, tz: string): Period {
  let startKey: string, endKey: string, prevStartKey: string;
  if (kind === "week") {
    startKey = startOfWeek(anchor);
    endKey = addDays(startKey, 7);
    prevStartKey = addDays(startKey, -7);
  } else if (kind === "month") {
    startKey = monthStart(anchor);
    endKey = addMonths(startKey, 1);
    prevStartKey = addMonths(startKey, -1);
  } else {
    startKey = addMonths(monthStart(anchor), -2);
    endKey = addMonths(startKey, 3);
    prevStartKey = addMonths(startKey, -3);
  }
  return {
    kind, startKey, endKey,
    start: zonedToUtc(startKey, 0, tz),
    end: zonedToUtc(endKey, 0, tz),
    prevStart: zonedToUtc(prevStartKey, 0, tz),
    prevEnd: zonedToUtc(startKey, 0, tz),
    prevAnchor: addDays(startKey, -1),
    nextAnchor: endKey,
    hasNext: endKey <= today,
  };
}

export type ReportBooking = {
  id: string;
  equipmentId: string;
  userId: string;
  start: Date;
  end: Date;
  cancelled: boolean;
  purpose: string | null;
};

const MIN = 60_000;
const overlapMin = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / MIN;

/** Minutes of [start, end) that fall on weekdays between 9:00 and 18:00, lab time. */
export function workingMinutes(start: Date, end: Date, tz: string): number {
  if (end <= start) return 0;
  let total = 0;
  const last = dayKey(new Date(end.getTime() - 1), tz);
  for (let k = dayKey(start, tz); k <= last; k = addDays(k, 1)) {
    const wd = weekday(k);
    if (wd === 0 || wd === 6) continue;
    total += overlapMin(start.getTime(), end.getTime(), zonedToUtc(k, WORK_START_MIN, tz).getTime(), zonedToUtc(k, WORK_END_MIN, tz).getTime());
  }
  return total;
}

/** Splits [start, end) at lab-local hour boundaries: calls back with (weekday, hour, minutes, dayKey). */
function eachHour(start: Date, end: Date, tz: string, fn: (wd: number, hour: number, minutes: number, day: string) => void) {
  let t = start.getTime();
  const stop = end.getTime();
  while (t < stop) {
    const p = zonedParts(new Date(t), tz);
    const next = Math.min(stop, t + (60 - p.mi) * MIN - p.s * 1000);
    const step = next > t ? next : t + MIN; // guard against a zero step
    fn(p.wd, p.h, (Math.min(step, stop) - t) / MIN, `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`);
    t = step;
  }
}

export type Totals = {
  minutes: number;
  bookings: number;
  cancelled: number;
  /** 0–1, or null when there is no working time to compare against. */
  workShare: number | null;
};

export type Report = {
  totals: Totals;
  prev: Pick<Totals, "minutes" | "bookings">;
  /** Booked minutes per lab-local day of the period. */
  daily: { day: string; minutes: number }[];
  /** heat[weekday 0=Mon..6=Sun][hour index]: share 0–1 of that slot that was booked, averaged over the period. */
  heat: number[][];
  byEquipment: { id: string; minutes: number; bookings: number; cancelled: number; workShare: number | null }[];
  byUser: { id: string; minutes: number; bookings: number; cancelled: number; upcoming: number }[];
  /** Bookings starting in the period, newest first. */
  list: (ReportBooking & { state: "upcoming" | "now" | "done" | "cancelled" })[];
};

/**
 * Builds a report for the bookings given (already narrowed to the lab, and to
 * one instrument or member for drill-downs). `equipmentIds` are the instruments
 * the working-hours share is measured against.
 */
export function buildReport(o: {
  bookings: ReportBooking[]; period: Period; tz: string; now: Date; equipmentIds: string[];
}): Report {
  const { period: P, tz, now } = o;
  const s = P.start.getTime(), e = P.end.getTime();
  const days = diffDays(P.startKey, P.endKey);
  const workPer = workingMinutes(P.start, P.end, tz);

  const daily = new Map<string, number>();
  for (let i = 0; i < days; i++) daily.set(addDays(P.startKey, i), 0);
  const heatMin = Array.from({ length: 7 }, () => HEAT_HOURS.map(() => 0));
  const eq = new Map<string, { minutes: number; bookings: number; cancelled: number; work: number }>();
  const us = new Map<string, { minutes: number; bookings: number; cancelled: number; upcoming: number }>();
  const eqOf = (id: string) => eq.get(id) ?? (eq.set(id, { minutes: 0, bookings: 0, cancelled: 0, work: 0 }), eq.get(id)!);
  const usOf = (id: string) => us.get(id) ?? (us.set(id, { minutes: 0, bookings: 0, cancelled: 0, upcoming: 0 }), us.get(id)!);
  let minutes = 0, bookings = 0, cancelled = 0, work = 0, prevMinutes = 0, prevBookings = 0;
  const list: Report["list"] = [];

  for (const b of o.bookings) {
    const b0 = b.start.getTime(), b1 = b.end.getTime();
    const startsIn = b0 >= s && b0 < e;
    if (!b.cancelled) {
      prevMinutes += overlapMin(b0, b1, P.prevStart.getTime(), P.prevEnd.getTime());
      if (b0 >= P.prevStart.getTime() && b0 < P.prevEnd.getTime()) prevBookings++;
    }
    if (startsIn) {
      const state = b.cancelled ? "cancelled" : b0 > now.getTime() ? "upcoming" : b1 > now.getTime() ? "now" : "done";
      list.push({ ...b, state });
    }
    if (b.cancelled) {
      if (startsIn) {
        cancelled++;
        eqOf(b.equipmentId).cancelled++;
        usOf(b.userId).cancelled++;
      }
      continue;
    }
    const m = overlapMin(b0, b1, s, e);
    if (m <= 0 && !startsIn) continue;
    const w = workingMinutes(new Date(Math.max(b0, s)), new Date(Math.min(b1, e)), tz);
    minutes += m;
    work += w;
    const E = eqOf(b.equipmentId), U = usOf(b.userId);
    E.minutes += m; E.work += w; U.minutes += m;
    if (startsIn) {
      bookings++; E.bookings++; U.bookings++;
      if (b0 > now.getTime()) U.upcoming++;
    }
    if (m > 0) {
      eachHour(new Date(Math.max(b0, s)), new Date(Math.min(b1, e)), tz, (wd, h, mins, day) => {
        daily.set(day, (daily.get(day) ?? 0) + mins);
        const hi = h - HEAT_HOURS[0];
        if (hi >= 0 && hi < HEAT_HOURS.length) heatMin[(wd + 6) % 7][hi] += mins;
      });
    }
  }

  // Average the busy-times grid: booked minutes / (minutes that slot existed × instruments).
  const slotDays = Array.from({ length: 7 }, () => 0);
  for (let i = 0; i < days; i++) slotDays[(weekday(addDays(P.startKey, i)) + 6) % 7]++;
  const instruments = Math.max(1, o.equipmentIds.length);
  const heat = heatMin.map((row, d) => row.map((m) => (slotDays[d] ? Math.min(1, m / (slotDays[d] * 60 * instruments)) : 0)));

  const share = (w: number, n: number) => (workPer > 0 && n > 0 ? Math.min(1, w / (workPer * n)) : null);
  return {
    totals: { minutes, bookings, cancelled, workShare: share(work, o.equipmentIds.length) },
    prev: { minutes: prevMinutes, bookings: prevBookings },
    daily: [...daily].map(([day, m]) => ({ day, minutes: m })),
    heat,
    byEquipment: [...eq].map(([id, v]) => ({ id, minutes: v.minutes, bookings: v.bookings, cancelled: v.cancelled, workShare: share(v.work, 1) }))
      .sort((a, b) => b.minutes - a.minutes),
    byUser: [...us].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.minutes - a.minutes),
    list: list.sort((a, b) => b.start.getTime() - a.start.getTime()),
  };
}
