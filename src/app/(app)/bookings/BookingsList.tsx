"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarBlank, CheckCircle, PencilSimple, Play, StopCircle, Warning, XCircle } from "@phosphor-icons/react";
import { useBookingActions } from "@/components/now/useBookingActions";

/** A booking pre-formatted on the server (strings only, so this component needs no time-zone code). */
export type BookingRowView = {
  id: string;
  equipmentId: string;
  start: string;
  end: string;
  purpose: string | null;
  day: string;
  /** Day heading: "Today · Mon, Nov 30", "Tomorrow · …", "Thu, Dec 3". */
  when: string;
  /** Plain date: "Fri, Nov 27". */
  date: string;
  range: string;
  name: string;
  code: string;
  loc: string;
  /** The instrument was deactivated (FR-2.3): the booking is kept but flagged. */
  inactive: boolean;
  /** Started and not yet ended (FR-4.6: can be ended early, not cancelled). */
  running: boolean;
  state: "upcoming" | "completed" | "cancelled";
};

type Tab = "upcoming" | "past";

export function BookingsList({ upcoming, past, initialTab }: {
  upcoming: BookingRowView[]; past: BookingRowView[]; initialTab: Tab;
}) {
  const t = useTranslations("my");
  const [tab, setTab] = useState<Tab>(initialTab);
  const actions = useBookingActions<BookingRowView>();

  function chooseTab(next: Tab) {
    setTab(next);
    window.history.replaceState(null, "", next === "past" ? "/bookings?tab=past" : "/bookings");
  }

  const up = upcoming.filter((b) => !actions.restored[b.id]);
  const hasAny = up.length + past.length > 0;
  const groups: { day: string; label: string; items: BookingRowView[] }[] = [];
  for (const b of up) {
    const g = groups.find((x) => x.day === b.day);
    if (g) g.items.push(b);
    else groups.push({ day: b.day, label: b.when, items: [b] });
  }

  const empty = (
    <div className="card" style={{ alignItems: "flex-start", gap: "var(--space-2)", padding: 24, maxWidth: 520 }}>
      <CalendarBlank weight="duotone" size={40} aria-hidden style={{ color: "var(--color-accent)" }} />
      <h2 style={{ margin: 0, fontSize: 20 }}>{t("empty")}</h2>
      <p style={{ fontSize: 15, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("emptyHint")}</p>
      <Link href="/equipment" className="btn btn-primary btn-lg" style={{ marginTop: "var(--space-2)" }}>
        {t("browse")}
        <ArrowRight weight="bold" size={17} aria-hidden />
      </Link>
    </div>
  );

  const dayGroups = (phone: boolean) =>
    groups.map((g) => (
      <section key={g.day} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: phone ? 13 : 14, color: "var(--muted)", fontWeight: 600 }}>{g.label}</h2>
        {g.items.map((b) => (phone ? <PhoneCard key={b.id} b={b} {...actions} /> : <WebCard key={b.id} b={b} {...actions} />))}
      </section>
    ));

  return (
    <>
      {/* ── phone: Upcoming / Past tabs ── */}
      <div className="flex md:hidden" style={{ flexDirection: "column", gap: 16 }}>
        <h1 style={{ fontSize: 26, margin: 0, letterSpacing: "-0.03em" }}>{t("title")}</h1>
        {!hasAny ? (
          empty
        ) : (
          <>
            <div
              role="tablist"
              aria-label={t("show")}
              style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", background: "var(--color-neutral-200)", borderRadius: 14, padding: 4 }}
            >
              {(["upcoming", "past"] as const).map((k) => {
                const on = tab === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    id={`tab-${k}`}
                    aria-selected={on}
                    aria-controls="bookings-panel"
                    onClick={() => chooseTab(k)}
                    style={{
                      minHeight: 44, border: 0, borderRadius: 11, cursor: "pointer", fontSize: 14, fontFamily: "inherit",
                      background: on ? "var(--color-surface)" : "transparent",
                      color: on ? "var(--color-text)" : "var(--color-neutral-800)",
                      fontWeight: on ? 600 : 500,
                      boxShadow: on ? "0 1px 2px rgb(0 0 0 / 0.06)" : undefined,
                    }}
                  >
                    {k === "upcoming" ? t("tabUpcoming", { n: up.length }) : t("past")}
                  </button>
                );
              })}
            </div>
            <div role="tabpanel" id="bookings-panel" aria-labelledby={`tab-${tab}`} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {tab === "upcoming" ? (
                up.length === 0 ? (
                  <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("noUpcoming")}</p>
                ) : (
                  dayGroups(true)
                )
              ) : past.length === 0 ? (
                <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("noPast")}</p>
              ) : (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                  {past.map((b) => (
                    <li key={b.id} className="card" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 16 }}>
                      <PastLines b={b} />
                      <AgainLink b={b} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── desktop: upcoming by day | past column ── */}
      <div className="hidden md:flex" style={{ flexWrap: "wrap", gap: 28, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 32, letterSpacing: "-0.03em" }}>{t("title")}</h1>
            {up.length > 0 && <span style={{ fontSize: 14, color: "var(--muted)", paddingBottom: 5 }}>{t("upcomingCount", { n: up.length })}</span>}
          </div>
          {!hasAny ? empty : up.length === 0 ? <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("noUpcoming")}</p> : dayGroups(false)}
        </div>
        {past.length > 0 && (
          <aside
            aria-labelledby="past-h"
            className="card"
            style={{ flex: "1 1 300px", maxWidth: 360, padding: 18, gap: 4, marginTop: 58 }}
          >
            <h2 id="past-h" style={{ margin: "0 0 8px", fontSize: 16 }}>{t("past")}</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {past.map((b, i) => (
                <li key={b.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 4px", borderTop: i ? "1px solid var(--color-neutral-200)" : undefined }}>
                  <PastLines b={b} />
                  <AgainLink b={b} />
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {actions.toastEl}
    </>
  );
}

type Actions = ReturnType<typeof useBookingActions<BookingRowView>>;
type CardProps = { b: BookingRowView } & Actions;

function PastLines({ b }: { b: BookingRowView }) {
  const t = useTranslations("my");
  const cancelled = b.state === "cancelled";
  const Icon = cancelled ? XCircle : CheckCircle;
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
        <span style={{ whiteSpace: "nowrap" }}>{b.date}</span>
        <span aria-hidden>·</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: cancelled ? "var(--color-neutral-700)" : "var(--color-ok-800)" }}>
          <Icon weight="duotone" size={14} aria-hidden />
          {cancelled ? t("cancelled") : t("done")}
        </span>
      </div>
    </div>
  );
}

function AgainLink({ b }: { b: BookingRowView }) {
  const t = useTranslations("my");
  if (b.inactive) return null;
  return (
    <Link
      href={`/equipment/${b.equipmentId}`}
      className="btn btn-ghost"
      style={{ fontSize: 13, flex: "none" }}
      aria-label={t("againAria", { name: b.name })}
    >
      {t("again")}
    </Link>
  );
}

function InactiveFlag() {
  const t = useTranslations("my");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 6 }}>
      <span className="tag tag-accent-2" style={{ alignSelf: "flex-start" }}>
        <Warning weight="duotone" size={15} aria-hidden />
        {t("deactivated")}
      </span>
      <span style={{ fontSize: 13, color: "var(--muted)", textWrap: "pretty" }}>{t("deactivatedHint")}</span>
    </div>
  );
}

