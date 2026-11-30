"use client";
import { CalitraSeal } from "@/components/brand/CalitraSeal";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle, HourglassMedium, Warning, X } from "@phosphor-icons/react";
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
import {
  bookerName,
  dayBounds,
  durationPresets,
  lengthChoices,
  mergeBookings,
  startChoices,
  toInterval,
  type Me,
  type SheetEquipment,
  type SheetInit,
} from "./util";
import { useNow } from "./hooks";

export type SheetPhase = "form" | "done" | "saved" | "cancelled" | "ended";

export type FormProps = {
  eq: SheetEquipment;
  tz: string;
  me: Me;
  /** Bookings already loaded by the page (any days); the form refreshes the selected day itself. */
  bookings: ScheduleBooking[];
  init: SheetInit;
  /** Controlled range (ISO). */
  start: string;
  end: string;
  onRangeChange: (start: string, end: string) => void;
  onPhase?: (p: SheetPhase) => void;
  /** Server data changed: the page should refresh (router.refresh). */
  onChanged: () => void;
  onClose: () => void;
  /** Usage notes, shown as "Before you start" in the sheet. */
  notes?: string[];
};

/** Soft option button (start / duration chips): white with a hairline, teal when chosen. */
function optStyle(on: boolean): React.CSSProperties {
  return {
    minHeight: 52, borderRadius: 14, padding: "6px 10px", fontSize: 15, fontWeight: 600,
    border: on ? "1px solid var(--color-accent)" : "1px solid var(--color-neutral-300)",
    background: on ? "var(--color-accent)" : "var(--color-surface)",
    color: on ? "#fff" : "var(--color-text)",
    cursor: "pointer", fontFamily: "inherit",
  };
}

const TILE: React.CSSProperties = {
  display: "flex", flexDirection: "column", gap: 0, padding: "9px 12px", borderRadius: 14,
  background: "var(--color-field)", fontSize: 11.5, color: "var(--muted)", minWidth: 0,
};
const TILE_INPUT: React.CSSProperties = {
  border: 0, background: "transparent", padding: 0, margin: 0, minHeight: 30, width: "100%",
  fontWeight: 700, fontSize: 20, color: "var(--color-text)", cursor: "pointer", fontFamily: "inherit",
};

/**
 * The booking form (FR-4.1–4.6): new booking, or edit / cancel / end-early of
 * an own booking. Two layouts share one state: the inline panel on the web
 * workspace and the phone bottom sheet (start chips, duration chips, big
 * Book button). Validates live with the client mirror of the DB rules.
 */
