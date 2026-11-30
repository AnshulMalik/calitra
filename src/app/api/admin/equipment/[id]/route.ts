import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apiError, dbError, readJson, requireAdmin } from "@/lib/api";
import { parseEquipmentInput } from "@/lib/equipment-input";
import { EQUIPMENT_TEXT_FIELDS, resolveI18n } from "@/lib/i18n-fields";
import type { Locale } from "@/i18n/locales";
import { equipmentView } from "@/lib/views";
import { translateTexts } from "@/lib/translate";

/**
 * FR-2.2 edit any field (rule changes apply to new bookings only),
 * FR-2.3 deactivate (future bookings are kept and flagged),
 * FR-2.4 maintenance with optional end date.
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/admin/equipment/[id]">) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return apiError("VALIDATION", 422);
  const parsed = parseEquipmentInput(body);
  if (!parsed.ok) return apiError("VALIDATION", 422, { fields: parsed.fields });
  const v = parsed.value;
  if (v.status && v.status !== "maintenance" && !("maintenance_until" in v)) v.maintenance_until = null;

  const supabase = await createClient();
  const { data: current } = await supabase.from("equipment").select("*").eq("id", id).maybeSingle();
  if (!current) return apiError("NOT_FOUND", 404);
  const editor = g.session.user.preferred_language as Locale;
  const text = await resolveI18n(body, EQUIPMENT_TEXT_FIELDS, current, editor, translateTexts);
  if ("name" in text.patch && !Object.keys(text.patch.name).length) return apiError("VALIDATION", 422, { fields: ["name"] });
  if (v.status && v.status !== "maintenance") {
    // Maintenance notes only make sense while under maintenance.
    text.patch.maintenance_note = {};
    delete text.meta.maintenance_note;
  }
  const { data, error } = await supabase
    .from("equipment")
    .update({ ...v, ...text.patch, translation_meta: text.meta })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) return dbError(error);
  if (!data) return apiError("NOT_FOUND", 404);

  const { count } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("equipment_id", id)
    .eq("status", "confirmed")
    .gt("ends_at", new Date().toISOString());
  return NextResponse.json({ equipment: equipmentView(data, editor), futureBookings: count ?? 0, untranslated: text.untranslated });
}
