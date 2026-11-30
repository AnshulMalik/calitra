import type { Equipment } from "./types";

// Identifiers only. Bilingual text fields (name, description, …) are handled by
// resolveI18n in src/lib/i18n-fields.ts: typed once, translated once on save.
const TEXT_FIELDS = ["code", "model"] as const;
const INT_FIELDS = ["min_slot_minutes", "max_slot_minutes", "slot_step_minutes", "advance_days"] as const;

export type EquipmentInput = Partial<Pick<Equipment, (typeof TEXT_FIELDS)[number] | (typeof INT_FIELDS)[number] | "status" | "maintenance_until">>;

/** Whitelist and normalise admin input. Returns null fields for blank strings. */
export function parseEquipmentInput(body: Record<string, unknown>): { ok: true; value: EquipmentInput } | { ok: false; fields: string[] } {
  const value: Record<string, unknown> = {};
  const bad: string[] = [];
  for (const f of TEXT_FIELDS) {
    if (f in body) {
      const v = body[f];
      if (v !== null && typeof v !== "string") bad.push(f);
      else value[f] = typeof v === "string" && v.trim() ? v.trim() : null;
    }
  }
  for (const f of INT_FIELDS) {
    if (f in body) {
      const v = body[f];
      if (v === null || v === "") {
        if (f === "advance_days") value[f] = null;
        else bad.push(f);
      } else if (!Number.isInteger(Number(v)) || Number(v) <= 0) bad.push(f);
      else value[f] = Number(v);
    }
  }
  if ("status" in body) {
    if (!["active", "maintenance", "inactive"].includes(String(body.status))) bad.push("status");
    else value.status = body.status;
  }
  if ("maintenance_until" in body) {
    const v = body.maintenance_until;
    if (v === null || v === "") value.maintenance_until = null;
    else if (typeof v !== "string" || isNaN(Date.parse(v))) bad.push("maintenance_until");
    else value.maintenance_until = new Date(v).toISOString();
  }
  if ("code" in value && !value.code) bad.push("code");
  if (value.slot_step_minutes != null && ![5, 10, 15, 20, 30, 60].includes(value.slot_step_minutes as number)) bad.push("slot_step_minutes");
  if (value.min_slot_minutes != null && value.max_slot_minutes != null && (value.max_slot_minutes as number) < (value.min_slot_minutes as number)) bad.push("max_slot_minutes");
  return bad.length ? { ok: false, fields: bad } : { ok: true, value: value as EquipmentInput };
}
