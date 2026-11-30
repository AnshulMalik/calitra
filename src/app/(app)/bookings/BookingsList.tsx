"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarBlank, CheckCircle, PencilSimple, Play, StopCircle, Warning, XCircle } from "@phosphor-icons/react";
import { api, errorCode } from "@/lib/client-api";

/** A booking pre-formatted on the server (strings only, so this component needs no time-zone code). */
export type BookingRowView = {
  id: string;
  equipmentId: string;
  start: string;
  end: string;
  purpose: string | null;
  day: string;
  when: string;
  range: string;
  name: string;
  meta: string;
  /** The instrument was deactivated (FR-2.3): the booking is kept but flagged. */
  inactive: boolean;
  /** Started and not yet ended (FR-4.6: can be ended early, not cancelled). */
  running: boolean;
  state: "upcoming" | "completed" | "cancelled";
};

type Toast = { msg: string; undo?: BookingRowView };
const TOAST_MS = 8000;

export function BookingsList({ upcoming, past, initialTab }: {
  upcoming: BookingRowView[]; past: BookingRowView[]; initialTab: "upcoming" | "past";
}) {
  const t = useTranslations("my");
  const tr = useTranslations();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState(initialTab);
  // Cancelled in this session: shown in place, dimmed, with Undo (as in the design).
  const [cancelled, setCancelled] = useState<Record<string, true>>({});
  // Restored with Undo: the old (cancelled) row is hidden; the new booking arrives with the refresh.
  const [restored, setRestored] = useState<Record<string, true>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const refresh = () => startTransition(() => router.refresh());

  function showToast(next: Toast, refreshAfter = false) {
    window.clearTimeout(timer.current);
    setToast(next);
    timer.current = window.setTimeout(() => {
      setToast(null);
      if (refreshAfter) refresh();
    }, TOAST_MS);
  }

  function chooseTab(next: "upcoming" | "past") {
    setTab(next);
    const url = next === "past" ? "/bookings?tab=past" : "/bookings";
    window.history.replaceState(null, "", url);
  }

  async function cancel(b: BookingRowView) {
    setBusy(b.id);
    try {
      await api(`/api/bookings/${b.id}`, { method: "PATCH", body: { action: "cancel" } });
      setCancelled((s) => ({ ...s, [b.id]: true }));
      // Refresh only once the Undo window has passed, so the row stays in place meanwhile.
      showToast({ msg: t("cancelledToast"), undo: b }, true);
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function undo(b: BookingRowView) {
    setBusy(b.id);
    window.clearTimeout(timer.current);
    try {
      // Re-create the same booking (the cancelled one stays in the history).
      await api("/api/bookings", {
        method: "POST",
        body: { equipmentId: b.equipmentId, start: b.start, end: b.end, purpose: b.purpose },
      });
      setRestored((s) => ({ ...s, [b.id]: true }));
      showToast({ msg: t("restored") });
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function endNow(b: BookingRowView) {
    setBusy(b.id);
    try {
      await api(`/api/bookings/${b.id}`, { method: "PATCH", body: { action: "end" } });
      showToast({ msg: t("ended") });
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const up = upcoming.filter((b) => !restored[b.id]);
  const hasAny = up.length + past.length > 0;
  const actions = { cancelled, busy, cancel, undo, endNow };

  const empty = (
    <div className="flex py-[var(--space-8)] md:py-0" style={{ flexDirection: "column", alignItems: "flex-start", gap: "var(--space-2)", maxWidth: 460 }}>
      <CalendarBlank weight="duotone" size={44} aria-hidden style={{ color: "var(--color-neutral-700)" }} />
      <div style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 22 }}>{t("empty")}</div>
      <p style={{ fontSize: 15, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("emptyHint")}</p>
      <Link href="/" className=" btn btn-primary min-h-[52px] text-[16px] px-[var(--space-6)] md:min-h-[44px] md:text-[14px]" style={{ marginTop: "var(--space-2)" }}>
        {t("browse")}
      </Link>
    </div>
  );

  // Phone: one list at a time, grouped by day.
  const list = tab === "upcoming" ? up : past;
  const groups: { day: string; label: string; items: BookingRowView[] }[] = [];
  for (const b of list) {
    const g = groups.find((x) => x.day === b.day);
    if (g) g.items.push(b);
    else groups.push({ day: b.day, label: b.when, items: [b] });
  }

  return (
    <>
      {/* ── phone ── */}
      <div className="flex md:hidden" style={{ flexDirection: "column", gap: "var(--space-4)" }}>
        <h1 style={{ fontSize: 30, margin: 0 }}>{t("title")}</h1>
        {!hasAny ? (
          empty
        ) : (
          <>
            <div className="seg" role="radiogroup" aria-label={t("show")} style={{ display: "flex" }}>
              {(["upcoming", "past"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={tab === k}
                  className="seg-opt"
                  onClick={() => chooseTab(k)}
                  style={{ flex: 1, minHeight: 48, fontSize: 15 }}
                >
                  {t(k)}
                </button>
              ))}
            </div>
            {list.length === 0 && (
              <p style={{ fontSize: 15, color: "var(--muted)", margin: "var(--space-2) 0 0" }}>
                {tab === "upcoming" ? t("noUpcoming") : t("noPast")}
              </p>
            )}
            {groups.map((g) => (
              <section key={g.day} style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                <h2 style={{ fontSize: 15, margin: 0, color: "var(--color-neutral-800)" }}>{g.label}</h2>
                {g.items.map((b) => (
                  <BookingCard key={b.id} b={b} {...actions} />
                ))}
              </section>
            ))}
          </>
        )}
      </div>

      {/* ── desktop ── */}
      <div className=" hidden md:flex" style={{ flexDirection: "column", gap: "var(--space-8)" }}>
        <h1 style={{ fontSize: 36, margin: 0 }}>{t("title")}</h1>
        {!hasAny && empty}
        {up.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <h2 style={{ fontSize: 22, margin: 0 }}>{t("upcoming")}</h2>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t("when")}</th>
                  <th scope="col">{t("instrument")}</th>
                  <th scope="col">{t("purpose")}</th>
                  <th scope="col"><span className="sr-only">{t("actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {up.map((b) => (
                  <UpcomingRow key={b.id} b={b} {...actions} />
                ))}
              </tbody>
            </table>
          </section>
        )}
        {past.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <h2 style={{ fontSize: 22, margin: 0 }}>{t("past")}</h2>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t("when")}</th>
                  <th scope="col">{t("instrument")}</th>
                  <th scope="col">{t("status")}</th>
                  <th scope="col"><span className="sr-only">{t("actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {past.map((b) => (
                  <tr key={b.id} style={{ color: "var(--color-neutral-800)" }}>
                    <td style={{ paddingBlock: "var(--space-3)", whiteSpace: "nowrap" }}>
                      <div style={{ fontSize: 13 }}>{b.when}</div>
                      <div className="tabular" style={{ fontSize: 16 }}>{b.range}</div>
                    </td>
                    <td>
                      <div style={{ fontSize: 15 }}>{b.name}</div>
                      <div style={{ fontSize: 13, color: "var(--muted)" }}>{b.meta}</div>
                    </td>
                    <td><PastStatus cancelled={b.state === "cancelled"} /></td>
                    <td style={{ textAlign: "right" }}>
                      <AgainLink b={b} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      <div aria-live="polite" role="status">
        {toast && (
          <div className="toast">
            <span>{toast.msg}</span>
            {toast.undo && (
              <button type="button" className="btn btn-ghost" disabled={busy === toast.undo.id} onClick={() => undo(toast.undo!)}>
                {t("undo")}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

type Actions = {
  cancelled: Record<string, true>;
  busy: string | null;
  cancel: (b: BookingRowView) => void;
  undo: (b: BookingRowView) => void;
  endNow: (b: BookingRowView) => void;
};

function PastStatus({ cancelled }: { cancelled: boolean }) {
  const t = useTranslations("my");
  const Icon = cancelled ? XCircle : CheckCircle;
  return (
    <span className="tag tag-neutral" style={{ fontSize: 13 }}>
      <Icon weight="duotone" size={15} aria-hidden />
      {cancelled ? t("cancelled") : t("done")}
    </span>
  );
}

function AgainLink({ b }: { b: BookingRowView }) {
  const t = useTranslations("my");
  if (b.inactive) return null;
  return (
    <Link href={`/equipment/${b.equipmentId}`} className="btn btn-ghost" aria-label={t("againAria", { name: b.name })}>
      {t("again")}
    </Link>
  );
}

function InactiveFlag() {
  const t = useTranslations("my");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
      <span className="tag tag-accent-2" style={{ fontSize: 13, alignSelf: "flex-start" }}>
        <Warning weight="duotone" size={15} aria-hidden />
        {t("deactivated")}
      </span>
      <span style={{ fontSize: 13, color: "var(--muted)", textWrap: "pretty" }}>{t("deactivatedHint")}</span>
    </div>
  );
}

function RunningTag() {
  const t = useTranslations("my");
  return (
    <span className="tag tag-accent" style={{ fontSize: 13, alignSelf: "flex-start" }}>
      <Play weight="duotone" size={15} aria-hidden />
      {t("inProgress")}
    </span>
  );
}

/** Phone card. */
function BookingCard({ b, cancelled, busy, cancel, undo, endNow }: { b: BookingRowView } & Actions) {
  const t = useTranslations("my");
  const isCancelled = b.state === "cancelled" || !!cancelled[b.id];
  const isPast = b.state !== "upcoming";
  const label = `${b.when} ${b.range}`;
  return (
    <div className="card" style={{ gap: "var(--space-2)", color: isCancelled || isPast ? "var(--color-neutral-700)" : undefined }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 22, lineHeight: 1.15 }}>{b.range}</span>
        <span style={{ fontSize: 16, lineHeight: 1.3 }}>{b.name}</span>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{b.meta}</span>
        {b.purpose && <span style={{ fontSize: 14, color: "var(--color-neutral-800)", fontStyle: "italic", marginTop: 2 }}>{b.purpose}</span>}
        {!isPast && !isCancelled && b.running && <div style={{ marginTop: 4 }}><RunningTag /></div>}
        {!isPast && !isCancelled && b.inactive && <InactiveFlag />}
      </div>
      {!isPast && !isCancelled && (
        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-1)" }}>
          {!b.running && !b.inactive && (
            <Link
              href={`/equipment/${b.equipmentId}?edit=${b.id}&date=${b.day}`}
              className="btn btn-secondary"
              style={{ minHeight: 48, flex: 1 }}
              aria-label={t("editAria", { name: b.name, when: label })}
            >
              <PencilSimple weight="duotone" size={17} aria-hidden />
              {t("edit")}
            </Link>
          )}
          {b.running ? (
            <button type="button" className="btn btn-secondary" style={{ minHeight: 48, flex: 1 }} disabled={busy === b.id} onClick={() => endNow(b)} aria-label={t("endAria", { name: b.name })}>
              <StopCircle weight="duotone" size={17} aria-hidden />
              {t("endNow")}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" style={{ minHeight: 48, flex: 1 }} disabled={busy === b.id} onClick={() => cancel(b)} aria-label={t("cancelAria", { name: b.name, when: label })}>
              <XCircle weight="duotone" size={17} aria-hidden />
              {t("cancel")}
            </button>
          )}
        </div>
      )}
      {(isPast || isCancelled) && (
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <PastStatus cancelled={isCancelled} />
          {b.state === "upcoming" && isCancelled ? (
            <button type="button" className="btn btn-ghost" style={{ marginLeft: "auto" }} disabled={busy === b.id} onClick={() => undo(b)}>
              {t("undo")}
            </button>
          ) : (
            <span style={{ marginLeft: "auto" }}><AgainLink b={b} /></span>
          )}
        </div>
      )}
    </div>
  );
}

/** Desktop table row for an upcoming booking. */
function UpcomingRow({ b, cancelled, busy, cancel, undo, endNow }: { b: BookingRowView } & Actions) {
  const t = useTranslations("my");
  const isCancelled = !!cancelled[b.id];
  const label = `${b.when} ${b.range}`;
  return (
    <tr style={{ color: isCancelled ? "var(--color-neutral-700)" : undefined }}>
      <td style={{ paddingBlock: "var(--space-3)", whiteSpace: "nowrap" }}>
        <div style={{ fontSize: 13, color: "var(--color-accent-700)" }}>{b.when}</div>
        <div className="tabular" style={{ fontWeight: 600, fontSize: 17 }}>{b.range}</div>
        {b.running && !isCancelled && <div style={{ marginTop: 4 }}><RunningTag /></div>}
      </td>
      <td>
        <div style={{ fontSize: 15 }}>{b.name}</div>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>{b.meta}</div>
        {b.inactive && !isCancelled && <InactiveFlag />}
      </td>
      <td style={{ fontSize: 14, color: "var(--color-neutral-800)", fontStyle: "italic" }}>{b.purpose}</td>
      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        {isCancelled ? (
          <div style={{ display: "inline-flex", gap: "var(--space-2)", alignItems: "center" }}>
            <PastStatus cancelled />
            <button type="button" className="btn btn-ghost" disabled={busy === b.id} onClick={() => undo(b)}>{t("undo")}</button>
          </div>
        ) : (
          <div style={{ display: "inline-flex", gap: "var(--space-1)" }}>
            {!b.running && !b.inactive && (
              <Link href={`/equipment/${b.equipmentId}?edit=${b.id}&date=${b.day}`} className="btn btn-ghost" aria-label={t("editAria", { name: b.name, when: label })}>
                <PencilSimple weight="duotone" size={16} aria-hidden />
                {t("edit")}
              </Link>
            )}
            {b.running ? (
              <button type="button" className="btn btn-ghost" style={{ color: "var(--color-neutral-800)" }} disabled={busy === b.id} onClick={() => endNow(b)} aria-label={t("endAria", { name: b.name })}>
                <StopCircle weight="duotone" size={16} aria-hidden />
                {t("endNow")}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" style={{ color: "var(--color-neutral-800)" }} disabled={busy === b.id} onClick={() => cancel(b)} aria-label={t("cancelAria", { name: b.name, when: label })}>
                <XCircle weight="duotone" size={16} aria-hidden />
                {t("cancel")}
              </button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}
