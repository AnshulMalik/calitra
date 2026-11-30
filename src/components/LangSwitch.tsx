"use client";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { api } from "@/lib/client-api";
import { LOCALES, LOCALE_NAMES, LOCALE_SHORT, type Locale } from "@/i18n/locales";

/**
 * Language switcher (I18N-3): saves to the profile and applies instantly.
 * Each option is labelled in its own language — the one deliberate place where
 * more than one language appears, so a user stuck in the wrong one can find theirs.
 * A segmented control for two or three languages, a select beyond that.
 */
export function LangSwitch({ size = "md" }: { size?: "md" | "lg" }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (l: Locale) => {
    if (l === locale) return;
    start(async () => {
      await api("/api/me", { method: "PATCH", body: { preferred_language: l } }).catch(() => {});
      router.refresh();
    });
  };

  if (LOCALES.length > 3) {
    return (
      <select className="input" aria-label={t("language")} value={locale} onChange={(e) => set(e.target.value as Locale)} style={{ width: "auto", minHeight: 44 }}>
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>
        ))}
      </select>
    );
  }
  const pad = size === "lg" ? "8px 14px" : "5px 12px";
  return (
    <div className="seg" role="radiogroup" aria-label={t("language")} aria-busy={pending}>
      {LOCALES.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={locale === l} lang={l} title={LOCALE_NAMES[l]} className="seg-opt" style={{ padding: pad }} onClick={() => set(l)}>
          {LOCALE_SHORT[l]}
        </button>
      ))}
    </div>
  );
}
