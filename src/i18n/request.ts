import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { getSession } from "@/lib/session";
import { DEFAULT_LOCALE, LANG_COOKIE, fromAcceptLanguage, isLocale, type Locale } from "./locales";

const NAMESPACES = ["common", "login", "signup", "operator", "dash", "qr", "detail", "book", "my", "adm", "rep"] as const;

export { LANG_COOKIE };

async function loadMessages(locale: Locale) {
  const parts = await Promise.all(NAMESPACES.map((ns) => import(`../../messages/${locale}/${ns}.json`)));
  return Object.assign({}, ...parts.map((p) => p.default));
}

/**
 * I18N-3: the language is a per-user setting. Order: profile, then the
 * cookie set by the switcher (signed-out pages), then the browser language.
 * There is no locale in the URL, so QR codes work for everyone.
 */
export default getRequestConfig(async () => {
  const session = await getSession();
  let locale: Locale | undefined = isLocale(session?.user.preferred_language) ? session.user.preferred_language : undefined;
  if (!locale) {
    const c = (await cookies()).get(LANG_COOKIE)?.value;
    if (isLocale(c)) locale = c;
  }
  if (!locale) locale = fromAcceptLanguage((await headers()).get("accept-language")) ?? DEFAULT_LOCALE;
  return {
    locale,
    messages: await loadMessages(locale),
    timeZone: session?.lab.timezone ?? "Asia/Tokyo",
  };
});
