import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CaretRight } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { EquipmentPhoto } from "@/components/EquipmentPhoto";
import { StatusTag } from "@/components/StatusTag";
import type { Session } from "@/lib/session";
import { bookingsBetween, getBooking, getEquipment, listEquipment, toInterval, type ScheduleBooking } from "@/lib/data";
import { inMaintenance, liveStatus, nextFreeSlot, toStatusView, type StatusView } from "@/lib/availability";
import { localize, pick, pickLines, sourceLang } from "@/lib/content";
import { equipmentView } from "@/lib/views";
import {
  addDays,
  addMinutes,
  dayKey,
  floorToStep,
  formatDate,
  formatDuration,
  formatTime,
  startOfDay,
  startOfWeek,
  type Locale,
} from "@/lib/time";
import type { Equipment } from "@/lib/types";
import { EquipmentFilters, type StatusFilter } from "./EquipmentFilters";
import { WorkspaceClient } from "./WorkspaceClient";
import { mergeBookings, type SheetEquipment, type SheetInit } from "./util";

type SP = Record<string, string | string[] | undefined>;
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFKC").toLowerCase();
const FILTERS: StatusFilter[] = ["all", "available", "inuse", "maintenance"];
/** Stable across UI languages (used in ?area=): the area in its original language. */
const areaKey = (e: Equipment) => {
  const src = sourceLang(e.translation_meta, "area");
  return localize(e.area, (src ?? "en") as Locale, src).trim();
};

/**
 * Equipment + booking workspace (FR-3, FR-4), shared by /equipment and
 * /equipment/[id]. URL: ?q= &status= &area= (list filters), ?date= &view=
 * (schedule), ?book=next &start=<ISO> &edit=<bookingId> (booking panel/sheet).
 */
