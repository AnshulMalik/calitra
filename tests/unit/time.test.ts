import { describe, expect, it } from "vitest";
import {
  addDays, ceilToStep, dayKey, floorToStep, formatDate, formatDateLong, formatDuration, formatRange,
  formatRelativeDate, minutesOfDay, startOfWeek, zonedToUtc,
} from "@/lib/time";

const TZ = "Asia/Tokyo";

describe("time zone helpers", () => {
  it("converts lab-local wall time to UTC", () => {
    expect(zonedToUtc("2026-11-30", 14 * 60, TZ).toISOString()).toBe("2026-11-30T05:00:00.000Z");
    expect(zonedToUtc("2026-11-30", 0, TZ).toISOString()).toBe("2026-11-29T15:00:00.000Z");
  });

  it("uses the lab day, not the UTC day", () => {
    // 23:30 UTC on Nov 29 is already Nov 30 in Tokyo.
    expect(dayKey(new Date("2026-11-29T23:30:00Z"), TZ)).toBe("2026-11-30");
    expect(minutesOfDay(new Date("2026-11-29T23:30:00Z"), TZ)).toBe(8 * 60 + 30);
  });

  it("rounds to slot steps in local minutes", () => {
    const t = zonedToUtc("2026-11-30", 10 * 60 + 40, TZ);
    expect(minutesOfDay(floorToStep(t, 15, TZ), TZ)).toBe(10 * 60 + 30);
    expect(minutesOfDay(ceilToStep(t, 15, TZ), TZ)).toBe(10 * 60 + 45);
    const exact = zonedToUtc("2026-11-30", 11 * 60, TZ);
    expect(ceilToStep(exact, 30, TZ).getTime()).toBe(exact.getTime());
  });

  it("starts weeks on Monday by default, Sunday on request", () => {
    expect(startOfWeek("2026-12-02", "mon")).toBe("2026-11-30");
    expect(startOfWeek("2026-12-02", "sun")).toBe("2026-11-29");
    expect(startOfWeek("2026-11-29", "mon")).toBe("2026-11-23");
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
  });
});

describe("formatting (I18N-4)", () => {
  const d = zonedToUtc("2026-11-30", 14 * 60, TZ);
  it("formats dates per language", () => {
    expect(formatDate(d, "ja", TZ)).toBe("11月30日（月）");
    expect(formatDate(d, "en", TZ)).toBe("Mon, Nov 30");
    expect(formatDateLong(d, "ja", TZ)).toBe("2026年11月30日（月）");
    expect(formatDateLong(d, "en", TZ)).toBe("Monday, November 30, 2026");
  });
  it("uses a 24-hour clock and renders midnight end as 24:00", () => {
    expect(formatRange(d, zonedToUtc("2026-11-30", 15 * 60 + 30, TZ), TZ)).toBe("14:00–15:30");
    expect(formatRange(zonedToUtc("2026-11-30", 22 * 60, TZ), zonedToUtc("2026-12-01", 0, TZ), TZ)).toBe("22:00–24:00");
  });
  it("formats durations and relative dates", () => {
    expect(formatDuration(90, "en")).toBe("1 h 30 min");
    expect(formatDuration(90, "ja")).toBe("1時間30分");
    const now = zonedToUtc("2026-11-30", 10 * 60, TZ);
    const labels = { today: "Today", tomorrow: "Tomorrow" };
    expect(formatRelativeDate(d, now, "en", TZ, labels)).toBe("Today · Mon, Nov 30");
    expect(formatRelativeDate(zonedToUtc("2026-12-01", 600, TZ), now, "en", TZ, labels)).toBe("Tomorrow · Tue, Dec 1");
    expect(formatRelativeDate(zonedToUtc("2026-12-03", 600, TZ), now, "ja", TZ, { today: "今日", tomorrow: "明日" })).toBe("12月3日（木）");
  });
});
