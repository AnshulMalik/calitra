import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CaretLeft, CaretRight, DownloadSimple } from "@phosphor-icons/react/ssr";
import { HEAT_HOURS, type Period, type Report } from "@/lib/reports";
import type { ReportEquipment, ReportUser } from "@/lib/reports-data";
import { addDays, dayKey, formatDate, formatDayRange, formatDuration, formatRange, zonedToUtc, type Locale } from "@/lib/time";

/* ── formatting ─────────────────────────────────────────────────────────── */

/** 96 h, 2.5 h, 0 h: whole hours once there are 10 or more. */
export function hoursText(minutes: number, t: (k: string, v?: Record<string, string | number>) => string) {
  const h = minutes / 60;
  return t("hours", { h: h >= 10 || Number.isInteger(h) ? Math.round(h) : h.toFixed(1) });
}
export const pctText = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function periodLabel(p: Period, locale: Locale, tz: string): string {
  const last = zonedToUtc(p.endKey, -1, tz);
  if (p.kind === "week") return formatDayRange(p.start, last, locale, tz);
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { timeZone: tz, ...o }).format(d);
  if (p.kind === "month") return f(p.start, { year: "numeric", month: "long" });
  return `${f(p.start, { month: "short" })} – ${f(last, { month: "short", year: "numeric" })}`;
}

/** ?p=…&d=… plus extra params, for links that keep the current view. */
export function href(base: string, params: Record<string, string | undefined>) {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

const card: React.CSSProperties = { background: "var(--color-surface)", borderRadius: 20, boxShadow: "var(--shadow-md)" };

/* ── toolbar: period switch, ‹ period ›, export ──────────────────────────── */

export async function ReportToolbar({ base, period, locale, tz, exportHref, children }: {
  base: string; period: Period; locale: Locale; tz: string; exportHref: string; children?: React.ReactNode;
}) {
  const t = await getTranslations("rep");
  // Switching between week / month / 3 months keeps the period's last day in view (or today, for the current one).
  const d = period.hasNext ? addDays(period.endKey, -1) : undefined;
  const kinds = ["week", "month", "quarter"] as const;
  const arrow = { minHeight: 44, minWidth: 44, display: "grid", placeItems: "center", borderRadius: 12, color: "var(--color-text)" } as const;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {children}
      <div className="md:ml-auto" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <nav aria-label={t("periodLabel")} style={{ display: "flex", gap: 2, background: "var(--color-neutral-200)", padding: 4, borderRadius: 12 }}>
          {kinds.map((k) => {
            const on = period.kind === k;
            return (
              <Link key={k} href={href(base, { p: k === "month" ? undefined : k, d })} aria-current={on ? "page" : undefined}
                style={{ minHeight: 36, display: "inline-flex", alignItems: "center", padding: "0 13px", borderRadius: 9, fontSize: 13.5, textDecoration: "none",
                  fontWeight: on ? 600 : 500, color: on ? "var(--color-text)" : "var(--color-neutral-800)", background: on ? "var(--color-surface)" : "transparent", boxShadow: on ? "var(--shadow-sm)" : "none" }}>
                {t(k)}
              </Link>
            );
          })}
        </nav>
        <div style={{ display: "flex", alignItems: "center", background: "var(--color-surface)", borderRadius: 12, boxShadow: "var(--shadow-sm)" }}>
          <Link href={href(base, { p: period.kind === "month" ? undefined : period.kind, d: period.prevAnchor })} aria-label={t("prev")} style={arrow}>
            <CaretLeft weight="bold" size={16} />
          </Link>
          <span className="tabular" style={{ fontSize: 14, fontWeight: 600, padding: "0 4px", minWidth: 120, textAlign: "center" }}>{periodLabel(period, locale, tz)}</span>
          {period.hasNext ? (
            <Link href={href(base, { p: period.kind === "month" ? undefined : period.kind, d: period.nextAnchor })} aria-label={t("next")} style={arrow}>
              <CaretRight weight="bold" size={16} />
            </Link>
          ) : (
            <span aria-hidden style={{ ...arrow, color: "var(--color-neutral-400)" }}><CaretRight weight="bold" size={16} /></span>
          )}
        </div>
        <a className="btn btn-primary" href={exportHref} download style={{ minHeight: 44 }}>
          <DownloadSimple weight="bold" size={16} aria-hidden />{t("export")}
        </a>
      </div>
    </div>
  );
}

