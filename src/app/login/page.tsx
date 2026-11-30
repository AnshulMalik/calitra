import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { WarningCircle } from "@phosphor-icons/react/ssr";
import { getSession } from "@/lib/session";
import { safeNext } from "@/lib/content";
import { LabMark } from "@/components/AppHeader";
import { LangSwitch } from "@/components/LangSwitch";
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
  const error = sp.error === "expired" ? t("login.expired") : sp.error === "inactive" ? t("login.inactive") : null;

  return (
    <main className="px-[22px] pt-5 pb-8 md:px-8 md:pt-6 md:pb-10" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <LangSwitch size="lg" />
      </div>

      <div className="mt-16 md:my-auto md:py-10" style={{ width: "100%", maxWidth: 440, marginInline: "auto", display: "flex", flexDirection: "column" }}>
        <div className="md:items-center md:text-center" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={{ display: "inline-flex", borderRadius: 16, boxShadow: "0 10px 24px rgb(11 107 132 / 0.3)", width: "fit-content" }}>
            <LabMark name={t("brand")} size={52} />
          </span>
          <h1 className="text-[32px] md:text-[36px]" style={{ margin: "10px 0 0", lineHeight: 1.1, letterSpacing: "-0.03em" }}>
            {t("brand")}
            <br />
            <span style={{ fontWeight: 600, color: "var(--color-neutral-800)" }}>{t("app")}</span>
          </h1>
        </div>

        <div className="card" style={{ marginTop: 36, padding: 18, gap: 12, borderRadius: 22, boxShadow: "0 4px 16px rgb(60 45 30 / 0.06)" }}>
          {error && (
            <p role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: 0, padding: "10px 12px", borderRadius: 14, fontSize: 14, background: "var(--color-accent-2-100)", color: "var(--color-accent-2-800)" }}>
              <WarningCircle weight="bold" size={18} aria-hidden style={{ flex: "none", marginTop: 1 }} />
              {error}
            </p>
          )}
          <LoginForm next={next} />
        </div>
      </div>

      <div className="mt-auto md:mt-0" style={{ paddingTop: "var(--space-8)", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)", textAlign: "center" }}>
        <span>{t("login.help")}</span>
        <span>
          {t("login.newLab")} <Link href="/signup" style={{ textDecoration: "underline", fontWeight: 600 }}>{t("login.createLab")}</Link>
        </span>
      </div>
    </main>
  );
}
