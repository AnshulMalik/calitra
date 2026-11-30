import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { BookingsList, BusyTimes, DailyBars, delta, href, hoursText, Kpis, Panel, PeopleList, pctText, ReportToolbar } from "@/components/reports/parts";
import { requireAdminPage } from "@/lib/session";
import { reportFor } from "@/lib/reports-data";
import { formatDuration, type Locale } from "@/lib/time";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata() {
  const t = await getTranslations("rep");
  return { title: t("title") };
}

/** Reports · one instrument: its hours, busy times, who uses it, and every booking in the period. */
export default async function InstrumentReportPage({ params, searchParams }: PageProps<"/admin/reports/equipment/[id]">) {
  const session = await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("rep");
  const { report: r, period, eqById, userById, tz } = await reportFor(session, sp, locale, { equipmentId: id });
  const e = eqById.get(id);
  if (!e) notFound();
  const query = { p: one(sp.p), d: one(sp.d) };
  const base = `/admin/reports/equipment/${id}`;
  const H = (m: number) => hoursText(m, t);
  const all = r.totals.bookings + r.totals.cancelled;
  const avg = r.totals.bookings ? Math.round(r.list.filter((b) => b.state !== "cancelled").reduce((s, b) => s + (b.end.getTime() - b.start.getTime()), 0) / 60000 / r.totals.bookings / 5) * 5 : 0;
  const kpis = [
    { label: t("kHours"), value: H(r.totals.minutes), ...(await delta(r.totals.minutes / 60, r.prev.minutes / 60, (v) => H(v * 60))) },
    { label: t("kShare"), value: pctText(r.totals.workShare), note: t("kShareHint") },
    { label: t("kBookings"), value: String(r.totals.bookings), note: avg ? t("avgLen", { len: formatDuration(avg, locale) }) : undefined },
    { label: t("kCancelled"), value: String(r.totals.cancelled), note: all ? t("cancelRate", { pct: pctText(r.totals.cancelled / all) }) : undefined },
  ];
  const people = r.byUser
    .map((x) => ({ u: userById.get(x.id), minutes: x.minutes, bookings: x.bookings }))
    .filter((x): x is { u: NonNullable<typeof x.u>; minutes: number; bookings: number } => !!x.u && (x.minutes > 0 || x.bookings > 0));

  return (
    <>
      <AppHeader session={session} back={{ href: href("/admin/reports", query), label: t("title") }} />
      <main className="flex px-4 pt-2 pb-28 md:px-8 md:pt-2 md:pb-10" style={{ flexDirection: "column", gap: 18, maxWidth: 1400, width: "100%", marginInline: "auto" }}>
        <ReportToolbar base={base} period={period} locale={locale} tz={tz} exportHref={href("/api/admin/reports/export", { ...query, equipment: id })}>
          <nav aria-label={t("crumbs")} className="hidden md:flex" style={{ alignItems: "center", gap: 8, fontSize: 14 }}>
            <Link href={href("/admin/reports", query)} style={{ textDecoration: "none", fontWeight: 500 }}>{t("title")}</Link>
            <span aria-hidden style={{ color: "var(--color-neutral-500)" }}>/</span>
            <span style={{ color: "var(--muted)" }}>{t("crumbInstruments")}</span>
            <span aria-hidden style={{ color: "var(--color-neutral-500)" }}>/</span>
            <span aria-current="page" style={{ fontWeight: 600 }}>{e.code}</span>
          </nav>
        </ReportToolbar>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span className="code-badge code-badge-lg" style={{ background: "var(--color-accent-100)", color: "var(--color-accent-800)" }}>{e.code}</span>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 26, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{e.name}</h1>
            <p style={{ margin: "2px 0 0", fontSize: 14, color: "var(--muted)" }}>
              {[e.location, t("slotRange", { a: formatDuration(e.minSlot, locale), b: formatDuration(e.maxSlot, locale) }), e.inactive ? t("deactivated") : ""].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <Kpis items={kpis} />
        <div className="grid md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" style={{ gap: 16, alignItems: "start" }}>
          <Panel title={t("daily")}><DailyBars daily={r.daily} locale={locale} tz={tz} /></Panel>
          <Panel title={t("busiest")}><BusyTimes heat={r.heat} locale={locale} /></Panel>
        </div>
        <div className="grid md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]" style={{ gap: 16, alignItems: "start" }}>
          <Panel title={t("whoUses")}>
            {people.length ? <PeopleList rows={people} base="/admin/reports" query={query} /> : <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{t("none")}</p>}
          </Panel>
          <BookingsList list={r.list} show={sp.show === "upcoming" || sp.show === "cancelled" ? sp.show : "all"} all={sp.all === "1"}
            base={base} query={{ ...query, show: one(sp.show) }} eqById={eqById} userById={userById} column="member" locale={locale} tz={tz} />
        </div>
      </main>
    </>
  );
}
