import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { BookingsList, delta, href, hoursText, InstrumentBars, Kpis, Panel, pctText, ReportToolbar } from "@/components/reports/parts";
import { requireAdminPage } from "@/lib/session";
import { reportFor } from "@/lib/reports-data";
import { isLocale } from "@/i18n/locales";
import type { Locale } from "@/lib/time";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata() {
  const t = await getTranslations("rep");
  return { title: t("title") };
}

/** Reports · one member: the instruments they use, their hours, and every booking in the period. */
export default async function MemberReportPage({ params, searchParams }: PageProps<"/admin/reports/members/[id]">) {
  const session = await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("rep");
  const ta = await getTranslations("adm");
  const { report: r, period, eqById, userById, tz } = await reportFor(session, sp, locale, { userId: id });
  const u = userById.get(id);
  if (!u) notFound();
  const query = { p: one(sp.p), d: one(sp.d) };
  const base = `/admin/reports/members/${id}`;
  const H = (m: number) => hoursText(m, t);
  const all = r.totals.bookings + r.totals.cancelled;
  const me = r.byUser.find((x) => x.id === id);
  const usedEq = r.byEquipment.filter((x) => x.minutes > 0 || x.bookings > 0);
  const top = usedEq[0] ? eqById.get(usedEq[0].id) : undefined;
  const kpis = [
    { label: t("kHours"), value: H(r.totals.minutes), ...(await delta(r.totals.minutes / 60, r.prev.minutes / 60, (v) => H(v * 60))) },
    { label: t("kBookings"), value: String(r.totals.bookings), note: me?.upcoming ? t("upcomingN", { n: me.upcoming }) : undefined },
    { label: t("kInstruments"), value: String(usedEq.length), note: top ? t("mostUsed", { code: top.code }) : undefined },
    { label: t("kCancelled"), value: String(r.totals.cancelled), note: all ? t("cancelRate", { pct: pctText(r.totals.cancelled / all) }) : undefined },
  ];
  // Bars: each instrument's share of this person's booked hours.
  const rows = usedEq
    .map((x) => ({ e: eqById.get(x.id), minutes: x.minutes, workShare: r.totals.minutes ? x.minutes / r.totals.minutes : 0, note: t("nBookings", { n: x.bookings }) }))
    .filter((x): x is { e: NonNullable<typeof x.e>; minutes: number; workShare: number; note: string } => !!x.e);
  const role = u.role === "admin" ? ta("admin") : ta("member");
  const lang = isLocale(u.language) ? ta(`langName.${u.language}`) : u.language;

  return (
    <>
      <AppHeader session={session} back={{ href: href("/admin/reports", query), label: t("title") }} />
      <main className="flex px-4 pt-2 pb-28 md:px-8 md:pt-2 md:pb-10" style={{ flexDirection: "column", gap: 18, maxWidth: 1400, width: "100%", marginInline: "auto" }}>
        <ReportToolbar base={base} period={period} locale={locale} tz={tz} exportHref={href("/api/admin/reports/export", { ...query, member: id })}>
          <nav aria-label={t("crumbs")} className="hidden md:flex" style={{ alignItems: "center", gap: 8, fontSize: 14 }}>
            <Link href={href("/admin/reports", query)} style={{ textDecoration: "none", fontWeight: 500 }}>{t("title")}</Link>
            <span aria-hidden style={{ color: "var(--color-neutral-500)" }}>/</span>
            <span style={{ color: "var(--muted)" }}>{t("crumbMembers")}</span>
            <span aria-hidden style={{ color: "var(--color-neutral-500)" }}>/</span>
            <span aria-current="page" style={{ fontWeight: 600 }}>{u.name}</span>
          </nav>
        </ReportToolbar>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span aria-hidden style={{ width: 52, height: 52, flex: "none", borderRadius: "50%", background: "var(--color-accent-100)", color: "var(--color-accent-700)", display: "grid", placeItems: "center", fontSize: 17, fontWeight: 600 }}>{u.initials}</span>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 26, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{u.name}</h1>
            <p style={{ margin: "2px 0 0", fontSize: 14, color: "var(--muted)", overflowWrap: "anywhere" }}>
              {[role, lang, u.email, u.active ? "" : t("inactiveUser")].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <Kpis items={kpis} />
        <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" style={{ gap: 16, alignItems: "start" }}>
          <Panel title={t("instrumentsUsed")}>
            {rows.length ? (
              <>
                <InstrumentBars rows={rows} base="/admin/reports" query={query} />
                <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{t("shareOfTime", { name: u.name })}</p>
              </>
            ) : <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{t("none")}</p>}
          </Panel>
          <BookingsList list={r.list} show={sp.show === "upcoming" || sp.show === "cancelled" ? sp.show : "all"} all={sp.all === "1"}
            base={base} query={{ ...query, show: one(sp.show) }} eqById={eqById} userById={userById} column="instrument" locale={locale} tz={tz} />
        </div>
      </main>
    </>
  );
}
