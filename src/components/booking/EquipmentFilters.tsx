"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { MagnifyingGlass } from "@phosphor-icons/react";

export type StatusFilter = "all" | "available" | "inuse" | "maintenance";

/**
 * Instrument list filters (FR-3.2): search by name or code, location, status.
 * State lives in the URL (?q=&status=&area=) on the current path; the list is
 * filtered on the server. Nothing is committed while an IME composition is
 * active, and Enter during composition is ignored.
 */
export function EquipmentFilters({ q, status, area, areas, counts }: {
  q: string;
  status: StatusFilter;
  area: string;
  areas: { key: string; label: string }[];
  counts: Record<StatusFilter, number>;
}) {
  const t = useTranslations("detail");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [, startTransition] = useTransition();
  const [value, setValue] = useState(q);
  const composing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  // Show a q that changed elsewhere (e.g. "Clear filters"); ignore echoes of our own commits.
  const [committed, setCommitted] = useState(q);
  const [seenQ, setSeenQ] = useState(q);
  if (q !== seenQ) {
    setSeenQ(q);
    if (q !== committed) {
      setCommitted(q);
      setValue(q);
    }
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const replace = (patch: Record<string, string>) => {
    const p = new URLSearchParams(search.toString());
    for (const k of ["book", "start", "edit"]) p.delete(k);
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const qs = p.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const commit = (next: string, delay = 250) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const trimmed = next.trim();
      setCommitted(trimmed);
      replace({ q: trimmed });
    }, delay);
  };

  const chips: { key: StatusFilter; label: string }[] = [
    { key: "all", label: t("fAll", { n: counts.all }) },
    { key: "available", label: t("fAvailable", { n: counts.available }) },
    { key: "inuse", label: t("fInuse", { n: counts.inuse }) },
    { key: "maintenance", label: t("fMaint", { n: counts.maintenance }) },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          commit(value, 0);
        }}
        style={{ position: "relative" }}
      >
        <MagnifyingGlass size={17} weight="bold" aria-hidden style={{ position: "absolute", left: 12, top: "50%", translate: "0 -50%", color: "var(--muted)", pointerEvents: "none" }} />
        <input
          type="search"
          className="input md:border-transparent! md:bg-field!"
          aria-label={t("search")}
          placeholder={t("searchPh")}
          value={value}
          enterKeyHint="search"
          style={{ paddingLeft: 36, minHeight: 44, fontSize: 16, borderRadius: 12 }}
          onChange={(e) => {
            setValue(e.target.value);
            if (!composing.current) commit(e.target.value);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            commit(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.nativeEvent.isComposing || composing.current)) e.preventDefault();
          }}
        />
      </form>
      {areas.length > 0 && (
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--muted)" }}>
          {t("location")}
          <select className="input" value={area} onChange={(e) => replace({ area: e.target.value })} style={{ minHeight: 44, fontSize: 15 }}>
            <option value="">{t("allLoc")}</option>
            {areas.map((a) => (
              <option key={a.key} value={a.key}>{a.label}</option>
            ))}
          </select>
        </label>
      )}
      <div role="group" aria-label={t("statusFilter")} className="flex flex-nowrap gap-1.5 overflow-x-auto md:flex-wrap" style={{ scrollbarWidth: "none", paddingBottom: 2 }}>
        {chips.map((c) => {
          const on = status === c.key;
          return (
            <button
              key={c.key}
              type="button"
              className={`chip tabular ${!on && (c.key === "all" || c.key === "maintenance") ? "md:bg-field! md:shadow-none!" : ""}`}
              aria-pressed={on}
              onClick={() => replace({ status: c.key === "all" ? "" : c.key })}
              style={on ? { flex: "none" } : { flex: "none", ...CHIP_TONE[c.key] }}
            >
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Unselected chips carry their status tint (the label always names the status). */
const CHIP_TONE: Record<StatusFilter, React.CSSProperties> = {
  all: {},
  available: { background: "var(--color-ok-100)", color: "var(--color-ok-800)", boxShadow: "none" },
  inuse: { background: "var(--color-accent-2-100)", color: "var(--color-accent-2-800)", boxShadow: "none" },
  maintenance: {},
};
