"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * The current time, ticking every 30 s. Starts from the server’s `now` so the
 * first client render matches the server-rendered HTML.
 */
export function useNow(initialIso?: string, everyMs = 30_000): Date {
  const [now, setNow] = useState(() => (initialIso ? new Date(initialIso) : new Date()));
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 1_000);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [everyMs]);
  return now;
}

const PHONE = "(max-width: 767px)";

/** True below the md breakpoint. Server snapshot: false (desktop). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(PHONE);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}
