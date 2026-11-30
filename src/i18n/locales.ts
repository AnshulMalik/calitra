/**
 * The single list of UI / content languages. To add a language:
 *  1. add it here (code + its own name for the switcher),
 *  2. add messages/<code>/*.json (scripts/check-i18n.mjs enforces key parity),
 *  3. insert it into public.locales (a migration).
 * Stored content is translated into every language listed here on save.
 */
export const LOCALES = ["en", "ja"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ja";

/** Each language's name in itself (the switcher shows these regardless of UI language). */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", ja: "日本語" };
/** Short switcher labels. */
export const LOCALE_SHORT: Record<Locale, string> = { en: "EN", ja: "日本語" };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Cookie holding a signed-out visitor's chosen language (landing, sign-in, sign-up). */
export const LANG_COOKIE = "lang";

/** First supported language in the browser's preference list (by primary subtag), e.g. "ja-JP,en;q=0.8" → "ja". */
export function fromAcceptLanguage(header: string | null | undefined): Locale | undefined {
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

/**
 * The language for the public landing page, for a visitor who isn't signed in:
 * their own earlier choice, then their device's language, then where they are
 * (a visitor in Japan whose device uses neither language gets Japanese), else English.
 * The device comes before the location on purpose: a researcher in Japan with
 * an English phone most likely wants English.
 */
export function landingLocale(o: { chosen?: string | null; acceptLanguage?: string | null; country?: string | null }): Locale {
  if (isLocale(o.chosen)) return o.chosen;
  const device = fromAcceptLanguage(o.acceptLanguage);
  if (device) return device;
  if (o.country?.toUpperCase() === "JP") return "ja";
  return "en";
}
