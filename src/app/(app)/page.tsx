import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarBlank, CaretRight, CheckCircle, Flask, HourglassMedium, SquaresFour, Wrench } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { StatusTag } from "@/components/StatusTag";
import { EquipmentPhoto } from "@/components/EquipmentPhoto";
import { AutoRefresh } from "@/components/dashboard/AutoRefresh";
import { SearchBox } from "@/components/dashboard/SearchBox";
import { requireSession } from "@/lib/session";
import { bookingsBetween, listEquipment, myBookings, toInterval, type ScheduleBooking } from "@/lib/data";
import { liveStatus, nextFreeSlot, toStatusView, type StatusView } from "@/lib/availability";
import { localize, pick, sourceLang } from "@/lib/content";
import { addDays, dayKey, formatRange, formatRelativeDate, formatTime, startOfDay, type Locale } from "@/lib/time";
import type { Equipment } from "@/lib/types";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("equipment") };
}

type StatusFilter = "all" | "available" | "inuse" | "maintenance";
const STATUS_FILTERS: StatusFilter[] = ["all", "available", "inuse", "maintenance"];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFKC").toLowerCase();
/** Language-independent key for a location chip, so ?area= survives a language switch. */
/** Stable across UI languages (used in ?area=): the area in its original language. */
const areaKey = (e: Equipment) => {
  const src = sourceLang(e.translation_meta, "area");
  return localize(e.area, (src ?? "en") as Locale, src).trim();
};

