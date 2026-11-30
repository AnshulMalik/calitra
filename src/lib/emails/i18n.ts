import "server-only";
import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/locales";

/** Text for the emails Calitra writes, from messages/<lang>/email.json. */
export async function emailTranslator(lang: Locale, namespace: "email.welcome" | "email.invite") {
  const messages = (await import(`../../../messages/${lang}/email.json`)).default;
  return createTranslator({ locale: lang, messages, namespace });
}

/** "https://calitra.app/" → "calitra.app", for "sign in at …" lines. */
export const hostOf = (appUrl: string) => appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
