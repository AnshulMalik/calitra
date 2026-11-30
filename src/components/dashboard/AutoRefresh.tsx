"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps live status fresh (FR-3.1): re-renders the server page every
 * `seconds` while the tab is visible, and right away when it becomes visible
 * again after being hidden for longer than that.
 */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const ms = seconds * 1000;
    let last = Date.now();
    const refresh = () => {
      last = Date.now();
      router.refresh();
    };
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, ms);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= ms) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, seconds]);
  return null;
}
