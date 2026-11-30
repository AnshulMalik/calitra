"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarBlank,
  CheckCircle,
  Clock,
  HourglassMedium,
  Minus,
  NotePencil,
  Plus,
  Warning,
  X,
} from "@phosphor-icons/react";
import type { ScheduleBooking } from "@/lib/data";
import type { ErrorCode } from "@/lib/types";
import { validateBooking } from "@/lib/availability";
import { api, errorCode } from "@/lib/client-api";
import {
  addDays,
  addMinutes,
  dayKey,
  formatDate,
  formatDuration,
  formatMinutes,
  formatRange,
  formatTime,
  minutesOfDay,
  zonedToUtc,
  type Locale,
} from "@/lib/time";
import { bookerName, dayBounds, durationPresets, mergeBookings, toInterval, type Me, type SheetEquipment, type SheetInit } from "./util";
import { useIsPhone, useNow } from "./hooks";

export type SheetPhase = "form" | "done" | "saved" | "cancelled" | "ended";

type Props = {
  eq: SheetEquipment;
  tz: string;
  me: Me;
  /** Bookings already loaded by the page (any days); the sheet refreshes the selected day itself. */
  bookings: ScheduleBooking[];
  init: SheetInit;
  /** Controlled range (ISO). */
  start: string;
  end: string;
  onRangeChange: (start: string, end: string) => void;
  /** Phone calendar: non-modal compact sheet so the draft block stays visible. */
  docked?: boolean;
  onPhase?: (p: SheetPhase) => void;
  /** Server data changed: the page should refresh (router.refresh). */
  onChanged: () => void;
  onClose: () => void;
};

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Booking sheet (FR-4.1–4.6): new booking, or edit / cancel / end-early of an
 * own booking. Bottom sheet on phones, modal on desktop. Validates live
 * against the loaded day’s bookings with the client mirror of the DB rules.
 */
