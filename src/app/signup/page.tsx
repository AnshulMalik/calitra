import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { CalitraSeal } from "@/components/brand/CalitraSeal";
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
    <main className="px-4 pt-4 pb-10 md:px-8 md:pt-5" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, color: "inherit", textDecoration: "none", minHeight: 44 }}>
          <CalitraSeal size={32} />
          <span style={{ fontWeight: 650, fontSize: 15 }}>{t("brand")}</span>
        </Link>
        <div style={{ marginLeft: "auto" }}>
          <LangSwitch size="lg" />
        </div>
      </div>
      <div className="mt-10 md:mt-14" style={{ width: "100%", maxWidth: 560, marginInline: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        <h1 className="text-[30px] md:text-[36px]" style={{ margin: 0, lineHeight: 1.1, letterSpacing: "-0.03em" }}>{t("signup.title")}</h1>
        <p style={{ fontSize: 15.5, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("signup.lede")}</p>
        <SignupForm locale={locale} defaultTimeZone={locale === "ja" ? "Asia/Tokyo" : "UTC"} />
        <p style={{ fontSize: 14, color: "var(--muted)", margin: "6px 0 0", textAlign: "center" }}>
          {t("signup.haveAccount")} <Link href="/login" style={{ textDecoration: "underline", fontWeight: 600 }}>{t("signup.signIn")}</Link>
        </p>
      </div>
    </main>
  );
}
