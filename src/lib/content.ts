import type { Locale } from "./time";

/** A per-language map of one text field: {"en": "...", "ja": "..."}. */
export type I18nMap = Partial<Record<string, string>>;
/** Per-field translation metadata: the language it was written in, and hand-corrected languages. */
export type FieldMeta = { src?: string; hand?: string[] };

function asMap(v: unknown): I18nMap {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as I18nMap) : {};
}

/** The field's source language from a row's translation_meta, if recorded. */
export function sourceLang(meta: unknown, field: string): string | undefined {
  const m = asMap(meta)[field] as unknown;
  return m && typeof m === "object" ? (m as FieldMeta).src : undefined;
}

/**
 * One language of a multilingual value (I18N-6): the viewer's language, else the
 * original it was written in, else any language that has text — never empty
 * when some language has text.
 */
export function localize(value: unknown, locale: Locale, src?: string): string {
  const m = asMap(value);
  const ok = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
  if (ok(m[locale])) return m[locale];
  if (src && ok(m[src])) return m[src];
  return Object.values(m).find(ok) ?? "";
}

/** A row's text field in the viewer's language (fields are jsonb language maps). */
export function pick<T extends Record<string, unknown>>(row: T, field: string, locale: Locale): string {
  return localize(row[field], locale, sourceLang(row.translation_meta, field));
}

/** Usage notes are stored one per line. */
export function pickLines<T extends Record<string, unknown>>(row: T, field: string, locale: Locale): string[] {
  return pick(row, field, locale)
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Anything with a user's name: `name` as typed, plus its per-language rendering. */
type NamedUser = { name: string; name_i18n?: unknown; translation_meta?: unknown };

/** The user's name in the viewer's language (generated once on save, correctable by admins). */
export function displayName(u: NamedUser | null | undefined, locale: Locale): string {
  if (!u) return "";
  return localize(u.name_i18n, locale, sourceLang(u.translation_meta, "name")) || u.name;
}

/** "MS" in English; first character of the Japanese name (鈴) in Japanese. */
export function initials(u: NamedUser, locale: Locale): string {
  const name = displayName(u, locale);
  // CJK names: the first character (鈴); otherwise up to two initials (MS).
  if (/[^\x00-\x7F]/.test(name)) return name.replace(/\s/g, "")[0] ?? "";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");
}

/** I18N-11: sort by furigana in Japanese mode when present, otherwise by name. */
export function compareUsers(locale: Locale) {
  // I18N-11: furigana first in Japanese mode, otherwise the name as shown.
  const key = (u: NamedUser & { name_furigana?: string | null }) =>
    (locale === "ja" ? u.name_furigana?.trim() : "") || displayName(u, locale);
  const collator = new Intl.Collator(locale);
  return (a: NamedUser & { name_furigana?: string | null }, b: NamedUser & { name_furigana?: string | null }) =>
    collator.compare(key(a), key(b));
}

/** Only allow same-site relative paths as post-login destinations. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  // A link copied out of a sentence often brings the full stop or comma with it
  // ("/operator."); no Calitra path ends in punctuation, so drop it.
  return next.replace(/[.,;:!?)\]'"]+$/, "") || "/";
}
