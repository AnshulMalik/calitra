import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, fold, icsDate } from "@/lib/ical";

describe("iCalendar feed", () => {
  it("escapes text values", () => {
    // input: a,b;c\d<newline>next
    expect(escapeText("a,b;c\\d\nnext")).toBe(String.raw`a\,b\;c\\d\nnext`);
  });
  it("writes UTC timestamps", () => {
    expect(icsDate(new Date("2026-12-03T00:00:00.000Z"))).toBe("20261203T000000Z");
  });
  it("folds long lines at 75 octets without splitting characters", () => {
    const line = "SUMMARY:" + "走査電子顕微鏡".repeat(10);
    const folded = fold(line);
    for (const part of folded.split("\r\n")) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
  it("builds a calendar with one event per booking", () => {
    const ics = buildCalendar({
      name: "Calitra · Materials Lab",
      events: [{
        uid: "b1@calitra.app", start: new Date("2026-12-03T00:00:00Z"), end: new Date("2026-12-03T02:00:00Z"),
        summary: "SEM (SEM)", stamp: new Date("2026-11-30T00:00:00Z"),
      }],
    });
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("UID:b1@calitra.app\r\n");
    expect(ics).toContain("DTSTART:20261203T000000Z\r\nDTEND:20261203T020000Z\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
