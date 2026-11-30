import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { BusyTimes, delta, href, hoursText, InstrumentBars, Kpis, Panel, PeopleList, pctText, ReportToolbar } from "@/components/reports/parts";
import { requireAdminPage } from "@/lib/session";
import { reportFor } from "@/lib/reports-data";
import type { Locale } from "@/lib/time";

export async function generateMetadata() {
  const t = await getTranslations("rep");
  return { title: t("title") };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Admin · Reports: the whole lab for a week, month or 3 months. Instruments and members link deeper. */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const session = await requireAdminPage();
  const sp = await searchParams;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("rep");
  const { report: r, period, equipment, userById, eqById, tz } = await reportFor(session, sp, locale);
  const query = { p: one(sp.p), d: one(sp.d) };
  const H = (m: number) => hoursText(m, t);

  const busiest = r.byEquipment.find((x) => x.minutes > 0);
  const busiestEq = busiest ? eqById.get(busiest.id) : undefined;
  const all = r.totals.bookings + r.totals.cancelled;
  const kpis = [
    { label: t("kHours"), value: H(r.totals.minutes), ...(await delta(r.totals.minutes / 60, r.prev.minutes / 60, (v) => H(v * 60))) },
    { label: t("kBookings"), value: String(r.totals.bookings), ...(await delta(r.totals.bookings, r.prev.bookings, (v) => String(v))) },
    { label: t("kBusiest"), value: busiestEq?.code ?? "—", note: busiest ? `${pctText(busiest.workShare)} · ${t("kShareHint")}` : undefined },
    { label: t("kCancelled"), value: String(r.totals.cancelled), note: all ? t("cancelRate", { pct: pctText(r.totals.cancelled / all) }) : undefined },
  ];

  // Every active instrument (even unused ones: that is worth seeing), plus deactivated ones that were used.
  const used = new Map(r.byEquipment.map((x) => [x.id, x]));
  const rows = equipment
    .filter((e) => !e.inactive || (used.get(e.id)?.minutes ?? 0) > 0)
    .map((e) => ({ e, minutes: used.get(e.id)?.minutes ?? 0, workShare: used.get(e.id)?.workShare ?? 0, note: e.inactive ? t("deactivated") : undefined }))
    .sort((a, b) => b.minutes - a.minutes || a.e.code.localeCompare(b.e.code));
  const people = r.byUser
    .map((x) => ({ u: userById.get(x.id), minutes: x.minutes, bookings: x.bookings }))
    .filter((x): x is { u: NonNullable<typeof x.u>; minutes: number; bookings: number } => !!x.u && (x.minutes > 0 || x.bookings > 0))
    .slice(0, 8);

  return (
    <>
      <AppHeader session={session} />
      <main className="flex px-4 pt-2 pb-28 md:px-8 md:pt-2 md:pb-10" style={{ flexDirection: "column", gap: 18, maxWidth: 1400, width: "100%", marginInline: "auto" }}>
        <h1 className="sr-only">{t("title")}</h1>
        <ReportToolbar base="/admin/reports" period={period} locale={locale} tz={tz} exportHref={href("/api/admin/reports/export", query)}>
          <AdminTabs current="reports" />
        </ReportToolbar>
        <Kpis items={kpis} />
        <div className="grid md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" style={{ gap: 16, alignItems: "start" }}>
          <Panel title={t("perInstrument")} hint={t("perInstrumentHint")}>
            {rows.length ? <InstrumentBars rows={rows} base="/admin/reports" query={query} /> : <p style={{ margin: 0, color: "var(--muted)" }}>{t("noneLab")}</p>}
          </Panel>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <Panel title={t("busiest")}><BusyTimes heat={r.heat} locale={locale} /></Panel>
            <Panel title={t("members")}>
              {people.length ? <PeopleList rows={people} base="/admin/reports" query={query} /> : <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{t("none")}</p>}
            </Panel>
          </div>
        </div>
      </main>
    </>
  );
}
