import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apiError, dbError, readJson, requireAdmin } from "@/lib/api";
import { parseEquipmentInput } from "@/lib/equipment-input";
import { EQUIPMENT_TEXT_FIELDS, resolveI18n } from "@/lib/i18n-fields";
import type { Locale } from "@/i18n/locales";
import { equipmentView } from "@/lib/views";
import { translateTexts } from "@/lib/translate";

/**
 * FR-2.1 Add equipment (admin only). Text fields are typed once, in the admin's
 * own language ({ name: "管状炉" }), and translated into every other language on save.
 */
export async function POST(request: NextRequest) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return apiError("VALIDATION", 422);
  const parsed = parseEquipmentInput(body);
  if (!parsed.ok) return apiError("VALIDATION", 422, { fields: parsed.fields });
  const v = parsed.value;
  const editor = g.session.user.preferred_language as Locale;
  const text = await resolveI18n(body, EQUIPMENT_TEXT_FIELDS, null, editor, translateTexts);
  const hasName = Object.keys(text.patch.name ?? {}).length > 0;
  if (!v.code || !hasName) {
    return apiError("VALIDATION", 422, { fields: [!v.code && "code", !hasName && "name"].filter(Boolean) });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("equipment")
    .insert({ ...v, ...text.patch, translation_meta: text.meta, code: v.code, lab_id: g.session.lab.id })
    .select("*")
    .single();
  if (error) return dbError(error);
  return NextResponse.json({ equipment: equipmentView(data, editor), untranslated: text.untranslated }, { status: 201 });
}