function RunningPill() {
  const t = useTranslations("my");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, padding: "2px 9px", borderRadius: 999, background: "var(--color-accent)", color: "#fff", fontSize: 12, fontWeight: 600 }}>
      <Play weight="fill" size={11} aria-hidden />
      {t("inProgress")}
    </span>
  );
}

function CancelledPill() {
  const t = useTranslations("my");
  return (
    <span className="tag tag-neutral">
      <XCircle weight="duotone" size={15} aria-hidden />
      {t("cancelled")}
    </span>
  );
}

/** Change / Cancel, or End now while running; Undo after a cancel. */
function CardActions({ b, cancelled, busy, cancel, undo, endNow, phone }: CardProps & { phone?: boolean }) {
  const t = useTranslations("my");
  const label = `${b.when} ${b.range}`;
  const size = phone ? { flex: 1, minHeight: 48 } : { fontSize: 13.5 };
  if (cancelled[b.id]) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, ...(phone ? {} : { marginLeft: "auto" }) }}>
        <CancelledPill />
        <button type="button" className="btn btn-ghost" style={phone ? { marginLeft: "auto" } : undefined} disabled={busy === b.id} onClick={() => undo(b)}>
          {t("undo")}
        </button>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: 8 }}>
      {!b.running && !b.inactive && (
        <Link
          href={`/equipment/${b.equipmentId}?edit=${b.id}&date=${b.day}`}
          className="btn btn-soft"
          style={size}
          aria-label={t("editAria", { name: b.name, when: label })}
        >
          <PencilSimple weight="duotone" size={16} aria-hidden />
          {t("edit")}
        </Link>
      )}
      {b.running ? (
        <button type="button" className="btn btn-danger" style={size} disabled={busy === b.id} onClick={() => endNow(b)} aria-label={t("endAria", { name: b.name })}>
          <StopCircle weight="duotone" size={16} aria-hidden />
          {t("endNow")}
        </button>
      ) : (
        <button type="button" className="btn btn-danger" style={size} disabled={busy === b.id} onClick={() => cancel(b)} aria-label={t("cancelAria", { name: b.name, when: label })}>
          <XCircle weight="duotone" size={16} aria-hidden />
          {t("cancel")}
        </button>
      )}
    </div>
  );
}

