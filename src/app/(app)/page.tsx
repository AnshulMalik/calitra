import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, Flask, HourglassMedium, Wrench } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { AutoRefresh } from "@/components/dashboard/AutoRefresh";
import { NextUpCard, type NextUpView } from "@/components/now/NextUpCard";
import { requireSession } from "@/lib/session";
import { bookingsBetween, listEquipment, myBookings, toInterval, type ScheduleBooking } from "@/lib/data";
import { liveStatus, nextFreeSlot } from "@/lib/availability";
import { displayName, pick } from "@/lib/content";
import {
  addDays, dayKey, formatDate, formatDuration, formatRange, formatRelativeDate, formatTime, formatWeekdayShort,
  startOfDay, zonedParts, type Locale,
} from "@/lib/time";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("now") };
}

/** Screen · Now (home): my next booking, what is available right now, what is busy. */
export default async function NowPage() {
  const session = await requireSession();
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();
  const today = dayKey(now, tz);
  const labels = { today: t("day.today"), tomorrow: t("day.tomorrow") };

  const [equipment, mine] = await Promise.all([
    // Include deactivated instruments so my bookings on them can be flagged (FR-2.3).
    listEquipment({ includeInactive: true }),
    myBookings(session.user.id, now),
  ]);
  const active = equipment.filter((e) => e.status !== "inactive");
  const schedule = active.length
    ? // today plus two days, so "available from" can look past today's last booking
      await bookingsBetween(active.map((e) => e.id), startOfDay(today, tz), startOfDay(addDays(today, 3), tz))
    : [];
  const eqById = new Map(equipment.map((e) => [e.id, e]));

  // A time today reads 13:00; another day reads Tue, Dec 1 13:00.
  const at = (d: Date) => (dayKey(d, tz) === today ? formatTime(d, tz) : `${formatDate(d, locale, tz)} ${formatTime(d, tz)}`);

  // ── greeting ──
  const firstName = displayName(session.user, locale).trim().split(/\s+/)[0] ?? "";
  const hour = zonedParts(now, tz).h;
  const greetKey = hour >= 5 && hour < 12 ? "greetMorning" : hour >= 12 && hour < 18 ? "greetAfternoon" : "greetEvening";
  const labName = pick(session.lab, "name", locale) || t("brand");
  const dateLong =
    locale === "ja"
      ? formatDate(now, locale, tz)
      : new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(now);

  // ── my next booking (the hero) and the rest of the week ──
  const heroView = (b: ScheduleBooking): NextUpView => {
    const e = eqById.get(b.equipmentId);
    const start = new Date(b.start);
    const end = new Date(b.end);
    const running = start <= now;
    const sameDay = dayKey(start, tz) === today;
    const rel = running
      ? t("dash.untilTime", { t: formatTime(end, tz) })
      : sameDay
        ? t("dash.inTime", { d: formatDuration(Math.max(1, Math.ceil((start.getTime() - now.getTime()) / 60_000)), locale) })
        : formatRelativeDate(start, now, locale, tz, labels);
    const range = formatRange(start, end, tz);
    return {
      id: b.id,
      equipmentId: b.equipmentId,
      start: b.start,
      end: b.end,
      purpose: b.purpose,
      day: dayKey(start, tz),
      range,
      name: e ? pick(e, "name", locale) || e.code : "",
      sub: [e ? pick(e, "location", locale) : "", b.purpose ?? ""].filter(Boolean).join(" · "),
      rel,
      when: `${formatRelativeDate(start, now, locale, tz, labels)} ${range}`,
      running,
      inactive: e?.status === "inactive",
    };
  };
  const [first, ...rest] = mine.upcoming;
  const hero = first ? heroView(first) : null;
  const weekEnd = startOfDay(addDays(today, 7), tz);
  const later = rest
    .filter((b) => new Date(b.start) < weekEnd)
    .slice(0, 4)
    .map((b) => {
      const e = eqById.get(b.equipmentId);
      const start = new Date(b.start);
      return {
        id: b.id,
        wd: formatWeekdayShort(start, locale, tz),
        d: zonedParts(start, tz).d,
        title: `${formatRange(start, new Date(b.end), tz)} · ${e ? pick(e, "name", locale) || e.code : ""}`,
        sub: b.purpose || (e ? pick(e, "location", locale) : ""),
      };
    });

  // ── live status per instrument ──
  const byEq = new Map<string, ScheduleBooking[]>();
  for (const b of schedule) byEq.set(b.equipmentId, [...(byEq.get(b.equipmentId) ?? []), b]);
  const bookers = new Map(schedule.map((b) => [b.userId, b.userName])); // already in the viewer's language

  type Avail = { id: string; code: string; name: string; until: string; slot: string | null };
  type Busy = { id: string; code: string; name: string; who: string; when: string; kind: "inuse" | "maintenance"; pct: number | null };
  const available: Avail[] = [];
  const busy: Busy[] = [];
  for (const e of active) {
    const intervals = (byEq.get(e.id) ?? []).map(toInterval);
    const s = liveStatus(e, intervals, now, tz);
    const name = pick(e, "name", locale) || e.code;
    if (s.kind === "available") {
      const slot = nextFreeSlot(e, intervals, now, tz, 1);
      available.push({
        id: e.id,
        code: e.code,
        name,
        until: s.freeUntil ? t("dash.untilT", { t: formatTime(s.freeUntil, tz) }) : t("dash.allDay"),
        slot: slot ? formatTime(slot.start, tz) : null,
      });
    } else if (s.kind === "inuse") {
      const next = nextFreeSlot(e, intervals, now, tz, 3);
      const cur = intervals.find((b) => b.start <= now && b.end > now);
      const span = cur ? s.until.getTime() - cur.start.getTime() : 0;
      busy.push({
        id: e.id,
        code: e.code,
        name,
        who: (s.userId && bookers.get(s.userId)) || "",
        when: next ? t("dash.availFrom", { t: at(next.start) }) : t("dash.inUseUntil", { t: at(s.until) }),
        kind: "inuse",
        pct: cur && span > 0 ? Math.round(((now.getTime() - cur.start.getTime()) / span) * 100) : null,
      });
    } else {
      busy.push({
        id: e.id,
        code: e.code,
        name,
        who: pick(e, "maintenance_note", locale),
        when: s.until ? t("dash.backOn", { d: formatDate(s.until, locale, tz) }) : t("dash.maintenance"),
        kind: "maintenance",
        pct: null,
      });
    }
  }
  // In-use first, then maintenance.
  busy.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "inuse" ? -1 : 1));

  const bookAria = (a: Avail) => (a.slot ? t("dash.bookAtAria", { name: a.name, t: a.slot }) : t("dash.bookAria", { name: a.name }));
  const bookLabel = (a: Avail) => (a.slot ? t("dash.bookAt", { t: a.slot }) : t("dash.book"));
  const h2 = { margin: 0, fontSize: 18 } as const;

  return (
    <>
      <AppHeader session={session} />
      <AutoRefresh seconds={60} />
      <main
        className="flex flex-col md:flex-row md:flex-wrap md:items-start px-[var(--space-4)] pt-[var(--space-2)] md:px-[var(--space-8)]"
        style={{ gap: "var(--space-6) 28px", paddingBottom: "var(--space-8)", width: "100%", maxWidth: 1264, marginInline: "auto" }}
      >
        {/* ── left: greeting, next up, later this week ── */}
        <div className="flex flex-col md:max-w-[440px] md:flex-[1_1_380px]" style={{ minWidth: 0, gap: 22 }}>
          <div>
            <div className="hidden md:block" style={{ fontSize: 14, color: "var(--muted)" }}>{dateLong}</div>
            <div className="md:hidden" style={{ fontSize: 13, color: "var(--muted)" }}>{`${formatDate(now, locale, tz)} · ${labName}`}</div>
            <h1 className="text-[24px] md:text-[34px]" style={{ margin: "4px 0 0", letterSpacing: "-0.03em", lineHeight: 1.2 }}>
              {t(`dash.${greetKey}`, { name: firstName })}
            </h1>
          </div>

          <NextUpCard next={hero} />

          <div className="hidden md:block">
          <section aria-labelledby="later-h" className="card" style={{ gap: 4, padding: 18 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
              <h2 id="later-h" style={{ margin: 0, fontSize: 16 }}>{t("dash.laterWeek")}</h2>
              <Link href="/bookings" style={{ marginLeft: "auto", fontSize: 13.5, fontWeight: 600, textDecoration: "none" }}>
                {t("dash.allBookings")}
              </Link>
            </div>
            {later.length === 0 ? (
              <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t("dash.noLater")}</p>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {later.map((w) => (
                  <li key={w.id}>
                    <Link href="/bookings" style={{ display: "flex", gap: 14, alignItems: "center", padding: "10px 8px", borderRadius: 12, textDecoration: "none", color: "inherit" }}>
                      <span style={{ width: 46, textAlign: "center", flex: "none" }}>
                        <span style={{ display: "block", fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>{w.wd}</span>
                        <span className="tabular" style={{ display: "block", fontSize: 19, fontWeight: 700 }}>{w.d}</span>
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span className="tabular" style={{ display: "block", fontWeight: 600, fontSize: 14 }}>{w.title}</span>
                        {w.sub && (
                          <span style={{ display: "block", fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.sub}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </div>
        </div>

        {/* ── right: available now, busy now ── */}
        <div className="flex flex-col md:pt-[56px] md:flex-[999_1_520px]" style={{ minWidth: 0, gap: 22 }}>
          <section aria-labelledby="avail-h" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <h2 id="avail-h" style={h2}>{t("dash.availNow")}</h2>
              <span className="hidden md:inline" style={{ fontSize: 13, color: "var(--muted)" }}>
                {t("dash.availCount", { n: available.length, total: active.length, t: formatTime(now, tz) })}
              </span>
              <Link href="/equipment" style={{ marginLeft: "auto", fontSize: 13.5, fontWeight: 600, textDecoration: "none", padding: "6px 0" }}>
                {t("dash.allEquipment")}
              </Link>
            </div>

            {active.length === 0 ? (
              <div className="card" style={{ flexDirection: "row", alignItems: "flex-start", gap: "var(--space-3)" }}>
                <Flask weight="duotone" size={28} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{t("dash.noEq")}</div>
                  <div style={{ fontSize: 14, color: "var(--muted)", textWrap: "pretty" }}>{t("dash.noEqHint")}</div>
                </div>
              </div>
            ) : available.length === 0 ? (
              <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t("dash.noneAvail")}</p>
            ) : (
              <>
                {/* phone: horizontally scrolling cards, each one tap to book */}
                <ul
                  className="flex md:hidden -mx-[var(--space-4)] px-[var(--space-4)]"
                  style={{ listStyle: "none", gap: 10, overflowX: "auto", paddingBottom: 6, scrollSnapType: "x proximity", scrollPaddingInline: "var(--space-4)" }}
                >
                  {available.map((a) => (
                    <li key={a.id} style={{ flex: "none", width: 168, scrollSnapAlign: "start" }}>
                      <Link
                        href={`/equipment/${a.id}?book=next`}
                        className="card"
                        style={{ padding: 14, gap: 8, height: "100%", borderRadius: 16 }}
                      >
                        <span className="code-badge" style={{ alignSelf: "flex-start", background: "var(--color-ok-100)", color: "var(--color-ok-800)" }}>{a.code}</span>
                        <span style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.25, minHeight: 36 }}>{a.name}</span>
                        <span style={{ fontSize: 12.5, color: "var(--color-ok-800)" }}>{a.until}</span>
                        <span className="btn btn-primary" style={{ marginTop: "auto", minHeight: 40, fontSize: 13, padding: "8px 10px" }}>{bookLabel(a)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {/* desktop: two-column grid */}
                <ul className="hidden md:grid" style={{ listStyle: "none", margin: 0, padding: 0, gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                  {available.map((a) => (
                    <li key={a.id} className="card" style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 18 }}>
                      <span className="code-badge code-badge-lg" style={{ background: "var(--color-ok-100)", color: "var(--color-ok-800)" }}>{a.code}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Link href={`/equipment/${a.id}`} style={{ display: "block", fontWeight: 600, fontSize: 14.5, color: "inherit", textDecoration: "none", lineHeight: 1.3 }}>
                          {a.name}
                        </Link>
                        <div style={{ fontSize: 12.5, color: "var(--color-ok-800)" }}>{a.until}</div>
                      </div>
                      <Link href={`/equipment/${a.id}?book=next`} className="btn btn-primary" aria-label={bookAria(a)} style={{ fontSize: 13.5, padding: "10px 14px" }}>
                        {bookLabel(a)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {busy.length > 0 && (
            <section aria-labelledby="busy-h" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 id="busy-h" style={h2}>{t("dash.busyNow")}</h2>
              {/* phone: one card per instrument */}
              <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: 8 }}>
                {busy.map((b) => (
                  <li key={b.id}>
                    <Link href={`/equipment/${b.id}`} className="card" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 14, minHeight: 56 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontWeight: 600, fontSize: 14 }}>{b.name}</span>
                        <span style={{ display: "block", fontSize: 12.5 }}>
                          {b.who && <span style={{ color: "var(--muted)" }}>{`${b.who} · `}</span>}
                          <span style={{ color: b.kind === "inuse" ? "var(--color-accent-2-800)" : "var(--color-neutral-800)" }}>{b.when}</span>
                        </span>
                      </span>
                      {b.kind === "inuse" && b.pct != null ? (
                        <span aria-hidden style={{ width: 64, height: 6, borderRadius: 3, background: "var(--color-accent-2-200)", overflow: "hidden", flex: "none" }}>
                          <span style={{ display: "block", height: "100%", width: `${b.pct}%`, background: "var(--color-accent-2)" }} />
                        </span>
                      ) : (
                        <Wrench weight="duotone" size={18} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              {/* desktop: one card, a row per instrument */}
              <div className="hidden md:block">
              <ul className="card" style={{ listStyle: "none", margin: 0, padding: "6px 18px", gap: 0, borderRadius: 18 }}>
                {busy.map((b, i) => (
                  <li key={b.id} style={{ borderTop: i ? "1px solid var(--color-neutral-200)" : undefined }}>
                    <Link href={`/equipment/${b.id}`} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 0", color: "inherit", textDecoration: "none" }}>
                      {b.kind === "inuse" ? (
                        <HourglassMedium weight="duotone" size={18} aria-hidden style={{ color: "var(--color-accent-2-700)", flex: "none" }} />
                      ) : (
                        <Wrench weight="duotone" size={18} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
                      )}
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</span>
                        {b.who && <span style={{ fontSize: 13, color: "var(--muted)" }}>{` · ${b.who}`}</span>}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 500, color: b.kind === "inuse" ? "var(--color-accent-2-800)" : "var(--color-neutral-800)", whiteSpace: "nowrap" }}>
                        {b.when}
                      </span>
                      <ArrowRight size={14} aria-hidden style={{ color: "var(--color-neutral-500)", flex: "none" }} />
                    </Link>
                  </li>
                ))}
              </ul>
              </div>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