/** Screen 02 · Dashboard: my next bookings + live equipment list (FR-5.2, FR-3.1, FR-3.2). */
export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const session = await requireSession();
  const sp = await searchParams;
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();
  const today = dayKey(now, tz);

  const [equipment, mine] = await Promise.all([
    listEquipment({ includeInactive: true }),
    myBookings(session.user.id, now),
  ]);
  const active = equipment.filter((e) => e.status !== "inactive");
  const todays = active.length
    ? // today plus two days, so "next free" can look past today's last booking
      await bookingsBetween(active.map((e) => e.id), startOfDay(today, tz), startOfDay(addDays(today, 3), tz))
    : [];

  // ── live status per instrument ──
  const byEq = new Map<string, ScheduleBooking[]>();
  for (const b of todays) byEq.set(b.equipmentId, [...(byEq.get(b.equipmentId) ?? []), b]);
  const bookers = new Map(todays.map((b) => [b.userId, b.userName])); // already in the viewer's language
  const rows = active.map((e) => {
    const intervals = (byEq.get(e.id) ?? []).map(toInterval);
    const status = toStatusView(liveStatus(e, intervals, now, tz));
    // FR-3.1: in-use instruments also show their next free slot.
    const nextFree = status.kind === "inuse" ? nextFreeSlot(e, intervals, now, tz, 3)?.start.toISOString() : undefined;
    return {
      e,
      status,
      name: pick(e, "name", locale) || e.code,
      loc: pick(e, "location", locale),
      area: areaKey(e),
      byName: status.userId ? bookers.get(status.userId) : undefined,
      nextFree,
    };
  });

  // ── filters (server-side, from the URL) ──
  const rawStatus = one(sp.status) as StatusFilter;
  const status: StatusFilter = STATUS_FILTERS.includes(rawStatus) ? rawStatus : "all";
  const areas = new Map<string, string>();
  for (const e of active) if (areaKey(e) && !areas.has(areaKey(e))) areas.set(areaKey(e), pick(e, "area", locale));
  const area = areas.has(one(sp.area)) ? one(sp.area) : "";
  const q = one(sp.q).trim();
  const nq = norm(q);
  const items = rows.filter(
    (r) =>
      (status === "all" || r.status.kind === status) &&
      (!area || r.area === area) &&
      // FR-3.2: search matches the name in every language, plus the code.
      (!nq || [...Object.values((r.e.name ?? {}) as Record<string, string>), r.e.code].some((s) => norm(s).includes(nq))),
  );
  const count = (k: StatusView["kind"]) => rows.filter((r) => r.status.kind === k).length;

  const href = (p: { status?: StatusFilter; area?: string }) => {
    const params = new URLSearchParams();
    const s = p.status ?? status;
    const a = p.area ?? area;
    if (s !== "all") params.set("status", s);
    if (a) params.set("area", a);
    if (q) params.set("q", q);
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  };
  const searchBase: Record<string, string> = {};
  if (status !== "all") searchBase.status = status;
  if (area) searchBase.area = area;

  const statusChips = [
    { key: "all" as const, label: t("dash.all"), Icon: SquaresFour },
    { key: "available" as const, label: t("dash.chipAvailable", { n: count("available") }), Icon: CheckCircle },
    { key: "inuse" as const, label: t("dash.chipInuse", { n: count("inuse") }), Icon: HourglassMedium },
    { key: "maintenance" as const, label: t("dash.chipMaint", { n: count("maintenance") }), Icon: Wrench },
  ];
  const areaChips = [{ key: "", label: t("dash.allLoc") }, ...[...areas].map(([key, label]) => ({ key, label }))];

  // ── my upcoming bookings (FR-5.2) ──
  const eqById = new Map(equipment.map((e) => [e.id, e]));
  const upcoming = mine.upcoming.map((b) => {
    const e = eqById.get(b.equipmentId);
    const start = new Date(b.start);
    return {
      id: b.id,
      href: `/equipment/${b.equipmentId}?date=${dayKey(start, tz)}`,
      when: formatRelativeDate(start, now, locale, tz, { today: t("day.today"), tomorrow: t("day.tomorrow") }),
      range: formatRange(start, new Date(b.end), tz),
      name: e ? pick(e, "name", locale) || e.code : "",
      loc: e ? pick(e, "location", locale) : "",
    };
  });

  const live = t("dash.live", { t: formatTime(now, tz) });
  const chipStyle: React.CSSProperties = { whiteSpace: "nowrap", flex: "none", fontSize: 14 };

  return (
    <>
      <AppHeader session={session} />
      <AutoRefresh seconds={60} />
      <main
        className="px-[var(--space-4)] pt-[var(--space-2)] md:px-[var(--space-8)] md:pt-[var(--space-4)]"
        style={{ display: "flex", flexDirection: "column", gap: "var(--space-8)", paddingBottom: "var(--space-8)" }}
      >
        {/* ── My upcoming bookings ── */}
        <section aria-labelledby="up-h" style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
          <div className="flex gap-[var(--space-3)] md:gap-[var(--space-4)]" style={{ alignItems: "baseline" }}>
            <h2 id="up-h" className=" text-[20px] md:text-[22px]" style={{ margin: 0 }}>{t("dash.upcoming")}</h2>
            <Link href="/bookings" className=" ml-auto md:ml-0" style={{ fontSize: 15, whiteSpace: "nowrap", padding: "8px 0" }}>
              {t("dash.seeAll")}
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start", padding: "var(--space-2) 0" }}>
              <CalendarBlank weight="duotone" size={28} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{t("dash.noUp")}</div>
                <div style={{ fontSize: 14, color: "var(--muted)", textWrap: "pretty" }}>{t("dash.noUpHint")}</div>
              </div>
            </div>
          ) : (
            <>
              {/* phone: next two, row cards */}
              <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: "var(--space-3)" }}>
                {upcoming.slice(0, 2).map((b) => (
                  <li key={b.id}>
                    <Link href={b.href} className="card" style={{ flexDirection: "row", alignItems: "center", gap: "var(--space-3)", minHeight: 76 }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 13, color: "var(--color-accent-700)" }}>{b.when}</span>
                        <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 17, lineHeight: 1.25 }}>
                          {b.range} · {b.name}
                        </span>
                        {b.loc && <span style={{ fontSize: 13, color: "var(--muted)" }}>{b.loc}</span>}
                      </div>
                      <CaretRight weight="duotone" size={18} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
                    </Link>
                  </li>
                ))}
              </ul>
              {/* desktop: grid of cards */}
              <ul className=" hidden md:grid" style={{ listStyle: "none", margin: 0, padding: 0, gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "var(--space-3)" }}>
                {upcoming.slice(0, 4).map((b) => (
                  <li key={b.id} style={{ display: "flex" }}>
                    <Link href={b.href} className="card" style={{ gap: 4, flex: 1 }}>
                      <span style={{ fontSize: 13, color: "var(--color-accent-700)" }}>{b.when}</span>
                      <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 22, lineHeight: 1.15 }}>{b.range}</span>
                      <span style={{ fontSize: 15, lineHeight: 1.3 }}>{b.name}</span>
                      {b.loc && <span style={{ fontSize: 13, color: "var(--muted)" }}>{b.loc}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* ── Available now ── */}
        <section aria-labelledby="now-h" className="flex gap-[var(--space-3)] md:gap-[var(--space-4)]" style={{ flexDirection: "column" }}>
          <div className="flex gap-[2px] flex-col md:flex-row md:items-baseline md:gap-[var(--space-4)]" style={{ flexWrap: "wrap" }}>
            <h1 id="now-h" className=" text-[30px] md:text-[36px]" style={{ margin: 0 }}>{t("dash.now")}</h1>
            <span className="flex text-[13px] md:text-[14px]" style={{ color: "var(--muted)", alignItems: "center", gap: 6 }}>
              <span aria-hidden style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--color-accent)" }} />
              {live}
            </span>
          </div>

          {active.length === 0 ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "var(--space-2)", padding: "var(--space-6) 0", maxWidth: 460 }}>
              <Flask weight="duotone" size={44} aria-hidden style={{ color: "var(--color-neutral-700)" }} />
              <div style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 22 }}>{t("dash.noEq")}</div>
              <p style={{ fontSize: 15, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("dash.noEqHint")}</p>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                <div className="flex flex-col gap-[var(--space-2)] md:flex-row md:flex-wrap md:items-center md:gap-x-[var(--space-6)]" style={{ }}>
                  <nav
                    aria-label={t("dash.filterStatus")}
                    className="-mx-[var(--space-4)] px-[var(--space-4)] md:mx-0 md:px-0 md:flex-wrap md:overflow-visible"
                    style={{ display: "flex", gap: "var(--space-2)", overflowX: "auto", paddingBlock: 2 }}
                  >
                    {statusChips.map(({ key, label, Icon }) => (
                      <Link
                        key={key}
                        href={href({ status: key })}
                        replace
                        scroll={false}
                        aria-current={status === key ? "true" : undefined}
                        className={`btn ${status === key ? "btn-primary" : "btn-secondary"}`}
                        style={chipStyle}
                      >
                        <Icon weight="duotone" size={17} aria-hidden />
                        {label}
                      </Link>
                    ))}
                  </nav>
                  {areas.size > 0 && (
                    <nav
                      aria-label={t("dash.filterArea")}
                      className="-mx-[var(--space-4)] px-[var(--space-4)] md:mx-0 md:px-0 md:flex-wrap md:overflow-visible"
                      style={{ display: "flex", gap: "var(--space-2)", overflowX: "auto", paddingBlock: 2 }}
                    >
                      {areaChips.map(({ key, label }) => (
                        <Link
                          key={key || "all"}
                          href={href({ area: key })}
                          replace
                          scroll={false}
                          aria-current={area === key ? "true" : undefined}
                          className={`btn ${area === key ? "btn-primary" : "btn-secondary"}`}
                          style={chipStyle}
                        >
                          {label}
                        </Link>
                      ))}
                    </nav>
                  )}
                </div>
                <div className="flex flex-col md:flex-row md:items-center" style={{ gap: "var(--space-2) var(--space-4)" }}>
                  <SearchBox q={q} base={searchBase} label={t("dash.search")} />
                  <span className="hidden md:inline" aria-live="polite" style={{ fontSize: 14, color: "var(--muted)", marginLeft: "auto" }}>
                    {t("dash.count", { n: items.length })}
                  </span>
                </div>
              </div>

              {items.length === 0 ? (
                <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>
                  {t("dash.noMatch")}{" "}
                  <Link href="/" replace scroll={false}>{t("dash.clear")}</Link>
                </p>
              ) : (
                <>
                  {/* phone: list of cards linking to the detail page */}
                  <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: "var(--space-2)" }}>
                    {items.map((r) => (
                      <li key={r.e.id}>
                        <Link href={`/equipment/${r.e.id}`} className="card" style={{ flexDirection: "row", alignItems: "center", gap: "var(--space-3)", minHeight: 92 }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
                            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 17, lineHeight: 1.25 }}>{r.name}</span>
                            <span style={{ fontSize: 13, color: "var(--muted)" }}>{r.loc ? `${r.e.code} · ${r.loc}` : r.e.code}</span>
                            <div style={{ marginTop: 2 }}>
                              <StatusTag status={r.status} tz={tz} byName={r.byName} nextFree={r.nextFree} />
                            </div>
                          </div>
                          <CaretRight weight="duotone" size={18} aria-hidden style={{ color: "var(--color-neutral-700)", flex: "none" }} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {/* desktop: card grid with photo and Book button */}
                  <ul className=" hidden md:grid" style={{ listStyle: "none", margin: 0, padding: 0, gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: "var(--space-4)" }}>
                    {items.map((r) => (
                      <li key={r.e.id} className="card" style={{ padding: 0, gap: 0, overflow: "hidden" }}>
                        <Link href={`/equipment/${r.e.id}`} tabIndex={-1} aria-hidden>
                          <EquipmentPhoto url={r.e.photo_url} code={r.e.code} alt="" height={120} />
                        </Link>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "var(--space-3)", flex: 1 }}>
                          <Link
                            href={`/equipment/${r.e.id}`}
                            style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 18, lineHeight: 1.25, textWrap: "pretty", color: "inherit", textDecoration: "none" }}
                          >
                            {r.name}
                          </Link>
                          <span style={{ fontSize: 13, color: "var(--muted)" }}>{r.loc ? `${r.e.code} · ${r.loc}` : r.e.code}</span>
                          <div style={{ marginTop: "auto", paddingTop: "var(--space-2)" }}>
                            <StatusTag status={r.status} tz={tz} byName={r.byName} nextFree={r.nextFree} />
                          </div>
                          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "var(--space-1)" }}>
                            {r.status.kind === "maintenance" ? (
                              <span className="btn btn-secondary" aria-disabled="true">{t("dash.book")}</span>
                            ) : (
                              <Link
                                href={`/equipment/${r.e.id}?book=next`}
                                className={`btn ${r.status.kind === "available" ? "btn-primary" : "btn-secondary"}`}
                                aria-label={t("dash.bookAria", { name: r.name })}
                              >
                                {t("dash.book")}
                              </Link>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}
