"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { ScheduleBooking } from "@/lib/data";
import { BookingSheet } from "./BookingSheet";
import type { Me, SheetEquipment } from "./util";

/**
 * QR landing primary action (FR-7.3): one big button that opens the booking
 * sheet pre-filled with the next slot. Book next slot → Book → done.
 */
export function QrBook({ eq, tz, me, bookings, slot, label, sub }: {
  eq: SheetEquipment;
  tz: string;
  me: Me;
  bookings: ScheduleBooking[];
  slot: { start: string; end: string };
  label: string;
  sub: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<{ key: number; start: string; end: string } | null>(null);
  const onChanged = useCallback(() => router.refresh(), [router]);
  const onClose = useCallback(() => setOpen(null), []);
  const onRangeChange = useCallback((start: string, end: string) => setOpen((o) => (o ? { ...o, start, end } : o)), []);

  return (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block btn-xl"
        onClick={() => setOpen((o) => ({ key: (o?.key ?? 0) + 1, start: slot.start, end: slot.end }))}
        style={{ minHeight: 76, borderRadius: 22 }}
      >
        <span style={{ fontSize: 20, fontWeight: 700 }}>{label}</span>
        <span className="tabular" style={{ fontSize: 14, fontWeight: 500, opacity: 0.92 }}>{sub}</span>
      </button>
      {open && (
        <BookingSheet
          key={open.key}
          eq={eq}
          tz={tz}
          me={me}
          bookings={bookings}
          init={{ mode: "new", start: slot.start, end: slot.end }}
          start={open.start}
          end={open.end}
          onRangeChange={onRangeChange}
          onChanged={onChanged}
          onClose={onClose}
        />
      )}
    </>
  );
}
