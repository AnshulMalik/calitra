/**
 * Live status, next free slot, and client-side booking validation.
 * The database trigger is the source of truth (NFR-5); `validateBooking`
 * mirrors it so the UI can explain problems inline before submitting.
 */
import type { BookingRules, ErrorCode, Interval } from "./types";
import { addMinutes, ceilToStep, dayKey, floorToStep, minutesOfDay, startOfDay, addDays } from "./time";

export type LiveStatus =
  | { kind: "maintenance"; until: Date | null }
  | { kind: "inuse"; until: Date; userId?: string; bookingId?: string }
  | { kind: "available"; freeUntil: Date | null }; // null: free for the rest of today

/** Maintenance is in effect now (an end date in the past means it is over). */
export function inMaintenance(eq: Pick<BookingRules, "status" | "maintenance_until">, now: Date): boolean {
  if (eq.status !== "maintenance") return false;
  return !eq.maintenance_until || new Date(eq.maintenance_until) > now;
}

/**
 * FR-3.1 status. `bookings` are confirmed bookings for this instrument that
 * overlap today (any order). Back-to-back bookings extend "in use until".
 */
export function liveStatus(
  eq: Pick<BookingRules, "status" | "maintenance_until">,
  bookings: Interval[],
  now: Date,
  tz: string,
): LiveStatus {
  if (inMaintenance(eq, now)) {
    return { kind: "maintenance", until: eq.maintenance_until ? new Date(eq.maintenance_until) : null };
  }
  const sorted = [...bookings].sort((a, b) => a.start.getTime() - b.start.getTime());
  const cur = sorted.find((b) => b.start <= now && b.end > now);
  if (cur) {
    let until = cur.end;
    for (const b of sorted) if (b.start.getTime() === until.getTime()) until = b.end;
    return { kind: "inuse", until, userId: cur.userId, bookingId: cur.id };
  }
  const endOfToday = startOfDay(addDays(dayKey(now, tz), 1), tz);
  const next = sorted.find((b) => b.start > now && b.start < endOfToday);
  return { kind: "available", freeUntil: next ? next.start : null };
}

/**
 * The earliest bookable slot of the minimum length, starting from the slot
 * that is running now (FR-4.1 / QR "Book next free slot").
 * `bookings`: confirmed bookings for this instrument ending after `now`.
 * Returns null if nothing is free within the search horizon.
 */
export function nextFreeSlot(
  eq: BookingRules,
  bookings: Interval[],
  now: Date,
  tz: string,
  horizonDays = 14,
): { start: Date; end: Date } | null {
  if (eq.status === "inactive") return null;
  const step = eq.slot_step_minutes;
  const len = eq.min_slot_minutes;
  let t = floorToStep(now, step, tz);
  if (inMaintenance(eq, now) && eq.maintenance_until) {
    t = ceilToStep(new Date(eq.maintenance_until), step, tz);
  } else if (inMaintenance(eq, now)) {
    return null;
  }
  const limitDays = Math.min(horizonDays, eq.advance_days ?? horizonDays);
  const limit = addMinutes(now, limitDays * 1440);
  const sorted = [...bookings].filter((b) => b.end > t).sort((a, b) => a.start.getTime() - b.start.getTime());

  for (const b of sorted) {
    if (addMinutes(t, len) <= b.start) break;
    if (b.end > t) t = ceilToStep(b.end, step, tz);
  }
  if (t > limit) return null;
  return { start: t, end: addMinutes(t, len) };
}

/** Mirror of the database rules (FR-4.3). Returns the first problem found. */
export function validateBooking(
  eq: BookingRules,
  start: Date,
  end: Date,
  now: Date,
  tz: string,
  others: Interval[] = [],
): { code: ErrorCode; conflict?: Interval } | null {
  if (!(end > start)) return { code: "BOOKING_INVALID_RANGE" };
  if (eq.status === "inactive") return { code: "EQUIPMENT_INACTIVE" };
  if (eq.status === "maintenance" && (!eq.maintenance_until || start < new Date(eq.maintenance_until))) {
    return { code: "EQUIPMENT_MAINTENANCE" };
  }
  if (start <= addMinutes(now, -eq.slot_step_minutes)) return { code: "BOOKING_IN_PAST" };
  const mins = (end.getTime() - start.getTime()) / 60_000;
  if (mins < eq.min_slot_minutes) return { code: "BOOKING_TOO_SHORT" };
  if (mins > eq.max_slot_minutes) return { code: "BOOKING_TOO_LONG" };
  const step = eq.slot_step_minutes;
  const aligned = (d: Date) => d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0 && minutesOfDay(d, tz) % step === 0;
  if (!aligned(start) || !aligned(end)) return { code: "BOOKING_MISALIGNED" };
  if (eq.advance_days != null && start > addMinutes(now, eq.advance_days * 1440)) {
    return { code: "BOOKING_TOO_FAR_AHEAD" };
  }
  const conflict = others.find((b) => b.start < end && b.end > start);
  if (conflict) return { code: "BOOKING_CONFLICT", conflict };
  return null;
}

/** LiveStatus with ISO strings, safe to pass from server to client components. */
export type StatusView = { kind: LiveStatus["kind"]; until: string | null; freeUntil: string | null; userId: string | null };

export function toStatusView(s: LiveStatus): StatusView {
  return {
    kind: s.kind,
    until: s.kind === "available" ? null : s.until ? s.until.toISOString() : null,
    freeUntil: s.kind === "available" && s.freeUntil ? s.freeUntil.toISOString() : null,
    userId: s.kind === "inuse" ? (s.userId ?? null) : null,
  };
}