export async function EquipmentWorkspace({ session, sp, id }: { session: Session; sp: SP; id: string | null }) {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const tz = session.lab.timezone;
  const now = new Date();
  const today = dayKey(now, tz);
  const isAdmin = session.user.role === "admin";
  const me = { id: session.user.id, isAdmin };

  // ── list with live status ────────────────────────────────────────────────
  const [all, picked] = await Promise.all([listEquipment(), id ? getEquipment(id) : Promise.resolve(null)]);
  if (id && (!picked || (picked.status === "inactive" && !isAdmin))) notFound();
  const near = all.length ? await bookingsBetween(all.map((e) => e.id), startOfDay(today, tz), startOfDay(addDays(today, 3), tz)) : [];
  const byEq = new Map<string, ScheduleBooking[]>();
  for (const b of near) byEq.set(b.equipmentId, [...(byEq.get(b.equipmentId) ?? []), b]);
  const rows = all.map((e) => {
    const status = toStatusView(liveStatus(e, (byEq.get(e.id) ?? []).map(toInterval), now, tz));
    return { e, status, name: pick(e, "name", locale) || e.code, area: areaKey(e), line: statusLine(status) };
  });

  function statusLine(s: StatusView): string {
    if (s.kind === "maintenance") return s.until ? t("detail.maintUntil", { d: formatDate(new Date(s.until), locale, tz) }) : t("status.maint");
    if (s.kind === "inuse") return t("status.inUseUntil", { t: formatTime(new Date(s.until!), tz) });
    return s.freeUntil ? t("detail.availUntil", { t: formatTime(new Date(s.freeUntil), tz) }) : t("detail.availAllDay");
  }

  // ── filters (server-side, from the URL) ──────────────────────────────────
  const rawStatus = str(sp.status) as StatusFilter;
  const filter: StatusFilter = FILTERS.includes(rawStatus) ? rawStatus : "all";
  const areas = new Map<string, string>();
  for (const r of rows) if (r.area && !areas.has(r.area)) areas.set(r.area, pick(r.e, "area", locale) || r.area);
  const area = areas.has(str(sp.area) ?? "") ? str(sp.area)! : "";
  const q = (str(sp.q) ?? "").trim();
  const nq = norm(q);
  const scoped = rows.filter((r) => (!area || r.area === area) && (!nq || norm(r.name).includes(nq) || norm(r.e.code).includes(nq)));
  const items = scoped.filter((r) => filter === "all" || r.status.kind === filter);
  const counts = {
    all: scoped.length,
    available: scoped.filter((r) => r.status.kind === "available").length,
    inuse: scoped.filter((r) => r.status.kind === "inuse").length,
    maintenance: scoped.filter((r) => r.status.kind === "maintenance").length,
  };

  // Links keep the filters (and the schedule's date/view) when switching instrument.
  const keep = new URLSearchParams();
  for (const k of ["q", "status", "area", "date", "view"]) {
    const v = str(sp[k]);
    if (v) keep.set(k, v);
  }
  const keepQs = keep.toString();
  const listQs = new URLSearchParams([...keep].filter(([k]) => k === "q" || k === "status" || k === "area")).toString();
  const eqHref = (eid: string) => `/equipment/${eid}${keepQs ? `?${keepQs}` : ""}`;

  const eq = picked ?? items[0]?.e ?? null;
  const tone = (k: StatusView["kind"]) =>
    k === "available"
      ? { bg: "var(--color-ok-100)", fg: "var(--color-ok-800)" }
      : k === "inuse"
        ? { bg: "var(--color-accent-2-100)", fg: "var(--color-accent-2-800)" }
        : { bg: "var(--color-neutral-200)", fg: "var(--color-neutral-800)" };

  const filters = (
    <EquipmentFilters q={q} status={filter} area={area} areas={[...areas].map(([key, label]) => ({ key, label }))} counts={counts} />
  );
  const empty = (
    <div style={{ padding: "18px 6px", display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
      <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{t("detail.noMatch")}</p>
      <Link href={eq && id ? `/equipment/${eq.id}` : "/equipment"} style={{ fontSize: 14, fontWeight: 600, minHeight: 44, display: "inline-flex", alignItems: "center" }}>
        {t("detail.clear")}
      </Link>
    </div>
  );
  const list = (
    <section
      aria-label={t("detail.instruments")}
      className="flex flex-col gap-2.5 md:gap-1.5 md:rounded-[20px] md:bg-surface md:p-3.5 md:shadow-[var(--shadow-md)]"
    >
      {id ? (
        <h2 className="sr-only">{t("nav.equipment")}</h2>
      ) : (
        <h1 className="md:sr-only" style={{ fontSize: 26, margin: "4px 0 4px" }}>{t("nav.equipment")}</h1>
      )}
      <div className="md:mb-1 md:border-b md:border-neutral-200 md:pb-2.5">{filters}</div>
      {items.length === 0 && empty}
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }} className="flex flex-col gap-2 md:gap-0.5">
        {items.map((r) => {
          const sel = eq?.id === r.e.id;
          const c = tone(r.status.kind);
          const loc = pick(r.e, "location", locale);
          return (
            <li key={r.e.id}>
              <Link
                href={eqHref(r.e.id)}
                aria-current={sel ? "page" : undefined}
                className={`flex items-center gap-3 rounded-[16px] bg-surface p-3 shadow-[var(--shadow-sm)] hover:bg-neutral-100 md:rounded-[14px] md:p-2.5 md:shadow-none ${sel ? "md:bg-field" : "md:bg-transparent"}`}
                style={{ textDecoration: "none", color: "inherit" }}
              >
                {/* Without an id, the first match is selected on the web only (phones show the plain list). */}
                <span
                  className={`code-badge ${sel && !id ? "md:bg-accent! md:text-white!" : ""}`}
                  aria-hidden
                  style={{ background: sel && id ? "var(--color-accent)" : c.bg, color: sel && id ? "#fff" : c.fg }}
                >
                  {r.e.code}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 600, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
                  <span className="tabular" style={{ display: "block", fontSize: 12.5, color: c.fg, marginTop: 1 }}>
                    {r.line}
                    <span className="md:hidden" style={{ color: "var(--muted)" }}>{loc ? ` · ${loc}` : ""}</span>
                  </span>
                </span>
                <CaretRight size={16} weight="bold" aria-hidden className="md:hidden" style={{ color: "var(--muted)", flex: "none" }} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const header = <AppHeader session={session} back={id ? { href: `/equipment${listQs ? `?${listQs}` : ""}`, label: t("detail.back") } : undefined} />;

  if (!eq) {
    return (
      <>
        {header}
        <main className="grid gap-[18px] px-4 pb-8 md:grid-cols-[minmax(240px,280px)_minmax(0,1fr)] md:items-start md:px-7 md:pt-1">
          {list}
          <div className="hidden md:block">
            <div className="card" style={{ padding: 28 }}>
              <p style={{ margin: 0, color: "var(--muted)" }}>{t("detail.noMatch")}</p>
            </div>
          </div>
        </main>
      </>
    );
  }

  // ── the selected instrument ──────────────────────────────────────────────
  const horizon = Math.min(14, eq.advance_days ?? 14);
  const upcoming = await bookingsBetween([eq.id], startOfDay(today, tz), addMinutes(now, (horizon + 1) * 1440));
  const upcomingIv = upcoming.map(toInterval);

  let initialSheet: SheetInit | null = null;
  const editId = str(sp.edit);
  const startParam = str(sp.start);
  if (editId) {
    const b = await getBooking(editId);
    if (b && b.equipmentId === eq.id && b.status === "confirmed" && new Date(b.end) > now && (b.userId === me.id || isAdmin)) {
      initialSheet = { mode: "edit", booking: b };
    }
  } else if (startParam && !isNaN(Date.parse(startParam))) {
    const s = floorToStep(new Date(startParam), eq.slot_step_minutes, tz);
    initialSheet = { mode: "new", start: s.toISOString(), end: addMinutes(s, eq.min_slot_minutes).toISOString() };
  }
  const next = nextFreeSlot(eq, upcomingIv.filter((b) => b.end > floorToStep(now, eq.slot_step_minutes, tz)), now, tz);
  if (!initialSheet && str(sp.book) === "next" && next) {
    initialSheet = { mode: "new", start: next.start.toISOString(), end: next.end.toISOString() };
  }

  const dateParam = str(sp.date);
  const date =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && !isNaN(Date.parse(dateParam))
      ? dateParam
      : initialSheet
        ? dayKey(new Date(initialSheet.mode === "edit" ? initialSheet.booking.start : initialSheet.start), tz)
        : today;
  const viewParam = str(sp.view);
  const view = viewParam === "day" || viewParam === "week" ? viewParam : null;
  const weekStart = session.user.week_start === "sun" ? "sun" : "mon";
  const wk = startOfWeek(date, weekStart);
  const week = await bookingsBetween([eq.id], startOfDay(wk, tz), startOfDay(addDays(wk, 7), tz));
  const bookings = mergeBookings(upcoming, week);

  const status = toStatusView(liveStatus(eq, upcomingIv, now, tz));
  const holder = status.kind === "inuse" ? upcoming.find((b) => b.userId === status.userId && new Date(b.start) <= now && new Date(b.end) > now) : undefined;
  const byName = holder ? t("status.by", { n: holder.userId === me.id ? t("detail.you") : holder.userName }) : undefined;
  const maint = inMaintenance(eq, now) ? { until: eq.maintenance_until } : null;

  const v = equipmentView(eq, locale);
  const notes = pickLines(eq, "usage_notes", locale);
  const where = [v.location, v.area && v.area !== v.location ? v.area : ""].filter(Boolean).join(" · ");
  const pills = [
    t("detail.range", { a: formatDuration(eq.min_slot_minutes, locale), b: formatDuration(eq.max_slot_minutes, locale) }),
    ...(eq.advance_days != null ? [t("detail.adv", { n: eq.advance_days })] : []),
  ];
  // Status tag: StatusTag's own sub-line for in use / maintenance; ours for available.
  const statusTag = (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
      <StatusTag status={status} tz={tz} byName={byName} showSub={status.kind !== "available"} />
      {status.kind === "available" && (
        <span className="tabular" style={{ fontSize: 13, color: "var(--muted)" }}>
          {status.freeUntil ? t("detail.untilT", { t: formatTime(new Date(status.freeUntil), tz) }) : t("detail.restOfDay")}
        </span>
      )}
    </span>
  );

  const headerCard = (
    <div className="card" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 18, padding: "18px 20px" }}>
      <EquipmentPhoto url={v.photo_url} code={v.code} alt={v.name} height={64} style={{ width: 84, borderRadius: 14, flex: "none", padding: "4px 8px" }} />
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{[v.code, v.model, where].filter(Boolean).join(" · ")}</div>
        <h1 style={{ margin: "2px 0 6px", fontSize: 22, textWrap: "pretty" }}>{v.name}</h1>
        {statusTag}
        {maint && v.maintenance_note && <p style={{ fontSize: 13, margin: "6px 0 0", color: "var(--color-neutral-800)" }}>{v.maintenance_note}</p>}
      </div>
      <ul aria-label={t("detail.rules")} style={{ display: "flex", gap: 6, flexWrap: "wrap", listStyle: "none", margin: 0, padding: 0 }}>
        {pills.map((p) => (
          <li key={p} style={{ padding: "6px 11px", borderRadius: 999, background: "var(--color-field)", fontSize: 12.5, color: "var(--color-neutral-800)" }}>{p}</li>
        ))}
      </ul>
      {notes.length > 0 && (
        <section aria-labelledby="usage-notes" style={{ flex: "1 1 100%", borderTop: "1px solid var(--color-neutral-200)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 id="usage-notes" style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", margin: 0, letterSpacing: 0, fontFamily: "var(--font-body)" }}>{t("detail.usageNotes")}</h2>
          <ul style={{ margin: 0, paddingLeft: "1.2em", display: "flex", flexDirection: "column", gap: 4, fontSize: 13.5, color: "var(--color-neutral-800)", lineHeight: 1.5 }}>
            {notes.slice(0, 3).map((n, i) => <li key={i}>{n}</li>)}
          </ul>
          {notes.length > 3 && (
            <details>
              <summary style={{ cursor: "pointer", color: "var(--color-accent)", fontWeight: 600, fontSize: 13.5, minHeight: 44, display: "flex", alignItems: "center" }}>
                {t("detail.showAll", { n: notes.length })}
              </summary>
              <ul style={{ margin: 0, paddingLeft: "1.2em", display: "flex", flexDirection: "column", gap: 4, fontSize: 13.5, color: "var(--color-neutral-800)", lineHeight: 1.5 }}>
                {notes.slice(3).map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  );

  const phoneTop = (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "0 2px" }}>
      <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{[v.code, where].filter(Boolean).join(" · ")}</div>
      <h1 style={{ margin: "0 0 6px", fontSize: 24, textWrap: "pretty" }}>{v.name}</h1>
      {statusTag}
      {maint && v.maintenance_note && <p style={{ fontSize: 13, margin: "4px 0 0", color: "var(--color-neutral-800)" }}>{v.maintenance_note}</p>}
    </div>
  );

  const sheetEq: SheetEquipment = {
    id: eq.id,
    code: eq.code,
    name: v.name,
    location: v.location,
    status: eq.status,
    maintenance_until: eq.maintenance_until,
    min_slot_minutes: eq.min_slot_minutes,
    max_slot_minutes: eq.max_slot_minutes,
    slot_step_minutes: eq.slot_step_minutes,
    advance_days: eq.advance_days,
  };

  return (
    <>
      {header}
      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <WorkspaceClient
          key={eq.id}
          eq={sheetEq}
          tz={tz}
          me={me}
          weekStart={weekStart}
          nowIso={now.toISOString()}
          date={date}
          view={view}
          bookings={bookings}
          nextFree={eq.status === "inactive" || !next ? null : { start: next.start.toISOString(), end: next.end.toISOString() }}
          maintenance={maint}
          initialSheet={initialSheet}
          notes={notes}
          horizon={horizon}
          listOnPhone={!id}
          list={list}
          header={headerCard}
          phoneTop={phoneTop}
        />
      </main>
    </>
  );
}
