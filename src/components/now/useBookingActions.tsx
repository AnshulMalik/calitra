"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/client-api";

/** The fields needed to cancel, end or re-create (Undo) one of my bookings. */
export type BookingRef = { id: string; equipmentId: string; start: string; end: string; purpose: string | null };

type Toast<B extends BookingRef> = { msg: string; undo?: B };
const TOAST_MS = 8000;

/**
 * Cancel (with an 8 s Undo toast), Undo and End now for my bookings, shared by
 * the Now home and My bookings. Keep the component that calls this mounted
 * across `router.refresh()` so the Undo toast survives a refresh.
 */
export function useBookingActions<B extends BookingRef>() {
  const t = useTranslations("my");
  const tr = useTranslations();
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Cancelled in this session: shown in place, dimmed, with Undo.
  const [cancelled, setCancelled] = useState<Record<string, true>>({});
  // Restored with Undo: the old (cancelled) row is hidden; the new booking arrives with the refresh.
  const [restored, setRestored] = useState<Record<string, true>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast<B> | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const refresh = () => startTransition(() => router.refresh());

  function showToast(next: Toast<B>, refreshAfter = false) {
    window.clearTimeout(timer.current);
    setToast(next);
    timer.current = window.setTimeout(() => {
      setToast(null);
      if (refreshAfter) refresh();
    }, TOAST_MS);
  }

  async function cancel(b: B) {
    setBusy(b.id);
    try {
      await api(`/api/bookings/${b.id}`, { method: "PATCH", body: { action: "cancel" } });
      setCancelled((s) => ({ ...s, [b.id]: true }));
      // Refresh only once the Undo window has passed, so the booking stays in place meanwhile.
      showToast({ msg: t("cancelledToast"), undo: b }, true);
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function undo(b: B) {
    setBusy(b.id);
    window.clearTimeout(timer.current);
    try {
      // Re-create the same booking (the cancelled one stays in the history).
      await api("/api/bookings", {
        method: "POST",
        body: { equipmentId: b.equipmentId, start: b.start, end: b.end, purpose: b.purpose },
      });
      setRestored((s) => ({ ...s, [b.id]: true }));
      showToast({ msg: t("restored") });
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function endNow(b: B) {
    setBusy(b.id);
    try {
      await api(`/api/bookings/${b.id}`, { method: "PATCH", body: { action: "end" } });
      showToast({ msg: t("ended") });
    } catch (e) {
      showToast({ msg: tr(`errors.${errorCode(e)}`) });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const toastEl = (
    <div aria-live="polite" role="status">
      {toast && (
        <div className="toast">
          <span>{toast.msg}</span>
          {toast.undo && (
            <button type="button" className="btn btn-ghost" disabled={busy === toast.undo.id} onClick={() => undo(toast.undo!)}>
              {t("undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return { cancelled, restored, busy, cancel, undo, endNow, toastEl };
}
