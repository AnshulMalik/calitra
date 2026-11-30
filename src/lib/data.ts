import "server-only";
import { createClient } from "./supabase/server";
import { getSession } from "./session";
import { displayName, localize } from "./content";
import type { Locale } from "@/i18n/locales";
import type { Equipment, Interval } from "./types";

/** A confirmed booking as sent to pages and client components (ISO strings, serializable). */
export type ScheduleBooking = {
  id: string;
  equipmentId: string;
  start: string;
  end: string;
  userId: string;
  /** The booker's name in the viewer's language. */
  userName: string;
  /** The note in the viewer's language (the original for its author). */
  purpose: string | null;
  status: "confirmed" | "cancelled";
  cancelledAt: string | null;
};

const BOOKING_SELECT =
  "id, equipment_id, starts_at, ends_at, user_id, purpose_note, purpose_lang, purpose_i18n, status, cancelled_at, user:users(name, name_i18n, translation_meta)";

type Row = {
  id: string;
  equipment_id: string;
  starts_at: string | null;
  ends_at: string | null;
  user_id: string;
  purpose_note: string | null;
  purpose_lang: string | null;
  purpose_i18n: unknown;
  status: string;
  cancelled_at: string | null;
  user: { name: string; name_i18n: unknown; translation_meta: unknown } | null;
};

type Viewer = { id: string; locale: Locale } | null;

async function viewer(): Promise<Viewer> {
  const s = await getSession();
  return s ? { id: s.user.id, locale: s.user.preferred_language as Locale } : null;
}

/**
 * Booking notes are written once and machine-translated once; everyone, the
 * author included, sees the viewer's current language (a member may switch
 * language after writing a note).
 */
function localizedPurpose(r: Row, v: Viewer): string | null {
  if (!r.purpose_note) return null;
  if (!v || !r.purpose_lang || r.purpose_lang === v.locale) return r.purpose_note;
  return localize(r.purpose_i18n, v.locale) || r.purpose_note;
}

function toSchedule(r: Row, v: Viewer): ScheduleBooking {
  return {
    id: r.id,
    equipmentId: r.equipment_id,
    start: new Date(r.starts_at!).toISOString(),
    end: new Date(r.ends_at!).toISOString(),
    userId: r.user_id,
    userName: r.user ? displayName(r.user, v?.locale ?? "ja") : "",
    purpose: localizedPurpose(r, v),
    status: r.status as ScheduleBooking["status"],
    cancelledAt: r.cancelled_at,
  };
}

export function toInterval(b: ScheduleBooking): Interval {
  return { id: b.id, start: new Date(b.start), end: new Date(b.end), userId: b.userId };
}

/** Equipment visible in the booking UI (FR-2.3: inactive is hidden). */
export async function listEquipment(opts: { includeInactive?: boolean } = {}): Promise<Equipment[]> {
  const supabase = await createClient();
  let q = supabase.from("equipment").select("*").order("code");
  if (!opts.includeInactive) q = q.neq("status", "inactive");
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

export async function getEquipment(id: string): Promise<Equipment | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("equipment").select("*").eq("id", id).maybeSingle();
  return data;
}

export async function getEquipmentByToken(token: string): Promise<Equipment | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("equipment").select("*").eq("qr_token", token).maybeSingle();
  return data;
}

/** Confirmed bookings overlapping [from, to), for one or more instruments. */
export async function bookingsBetween(equipmentIds: string[] | null, from: Date, to: Date): Promise<ScheduleBooking[]> {
  const supabase = await createClient();
  let q = supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .eq("status", "confirmed")
    .lt("starts_at", to.toISOString())
    .gt("ends_at", from.toISOString())
    .order("starts_at");
  if (equipmentIds) q = q.in("equipment_id", equipmentIds);
  const { data, error } = await q;
  if (error) throw error;
  const v = await viewer();
  return (data as unknown as Row[]).map((r) => toSchedule(r, v));
}

/** FR-5.1: upcoming soonest first, past most recent first (includes cancelled). */
export async function myBookings(userId: string, now: Date) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .eq("user_id", userId)
    .order("starts_at", { ascending: true });
  if (error) throw error;
  const v = await viewer();
  const all = (data as unknown as Row[]).map((r) => toSchedule(r, v));
  const upcoming = all.filter((b) => b.status === "confirmed" && new Date(b.end) > now);
  const past = all
    .filter((b) => !(b.status === "confirmed" && new Date(b.end) > now))
    .sort((a, b) => b.start.localeCompare(a.start));
  return { upcoming, past };
}

export async function getBooking(id: string): Promise<ScheduleBooking | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("bookings").select(BOOKING_SELECT).eq("id", id).maybeSingle();
  return data ? toSchedule(data as unknown as Row, await viewer()) : null;
}
