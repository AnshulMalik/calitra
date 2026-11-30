import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { UsersAdmin, type AdminUserRow } from "@/components/admin/UsersAdmin";
import { upcomingBookingsByUser } from "@/components/admin/counts";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/locales";
import { requireAdminPage } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/lib/time";
import { userView } from "@/lib/views";
import { inviteStates } from "@/lib/invites";

export async function generateMetadata() {
  const t = await getTranslations("adm");
  return { title: t("usersTitle") };
}

/**
 * Admin · Users (FR-6.1–6.4). Only name, furigana and email are kept (NFR-4).
 * Names are resolved to the admin's language before reaching the client.
 */
export default async function AdminUsersPage() {
  const session = await requireAdminPage();
  const locale = (await getLocale()) as Locale;
  const supabase = await createClient();
  const [{ data, error }, upcoming] = await Promise.all([
    supabase.from("users").select("id, email, name, name_i18n, translation_meta, name_furigana, role, preferred_language, is_active"),
    upcomingBookingsByUser(),
  ]);
  if (error) throw error;
  // Who hasn't signed in yet (their invitation can be resent).
  const states = await inviteStates(data.map((u) => u.id));
  // Furigana is a Japanese reading, used (sorting, search, editing) only in the Japanese UI.
  const users: AdminUserRow[] = data.map((u) => {
    const view = userView(u, locale);
    return {
      ...view,
      name_furigana: locale === "ja" ? view.name_furigana : null,
      upcoming: upcoming[u.id] ?? 0,
      pending: !states[u.id]?.joined,
    };
  });
  const defaultLang = isLocale(session.lab.default_language) ? session.lab.default_language : DEFAULT_LOCALE;
  return (
    <>
      <AppHeader session={session} />
      <UsersAdmin users={users} meId={session.user.id} locale={locale} defaultLang={defaultLang} tabs={<AdminTabs current="users" />} />
    </>
  );
}