/** Desktop: one row card per booking. */
function WebCard(props: CardProps) {
  const { b, cancelled } = props;
  const off = !!cancelled[b.id];
  return (
    <div className="card" style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 16, padding: "16px 18px", borderRadius: 18 }}>
      <div aria-hidden style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: b.running ? "var(--color-accent)" : "var(--color-accent-200)" }} />
      <div style={{ minWidth: 112 }}>
        <div className="tabular" style={{ fontWeight: 700, fontSize: 18, letterSpacing: "-0.01em", textDecoration: off ? "line-through" : undefined }}>{b.range}</div>
        {b.running && !off && <RunningPill />}
      </div>
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ fontWeight: 600, fontSize: 15 }}>{b.name}</div>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>{b.loc ? `${b.code} · ${b.loc}` : b.code}</div>
        {b.purpose && <div style={{ fontSize: 13, color: "var(--color-neutral-800)", marginTop: 2 }}>{b.purpose}</div>}
        {b.inactive && !off && <InactiveFlag />}
      </div>
      <CardActions {...props} />
    </div>
  );
}

/** Phone: a card with time, instrument, note, code badge, and full-width actions. */
function PhoneCard(props: CardProps) {
  const { b, cancelled } = props;
  const off = !!cancelled[b.id];
  return (
    <div className="card" style={{ padding: "14px 16px", gap: 10, borderRadius: 18 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tabular" style={{ fontWeight: 700, fontSize: 17, textDecoration: off ? "line-through" : undefined }}>{b.range}</div>
          <div style={{ fontWeight: 500, fontSize: 14 }}>{b.name}</div>
          {(b.purpose || b.loc) && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{b.purpose || b.loc}</div>}
          {b.running && !off && <RunningPill />}
          {b.inactive && !off && <InactiveFlag />}
        </div>
        <span className="code-badge" style={{ background: "var(--color-accent-100)", color: "var(--color-accent-800)" }}>{b.code}</span>
      </div>
      <CardActions {...props} phone />
    </div>
  );
}
