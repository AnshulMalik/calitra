import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { getSession } from "@/lib/session";

/** Unknown or inactive instrument (FR-2.3: inactive is hidden from members). */
export default async function EquipmentNotFound() {
  const session = await getSession();
  const t = await getTranslations("detail");
  return (
    <>
      {session && <AppHeader session={session} back={{ href: "/equipment", label: t("back") }} />}
      <main className="px-4 py-10 md:px-8" style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", alignItems: "flex-start", maxWidth: 560 }}>
        <MagnifyingGlass size={40} weight="duotone" style={{ color: "var(--color-accent-700)" }} aria-hidden />
        <h1 style={{ fontSize: 30, margin: 0 }}>{t("notFound")}</h1>
        <p style={{ margin: 0, color: "var(--color-neutral-800)" }}>{t("notFoundSub")}</p>
        <Link href="/equipment" className="btn btn-primary" style={{ minHeight: 52 }}>{t("toList")}</Link>
      </main>
    </>
  );
}