/* ── headline numbers ───────────────────────────────────────────────────── */

export type Kpi = { label: string; value: string; note?: string; good?: boolean };

export function Kpis({ items }: { items: Kpi[] }) {
  return (
    <dl className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 12, margin: 0 }}>
      {items.map((k) => (
        <div key={k.label} style={{ ...card, borderRadius: 18, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 3 }}>
          <dt style={{ fontSize: 13, color: "var(--muted)" }}>{k.label}</dt>
          <dd className="tabular" style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, overflowWrap: "anywhere" }}>{k.value}</dd>
          {k.note && <dd style={{ margin: 0, fontSize: 12.5, fontWeight: 500, color: k.good ? "var(--color-ok-700)" : "var(--muted)" }}>{k.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** "+14 h vs previous" style comparison. */
export async function delta(now: number, before: number, fmt: (v: number) => string) {
  const t = await getTranslations("rep");
  if (Math.round(now) === Math.round(before)) return { note: t("same"), good: false };
  return now > before ? { note: t("up", { v: fmt(now - before) }), good: true } : { note: t("down", { v: fmt(before - now) }), good: false };
}

export function Panel({ title, hint, children, style }: { title: string; hint?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <section style={{ ...card, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12, minWidth: 0, ...style }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>{title}</h2>
        {hint && <span style={{ fontSize: 13, color: "var(--muted)" }}>{hint}</span>}
      </div>
      {children}
    </section>
  );
}

/* ── hours per instrument (bars) ────────────────────────────────────────── */

export async function InstrumentBars({ rows, base, query }: {
  rows: { e: ReportEquipment; minutes: number; workShare: number | null; note?: string }[]; base: string; query: Record<string, string | undefined>;
}) {
  const t = await getTranslations("rep");
  const max = Math.max(1, ...rows.map((r) => r.minutes));
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>
      {rows.map(({ e, minutes, workShare, note }) => (
        <li key={e.id}>
          <Link href={href(`${base}/equipment/${e.id}`, query)} className="grid grid-cols-[56px_minmax(0,1fr)_auto] md:grid-cols-[56px_minmax(0,190px)_minmax(0,1fr)_64px_48px]"
            style={{ gap: "6px 12px", alignItems: "center", padding: "6px 0", color: "inherit", textDecoration: "none", minHeight: 44 }}>
            <span className="code-badge" style={{ height: 32, background: "var(--color-accent-100)", color: "var(--color-accent-800)" }}>{e.code}</span>
            <span style={{ fontSize: 14, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: e.inactive ? "var(--muted)" : undefined }}>
              {e.name}{note && <span style={{ color: "var(--muted)", fontSize: 12.5 }}> · {note}</span>}
            </span>
            <span className="tabular md:hidden" style={{ fontSize: 14, fontWeight: 600 }}>{hoursText(minutes, t)}</span>
            <span className="col-span-3 md:col-span-1" style={{ height: 10, background: "var(--color-neutral-200)", borderRadius: 999, overflow: "hidden" }}>
              <span style={{ display: "block", height: 10, width: `${Math.max(minutes ? 2 : 0, (minutes / max) * 100)}%`, background: "var(--color-accent)", borderRadius: 999 }} />
            </span>
            <span className="tabular hidden md:block" style={{ fontSize: 14, fontWeight: 600, textAlign: "right" }}>{hoursText(minutes, t)}</span>
            <span className="tabular hidden md:block" style={{ fontSize: 13, color: "var(--muted)", textAlign: "right" }}>{pctText(workShare)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ── busiest times (weekday × hour grid) ────────────────────────────────── */

const heatColor = (v: number) =>
  v > 0.75 ? "var(--color-accent-700)" : v > 0.5 ? "var(--color-accent-500)" : v > 0.3 ? "var(--color-accent-400)" : v > 0.08 ? "var(--color-accent-300)" : v > 0 ? "var(--color-accent-200)" : "var(--color-neutral-200)";

export async function BusyTimes({ heat, locale }: { heat: Report["heat"]; locale: Locale }) {
  const t = await getTranslations("rep");
  // Monday 2026-11-23 … Sunday: weekday names in the viewer's language.
  const names = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 23 + i))));
  let peak = { v: 0, d: 0, h: 0 };
  heat.forEach((row, d) => row.forEach((v, h) => { if (v > peak.v) peak = { v, d, h }; }));
  const rel = (v: number) => (peak.v > 0 ? v / peak.v : 0);
  return (
    <>
      <div role="img" aria-label={peak.v > 0 ? t("busiestPeak", { day: names[peak.d], time: `${HEAT_HOURS[peak.h]}:00` }) : t("none")}
        style={{ display: "grid", gridTemplateColumns: `30px repeat(${HEAT_HOURS.length}, minmax(0, 1fr))`, gap: 3, fontSize: 10.5, color: "var(--muted)" }}>
        <span />
        {HEAT_HOURS.map((h) => <span key={h} style={{ textAlign: "center" }}>{h}</span>)}
        {heat.map((row, d) => [
          <span key={`d${d}`} style={{ alignSelf: "center" }}>{names[d]}</span>,
          ...row.map((v, h) => (
            <span key={`${d}-${h}`} title={t("heatCell", { day: names[d], time: `${HEAT_HOURS[h]}:00`, pct: pctText(v) })}
              style={{ height: 20, borderRadius: 4, background: heatColor(rel(v)) }} />
          )),
        ])}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
        {peak.v > 0 ? t("busiestPeak", { day: names[peak.d], time: `${HEAT_HOURS[peak.h]}:00` }) : t("none")}
      </p>
    </>
  );
}

/* ── hours each day (bars) ──────────────────────────────────────────────── */

export async function DailyBars({ daily, locale, tz }: { daily: Report["daily"]; locale: Locale; tz: string }) {
  const t = await getTranslations("rep");
  const max = Math.max(60, ...daily.map((d) => d.minutes));
  const ticks = daily.filter((_, i) => i === 0 || i === daily.length - 1 || (daily.length > 10 ? i % 7 === 0 : true));
  const label = (day: string) => {
    const d = zonedToUtc(day, 12 * 60, tz);
    return locale === "ja" ? `${+day.slice(5, 7)}/${+day.slice(8)}` : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: tz }).format(d);
  };
  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", gap: daily.length > 40 ? 1 : 3, height: 140 }}>
        {daily.map((d) => (
          <span key={d.day} title={`${label(d.day)}: ${hoursText(d.minutes, t)}`}
            style={{ flex: 1, height: `${Math.max(2, (d.minutes / max) * 100)}%`, background: d.minutes / max > 0.66 ? "var(--color-accent)" : "var(--color-accent-400)", borderRadius: "3px 3px 1px 1px", minWidth: 1 }} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--muted)" }}>
        {ticks.map((d) => <span key={d.day}>{label(d.day)}</span>)}
      </div>
    </>
  );
}

/* ── people list ────────────────────────────────────────────────────────── */

export async function PeopleList({ rows, base, query }: {
  rows: { u: ReportUser; minutes: number; bookings: number }[]; base: string; query: Record<string, string | undefined>;
}) {
  const t = await getTranslations("rep");
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {rows.map(({ u, minutes, bookings }) => (
        <li key={u.id}>
          <Link href={href(`${base}/members/${u.id}`, query)} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 46, fontSize: 14, color: "inherit", textDecoration: "none" }}>
            <span aria-hidden style={{ width: 30, height: 30, flex: "none", borderRadius: "50%", background: "var(--color-accent-100)", color: "var(--color-accent-700)", display: "grid", placeItems: "center", fontSize: 11.5, fontWeight: 600 }}>{u.initials}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: u.active ? undefined : "var(--muted)" }}>{u.name}</span>
            <span className="tabular" style={{ color: "var(--muted)", fontSize: 13 }}>{t("nBookings", { n: bookings })}</span>
            <span className="tabular" style={{ fontWeight: 600, minWidth: 48, textAlign: "right" }}>{hoursText(minutes, t)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ── bookings list (the granular level) ─────────────────────────────────── */

export async function BookingsList({ list, show, all, base, query, eqById, userById, column, locale, tz }: {
  list: Report["list"]; show: "all" | "upcoming" | "cancelled"; all: boolean; base: string; query: Record<string, string | undefined>;
  eqById: Map<string, ReportEquipment>; userById: Map<string, ReportUser>;
  /** The varying column: the member on an instrument's page, the instrument on a member's page. */
  column: "member" | "instrument"; locale: Locale; tz: string;
}) {
  const t = await getTranslations("rep");
  const counts = { all: list.length, upcoming: list.filter((b) => b.state === "upcoming").length, cancelled: list.filter((b) => b.state === "cancelled").length };
  const shown = list.filter((b) => show === "all" || b.state === show);
  const visible = all ? shown : shown.slice(0, 12);
  const filters = (["all", "upcoming", "cancelled"] as const).filter((k) => k === "all" || counts[k] > 0);
  const label = { all: "fAll", upcoming: "fUpcoming", cancelled: "fCancelled" } as const;
  const state = {
    done: ["stDone", "tag tag-ok"], upcoming: ["stUpcoming", "tag tag-accent"], now: ["stNow", "tag tag-dark"], cancelled: ["stCancelled", "tag tag-neutral"],
  } as const;
  const when = (b: Report["list"][number]) =>
    dayKey(b.start, tz) === dayKey(new Date(b.end.getTime() - 1), tz)
      ? formatRange(b.start, b.end, tz)
      : `→ ${formatDate(b.end, locale, tz)}`;
  const grid = "grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[120px_110px_minmax(0,1.1fr)_minmax(0,2fr)_104px]";
  return (
    <section style={{ ...card, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 20px 10px", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 17, flex: 1 }}>{t("bookings")}</h2>
        <nav style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {filters.map((k) => (
            <Link key={k} href={href(base, { ...query, show: k === "all" ? undefined : k })} className="chip" aria-current={show === k ? "true" : undefined} style={{ minHeight: 36 }}>
              {t(label[k], { n: counts[k] })}
            </Link>
          ))}
        </nav>
      </div>
      {visible.length === 0 ? (
        <p style={{ margin: 0, padding: "8px 20px 20px", color: "var(--muted)", fontSize: 14 }}>{t("none")}</p>
      ) : (
        <>
          <div className={`${grid} hidden md:grid`} style={{ gap: 12, padding: "8px 20px", fontSize: 12.5, fontWeight: 600, color: "var(--muted)", borderBottom: "1px solid var(--color-neutral-200)" }}>
            <span>{t("colDate")}</span><span>{t("colTime")}</span><span>{column === "member" ? t("colMember") : t("colInstrument")}</span><span>{t("colNote")}</span><span style={{ textAlign: "right" }}>{t("colStatus")}</span>
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {visible.map((b) => {
              const u = userById.get(b.userId);
              const e = eqById.get(b.equipmentId);
              const [stKey, stCls] = state[b.state];
              return (
                <li key={b.id} className={grid} style={{ gap: "2px 12px", padding: "11px 20px", fontSize: 13.5, borderBottom: "1px solid var(--color-neutral-100)", alignItems: "center" }}>
                  <span className="tabular" style={{ fontWeight: 500 }}>{formatDate(b.start, locale, tz)}<span className="md:hidden" style={{ color: "var(--muted)", fontWeight: 400 }}> · {when(b)}</span></span>
                  <span className="tabular hidden md:block">{when(b)}</span>
                  <span className="md:col-start-3 md:row-start-1" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {column === "member"
                      ? <Link href={href(`/admin/reports/members/${b.userId}`, { p: query.p, d: query.d })}>{u?.name ?? "—"}</Link>
                      : <Link href={href(`/admin/reports/equipment/${b.equipmentId}`, { p: query.p, d: query.d })} style={{ fontWeight: 600 }}>{e?.code ?? "—"}</Link>}
                  </span>
                  <span className="hidden md:block" style={{ color: "var(--muted)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.purpose || "—"}</span>
                  <span className="row-start-1 col-start-2 md:row-auto md:col-auto" style={{ textAlign: "right" }}><span className={stCls} style={{ fontSize: 12 }}>{t(stKey)}</span></span>
                </li>
              );
            })}
          </ul>
          {!all && shown.length > visible.length && (
            <Link href={href(base, { ...query, all: "1" })} style={{ padding: "12px 20px", fontSize: 13.5, fontWeight: 600, textDecoration: "none", minHeight: 44, display: "flex", alignItems: "center" }}>
              {t("showAll", { n: shown.length })}
            </Link>
          )}
        </>
      )}
    </section>
  );
}

export const formatLen = formatDuration;
