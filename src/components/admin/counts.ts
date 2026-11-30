import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Confirmed bookings that haven't ended, per instrument. Same predicate as
 * PATCH /api/admin/equipment/:id `futureBookings`, so the list flag and the
 * message after deactivating agree.
 */
export async function futureBookingsByEquipment(): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bookings")
    .select("equipment_id")
    .eq("status", "confirmed")
    .gt("ends_at", new Date().toISOString());
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of data) out[r.equipment_id] = (out[r.equipment_id] ?? 0) + 1;
  return out;
}

/**
 * Confirmed bookings that haven't started, per user. Same predicate as the
 * `cancelFutureBookings` option of PATCH /api/admin/users/:id (started
 * bookings can't be cancelled), so the checkbox count is what gets cancelled.
 */
export async function upcomingBookingsByUser(): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bookings")
    .select("user_id")
    .eq("status", "confirmed")
    .gt("starts_at", new Date().toISOString());
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of data) out[r.user_id] = (out[r.user_id] ?? 0) + 1;
  return out;
}

/** Confirmed bookings starting in [from, to): the "bookings this week" figure on Admin · Equipment. */
export async function bookingsStartingBetween(from: Date, to: Date): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("status", "confirmed")
    .gte("starts_at", from.toISOString())
    .lt("starts_at", to.toISOString());
  if (error) throw error;
  return count ?? 0;
}
