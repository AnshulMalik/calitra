"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass } from "@phosphor-icons/react";

/**
 * Equipment search (FR-3.2). The list itself is filtered on the server from
 * `?q=`; this box only updates the URL (debounced). Nothing is committed while
 * an IME composition is active (I18N-9), and Enter during composition is ignored.
 */
export function SearchBox({ q, base, label }: { q: string; base: Record<string, string>; label: string }) {
  const router = useRouter();
  const [value, setValue] = useState(q);
  const [, startTransition] = useTransition();
  const composing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const baseKey = JSON.stringify(base);
  // The last query this box sent, and the last `q` seen from the server. When the
  // URL changes from elsewhere (e.g. "Clear filters"), show that instead; echoes
  // of our own commits are ignored so typing is never overwritten.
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

  function commit(next: string, delay = 250) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const params = new URLSearchParams(JSON.parse(baseKey) as Record<string, string>);
      const trimmed = next.trim();
      setCommitted(trimmed);
      if (trimmed) params.set("q", trimmed);
      const qs = params.toString();
      startTransition(() => router.replace(qs ? `/?${qs}` : "/", { scroll: false }));
    }, delay);
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        commit(value, 0);
      }}
      style={{ position: "relative", width: "100%", maxWidth: 420 }}
    >
      <MagnifyingGlass
        weight="duotone"
        size={18}
        aria-hidden
        style={{ position: "absolute", left: 10, top: "50%", translate: "0 -50%", color: "var(--muted)", pointerEvents: "none" }}
      />
      <input
        type="search"
        className="input"
        aria-label={label}
        placeholder={label}
        value={value}
        enterKeyHint="search"
        style={{ paddingLeft: 36 }}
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
  );
}
