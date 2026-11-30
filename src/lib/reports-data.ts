import "server-only";
import { createClient } from "./supabase/server";
import { displayName, initials, localize, pick } from "./content";
import { dayKey, type Locale } from "./time";
import { buildReport, isPeriodKind, periodOf, type Period, type ReportBooking } from "./reports";
import type { Session } from "./session";

export type ReportEquipment = { id: string; code: string; name: string; location: string; inactive: boolean; minSlot: number; maxSlot: number };
export type ReportUser = { id: string; name: string; initials: string; email: string; role: string; language: string; active: boolean };

/** Reads ?p=week|month|quarter&d=YYYY-MM-DD (default: this month). */
export function periodFromParams(sp: Record<string, string | string[] | undefined>, tz: string, now = new Date()): Period {
  const today = dayKey(now, tz);
  const p = typeof sp.p === "string" && isPeriodKind(sp.p) ? sp.p : "month";
  const d = typeof sp.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= today ? sp.d : today;
  return periodOf(p, d, today, tz);
}

/**
 * Everything a report needs for one lab and one period (plus the period before,
 * for comparisons). Read as the signed-in admin: row-level security keeps it to
 * their own lab. Names and notes come back in the admin's language.
 */
export async function loadReportData(session: Session, period: Period, locale: Locale) {
  const supabase = await createClient();
  const [{ data: rows, error }, { data: equipment }, { data: users }] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, equipment_id, user_id, starts_at, ends_at, status, purpose_note, purpose_lang, purpose_i18n")
      .lt("starts_at", period.end.toISOString())
      .gt("ends_at", period.prevStart.toISOString())
      .order("starts_at", { ascending: false })
      .limit(20000),
    supabase.from("equipment").select("*").order("code"),
    supabase.from("users").select("id, email, name, name_i18n, translation_meta, role, preferred_language, is_active"),
  ]);
  if (error) throw error;

  const bookings: ReportBooking[] = (rows ?? []).map((r) => ({
    id: r.id,
    equipmentId: r.equipment_id,
    userId: r.user_id,
    start: new Date(r.starts_at!),
    end: new Date(r.ends_at!),
    cancelled: r.status === "cancelled",
    purpose: !r.purpose_note ? null : r.purpose_lang === locale ? r.purpose_note : localize(r.purpose_i18n, locale) || r.purpose_note,
  }));
  const eq: ReportEquipment[] = (equipment ?? []).map((e) => ({
    id: e.id, code: e.code, name: pick(e, "name", locale) || e.code, location: pick(e, "location", locale),
    inactive: e.status === "inactive", minSlot: e.min_slot_minutes, maxSlot: e.max_slot_minutes,
  }));
  const us: ReportUser[] = (users ?? []).map((u) => ({
    id: u.id, name: displayName(u, locale), initials: initials(u, locale), email: u.email, role: u.role,
    language: u.preferred_language, active: u.is_active,
  }));
  return {
    bookings,
    equipment: eq,
    users: us,
    eqById: new Map(eq.map((e) => [e.id, e])),
    userById: new Map(us.map((u) => [u.id, u])),
    tz: session.lab.timezone,
  };
}

/**
 * One report as the pages and the CSV export see it: the whole lab, or one
 * instrument, or one member. The working-hours share is measured against the
 * lab's active instruments (or the one instrument).
 */
export async function reportFor(
  session: Session,
  sp: Record<string, string | string[] | undefined>,
  locale: Locale,
  scope: { equipmentId?: string; userId?: string } = {},
) {
  const tz = session.lab.timezone;
  const now = new Date();
  const period = periodFromParams(sp, tz, now);
  const data = await loadReportData(session, period, locale);
  let bookings = data.bookings;
  let equipmentIds = data.equipment.filter((e) => !e.inactive).map((e) => e.id);
  if (scope.equipmentId) {
    bookings = bookings.filter((b) => b.equipmentId === scope.equipmentId);
    equipmentIds = [scope.equipmentId];
  }
  if (scope.userId) bookings = bookings.filter((b) => b.userId === scope.userId);
  const report = buildReport({ bookings, period, tz, now, equipmentIds });
  return { ...data, period, report, now };
}
