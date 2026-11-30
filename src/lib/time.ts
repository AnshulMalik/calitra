/**
 * Time-zone aware helpers. Timestamps are stored in UTC and shown in the
 * lab's time zone (I18N-5). Servers run in UTC, so never use the host's local
 * time (`getHours()`, `setHours()`, `toLocaleString()` without timeZone).
 *
 * A "day key" is a lab-local calendar date, `YYYY-MM-DD`.
 */

import type { Locale } from "@/i18n/locales";
export type { Locale };

type Parts = { y: number; m: number; d: number; h: number; mi: number; s: number; wd: number };

const partsFmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string) {
  let f = partsFmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    partsFmtCache.set(tz, f);
  }
  return f;
}
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Wall-clock parts of an instant in a time zone. wd: 0 = Sunday. */
export function zonedParts(date: Date, tz: string): Parts {
  const p: Record<string, string> = {};
  for (const x of partsFmt(tz).formatToParts(date)) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: WD.indexOf(p.weekday) };
}

/** UTC instant for a lab-local date + minutes after local midnight. */
export function zonedToUtc(dayKey: string, minutes: number, tz: string): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  // Two passes handle DST transitions; Asia/Tokyo has none, but labs may differ.
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(t), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    t = t - (asUtc - guess);
  }
  return new Date(t);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b (both day keys). */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Day of week of a day key, 0 = Sunday. */
export function weekday(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** First day of the week containing `key` (I18N-10: Monday by default). */
export function startOfWeek(key: string, weekStart: "mon" | "sun" = "mon"): string {
  const wd = weekday(key);
  const back = weekStart === "mon" ? (wd + 6) % 7 : wd;
  return addDays(key, -back);
}

export function startOfDay(key: string, tz: string): Date {
  return zonedToUtc(key, 0, tz);
}

/** Minutes since lab-local midnight. */
export function minutesOfDay(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  return p.h * 60 + p.mi;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Round down to the instrument's slot step, in lab-local minutes. */
export function floorToStep(date: Date, step: number, tz: string): Date {
  const key = dayKey(date, tz);
  const m = minutesOfDay(date, tz);
  return zonedToUtc(key, Math.floor(m / step) * step, tz);
}

/** Round up to the instrument's slot step, in lab-local minutes. */
export function ceilToStep(date: Date, step: number, tz: string): Date {
  const floored = floorToStep(date, step, tz);
  return floored.getTime() === date.getTime() ? floored : addMinutes(floored, step);
}

// ─── formatting (I18N-4) ────────────────────────────────────────────────────
// Japanese: 11月30日（月） 14:00 · English: Mon, Nov 30, 14:00 · 24-hour clock.

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: Locale, tz: string, opts: Intl.DateTimeFormatOptions) {
  const k = locale + tz + JSON.stringify(opts);
  let f = fmtCache.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { timeZone: tz, ...opts });
    fmtCache.set(k, f);
  }
  return f;
}

/** 9:00, 14:30 (24-hour, no leading zero, as in the designs). */
export function formatTime(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.h}:${pad(p.mi)}`;
}

/** Minutes after midnight → 9:00. 1440 renders as 24:00. */
export function formatMinutes(min: number): string {
  return `${Math.floor(min / 60)}:${pad(min % 60)}`;
}

export function formatRange(start: Date, end: Date, tz: string): string {
  // A booking ending exactly at midnight reads 22:00–24:00, not 22:00–0:00.
  const endTxt = minutesOfDay(end, tz) === 0 && end > start ? "24:00" : formatTime(end, tz);
  return `${formatTime(start, tz)}–${endTxt}`;
}

/** Mon, Nov 30 · 11月30日（月） */
export function formatDate(date: Date, locale: Locale, tz: string): string {
  if (locale === "ja") {
    const p = zonedParts(date, tz);
    const wd = fmt("ja", tz, { weekday: "short" }).format(date);
    return `${p.m}月${p.d}日（${wd}）`;
  }
  return fmt("en", tz, { weekday: "short", month: "short", day: "numeric" }).format(date);
}

/** Monday, November 30, 2026 · 2026年11月30日（月） */
export function formatDateLong(date: Date, locale: Locale, tz: string): string {
  if (locale === "ja") {
    const p = zonedParts(date, tz);
    return `${p.y}年${formatDate(date, "ja", tz)}`;
  }
  return fmt("en", tz, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date);
}

/** Mon 30 / 月 30 pieces for week strips. */
export function formatWeekdayShort(date: Date, locale: Locale, tz: string): string {
  return fmt(locale, tz, { weekday: "short" }).format(date);
}

/** Nov 30 – Dec 6 · 11月30日〜12月6日 */
export function formatDayRange(a: Date, b: Date, locale: Locale, tz: string): string {
  if (locale === "ja") {
    const pa = zonedParts(a, tz);
    const pb = zonedParts(b, tz);
    return `${pa.m}月${pa.d}日〜${pb.m}月${pb.d}日`;
  }
  const f = fmt("en", tz, { month: "short", day: "numeric" });
  return `${f.format(a)} – ${f.format(b)}`;
}

/** 30 min, 1 h 30 min · 30分, 1時間30分 */
export function formatDuration(minutes: number, locale: Locale): string {
  const h = Math.floor(minutes / 60);
  const r = minutes % 60;
  if (locale === "ja") return (h ? `${h}時間` : "") + (r ? `${r}分` : "") || "0分";
  return [h ? `${h} h` : "", r ? `${r} min` : ""].filter(Boolean).join(" ") || "0 min";
}

/**
 * "Today · Mon, Nov 30" / "今日 · 11月30日（月）"; plain date beyond tomorrow.
 * `labels` are the translated words for today and tomorrow.
 */
export function formatRelativeDate(
  date: Date,
  now: Date,
  locale: Locale,
  tz: string,
  labels: { today: string; tomorrow: string },
): string {
  const diff = diffDays(dayKey(now, tz), dayKey(date, tz));
  const base = formatDate(date, locale, tz);
  if (diff === 0) return `${labels.today} · ${base}`;
  if (diff === 1) return `${labels.tomorrow} · ${base}`;
  return base;
}
