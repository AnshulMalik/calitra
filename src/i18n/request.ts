import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { getSession } from "@/lib/session";
import { DEFAULT_LOCALE, LOCALES, isLocale, type Locale } from "./locales";

const NAMESPACES = ["common", "login", "signup", "operator", "dash", "qr", "detail", "book", "my", "adm"] as const;

export const LANG_COOKIE = "lang";

/** First supported language in the browser's preference list (by primary subtag). */
function fromAcceptLanguage(header: string | null): Locale | undefined {
  const prefs = (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .filter((p) => p.lang && !Number.isNaN(p.q))
    .sort((a, b) => b.q - a.q);
  return prefs.map((p) => p.lang).find((l): l is Locale => (LOCALES as readonly string[]).includes(l));
}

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
