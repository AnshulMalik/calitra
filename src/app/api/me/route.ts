import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { dbError, readJson } from "@/lib/api";
import { getSession } from "@/lib/session";
import { isLocale, type Locale } from "@/i18n/locales";
import { syncAuthLang } from "@/lib/auth-lang";

const YEAR = 60 * 60 * 24 * 365;

/**
 * Language and week-start preferences (I18N-3, I18N-10). Works signed out
 * too: the language is then kept in a cookie only.
 */
export async function PATCH(request: NextRequest) {
  const body = await readJson<{ preferred_language?: string; week_start?: string }>(request);
  const patch: { preferred_language?: Locale; week_start?: "mon" | "sun" } = {};
  if (isLocale(body?.preferred_language)) patch.preferred_language = body.preferred_language;
  if (body?.week_start === "mon" || body?.week_start === "sun") patch.week_start = body.week_start;
  if (!Object.keys(patch).length) return NextResponse.json({ code: "VALIDATION" }, { status: 422 });

  if (patch.preferred_language) {
    (await cookies()).set("lang", patch.preferred_language, { path: "/", maxAge: YEAR, sameSite: "lax" });
  }
  const session = await getSession();
  if (session) {
    const supabase = await createClient();
    const { error } = await supabase.from("users").update(patch).eq("id", session.user.id);
    if (error) return dbError(error);
    if (patch.preferred_language) await syncAuthLang(session.user.id, patch.preferred_language);
  }
  return NextResponse.json({ ok: true });
}
