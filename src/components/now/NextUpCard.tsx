"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarBlank, PencilSimple, StopCircle, XCircle } from "@phosphor-icons/react";
import { useBookingActions, type BookingRef } from "./useBookingActions";

/** My next (or running) booking, pre-formatted on the server. */
export type NextUpView = BookingRef & {
  day: string;
  range: string;
  name: string;
  /** Location · note */
  sub: string;
  /** "in 3 h 20 min", "Tomorrow · Tue, Dec 1", or "until 15:30" when running. */
  rel: string;
  /** Spoken date + time, for button labels. */
  when: string;
  running: boolean;
  inactive: boolean;
};

const onHero = {
  solid: { background: "#fff", color: "var(--color-accent)", border: 0 },
  outline: { background: "transparent", color: "#fff", border: "1px solid rgb(255 255 255 / 0.55)" },
} as const;

/**
 * The teal "Next up" hero on the Now home. It stays mounted when the page
 * refreshes, so the Undo toast survives the hero swapping to the next booking.
 */
export function NextUpCard({ next }: { next: NextUpView | null }) {
  const t = useTranslations("dash");
  const tm = useTranslations("my");
  const { cancelled, restored, busy, cancel, undo, endNow, toastEl } = useBookingActions<NextUpView>();

  if (!next) {
    return (
      <>
        <section aria-labelledby="next-h" className="card" style={{ gap: "var(--space-3)", padding: 20 }}>
          <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start" }}>
            <CalendarBlank weight="duotone" size={30} aria-hidden style={{ color: "var(--color-accent)", flex: "none" }} />
            <div>
              <h2 id="next-h" style={{ margin: 0, fontSize: 17 }}>{t("noNext")}</h2>
              <p style={{ margin: "2px 0 0", fontSize: 14, color: "var(--muted)", textWrap: "pretty" }}>{t("noNextHint")}</p>
            </div>
          </div>
          <Link href="/equipment" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
            {t("findEquipment")}
            <ArrowRight weight="bold" size={16} aria-hidden />
          </Link>
        </section>
        {toastEl}
      </>
    );
  }

  const isCancelled = !!cancelled[next.id] && !restored[next.id];
  const btn = "btn flex-1 md:flex-none";

  return (
    <>
      <section
        aria-labelledby="next-h"
        className="card card-hero"
        style={{ gap: 14, padding: 20 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" }}>
          <h2 id="next-h" style={{ margin: 0, fontSize: 13, fontWeight: 600, padding: "3px 10px", borderRadius: 999, background: "rgb(0 0 0 / 0.2)", color: "#fff" }}>
            {isCancelled ? tm("cancelled") : next.running ? t("nowPill") : t("nextUp")}
          </h2>
          {!isCancelled && <span style={{ color: "rgb(255 255 255 / 0.92)" }}>{next.rel}</span>}
        </div>
        <div>
          <div className="tabular text-[30px] md:text-[34px]" style={{ fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, textDecoration: isCancelled ? "line-through" : undefined }}>
            {next.range}
          </div>
          <div style={{ fontSize: 16, fontWeight: 500, marginTop: 2 }}>{next.name}</div>
          {next.sub && <div style={{ fontSize: 13.5, color: "rgb(255 255 255 / 0.88)" }}>{next.sub}</div>}
          {next.inactive && !isCancelled && (
            <div style={{ fontSize: 13.5, marginTop: 6, fontWeight: 600 }}>{tm("deactivated")}</div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {isCancelled ? (
            <button type="button" className={btn} style={onHero.solid} disabled={busy === next.id} onClick={() => undo(next)}>
              {tm("undo")}
            </button>
          ) : next.running ? (
            <button type="button" className={btn} style={onHero.outline} disabled={busy === next.id} onClick={() => endNow(next)} aria-label={tm("endAria", { name: next.name })}>
              <StopCircle weight="duotone" size={17} aria-hidden />
              {tm("endNow")}
            </button>
          ) : (
            <>
              {!next.inactive && (
                <Link
                  href={`/equipment/${next.equipmentId}?edit=${next.id}&date=${next.day}`}
                  className={btn}
                  style={onHero.solid}
                  aria-label={tm("editAria", { name: next.name, when: next.when })}
                >
                  <PencilSimple weight="duotone" size={17} aria-hidden />
                  {tm("edit")}
                </Link>
              )}
              <button type="button" className={btn} style={onHero.outline} disabled={busy === next.id} onClick={() => cancel(next)} aria-label={tm("cancelAria", { name: next.name, when: next.when })}>
                <XCircle weight="duotone" size={17} aria-hidden />
                {tm("cancel")}
              </button>
            </>
          )}
        </div>
      </section>
      {toastEl}
    </>
  );
}
