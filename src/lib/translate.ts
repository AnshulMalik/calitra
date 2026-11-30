import "server-only";
import { LOCALES, type Locale } from "@/i18n/locales";

/**
 * Google Cloud Translation (Basic, v2). Called once when text is saved, never
 * when it is viewed. Returns null when translation is unavailable (no key,
 * network error, quota), and the caller keeps the original text only:
 * readers then fall back to the original language (I18N-6).
 *
 * Env: GOOGLE_TRANSLATE_API_KEY. For tests, TRANSLATE_FAKE=1 returns
 * "<text> [ja]" style strings without calling Google.
 */
const ENDPOINT = "https://translation.googleapis.com/language/translate/v2";
const TIMEOUT_MS = 5000;

export async function translateTexts(texts: string[], from: Locale, to: Locale): Promise<string[] | null> {
  if (!texts.length) return [];
  if (process.env.TRANSLATE_FAKE === "1") return texts.map((t) => `${t} [${to}]`);
  const key = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!key) {
    console.warn("GOOGLE_TRANSLATE_API_KEY is not set: saving text without translation");
    return null;
  }
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      // The key goes in a header, not the URL, so it never lands in access logs.
      headers: { "Content-Type": "application/json", "X-goog-api-key": key },
      body: JSON.stringify({ q: texts, source: from, target: to, format: "text" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("Translation failed", res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const data = (await res.json()) as { data?: { translations?: { translatedText: string }[] } };
    const out = data.data?.translations?.map((t) => t.translatedText);
    return out && out.length === texts.length ? out : null;
  } catch (e) {
    console.error("Translation failed", e);
    return null;
  }
}

/**
 * A booking note, kept as written in the booker's language, with one-time
 * translations into every other language (missing ones fall back to the original).
 */
export async function translateNote(text: string | null | undefined, lang: Locale) {
  const note = text?.trim() || null;
  if (!note) return { purpose_note: null, purpose_lang: null, purpose_i18n: {} };
  const purpose_i18n: Record<string, string> = {};
  for (const to of LOCALES) {
    if (to === lang) continue;
    const out = await translateTexts([note], lang, to);
    if (out?.[0]) purpose_i18n[to] = out[0];
  }
  return { purpose_note: note, purpose_lang: lang, purpose_i18n };
}
