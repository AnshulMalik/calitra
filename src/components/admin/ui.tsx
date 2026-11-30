"use client";
import { useEffect, useId, useRef, useState } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";

/** Case-, width- and kana-insensitive enough for names, codes and emails. */
export function norm(s: string | null | undefined): string {
  return (s ?? "").normalize("NFKC").toLowerCase();
}

export function matches(q: string, ...fields: (string | null | undefined)[]): boolean {
  const n = norm(q).trim();
  if (!n) return true;
  return fields.some((f) => norm(f).includes(n));
}

/**
 * Search box that filters as you type, but only once IME composition has
 * finished (I18N-9), so half-typed romaji doesn't flash "no results".
 */
export function SearchBox({ label, onSearch, width = 280 }: { label: string; onSearch: (q: string) => void; width?: number }) {
  const [value, setValue] = useState("");
  return (
    <div className="no-print" style={{ position: "relative", width: `min(${width}px, 100%)` }}>
      <MagnifyingGlass weight="bold" size={16} aria-hidden style={{ position: "absolute", left: 14, top: 15, color: "var(--muted)" }} />
      <input
        className="input"
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        style={{ paddingLeft: 38, borderColor: "transparent", boxShadow: "var(--shadow-sm)" }}
        onChange={(e) => {
          setValue(e.target.value);
          if (!(e.nativeEvent as InputEvent).isComposing) onSearch(e.target.value);
        }}
        onCompositionEnd={(e) => onSearch(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          onSearch(e.currentTarget.value);
        }}
      />
    </div>
  );
}

const openStack: object[] = [];

/**
 * In-page dialog. variant "dialog": centred, bottom sheet on phones.
 * variant "panel": side panel on desktop, full screen on phones (long forms).
 */
export function Modal({
  title, onClose, children, footer, variant = "dialog", width = 480, busy = false, closeLabel,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: "dialog" | "panel";
  width?: number;
  busy?: boolean;
  closeLabel: string;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  });

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, button:not([data-close])");
    first?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const token = {};
    openStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      // Only the topmost dialog reacts (a confirmation can open over a form).
      if (e.key === "Escape" && openStack[openStack.length - 1] === token && !busyRef.current) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      openStack.splice(openStack.indexOf(token), 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  const header = (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
      <h2 id={id} className="dialog-title" style={{ marginRight: "auto", fontSize: variant === "panel" ? 26 : 22 }}>{title}</h2>
      <button type="button" data-close className="btn btn-icon btn-soft" onClick={onClose} disabled={busy} aria-label={closeLabel} style={{ borderRadius: "50%" }}>
        <X weight="duotone" size={20} />
      </button>
    </div>
  );

  if (variant === "panel") {
    return (
      <div
        className="no-print"
        style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", justifyContent: "flex-end", background: "rgb(28 25 23 / 0.42)" }}
        onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={id}
          className="w-full md:w-[min(780px,100%)] md:rounded-l-[24px]"
          style={{ height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--color-surface)", boxShadow: "var(--shadow-lg)" }}
        >
          <div className="px-4 pt-4 pb-2 md:px-6 md:pt-6 md:pb-3">{header}</div>
          <div className="px-4 pb-6 md:px-6" style={{ flex: 1, overflowY: "auto" }}>{children}</div>
          {footer && (
            <div
              className="px-4 py-3 md:px-6 md:py-4"
              style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap", background: "var(--color-surface)", borderTop: "1px solid var(--color-neutral-200)", paddingBottom: "max(var(--space-3), env(safe-area-inset-bottom))" }}
            >
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="dialog-backdrop sheet no-print" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby={id} style={{ width: `min(${width}px, 100%)` }}>
        {header}
        {children}
        {footer && <div className="dialog-actions">{footer}</div>}
      </div>
    </div>
  );
}

/** Short confirmation message at the bottom of the screen. */
export function useToast() {
  const [msg, setMsg] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);
  const show = (text: string) => setMsg({ text, key: Date.now() });
  const node = (
    <div aria-live="polite" role="status">
      {msg && <div key={msg.key} className="toast no-print">{msg.text}</div>}
    </div>
  );
  return { show, node };
}

/** Inline error line for API errors that aren't tied to a single field. */
export function FormError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="tag tag-accent-2" style={{ display: "block", fontSize: 14, padding: "8px 12px", margin: 0 }}>
      {children}
    </p>
  );
}

/** Enter must not submit a form while an IME is still composing (I18N-9). */
export function imeGuard(e: React.KeyboardEvent) {
  if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
}

/** "Name and Location" / 「機器名と設置場所」 in the admin's language. */
export function joinList(items: string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  } catch {
    return items.join(", ");
  }
}

type ShownUser = { name: string; name_furigana?: string | null };

/** CJK name: its first character (鈴); otherwise up to two initials (MS). */
export function userInitials(u: ShownUser): string {
  const name = u.name.trim();
  if (/[^\x00-\x7F]/.test(name)) return name.replace(/\s/g, "")[0] ?? "";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");
}

/** I18N-11: furigana first in the Japanese UI, otherwise the name as shown. */
export function compareShownUsers(locale: string) {
  const collator = new Intl.Collator(locale);
  const key = (u: ShownUser) => (locale === "ja" ? u.name_furigana?.trim() : "") || u.name;
  return (a: ShownUser, b: ShownUser) => collator.compare(key(a), key(b)) || collator.compare(a.name, b.name);
}
