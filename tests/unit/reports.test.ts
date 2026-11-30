import { describe, expect, it } from "vitest";
import { buildReport, periodOf, workingMinutes, type ReportBooking } from "@/lib/reports";
import { zonedToUtc } from "@/lib/time";

const TZ = "Asia/Tokyo";
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return zonedToUtc(day, h * 60 + m, TZ);
};
const bk = (id: string, eq: string, user: string, day: string, from: string, toDay: string, to: string, cancelled = false): ReportBooking => ({
  id, equipmentId: eq, userId: user, start: at(day, from), end: at(toDay, to), cancelled, purpose: null,
});

describe("report periods", () => {
  it("weeks start on Monday", () => {
    const p = periodOf("week", "2026-11-26", "2026-12-01", TZ); // Thursday
    expect([p.startKey, p.endKey]).toEqual(["2026-11-23", "2026-11-30"]);
    expect(p.prevAnchor).toBe("2026-11-22");
    expect(p.hasNext).toBe(true);
  });
  it("months and 3-month spans; no stepping into the future", () => {
    const m = periodOf("month", "2026-12-01", "2026-12-01", TZ);
    expect([m.startKey, m.endKey, m.hasNext]).toEqual(["2026-12-01", "2027-01-01", false]);
    const q = periodOf("quarter", "2026-11-15", "2026-12-01", TZ);
    expect([q.startKey, q.endKey]).toEqual(["2026-09-01", "2026-12-01"]);
    expect(q.prevStart.toISOString()).toBe(at("2026-06-01", "0:00").toISOString());
  });
});

describe("working hours", () => {
  it("counts only weekdays 9:00–18:00", () => {
    // Fri 17:00 → Mon 10:00 = 1 h Friday + 1 h Monday
    expect(workingMinutes(at("2026-11-27", "17:00"), at("2026-11-30", "10:00"), TZ)).toBe(120);
    // a whole weekday is 9 hours
    expect(workingMinutes(at("2026-11-24", "0:00"), at("2026-11-25", "0:00"), TZ)).toBe(540);
  });
});

describe("buildReport", () => {
  const period = periodOf("week", "2026-11-23", "2026-12-01", TZ); // Mon 23 – Sun 29
  const now = at("2026-12-01", "12:00");
  const bookings = [
    bk("a", "SEM", "u1", "2026-11-24", "10:00", "2026-11-24", "12:00"), // Tue 2 h
    bk("b", "SEM", "u2", "2026-11-26", "9:00", "2026-11-26", "10:00"), // Thu 1 h
    bk("c", "SEM", "u2", "2026-11-25", "9:00", "2026-11-25", "11:00", true), // cancelled
    bk("d", "CDT", "u1", "2026-11-28", "0:00", "2026-11-30", "12:00"), // Sat 0:00 → Mon 12:00: 48 h inside the week
    bk("e", "SEM", "u1", "2026-11-16", "10:00", "2026-11-16", "13:00"), // previous week, 3 h
  ];
  const r = buildReport({ bookings, period, tz: TZ, now, equipmentIds: ["SEM", "CDT"] });

  it("totals: hours inside the period, bookings that start in it, cancellations", () => {
    expect(r.totals.minutes).toBe((2 + 1 + 48) * 60);
    expect(r.totals.bookings).toBe(3);
    expect(r.totals.cancelled).toBe(1);
    expect(r.prev).toEqual({ minutes: 180, bookings: 1 });
  });
  it("share of working hours never counts weekends", () => {
    const sem = r.byEquipment.find((x) => x.id === "SEM")!;
    expect(sem.workShare).toBeCloseTo(180 / (5 * 540), 5);
    const cdt = r.byEquipment.find((x) => x.id === "CDT")!;
    expect(cdt.workShare).toBe(0); // all of it fell on the weekend
  });
  it("per member and per day", () => {
    expect(r.byUser.find((x) => x.id === "u1")).toMatchObject({ minutes: (2 + 48) * 60, bookings: 2 });
    expect(r.byUser.find((x) => x.id === "u2")).toMatchObject({ minutes: 60, bookings: 1, cancelled: 1 });
    expect(r.daily.find((d) => d.day === "2026-11-28")!.minutes).toBe(24 * 60);
    expect(r.daily).toHaveLength(7);
  });
  it("busy-times grid: Tuesday 10:00 and 11:00 are booked on one of two instruments", () => {
    expect(r.heat[1][2]).toBeCloseTo(0.5); // Tue, 10:00 slot
    expect(r.heat[1][3]).toBeCloseTo(0.5); // Tue, 11:00 slot
    expect(r.heat[0][2]).toBe(0); // Mon 10:00 has nothing
  });
  it("the list holds bookings starting in the period, newest first, with their state", () => {
    expect(r.list.map((x) => [x.id, x.state])).toEqual([["d", "done"], ["b", "done"], ["c", "cancelled"], ["a", "done"]]);
  });
});
