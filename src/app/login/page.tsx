import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { safeNext } from "@/lib/content";
import { LangSwitch } from "@/components/LangSwitch";
import { formatDateLong, type Locale } from "@/lib/time";
import { LoginForm } from "./LoginForm";

export async function generateMetadata() {
  const t = await getTranslations("login");
  return { title: t("title") };
}

/** Screen 01 · Login: magic link, no self-signup (FR-1.1). */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  if (await getSession()) redirect(next);

  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const error = sp.error === "expired" ? t("login.expired") : sp.error === "inactive" ? t("login.inactive") : null;
  const today = formatDateLong(new Date(), locale, "Asia/Tokyo");

  return (
    <main className="px-4 pt-3 pb-6 md:px-24 md:pt-6 md:pb-10" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <span className="hidden md:inline" style={{ fontSize: 14, color: "var(--muted)" }}>{t("app")}</span>
        <div style={{ marginLeft: "auto" }}>
          <LangSwitch size="lg" />
        </div>
      </div>

      <div className="mt-24 md:mt-28" style={{ maxWidth: 460, display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
        <h1 className="md:hidden" style={{ fontSize: 44, margin: 0 }}>{t("brand")}</h1>
        <div className="cmyk-head hidden md:block" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 76, lineHeight: 1.05, letterSpacing: "-0.02em" }}>
          <h1 className="paper" style={{ font: "inherit", margin: 0 }}>{t("brand")}</h1>
          <span className="plate plate-c" aria-hidden>{t("brand")}</span>
          <span className="plate plate-m" aria-hidden>{t("brand")}</span>
          <span className="plate plate-y" aria-hidden>{t("brand")}</span>
        </div>
        <span className="text-[19px] md:text-[22px]" style={{ color: "var(--color-neutral-800)" }}>{t("app")}</span>

        <div className="mt-14 md:mt-10">
          {error && (
            <p role="alert" className="tag tag-accent-2" style={{ display: "block", fontSize: 14, padding: "8px 12px", marginBottom: "var(--space-3)" }}>
              {error}
            </p>
          )}
          <LoginForm next={next} />
        </div>
      </div>

      <div style={{ marginTop: "auto", paddingTop: "var(--space-8)", display: "flex", gap: "var(--space-6)", flexWrap: "wrap", fontSize: 14, color: "var(--muted)" }}>
        <span className="hidden md:inline tabular">{today}</span>
        <span>{t("login.help")}</span>
        <span>
          {t("login.newLab")} <Link href="/signup" style={{ textDecoration: "underline" }}>{t("login.createLab")}</Link>
        </span>
      </div>
    </main>
  );
}