export function BookingSheet(props: Props) {
  const { eq, tz, me, init, onRangeChange, onChanged, onClose, docked = false } = props;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const phone = useIsPhone();
  const now = useNow();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const editing = init.mode === "edit" ? init.booking : null;
  const s = useMemo(() => new Date(props.start), [props.start]);
  const e = useMemo(() => new Date(props.end), [props.end]);
  const len = Math.round((+e - +s) / 60_000);
  const step = eq.slot_step_minutes;
  const day = dayKey(s, tz);

  const [phase, setPhaseState] = useState<SheetPhase>("form");
  const [purpose, setPurpose] = useState(editing?.purpose ?? "");
  const [noteOpen, setNoteOpen] = useState(!!editing?.purpose);
  const [busy, setBusy] = useState(false);
  const [apiErr, setApiErr] = useState<ErrorCode | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [dropped, setDropped] = useState<string[]>([]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [fetched, setFetched] = useState<{ day: string; list: ScheduleBooking[] } | null>(null);
  const [reload, setReload] = useState(0);

  const { onPhase } = props;
  const setPhase = useCallback(
    (p: SheetPhase) => {
      setPhaseState(p);
      onPhase?.(p);
    },
    [onPhase],
  );

  // Fresh availability for the selected day (+1 for bookings past midnight).
  useEffect(() => {
    let off = false;
    api<{ bookings: ScheduleBooking[] }>(`/api/equipment/${eq.id}/schedule?from=${day}&days=2`)
      .then((r) => !off && setFetched({ day, list: r.bookings }))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [eq.id, day, reload]);

  const others = useMemo(() => {
    let base = props.bookings;
    if (fetched && fetched.day === day) {
      const w0 = dayBounds(day, tz).start;
      const w1 = dayBounds(addDays(day, 1), tz).end;
      base = mergeBookings(
        base.filter((b) => !(new Date(b.start) < w1 && new Date(b.end) > w0)),
        fetched.list,
      );
    }
    return base.filter((b) => b.id !== editing?.id && b.id !== createdId && !dropped.includes(b.id));
  }, [props.bookings, fetched, day, tz, editing?.id, createdId, dropped]);

  const running = !!editing && new Date(editing.start) <= now && new Date(editing.end) > now;
  const problem = phase === "form" && !running ? validateBooking(eq, s, e, now, tz, others.map(toInterval)) : null;
  const conflictBooking = problem?.conflict ? others.find((b) => b.id === problem.conflict!.id) : undefined;

  // ── focus, Escape, focus trap ────────────────────────────────────────────
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      if (prev && document.contains(prev)) prev.focus();
    };
  }, []);
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busyRef.current) {
        ev.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const modal = !(docked && phone);
  useEffect(() => {
    if (!modal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [modal]);
  const trap = (ev: React.KeyboardEvent) => {
    if (!modal || ev.key !== "Tab" || !dialogRef.current) return;
    const els = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!els.length) return;
    const first = els[0];
    const last = els[els.length - 1];
    if (ev.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  };

  // ── range changes ────────────────────────────────────────────────────────
  const setRange = (ns: Date, ne: Date) => {
    setApiErr(null);
    onRangeChange(ns.toISOString(), ne.toISOString());
  };
  const setEnd = (ne: Date) => setRange(s, ne);
  const setLen = (m: number) => setRange(s, addMinutes(s, m));
  const setDay = (k: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
    const ns = zonedToUtc(k, minutesOfDay(s, tz), tz);
    setRange(ns, addMinutes(ns, len));
  };
  const setStartMin = (m: number) => {
    const ns = zonedToUtc(day, m, tz);
    setRange(ns, addMinutes(ns, len));
  };

  // ── labels ───────────────────────────────────────────────────────────────
  const multiDay = dayKey(addMinutes(e, -1), tz) !== day;
  const endText =
    multiDay && !(minutesOfDay(e, tz) === 0 && dayKey(e, tz) === addDays(day, 1))
      ? `${formatDate(e, locale, tz)} ${formatTime(e, tz)}`
      : formatRange(s, e, tz).split("–")[1];
  const rangeLabel = multiDay ? `${formatTime(s, tz)}–${endText}` : formatRange(s, e, tz);
  const dateLabel = formatDate(s, locale, tz);
  const durLabel = formatDuration(len, locale);
  const maxLabel = formatDuration(eq.max_slot_minutes, locale);
  const presets = durationPresets(eq);
  const today = dayKey(now, tz);
  const maxDay = eq.advance_days != null ? dayKey(addMinutes(now, eq.advance_days * 1440), tz) : undefined;

  let problemMsg: string | null = null;
  let fix: { label: string; to: Date } | null = null;
  if (problem) {
    if (problem.code === "BOOKING_CONFLICT" && problem.conflict) {
      const c = problem.conflict;
      const r = formatRange(c.start, c.end, tz);
      problemMsg =
        c.userId === me.id || !conflictBooking
          ? t("book.conflictMine", { r })
          : t("book.conflict", { n: bookerName(conflictBooking, locale), r });
      if (c.start > s && (+c.start - +s) / 60_000 >= eq.min_slot_minutes) {
        fix = { label: t("book.fix", { t: formatTime(c.start, tz) }), to: c.start };
      }
      if (c.userId !== me.id && !conflictBooking) problemMsg = t("errors.BOOKING_CONFLICT");
    } else if (problem.code === "BOOKING_TOO_LONG") {
      problemMsg = t("book.overMax", { x: maxLabel });
    } else {
      problemMsg = t(`errors.${problem.code}`);
    }
  }
  const blocked = !!problem || busy;

  // ── actions ──────────────────────────────────────────────────────────────
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setApiErr(null);
    try {
      await fn();
    } catch (err) {
      setApiErr(errorCode(err));
      setReload((x) => x + 1); // NFR-5: refresh availability after a failure
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    if (blocked) return;
    void run(async () => {
      if (editing) {
        await api(`/api/bookings/${editing.id}`, {
          method: "PATCH",
          body: { start: s.toISOString(), end: e.toISOString(), purpose: purpose.trim() || null },
        });
        setPhase("saved");
      } else {
        const r = await api<{ booking: { id: string } }>("/api/bookings", {
          body: { equipmentId: eq.id, start: s.toISOString(), end: e.toISOString(), purpose: purpose.trim() || null },
        });
        setCreatedId(r.booking.id);
        setPhase("done");
      }
      onChanged();
    });
  };
  const undo = () =>
    void run(async () => {
      if (!createdId) return;
      // A booking in the running slot has already started: the database only
      // allows ending it early (FR-4.6), not cancelling it.
      const started = s <= new Date();
      await api(`/api/bookings/${createdId}`, { method: "PATCH", body: { action: started ? "end" : "cancel" } });
      setDropped((d) => [...d, createdId]);
      setCreatedId(null);
      setPhase("form");
      onChanged();
    });
  const cancelBooking = () =>
    void run(async () => {
      if (!editing) return;
      await api(`/api/bookings/${editing.id}`, { method: "PATCH", body: { action: "cancel" } });
      setPhase("cancelled");
      onChanged();
    });
  const endNow = () =>
    void run(async () => {
      if (!editing) return;
      await api(`/api/bookings/${editing.id}`, { method: "PATCH", body: { action: "end" } });
      setPhase("ended");
      onChanged();
    });

  // ── pieces ───────────────────────────────────────────────────────────────
  const closeBtn = (
    <button type="button" className="btn btn-icon" aria-label={t("common.close")} onClick={onClose} style={{ flex: "none" }}>
      <X size={20} weight="duotone" />
    </button>
  );

  const alert = (msg: string, withFix?: typeof fix) => (
    <div
      role="alert"
      style={{
        display: "flex", gap: "var(--space-2)", alignItems: "flex-start", color: "var(--color-accent-2-800)",
        background: "var(--color-accent-2-100)", padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-md)",
      }}
    >
      <Warning size={20} weight="duotone" style={{ flex: "none", marginTop: 1 }} aria-hidden />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, fontSize: 14, lineHeight: 1.45 }}>
        <span>{msg}</span>
        {withFix && (
          <button type="button" className="btn btn-ghost" onClick={() => setEnd(withFix.to)} style={{ padding: "4px 0", minHeight: 44, color: "var(--color-accent-700)" }}>
            {withFix.label}
          </button>
        )}
      </div>
    </div>
  );

  const messages = (
    <>
      {apiErr && alert(t(`errors.${apiErr}`))}
      {!apiErr && problemMsg && alert(problemMsg, fix)}
    </>
  );

  const okLine = !problem && !apiErr && (
    <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", color: "var(--color-accent-700)", fontSize: 14 }}>
      <CheckCircle size={18} weight="duotone" aria-hidden />
      {t("book.ok", { x: maxLabel })}
    </div>
  );

  const stepper = (size: number) => ({
    minus: (
      <button type="button" className="btn btn-secondary" aria-label={t("book.earlier")} title={t("book.earlier")} onClick={() => setLen(len - step)} disabled={len - step < eq.min_slot_minutes || busy} style={{ width: size, minHeight: size, flex: "none", padding: 0 }}>
        <Minus size={22} weight="duotone" />
      </button>
    ),
    plus: (
      <button type="button" className="btn btn-secondary" aria-label={t("book.later")} title={t("book.later")} onClick={() => setLen(len + step)} disabled={len >= eq.max_slot_minutes + step || busy} style={{ width: size, minHeight: size, flex: "none", padding: 0 }}>
        <Plus size={22} weight="duotone" />
      </button>
    ),
  });

  const presetBtns = (big: boolean) =>
    presets.map((m) => (
      <button
        key={m}
        type="button"
        className={m === len ? "btn btn-primary" : "btn btn-secondary"}
        aria-pressed={m === len}
        onClick={() => setLen(m)}
        disabled={busy}
        style={big ? { minHeight: 48, flex: "none", fontSize: 15, paddingInline: 18 } : { minHeight: 44, flex: "1 1 auto", fontSize: 14 }}
      >
        {formatDuration(m, locale)}
      </button>
    ));

  const startOptions = useMemo(() => {
    const out: number[] = [];
    for (let m = 0; m < 1440; m += step) out.push(m);
    return out;
  }, [step]);
  const startMin = minutesOfDay(s, tz);

  const dateStartFields = (h: number) => (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr)", gap: "var(--space-3)" }}>
      <div className="field">
        <label htmlFor={`${titleId}-date`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <CalendarBlank size={16} weight="duotone" aria-hidden style={{ color: "var(--color-accent-700)" }} />
          {t("book.date")}
        </label>
        <input id={`${titleId}-date`} type="date" className="input tabular" value={day} min={today} max={maxDay} onChange={(ev) => setDay(ev.target.value)} disabled={busy} style={{ minHeight: h }} />
      </div>
      <div className="field">
        <label htmlFor={`${titleId}-start`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Clock size={16} weight="duotone" aria-hidden style={{ color: "var(--color-accent-700)" }} />
          {t("book.start")}
        </label>
        <select id={`${titleId}-start`} className="input tabular" value={startMin} onChange={(ev) => setStartMin(Number(ev.target.value))} disabled={busy} style={{ minHeight: h }}>
          {!startOptions.includes(startMin) && <option value={startMin}>{formatMinutes(startMin)}</option>}
          {startOptions.map((m) => (
            <option key={m} value={m}>{formatMinutes(m)}</option>
          ))}
        </select>
      </div>
    </div>
  );

  const purposeInput = (autoFocus: boolean) => (
    <div className="field">
      <label htmlFor={`${titleId}-purpose`} className={phone ? "sr-only" : undefined}>{t("book.purpose")}</label>
      <input
        id={`${titleId}-purpose`}
        className="input"
        style={{ minHeight: 48, fontSize: 16 }}
        placeholder={t("book.purposePh")}
        value={purpose}
        maxLength={500}
        autoFocus={autoFocus}
        onChange={(ev) => setPurpose(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === "Enter" && !ev.nativeEvent.isComposing) {
            ev.preventDefault();
            submit();
          }
        }}
      />
    </div>
  );

  const primaryLabel = busy ? t("book.working") : editing ? t("book.save") : t("book.btn");

  const cancelRow = editing && (
    confirmCancel ? (
      <div role="group" aria-label={t("book.cancelConfirm")} style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("book.cancelConfirm")}</span>
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-danger" onClick={cancelBooking} disabled={busy} style={{ flex: "1 1 auto", minHeight: 52 }}>{t("book.cancelYes")}</button>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmCancel(false)} disabled={busy} style={{ flex: "1 1 auto", minHeight: 52 }}>{t("book.keep")}</button>
        </div>
      </div>
    ) : (
      <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirmCancel(true)} disabled={busy} style={{ minHeight: 52 }}>
        {t("book.cancelBooking")}
      </button>
    )
  );

  // ── layouts ──────────────────────────────────────────────────────────────
  let body: React.ReactNode;
  const title = editing ? t("book.editTitle") : t("book.title");

  if (phase !== "form") {
    const heading =
      phase === "done" ? t("book.done") : phase === "saved" ? t("book.saved") : phase === "cancelled" ? t("book.cancelled") : t("book.ended");
    const sub =
      phase === "done" ? t("book.doneSub") : phase === "saved" ? t("book.savedSub") : phase === "cancelled" ? t("book.cancelledSub") : t("book.endedSub");
    const showRange = phase === "done" || phase === "saved";
    body = (
      <>
        <div style={{ display: "flex", alignItems: phone ? "center" : "flex-start", flexDirection: phone ? "row" : "column", gap: "var(--space-2)", paddingTop: phone ? 0 : "var(--space-2)" }}>
          <CheckCircle size={phone ? 30 : 52} weight="duotone" style={{ color: "var(--color-accent)" }} aria-hidden />
          <h2 id={titleId} role="status" style={{ fontSize: phone ? 24 : 30, margin: 0, marginRight: "auto", lineHeight: 1.1 }}>{heading}</h2>
          {phone && phase === "done" && (
            <button type="button" className="btn btn-ghost" onClick={undo} disabled={busy}>{t("book.undo")}</button>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: phone ? 16 : 19, lineHeight: 1.3 }}>{eq.name}</span>
          {showRange && <span className="tabular" style={{ fontSize: phone ? 15 : 16 }}>{dateLabel} · {rangeLabel}</span>}
          {showRange && !phone && <span style={{ fontSize: 14, color: "var(--muted)" }}>{durLabel}{eq.location ? ` · ${eq.location}` : ""}</span>}
        </div>
        <p style={{ fontSize: 14, color: "var(--color-neutral-800)", margin: 0 }}>{sub}</p>
        {apiErr && alert(t(`errors.${apiErr}`))}
        <div style={{ display: "flex", gap: "var(--space-2)", flexDirection: phone ? "row" : "column" }}>
          <button type="button" className="btn btn-primary" onClick={onClose} style={{ flex: 1, minHeight: 56, fontSize: 17 }}>{t("book.close")}</button>
          {!phone && phase === "done" && (
            <button type="button" className="btn btn-secondary" onClick={undo} disabled={busy} style={{ minHeight: 52, fontSize: 15 }}>{t("book.undo")}</button>
          )}
        </div>
      </>
    );
  } else if (running && editing) {
    body = (
      <>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-3)" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--color-accent-700)", margin: "0 0 4px", fontWeight: 400, fontFamily: "var(--font-body)" }}>{title}</h2>
            <div style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 20, lineHeight: 1.2 }}>{eq.name}</div>
          </div>
          {closeBtn}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 28, lineHeight: 1.1 }}>{formatRange(new Date(editing.start), new Date(editing.end), tz)}</span>
          <span style={{ fontSize: 15 }}>{formatDate(new Date(editing.start), locale, tz)}</span>
        </div>
        <span className="tag tag-accent-2" style={{ alignSelf: "flex-start", fontSize: 14 }}>
          <HourglassMedium size={16} weight="duotone" aria-hidden />
          {t("book.running", { t: formatTime(new Date(editing.end), tz) })}
        </span>
        <p style={{ fontSize: 14, margin: 0, color: "var(--color-neutral-800)" }}>{t("book.runningHint")}</p>
        {apiErr && alert(t(`errors.${apiErr}`))}
        <button type="button" className="btn btn-primary btn-block" onClick={endNow} disabled={busy} style={{ minHeight: 58, fontSize: 18 }}>
          {busy ? t("book.working") : t("book.endNow")}
        </button>
      </>
    );
  } else if (phone) {
    const st = stepper(48);
    body = (
      <>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <h2 id={titleId} style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 400, fontFamily: "var(--font-body)", color: "var(--color-neutral-800)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <span className="sr-only">{title} · </span>{eq.name}
          </h2>
          {closeBtn}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: -8 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 32, lineHeight: 1.1 }}>{rangeLabel}</span>
            <span style={{ fontSize: 15, color: "var(--muted)" }}>{durLabel}</span>
          </div>
          {!editing && <span style={{ fontSize: 15 }}>{dateLabel}</span>}
        </div>
        {editing && dateStartFields(48)}
        <div role="group" aria-label={t("book.duration")} style={{ display: "flex", gap: "var(--space-2)", overflowX: "auto", scrollbarWidth: "none", margin: "0 calc(-1 * var(--space-4))", padding: "0 var(--space-4)" }}>
          {st.minus}
          {presetBtns(true)}
          {st.plus}
        </div>
        {messages}
        {(noteOpen || purpose) && purposeInput(!editing)}
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "stretch" }}>
          {!(noteOpen || purpose) && (
            <button type="button" className="btn btn-secondary" onClick={() => setNoteOpen(true)} aria-label={t("book.note")} title={t("book.note")} style={{ minHeight: 58, flex: "none", paddingInline: 16 }}>
              <NotePencil size={20} weight="duotone" />
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={submit} disabled={blocked} aria-busy={busy} style={{ flex: 1, minHeight: 58, fontSize: 18 }}>
            {primaryLabel}
          </button>
        </div>
        {cancelRow}
      </>
    );
  } else {
    const st = stepper(56);
    body = (
      <>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-3)" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--color-accent-700)", margin: "0 0 4px", fontWeight: 400, fontFamily: "var(--font-body)" }}>{title}</h2>
            <div style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 22, lineHeight: 1.2 }}>{eq.name}</div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{eq.code}{eq.location ? ` · ${eq.location}` : ""}</div>
          </div>
          {closeBtn}
        </div>
        {dateStartFields(52)}
        <div className="field">
          <span className="field-label" id={`${titleId}-end`}>{t("book.end")}</span>
          <div style={{ display: "flex", alignItems: "stretch", gap: "var(--space-2)" }} role="group" aria-labelledby={`${titleId}-end`}>
            {st.minus}
            <div aria-live="polite" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "4px 8px" }}>
              <span className="tabular" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 26, lineHeight: 1.1 }}>{endText}</span>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{durLabel}</span>
            </div>
            {st.plus}
          </div>
          <div role="group" aria-label={t("book.duration")} style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            {presetBtns(false)}
          </div>
        </div>
        {messages}
        {okLine}
        {purposeInput(false)}
        <button type="button" className="btn btn-primary btn-block" onClick={submit} disabled={blocked} aria-busy={busy} style={{ minHeight: 58, fontSize: 18 }}>
          {primaryLabel}
        </button>
        {cancelRow}
      </>
    );
  }

  return (
    <div
      className={`dialog-backdrop sheet ${docked ? "max-md:bg-transparent! max-md:pointer-events-none" : ""}`}
      onMouseDown={(ev) => {
        if (modal && ev.target === ev.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="dialog pointer-events-auto"
        role="dialog"
        aria-modal={modal}
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trap}
        style={
          phone
            ? { gap: "var(--space-3)", padding: "var(--space-2) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom))", maxHeight: "85dvh", outline: "none" }
            : { width: "min(500px, 100%)", gap: "var(--space-4)", padding: "var(--space-6)", outline: "none" }
        }
      >
        {phone && <div aria-hidden style={{ width: 40, height: 4, borderRadius: 2, background: "var(--color-neutral-300)", margin: "0 auto", flex: "none" }} />}
        {body}
      </div>
    </div>
  );
}
