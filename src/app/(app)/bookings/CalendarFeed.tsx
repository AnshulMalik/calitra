"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowClockwise, CalendarPlus, Copy, Power } from "@phosphor-icons/react";
import { api, errorCode } from "@/lib/client-api";
import { useToast } from "@/components/admin/ui";

/**
 * "Your bookings in your calendar": a private subscription link (iCalendar feed)
 * for Google, Outlook or Apple Calendar. One-way: bookings show up there; the
 * calendar app refreshes on its own schedule.
 */
export function CalendarFeed({ initialUrl }: { initialUrl: string | null }) {
  const t = useTranslations("my");
  const te = useTranslations("errors");
  const toast = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);

  async function call(method: "POST" | "DELETE", done?: string) {
    setBusy(true);
    try {
      const r = await api<{ url: string | null }>("/api/me/calendar", { method });
      setUrl(r.url);
      if (done) toast.show(done);
    } catch (err) {
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.show(t("calCopied"));
    } catch {
      (document.getElementById("cal-url") as HTMLInputElement | null)?.select();
    }
  }

  const webcal = url?.replace(/^https?:/, "webcal:");
  const sz = { minHeight: 44, padding: "8px 14px", fontSize: 14 } as const;

  return (
    <section className="card" aria-labelledby="cal-title" style={{ gap: 14, padding: "20px 20px 18px", borderRadius: 22 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <span aria-hidden style={{ width: 44, height: 44, flex: "none", borderRadius: 14, display: "grid", placeItems: "center", background: "var(--color-accent-100)", color: "var(--color-accent)" }}>
          <CalendarPlus weight="duotone" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 id="cal-title" style={{ fontSize: 17, margin: 0, letterSpacing: "-0.01em" }}>{t("calTitle")}</h2>
          <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--muted)", lineHeight: 1.55 }}>{t("calHint")}</p>
        </div>
      </div>

      {!url ? (
        <div>
          <button type="button" className="btn btn-primary" style={sz} disabled={busy} onClick={() => void call("POST")}>
            <CalendarPlus weight="bold" size={17} aria-hidden />{t("calGet")}
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <a className="btn btn-primary" style={sz} target="_blank" rel="noreferrer"
              href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal!)}`}>{t("calGoogle")}</a>
            <a className="btn btn-secondary" style={sz} target="_blank" rel="noreferrer"
              href={`https://outlook.office.com/calendar/addfromweb?url=${encodeURIComponent(url)}&name=Calitra`}>{t("calOutlook")}</a>
            <a className="btn btn-secondary" style={sz} href={webcal}>{t("calApple")}</a>
          </div>
          <div className="field">
            <label htmlFor="cal-url" className="field-label">{t("calLinkLabel")}</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="cal-url" className="input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} style={{ fontSize: 13, minWidth: 0, flex: 1 }} />
              <button type="button" className="btn btn-soft" style={sz} onClick={() => void copy()}>
                <Copy weight="bold" size={16} aria-hidden />{t("calCopy")}
              </button>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.55 }}>{t("calNote")}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="button" className="btn btn-ghost" style={{ ...sz, fontSize: 13 }} disabled={busy} onClick={() => void call("POST", t("calResetDone"))}>
              <ArrowClockwise weight="bold" size={15} aria-hidden />{t("calReset")}
            </button>
            <button type="button" className="btn btn-ghost" style={{ ...sz, fontSize: 13, color: "var(--color-neutral-800)" }} disabled={busy} onClick={() => void call("DELETE", t("calOffDone"))}>
              <Power weight="bold" size={15} aria-hidden />{t("calOff")}
            </button>
          </div>
        </>
      )}
      {toast.node}
    </section>
  );
}
