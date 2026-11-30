import type { Database } from "./supabase/database.types";

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

export type Lab = Tables<"labs">;
export type AppUser = Tables<"users">;
export type Equipment = Tables<"equipment">;
export type BookingRow = Tables<"bookings">;

export type Role = "admin" | "member";
export type EquipmentStatus = "active" | "maintenance" | "inactive";

/** The rule fields that booking validation needs. */
export type BookingRules = Pick<
  Equipment,
  "status" | "maintenance_until" | "min_slot_minutes" | "max_slot_minutes" | "slot_step_minutes" | "advance_days"
>;

/** A confirmed booking as used by availability logic (Dates, not strings). */
export type Interval = { id?: string; start: Date; end: Date; userId?: string };

/** Error codes returned by the API (and raised by the database). */
export const ERROR_CODES = [
  "BOOKING_CONFLICT",
  "BOOKING_TOO_SHORT",
  "BOOKING_TOO_LONG",
  "BOOKING_IN_PAST",
  "BOOKING_MISALIGNED",
  "BOOKING_TOO_FAR_AHEAD",
  "EQUIPMENT_MAINTENANCE",
  "EQUIPMENT_INACTIVE",
  "BOOKING_STARTED",
  "BOOKING_ENDED",
  "BOOKING_CANCELLED",
  "BOOKING_INVALID_RANGE",
  "BOOKING_IMMUTABLE",
  "BOOKING_INVALID_STATUS",
  "LAST_ADMIN",
  "FORBIDDEN",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "EMAIL_TAKEN",
  "VALIDATION",
  "RATE_LIMITED",
  "UNKNOWN",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
