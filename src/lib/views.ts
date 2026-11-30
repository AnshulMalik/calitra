/**
 * What the browser is allowed to see: rows resolved to ONE language, the
 * viewer's. Pages and API responses send these instead of raw rows, so a
 * client component never receives another language's text.
 */
import type { Locale } from "@/i18n/locales";
import { displayName, pick } from "./content";
import type { AppUser, Equipment } from "./types";

export type EquipmentView = {
  id: string;
  code: string;
  model: string | null;
  name: string;
  description: string;
  usage_notes: string;
  area: string;
  location: string;
  maintenance_note: string;
  photo_url: string | null;
  min_slot_minutes: number;
  max_slot_minutes: number;
  slot_step_minutes: number;
  advance_days: number | null;
  status: string;
  maintenance_until: string | null;
  qr_token: string;
};

export function equipmentView(e: Equipment, locale: Locale): EquipmentView {
  return {
    id: e.id,
    code: e.code,
    model: e.model,
    name: pick(e, "name", locale) || e.code,
    description: pick(e, "description", locale),
    usage_notes: pick(e, "usage_notes", locale),
    area: pick(e, "area", locale),
    location: pick(e, "location", locale),
    maintenance_note: pick(e, "maintenance_note", locale),
    photo_url: e.photo_url,
    min_slot_minutes: e.min_slot_minutes,
    max_slot_minutes: e.max_slot_minutes,
    slot_step_minutes: e.slot_step_minutes,
    advance_days: e.advance_days,
    status: e.status,
    maintenance_until: e.maintenance_until,
    qr_token: e.qr_token,
  };
}

export type UserView = {
  id: string;
  email: string;
  /** The name in the viewer's language. */
  name: string;
  name_furigana: string | null;
  role: string;
  preferred_language: string;
  is_active: boolean;
};

type UserRowLike = Pick<AppUser, "id" | "email" | "name" | "name_i18n" | "translation_meta" | "name_furigana" | "role" | "preferred_language" | "is_active">;

export function userView(u: UserRowLike, locale: Locale): UserView {
  return {
    id: u.id,
    email: u.email,
    name: displayName(u, locale),
    name_furigana: u.name_furigana,
    role: u.role,
    preferred_language: u.preferred_language,
    is_active: u.is_active,
  };
}