export function BookingForm(props: FormProps & { variant: "panel" | "sheet"; titleId: string; header?: React.ReactNode }) {
  const { eq, tz, me, init, onRangeChange, onChanged, onClose, variant, titleId } = props;
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow();
  const fid = useId();
  const sheet = variant === "sheet";

  const editing = init.mode === "edit" ? init.booking : null;
  const s = useMemo(() => new Date(props.start), [props.start]);
  const e = useMemo(() => new Date(props.end), [props.end]);
  const len = Math.round((+e - +s) / 60_000);
  const day = dayKey(s, tz);

  const [phase, setPhaseState] = useState<SheetPhase>("form");
  const [purpose, setPurpose] = useState(editing?.purpose ?? "");
  const [busy, setBusy] = useState(false);
  const [apiErr, setApiErr] = useState<ErrorCode | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [dropped, setDropped] = useState<string[]>([]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [more, setMore] = useState(false);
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
  const othersIv = useMemo(() => others.map(toInterval), [others]);

  const running = !!editing && new Date(editing.start) <= now && new Date(editing.end) > now;
  const problem = phase === "form" && !running ? validateBooking(eq, s, e, now, tz, othersIv) : null;
  const conflictBooking = problem?.conflict ? others.find((b) => b.id === problem.conflict!.id) : undefined;

  // ── range changes ────────────────────────────────────────────────────────
  const setRange = (ns: Date, ne: Date) => {
    setApiErr(null);
    onRangeChange(ns.toISOString(), ne.toISOString());
  };
  const setLen = (m: number) => setRange(s, addMinutes(s, m));
  const setDay = (k: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
    const ns = zonedToUtc(k, minutesOfDay(s, tz), tz);
    setRange(ns, addMinutes(ns, len));
  };
  const setStart = (ns: Date) => setRange(ns, addMinutes(ns, len));
  const setStartMin = (m: number) => setStart(zonedToUtc(day, m, tz));

  // ── labels ───────────────────────────────────────────────────────────────
  const endLabel = (end: Date) => {
    const txt = formatRange(s, end, tz).split("–")[1];
    const nextDay = dayKey(addMinutes(end, -1), tz) !== day;
    return nextDay && txt !== "24:00" ? `${txt} (${formatDate(end, locale, tz)})` : txt;
  };
  const rangeLabel = dayKey(addMinutes(e, -1), tz) !== day ? `${formatTime(s, tz)}–${endLabel(e)}` : formatRange(s, e, tz);
  const dateLabel = formatDate(s, locale, tz);
  const maxLabel = formatDuration(eq.max_slot_minutes, locale);
  const today = dayKey(now, tz);
  const maxDay = eq.advance_days != null ? dayKey(addMinutes(now, eq.advance_days * 1440), tz) : undefined;

  let problemMsg: string | null = null;
  let fix: { label: string; to: Date } | null = null;
  if (problem) {
    if (problem.code === "BOOKING_CONFLICT" && problem.conflict) {
      const c = problem.conflict;
      const r = formatRange(c.start, c.end, tz);
      problemMsg =
        c.userId === me.id
          ? t("book.conflictMine", { r })
          : conflictBooking
            ? t("book.conflict", { n: bookerName(conflictBooking, locale), r })
            : t("errors.BOOKING_CONFLICT");
      if (c.start > s && (+c.start - +s) / 60_000 >= eq.min_slot_minutes) {
        fix = { label: t("book.fix", { t: formatTime(c.start, tz) }), to: c.start };
      }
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
  const alert = (msg: string, withFix?: typeof fix) => (
    <div
      role="alert"
      style={{
        display: "flex", gap: "var(--space-2)", alignItems: "flex-start", color: "var(--color-accent-2-800)",
        background: "var(--color-accent-2-100)", padding: "10px 12px", borderRadius: "var(--radius-md)",
      }}
    >
      <Warning size={20} weight="duotone" style={{ flex: "none", marginTop: 1 }} aria-hidden />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, fontSize: 14, lineHeight: 1.45 }}>
        <span>{msg}</span>
        {withFix && (
          <button type="button" className="btn btn-ghost" onClick={() => setRange(s, withFix.to)} style={{ padding: "4px 0", minHeight: 44, color: "var(--color-accent-700)" }}>
            {withFix.label}
          </button>
        )}
      </div>
    </div>
  );
  const messages = apiErr ? alert(t(`errors.${apiErr}`)) : problemMsg ? alert(problemMsg, fix) : null;

  const startOptions = useMemo(() => {
    const out: number[] = [];
    for (let m = 0; m < 1440; m += eq.slot_step_minutes) out.push(m);
    return out;
  }, [eq.slot_step_minutes]);
  const startMin = minutesOfDay(s, tz);
  const lengths = lengthChoices(eq);

  const startSelect = (
    <label style={TILE}>
      {t("book.start")}
      <select className="tabular" value={startMin} onChange={(ev) => setStartMin(Number(ev.target.value))} disabled={busy} style={TILE_INPUT}>
        {!startOptions.includes(startMin) && <option value={startMin}>{formatMinutes(startMin)}</option>}
        {startOptions.map((m) => (
          <option key={m} value={m}>{formatMinutes(m)}</option>
        ))}
      </select>
    </label>
  );
  const endSelect = (
    <label style={TILE}>
      {t("book.end")}
      <select className="tabular" value={len} onChange={(ev) => setLen(Number(ev.target.value))} disabled={busy} style={TILE_INPUT}>
        {!lengths.includes(len) && <option value={len}>{endLabel(e)}</option>}
        {lengths.map((m) => (
          <option key={m} value={m}>{endLabel(addMinutes(s, m))}</option>
        ))}
      </select>
    </label>
  );
  const dateInput = (
    <label style={TILE}>
      {t("book.date")}
      <input type="date" className="tabular" value={day} min={today} max={maxDay} onChange={(ev) => setDay(ev.target.value)} disabled={busy} style={{ ...TILE_INPUT, fontSize: 16, fontWeight: 600 }} />
    </label>
  );

  const presets = durationPresets(eq);
  const shownPresets = sheet ? presets.slice(0, 3) : presets;
  const showMore = sheet && lengths.length > shownPresets.length;
  const moreOn = more || !shownPresets.includes(len);
  const durationChips = (
    <div role="group" aria-labelledby={`${fid}-len`} style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(shownPresets.length + (showMore ? 1 : 0), 1)}, minmax(0, 1fr))`, gap: 8 }}>
      {shownPresets.map((m) => (
        <button key={m} type="button" aria-pressed={m === len} onClick={() => { setMore(false); setLen(m); }} disabled={busy} style={{ ...optStyle(m === len), minHeight: sheet ? 52 : 44, fontSize: sheet ? 15 : 13, padding: sheet ? "6px 10px" : "4px 2px", whiteSpace: "nowrap" }}>
          {formatDuration(m, locale)}
        </button>
      ))}
      {showMore && (
        <button type="button" aria-pressed={moreOn} onClick={() => setMore(true)} disabled={busy} style={optStyle(moreOn)}>
          {t("book.more")}
        </button>
      )}
    </div>
  );

  const purposeInput = (
    <div className="field">
      <label htmlFor={`${fid}-purpose`}>{t("book.purpose")}</label>
      <input
        id={`${fid}-purpose`}
        className="input"
        style={{ minHeight: 48, fontSize: 16 }}
        placeholder={t("book.purposePh")}
        value={purpose}
        maxLength={500}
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

  const primaryLabel = busy ? t("book.working") : editing ? t("book.save") : t("book.bookRange", { r: rangeLabel });
  const primary = (
    <button type="button" className="btn btn-primary btn-block" onClick={submit} disabled={blocked} aria-busy={busy} style={{ minHeight: sheet ? 60 : 52, fontSize: sheet ? 17 : 15, fontWeight: 700, borderRadius: sheet ? 16 : 14 }}>
      {primaryLabel}
    </button>
  );

  const cancelRow = editing && (
    confirmCancel ? (
      <div role="group" aria-label={t("book.cancelConfirm")} style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("book.cancelConfirm")}</span>
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-danger" onClick={cancelBooking} disabled={busy} style={{ flex: "1 1 auto", minHeight: 48 }}>{t("book.cancelYes")}</button>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmCancel(false)} disabled={busy} style={{ flex: "1 1 auto", minHeight: 48 }}>{t("book.keep")}</button>
        </div>
      </div>
    ) : (
      <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirmCancel(true)} disabled={busy} style={{ minHeight: 48 }}>
        {t("book.cancelBooking")}
      </button>
    )
  );

  const title = editing ? t("book.editTitle") : t("book.title");
  const lenLabel = (
    <span id={`${fid}-len`} style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>{t("book.howLong")}</span>
  );

  // Sheet header: code badge, name, location, close.
  const sheetHeader = (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
      <span className="code-badge code-badge-lg" aria-hidden>{eq.code}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2 id={titleId} style={{ fontSize: 19, margin: 0, letterSpacing: "-0.01em", lineHeight: 1.25 }}>
          <span className="sr-only">{title} · </span>
          {eq.name}
        </h2>
        {eq.location && <div style={{ fontSize: 13, color: "var(--muted)" }}>{eq.location}</div>}
      </div>
      <button type="button" className="btn btn-icon btn-soft" aria-label={t("common.close")} onClick={onClose} disabled={busy} style={{ borderRadius: "50%", flex: "none" }}>
        <X size={20} weight="bold" />
      </button>
    </div>
  );
  const panelHeader = (sub: string) => (
    <div>
      <h2 id={titleId} style={{ fontSize: 12, fontWeight: 600, color: "var(--color-accent)", margin: 0, letterSpacing: 0, fontFamily: "var(--font-body)" }}>{title}</h2>
      <div className="tabular" style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.01em", marginTop: 2 }}>{sub}</div>
    </div>
  );

  const notesBlock = sheet && props.notes && props.notes.length > 0 && (
    <div style={{ borderTop: "1px solid var(--color-neutral-200)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 6 }}>
      <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", margin: 0, letterSpacing: 0, fontFamily: "var(--font-body)" }}>{t("detail.notes")}</h3>
      {props.notes.map((n, i) => (
        <p key={i} style={{ fontSize: 13.5, margin: 0, color: "var(--color-neutral-800)", lineHeight: 1.5 }}>{n}</p>
      ))}
    </div>
  );

  // ── layouts ──────────────────────────────────────────────────────────────
  if (phase !== "form") {
    const heading =
      phase === "done" ? t("book.done") : phase === "saved" ? t("book.saved") : phase === "cancelled" ? t("book.cancelled") : t("book.ended");
    const sub =
      phase === "done" ? t("book.doneSub") : phase === "saved" ? t("book.savedSub") : phase === "cancelled" ? t("book.cancelledSub") : t("book.endedSub");
    const showRange = phase === "done" || phase === "saved";
    return (
      <>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          {showRange
            ? <CalitraSeal size={sheet ? 40 : 44} stamp />
            : <CheckCircle size={sheet ? 30 : 36} weight="duotone" style={{ color: "var(--color-accent)", flex: "none" }} aria-hidden />}
          <h2 id={titleId} role="status" style={{ fontSize: sheet ? 24 : 22, margin: 0, marginRight: "auto", lineHeight: 1.1 }}>{heading}</h2>
          {sheet && phase === "done" && (
            <button type="button" className="btn btn-ghost" onClick={undo} disabled={busy}>{t("book.undo")}</button>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.3 }}>{eq.name}</span>
          {showRange && <span className="tabular" style={{ fontSize: 15 }}>{dateLabel} · {rangeLabel}</span>}
        </div>
        <p style={{ fontSize: 14, color: "var(--muted)", margin: 0 }}>{sub}</p>
        {apiErr && alert(t(`errors.${apiErr}`))}
        <div style={{ display: "flex", gap: "var(--space-2)", flexDirection: sheet ? "row" : "column" }}>
          <button type="button" className="btn btn-primary" onClick={onClose} style={{ flex: 1, minHeight: sheet ? 56 : 48, fontSize: 16 }}>
            {sheet ? t("book.close") : t("book.another")}
          </button>
          {!sheet && phase === "done" && (
            <button type="button" className="btn btn-secondary" onClick={undo} disabled={busy} style={{ minHeight: 48 }}>{t("book.undo")}</button>
          )}
        </div>
      </>
    );
  }

  if (running && editing) {
    return (
      <>
        {sheet ? sheetHeader : panelHeader(formatDate(new Date(editing.start), locale, tz))}
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="tabular" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.1 }}>{formatRange(new Date(editing.start), new Date(editing.end), tz)}</span>
          {sheet && <span style={{ fontSize: 15 }}>{formatDate(new Date(editing.start), locale, tz)}</span>}
        </div>
        <span className="tag tag-accent-2" style={{ alignSelf: "flex-start", fontSize: 14 }}>
          <HourglassMedium size={16} weight="duotone" aria-hidden />
          {t("book.running", { t: formatTime(new Date(editing.end), tz) })}
        </span>
        <p style={{ fontSize: 14, margin: 0, color: "var(--color-neutral-800)" }}>{t("book.runningHint")}</p>
        {apiErr && alert(t(`errors.${apiErr}`))}
        <button type="button" className="btn btn-primary btn-block" onClick={endNow} disabled={busy} style={{ minHeight: 56, fontSize: 17 }}>
          {busy ? t("book.working") : t("book.endNow")}
        </button>
      </>
    );
  }

  if (sheet && !editing) {
    // Start chips from the slot the sheet was opened with (first = now when it is running).
    const from = new Date(init.mode === "new" ? init.start : s);
    const chips = startChoices(eq, othersIv, from, now, tz);
    if (!chips.some((c) => +c === +s)) chips.unshift(s);
    chips.sort((a, b) => +a - +b);
    return (
      <>
        {sheetHeader}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span id={`${fid}-start`} style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>
            {t("book.start")} <span style={{ fontWeight: 400 }}>· {dateLabel}</span>
          </span>
          <div role="group" aria-labelledby={`${fid}-start`} style={{ display: "flex", gap: 8, overflowX: "auto", scrollbarWidth: "none", margin: "0 -20px", padding: "0 20px" }}>
            {chips.map((c) => {
              const on = +c === +s;
              const isNow = c <= now;
              return (
                <button key={+c} type="button" aria-pressed={on} onClick={() => setStart(c)} disabled={busy} className="tabular" style={{ ...optStyle(on), flex: "none", minWidth: 72, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1 }}>
                  <span>{formatTime(c, tz)}</span>
                  {isNow && <span style={{ fontSize: 11, fontWeight: 500 }}>{t("book.now")}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lenLabel}
          {durationChips}
          {moreOn && showMore && endSelect}
        </div>
        {messages}
        {purposeInput}
        {primary}
        {notesBlock}
      </>
    );
  }

  if (sheet && editing) {
    return (
      <>
        {sheetHeader}
        {dateInput}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          {startSelect}
          {endSelect}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lenLabel}
          {durationChips}
        </div>
        {messages}
        {purposeInput}
        {primary}
        {cancelRow}
      </>
    );
  }

  // Panel (web workspace).
  return (
    <>
      {panelHeader(dateLabel)}
      {dateInput}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
        {startSelect}
        {endSelect}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {lenLabel}
        {durationChips}
      </div>
      {messages}
      {purposeInput}
      {primary}
      {cancelRow}
    </>
  );
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, a[href], [tabindex]:not([tabindex="-1"])';

/**
 * The booking form as a modal: a bottom sheet on phones, a centred dialog on
 * wider screens (QR landing). Focus is trapped; Escape closes.
 */
export function BookingSheet(props: FormProps) {
  const { onClose } = props;
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (prev && document.contains(prev)) prev.focus();
    };
  }, [onClose]);

  const trap = (ev: React.KeyboardEvent) => {
    if (ev.key !== "Tab" || !dialogRef.current) return;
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

  return (
    <div
      className="dialog-backdrop sheet"
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trap}
        style={{ width: "min(460px, 100%)", gap: 18, outline: "none", maxHeight: "90dvh" }}
      >
        <div aria-hidden className="sheet-grip md:hidden" />
        <BookingForm {...props} variant="sheet" titleId={titleId} />
      </div>
    </div>
  );
}
