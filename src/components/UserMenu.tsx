"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { api } from "@/lib/client-api";

/** Avatar button with the user's settings: week start (I18N-10) and sign out. */
export function UserMenu({ initials, name, email, weekStart, showName }: {
  initials: string; name: string; email: string; weekStart: "mon" | "sun"; showName?: boolean;
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const setWeek = (w: "mon" | "sun") =>
    start(async () => {
      await api("/api/me", { method: "PATCH", body: { week_start: w } }).catch(() => {});
      router.refresh();
    });

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", background: "none", border: 0, padding: 0, cursor: "pointer", color: "inherit", minHeight: 44 }}
      >
        <span
          aria-hidden
          style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--color-surface)", color: "var(--color-accent)", boxShadow: "var(--shadow-sm)", display: "grid", placeItems: "center", fontSize: 14, fontWeight: 600, flex: "none" }}
        >
          {initials}
        </span>
        <span className={showName ? "" : "sr-only"} style={{ fontSize: 14, whiteSpace: "nowrap" }}>{name}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="card elev-lg"
          style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 40, minWidth: 240, background: "var(--color-bg)", gap: "var(--space-3)" }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>{name}</div>
            <div className="text-muted" style={{ fontSize: 13, wordBreak: "break-all" }}>{email}</div>
          </div>
          <div className="field">
            <span className="field-label">{t("weekStart")}</span>
            <div className="seg" role="radiogroup" aria-label={t("weekStart")}>
              <button type="button" role="radio" aria-checked={weekStart === "mon"} className="seg-opt" onClick={() => setWeek("mon")}>{t("mon")}</button>
              <button type="button" role="radio" aria-checked={weekStart === "sun"} className="seg-opt" onClick={() => setWeek("sun")}>{t("sun")}</button>
            </div>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="btn btn-secondary btn-block" role="menuitem">{t("signOut")}</button>
          </form>
        </div>
      )}
    </div>
  );
}
