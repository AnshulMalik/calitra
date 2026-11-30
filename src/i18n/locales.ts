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
