import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, dbError, readJson, requireAdmin } from "@/lib/api";
import { USER_TEXT_FIELDS, resolveI18n } from "@/lib/i18n-fields";
import { isLocale, type Locale } from "@/i18n/locales";
import { syncAuthLang } from "@/lib/auth-lang";
import { userView, type UserView } from "@/lib/views";
import { translateTexts } from "@/lib/translate";

type Body = {
  /** The name in the admin's own language: rewrites it if they wrote the original, otherwise corrects their language. */
  name?: string;
  name_furigana?: string | null;
  role?: string;
  preferred_language?: string;
  is_active?: boolean;
  cancelFutureBookings?: boolean;
};

/**
 * FR-6.2 change role, deactivate / reactivate. FR-6.3 optionally cancel the
 * user's future bookings. FR-6.4 the last admin can't be demoted or
 * deactivated (enforced by a database trigger, returned as LAST_ADMIN).
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const b = await readJson<Body>(request);
  if (!b) return apiError("VALIDATION", 422);

  const patch: Record<string, unknown> = {};
  let untranslated: string[] = [];
  const supabase = await createClient();
  if (b.name !== undefined) {
    if (!b.name?.trim()) return apiError("VALIDATION", 422, { fields: ["name"] });
    const { data: cur } = await supabase.from("users").select("name, name_i18n, translation_meta").eq("id", id).maybeSingle();
    if (!cur) return apiError("NOT_FOUND", 404);
    const names = await resolveI18n({ name: b.name }, USER_TEXT_FIELDS, cur, g.session.user.preferred_language as Locale, translateTexts);
    Object.assign(patch, names.patch, { translation_meta: names.meta });
    untranslated = names.untranslated;
    if (names.sourceChanged.includes("name")) patch.name = b.name.trim(); // the name as typed by its author
  }
  if (b.name_furigana !== undefined) patch.name_furigana = b.name_furigana?.trim() || null;
  if (b.role !== undefined) {
    if (!["admin", "member"].includes(b.role)) return apiError("VALIDATION", 422, { fields: ["role"] });
    patch.role = b.role;
  }
  if (b.preferred_language !== undefined) {
    if (!isLocale(b.preferred_language)) return apiError("VALIDATION", 422, { fields: ["preferred_language"] });
    patch.preferred_language = b.preferred_language;
  }
  if (typeof b.is_active === "boolean") patch.is_active = b.is_active;

  let user: UserView | null = null;
  if (Object.keys(patch).length) {
    const { data, error } = await supabase.from("users").update(patch).eq("id", id).select("*").maybeSingle();
    if (error) return dbError(error);
    if (!data) return apiError("NOT_FOUND", 404);
    user = userView(data, g.session.user.preferred_language as Locale);
  }

  let cancelled = 0;
  if (b.is_active === false && b.cancelFutureBookings) {
    const { data, error } = await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("user_id", id)
      .eq("status", "confirmed")
      .gt("starts_at", new Date().toISOString())
      .select("id");
    if (error) return dbError(error);
    cancelled = data.length;
  }

  // FR-1.2: deactivated users cannot sign in. Ban the auth identity so no
  // new session can be issued; reactivating lifts the ban.
  if (typeof b.is_active === "boolean") {
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: b.is_active ? "none" : "876000h" });
    if (error) console.error("ban update failed", error);
  }

  if (patch.preferred_language) await syncAuthLang(id, patch.preferred_language as string);
  return NextResponse.json({ user, cancelled, untranslated });
}
