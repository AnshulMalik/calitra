import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { LangSwitch } from "@/components/LangSwitch";
import type { Locale } from "@/lib/time";
import { SignupForm } from "./SignupForm";

export async function generateMetadata() {
  const t = await getTranslations("signup");
  return { title: t("title") };
}

/** Self-serve lab sign-up (the lab's first admin). */
export default async function SignupPage() {
  if (await getSession()) redirect("/");
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  return (
    <main className="px-4 pt-3 pb-10 md:px-24 md:pt-6" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <Link href="/" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 18, color: "inherit", textDecoration: "none" }}>{t("brand")}</Link>
        <div style={{ marginLeft: "auto" }}>
          <LangSwitch size="lg" />
        </div>
      </div>
      <div className="mt-12 md:mt-16" style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <h1 style={{ fontSize: 40, margin: 0 }}>{t("signup.title")}</h1>
        <p style={{ fontSize: 16, color: "var(--muted)", margin: 0 }}>{t("signup.lede")}</p>
        <SignupForm locale={locale} defaultTimeZone={locale === "ja" ? "Asia/Tokyo" : "UTC"} />
        <p style={{ fontSize: 14, color: "var(--muted)", margin: 0 }}>
          {t("signup.haveAccount")} <Link href="/login" style={{ textDecoration: "underline" }}>{t("signup.signIn")}</Link>
        </p>
      </div>
    </main>
  );
}
