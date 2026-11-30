import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, dbError, readJson, requireAdmin } from "@/lib/api";
import { USER_TEXT_FIELDS, resolveI18n } from "@/lib/i18n-fields";
import { isLocale, type Locale } from "@/i18n/locales";
import { userView } from "@/lib/views";
import { translateTexts } from "@/lib/translate";
import { sendMemberInvite } from "@/lib/invites";
import { displayName, localize } from "@/lib/content";

type Body = {
  email?: string;
  /** The person's name, typed once in the admin's language; other languages are generated. */
  name?: string;
  name_furigana?: string | null;
  role?: string;
  preferred_language?: string;
  invite?: boolean;
};

/**
 * FR-6.1 Add a user (admin only). Creates the auth identity with the service
 * role, then the profile row as the admin (RLS-checked). Optionally emails a
 * sign-in link straight away.
 */
export async function POST(request: NextRequest) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const b = await readJson<Body>(request);
  const email = b?.email?.trim().toLowerCase();
  const name = b?.name?.trim();
  const fields = [
    !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "email" : null,
    !name ? "name" : null,
    b?.role && !["admin", "member"].includes(b.role) ? "role" : null,
    b?.preferred_language && !isLocale(b.preferred_language) ? "preferred_language" : null,
  ].filter(Boolean);
  if (fields.length) return apiError("VALIDATION", 422, { fields });

  const supabase = await createClient();
  const { data: dupe } = await supabase.from("users").select("id").eq("email", email!).maybeSingle();
  if (dupe) return apiError("EMAIL_TAKEN", 409, { fields: ["email"] });

  const admin = createAdminClient();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: email!,
    email_confirm: true,
    user_metadata: { lang: b?.preferred_language ?? g.session.lab.default_language }, // sign-in email language
  });
  if (authErr || !created.user) {
    if (authErr?.code === "email_exists") return apiError("EMAIL_TAKEN", 409, { fields: ["email"] });
    console.error("createUser failed", authErr);
    return apiError("UNKNOWN", 500);
  }

  const names = await resolveI18n({ name }, USER_TEXT_FIELDS, null, g.session.user.preferred_language as Locale, translateTexts);
  const { data, error } = await supabase
    .from("users")
    .insert({
      id: created.user.id,
      lab_id: g.session.lab.id,
      email: email!,
      name: name!, // as typed: used for sorting and as the fallback
      name_i18n: names.patch.name_i18n,
      translation_meta: names.meta,
      name_furigana: b?.name_furigana?.trim() || null,
      role: (b?.role as "admin" | "member") ?? "member",
      preferred_language: isLocale(b?.preferred_language) ? b.preferred_language : g.session.lab.default_language,
    })
    .select("*")
    .single();
  if (error) {
    await admin.auth.admin.deleteUser(created.user.id);
    return dbError(error);
  }

  if (b?.invite !== false) {
    // An invitation in the new member's language, from the admin who added them.
    const lang = data.preferred_language as Locale;
    await sendMemberInvite({
      userId: data.id, email: data.email, lang,
      labName: localize(g.session.lab.name, lang) || "Calitra",
      name: displayName(data, lang),
      inviterName: displayName(g.session.user, lang),
      appUrl: process.env.APP_URL ?? request.nextUrl.origin,
    });
  }
  return NextResponse.json({ user: userView(data, g.session.user.preferred_language as Locale), untranslated: names.untranslated }, { status: 201 });
}
