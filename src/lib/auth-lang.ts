import "server-only";
import { createAdminClient } from "./supabase/admin";

/**
 * Mirror a user's language onto their auth identity (user_metadata.lang), which
 * the sign-in email template reads to write in that one language.
 */
export async function syncAuthLang(userId: string, lang: string) {
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, { user_metadata: { lang } });
  if (error) console.error("could not store language on auth user", error.message);
}
