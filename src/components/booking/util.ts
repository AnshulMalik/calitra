/**
 * Client-safe helpers shared by the equipment calendar, booking sheet and QR
 * landing. (`src/lib/data.ts` is server-only, so its tiny `toInterval` is
 * mirrored here.)
 */
import type { ScheduleBooking } from "@/lib/data";
import type { BookingRules, Interval } from "@/lib/types";
import {
  addDays,
  addMinutes,
  ceilToStep,
  dayKey,
  floorToStep,
  startOfDay,
  type Locale,
} from "@/lib/time";
import { inMaintenance, validateBooking } from "@/lib/availability";

/** What the booking UI needs to know about an instrument (serializable). */
export type SheetEquipment = BookingRules & {
  id: string;
  code: string;
  name: string;
  location: string;
};

export type Me = { id: string; isAdmin: boolean };

/** How the booking sheet was opened. Times are ISO strings. */
export type SheetInit =
  | { mode: "new"; start: string; end: string }
  | { mode: "edit"; booking: ScheduleBooking };

export function toInterval(b: ScheduleBooking): Interval {
  return { id: b.id, start: new Date(b.start), end: new Date(b.end), userId: b.userId };
}

export function bookerName(b: ScheduleBooking, locale: Locale): string {
  void locale; // already resolved to the viewer's language on the server
  return b.userName;
}

/** Merge booking lists by id (later lists win). */
export function mergeBookings(...lists: ScheduleBooking[][]): ScheduleBooking[] {
  const m = new Map<string, ScheduleBooking>();
  for (const l of lists) for (const b of l) m.set(b.id, b);
  return [...m.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * The window of start times that may be booked at all, ignoring other
 * bookings: from the running slot (or the end of maintenance) up to the
 * advance-booking limit. Mirrors the database rules (see validateBooking).
 */
export function bookableWindow(eq: BookingRules, now: Date, tz: string): { from: Date; to: Date } | null {
  if (eq.status === "inactive") return null;
  let from = floorToStep(now, eq.slot_step_minutes, tz);
  if (inMaintenance(eq, now)) {
    if (!eq.maintenance_until) return null;
    const until = ceilToStep(new Date(eq.maintenance_until), eq.slot_step_minutes, tz);
    if (until > from) from = until;
  }
  const to = eq.advance_days != null ? addMinutes(now, eq.advance_days * 1440) : addMinutes(now, 3650 * 1440);
  return { from, to };
}

export type FreeGap = { start: Date; end: Date };

/**
 * Free, bookable runs within [winStart, winEnd) that are at least the
 * minimum booking long. A run's first start is aligned to the slot step.
 */
export function freeGaps(
  eq: BookingRules,
  bookings: Interval[],
  winStart: Date,
  winEnd: Date,
  now: Date,
  tz: string,
): FreeGap[] {
  const w = bookableWindow(eq, now, tz);
  if (!w) return [];
  const step = eq.slot_step_minutes;
  let a = winStart > w.from ? winStart : w.from;
  a = ceilToStep(a, step, tz);
  // Latest allowed start is w.to; let the run extend by one minimum booking past it.
  const hardEnd = addMinutes(floorToStep(w.to, step, tz), eq.min_slot_minutes);
  const end = winEnd < hardEnd ? winEnd : hardEnd;
  const out: FreeGap[] = [];
  const sorted = bookings.filter((b) => b.end > a && b.start < end).sort((x, y) => +x.start - +y.start);
  const push = (s: Date, e: Date) => {
    if ((+e - +s) / 60_000 >= eq.min_slot_minutes) out.push({ start: s, end: e });
  };
  for (const b of sorted) {
    if (b.start > a) push(a, b.start < end ? b.start : end);
    if (b.end > a) a = ceilToStep(b.end, step, tz);
    if (a >= end) break;
  }
  if (a < end) push(a, end);
  return out;
}

/** Lab-local midnight-to-midnight bounds of a day key. */
export function dayBounds(key: string, tz: string): { start: Date; end: Date } {
  return { start: startOfDay(key, tz), end: startOfDay(addDays(key, 1), tz) };
}

export function todayKey(now: Date, tz: string): string {
  return dayKey(now, tz);
}

/** Duration presets for the sheet: common lengths within the instrument’s limits. */
export function durationPresets(eq: BookingRules): number[] {
  const c = [eq.min_slot_minutes, 30, 60, 120, 240, 480].filter(
    (m) => m >= eq.min_slot_minutes && m <= eq.max_slot_minutes && m % eq.slot_step_minutes === 0,
  );
  return [...new Set(c)].sort((a, b) => a - b).slice(0, 4);
}

/**
 * Start times offered as chips in the booking sheet: from `from` onwards on
 * the same day, every half hour (rounded up to the slot step), where at least
 * a minimum-length booking fits.
 */
export function startChoices(eq: BookingRules, others: Interval[], from: Date, now: Date, tz: string, count = 8): Date[] {
  const out: Date[] = [];
  const day = dayKey(from, tz);
  const inc = eq.slot_step_minutes * Math.max(1, Math.ceil(30 / eq.slot_step_minutes));
  for (let t = from; dayKey(t, tz) === day && out.length < count; t = addMinutes(t, inc)) {
    if (!validateBooking(eq, t, addMinutes(t, eq.min_slot_minutes), now, tz, others)) out.push(t);
  }
  return out;
}

/** Every allowed booking length (minutes), shortest first. */
export function lengthChoices(eq: BookingRules): number[] {
  const out: number[] = [];
  for (let m = eq.min_slot_minutes; m <= eq.max_slot_minutes; m += eq.slot_step_minutes) out.push(m);
  return out;
}
