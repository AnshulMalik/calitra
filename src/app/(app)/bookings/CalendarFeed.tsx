"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowClockwise, CalendarPlus, CaretDown, CheckCircle, Copy, Power } from "@phosphor-icons/react";
import { api, errorCode } from "@/lib/client-api";
import { useToast } from "@/components/admin/ui";

type Target = "google" | "outlook" | "apple";

const addUrl = (target: Target, feed: string) => {
  const webcal = feed.replace(/^https?:/, "webcal:");
  if (target === "google") return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  if (target === "outlook") return `https://outlook.office.com/calendar/addfromweb?url=${encodeURIComponent(feed)}&name=Calitra`;
  return webcal;
};

/**
 * "Your bookings in your calendar": one tap per calendar app. The private
 * subscription link (iCalendar feed) is made on first use; the raw link, reset
 * and turn-off sit under "Other options".
 */
export function CalendarFeed({ initialUrl }: { initialUrl: string | null }) {
  const t = useTranslations("my");
  const te = useTranslations("errors");
  const toast = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);

  async function ensureUrl(): Promise<string | null> {
    if (url) return url;
    const r = await api<{ url: string }>("/api/me/calendar", { method: "POST" });
    setUrl(r.url);
    return r.url;
  }

  async function add(target: Target) {
    // Open the tab now, while the tap still counts, so pop-up blockers allow it; point it once the link exists.
    const tab = target === "apple" ? null : window.open("about:blank", "_blank");
    setBusy(true);
    try {
      const feed = await ensureUrl();
      if (!feed) return;
      const dest = addUrl(target, feed);
      if (tab) tab.location.replace(dest);
      else window.location.assign(dest);
    } catch (err) {
      tab?.close();
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(false);
    }
  }

  async function manage(method: "POST" | "DELETE", done: string) {
    setBusy(true);
    try {
      const r = await api<{ url: string | null }>("/api/me/calendar", { method });
      setUrl(r.url);
      toast.show(done);
    } catch (err) {
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      const feed = await ensureUrl();
      if (!feed) return;
      await navigator.clipboard.writeText(feed);
      toast.show(t("calCopied"));
    } catch {
      (document.getElementById("cal-url") as HTMLInputElement | null)?.select();
    }
  }

  const sz = { minHeight: 48, padding: "10px 16px", fontSize: 14.5 } as const;
  const small = { minHeight: 44, padding: "8px 12px", fontSize: 13 } as const;

  return (
    <section className="card" aria-labelledby="cal-title" style={{ gap: 16, padding: "20px 20px 16px", borderRadius: 22 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <span aria-hidden style={{ width: 44, height: 44, flex: "none", borderRadius: 14, display: "grid", placeItems: "center", background: "var(--color-accent-100)", color: "var(--color-accent)" }}>
          <CalendarPlus weight="duotone" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 id="cal-title" style={{ fontSize: 17, margin: 0, letterSpacing: "-0.01em", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
            {t("calTitle")}
            {url && (
              <span className="tag tag-ok" style={{ fontSize: 12, padding: "2px 9px", fontWeight: 600 }}>
                <CheckCircle weight="bold" size={13} aria-hidden />{t("calOn")}
              </span>
            )}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--muted)", lineHeight: 1.55 }}>{t("calHint")}</p>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {(["google", "outlook", "apple"] as const).map((k) => (
          <button key={k} type="button" className="btn btn-secondary" style={{ ...sz, flex: "1 1 180px" }} disabled={busy} onClick={() => void add(k)}>
            {t(k === "google" ? "calAddGoogle" : k === "outlook" ? "calAddOutlook" : "calAddApple")}
          </button>
        ))}
      </div>

      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.55 }}>{t("calNote")}</p>

      <details className="cal-more" style={{ borderTop: "1px solid var(--color-neutral-200)", paddingTop: 6 }}>
        <summary style={{ cursor: "pointer", listStyle: "none", display: "flex", alignItems: "center", gap: 6, minHeight: 44, fontSize: 13.5, fontWeight: 600, color: "var(--color-neutral-800)" }}>
          <CaretDown weight="bold" size={14} aria-hidden className="cal-caret" />{t("calMore")}
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)" }}>{t("calOtherApps")}</p>
          {url ? (
            <div style={{ display: "flex", gap: 8 }}>
              <input id="cal-url" className="input" readOnly value={url} aria-label={t("calLinkLabel")}
                onFocus={(e) => e.currentTarget.select()} style={{ fontSize: 13, minWidth: 0, flex: 1 }} />
              <button type="button" className="btn btn-soft" style={small} onClick={() => void copy()}>
                <Copy weight="bold" size={15} aria-hidden />{t("calCopy")}
              </button>
            </div>
          ) : (
            <div>
              <button type="button" className="btn btn-soft" style={small} disabled={busy} onClick={() => void copy()}>
                <Copy weight="bold" size={15} aria-hidden />{t("calCopy")}
              </button>
            </div>
          )}
          {url && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => void manage("POST", t("calResetDone"))}>
                <ArrowClockwise weight="bold" size={15} aria-hidden />{t("calReset")}
              </button>
              <button type="button" className="btn btn-ghost" style={{ ...small, color: "var(--color-neutral-800)" }} disabled={busy} onClick={() => void manage("DELETE", t("calOffDone"))}>
                <Power weight="bold" size={15} aria-hidden />{t("calOff")}
              </button>
            </div>
          )}
        </div>
      </details>
      {toast.node}
    </section>
  );
}
