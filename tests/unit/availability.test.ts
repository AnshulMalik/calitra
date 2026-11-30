import { describe, expect, it } from "vitest";
import { liveStatus, nextFreeSlot, validateBooking } from "@/lib/availability";
import { minutesOfDay, zonedToUtc } from "@/lib/time";
import type { BookingRules, Interval } from "@/lib/types";

const TZ = "Asia/Tokyo";
const DAY = "2026-11-30";
const at = (min: number, day = DAY) => zonedToUtc(day, min, TZ);
const NOW = at(10 * 60 + 40); // Mon 10:40, as in the designs
const rules: BookingRules = {
  status: "active", maintenance_until: null, min_slot_minutes: 30, max_slot_minutes: 240, slot_step_minutes: 15, advance_days: 14,
};
const b = (s: number, e: number, userId = "u"): Interval => ({ start: at(s), end: at(e), userId });

describe("liveStatus (FR-3.1)", () => {
  it("is in use until the end of back-to-back bookings", () => {
    const st = liveStatus(rules, [b(540, 720), b(720, 780), b(840, 930)], NOW, TZ);
    expect(st.kind).toBe("inuse");
    if (st.kind === "inuse") expect(minutesOfDay(st.until, TZ)).toBe(780);
  });
  it("is available until the next booking today", () => {
    const st = liveStatus(rules, [b(780, 870)], NOW, TZ);
    expect(st).toEqual({ kind: "available", freeUntil: at(780) });
  });
  it("is free for the rest of today with no later bookings", () => {
    expect(liveStatus(rules, [b(510, 600)], NOW, TZ)).toEqual({ kind: "available", freeUntil: null });
  });
  it("shows maintenance only while it lasts", () => {
    const m = { ...rules, status: "maintenance", maintenance_until: at(0, "2026-12-03").toISOString() };
    expect(liveStatus(m, [], NOW, TZ).kind).toBe("maintenance");
    const over = { ...m, maintenance_until: at(0).toISOString() };
    expect(liveStatus(over, [], NOW, TZ).kind).toBe("available");
  });
});

describe("nextFreeSlot", () => {
  it("offers the running slot when it is free", () => {
    const s = nextFreeSlot(rules, [], NOW, TZ)!;
    expect(minutesOfDay(s.start, TZ)).toBe(10 * 60 + 30);
    expect(minutesOfDay(s.end, TZ)).toBe(11 * 60);
  });
  it("skips over bookings and gaps that are too short", () => {
    // busy until 13:00, then free 13:00–13:15 (too short), busy 13:15–14:00
    const s = nextFreeSlot(rules, [b(540, 780), b(795, 840)], NOW, TZ)!;
    expect(minutesOfDay(s.start, TZ)).toBe(14 * 60);
  });
  it("starts after maintenance ends", () => {
    const m = { ...rules, status: "maintenance", maintenance_until: at(9 * 60, "2026-12-03").toISOString() };
    expect(nextFreeSlot(m, [], NOW, TZ)!.start.toISOString()).toBe(at(9 * 60, "2026-12-03").toISOString());
  });
});

describe("validateBooking (FR-4.3)", () => {
  it("accepts a valid booking and back-to-back neighbours (half-open ranges)", () => {
    expect(validateBooking(rules, at(780), at(840), NOW, TZ, [b(720, 780), b(840, 900)])).toBeNull();
  });
  it("rejects overlaps and names the conflicting booking", () => {
    const r = validateBooking(rules, at(780), at(870), NOW, TZ, [b(840, 900, "sato")]);
    expect(r?.code).toBe("BOOKING_CONFLICT");
    expect(r?.conflict?.userId).toBe("sato");
  });
  it.each([
    ["too short", at(780), at(795), "BOOKING_TOO_SHORT"],
    ["too long", at(600 + 60), at(600 + 60 + 255), "BOOKING_TOO_LONG"],
    ["in the past", at(540), at(600), "BOOKING_IN_PAST"],
    ["misaligned", at(787), at(840), "BOOKING_MISALIGNED"],
    ["too far ahead", at(600, "2026-12-20"), at(660, "2026-12-20"), "BOOKING_TOO_FAR_AHEAD"],
    ["end before start", at(840), at(780), "BOOKING_INVALID_RANGE"],
  ])("rejects %s", (_n, s, e, code) => {
    expect(validateBooking(rules, s as Date, e as Date, NOW, TZ)?.code).toBe(code);
  });
  it("rejects maintenance and inactive equipment", () => {
    expect(validateBooking({ ...rules, status: "maintenance" }, at(780), at(840), NOW, TZ)?.code).toBe("EQUIPMENT_MAINTENANCE");
    expect(validateBooking({ ...rules, status: "inactive" }, at(780), at(840), NOW, TZ)?.code).toBe("EQUIPMENT_INACTIVE");
  });
});
