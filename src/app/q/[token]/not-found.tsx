import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { QrCode } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { getSession } from "@/lib/session";

/** Unknown, replaced or inactive QR token. */
export default async function QrNotFound() {
  const session = await getSession();
  const t = await getTranslations("qr");
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      {session && <AppHeader session={session} />}
      <main className="px-4 py-10 md:px-8" style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", alignItems: "flex-start", maxWidth: 560 }}>
        <QrCode size={44} weight="duotone" style={{ color: "var(--color-accent-700)" }} aria-hidden />
        <h1 style={{ fontSize: 30, margin: 0 }}>{t("notFound")}</h1>
        <p style={{ margin: 0, color: "var(--color-neutral-800)" }}>{t("notFoundSub")}</p>
        <Link href="/equipment" className="btn btn-primary btn-block" style={{ minHeight: 56, fontSize: 17 }}>{t("toList")}</Link>
      </main>
    </div>
  );
}
