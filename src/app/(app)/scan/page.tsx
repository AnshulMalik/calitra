import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { QrCode } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/lib/session";
import { ScanCamera } from "./ScanCamera";

export async function generateMetadata() {
  const t = await getTranslations("dash");
  return { title: t("scanTitle") };
}

/** Phone tab "Scan QR": how to scan an instrument label, plus an in-browser scanner where supported. */
export default async function ScanPage() {
  const session = await requireSession("/scan");
  const t = await getTranslations("dash");
  const steps = [t("scanStep1"), t("scanStep2"), t("scanStep3")];

  return (
    <>
      <AppHeader session={session} />
      <main
        className="px-[var(--space-4)] pt-[var(--space-2)] md:px-[var(--space-8)] md:pt-[var(--space-4)]"
        style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", paddingBottom: "var(--space-8)", maxWidth: 560 }}
      >
        <QrCode weight="duotone" size={44} aria-hidden style={{ color: "var(--color-neutral-700)" }} />
        <h1 className="text-[30px] md:text-[36px]" style={{ margin: 0 }}>{t("scanTitle")}</h1>
        <p style={{ fontSize: 16, margin: 0, textWrap: "pretty" }}>{t("scanIntro")}</p>
        <ol style={{ margin: 0, paddingLeft: "1.4em", display: "flex", flexDirection: "column", gap: "var(--space-1)", fontSize: 16 }}>
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <ScanCamera />
        <Link href="/" style={{ fontSize: 16, minHeight: 44, display: "inline-flex", alignItems: "center", alignSelf: "flex-start" }}>
          {t("scanList")}
        </Link>
      </main>
    </>
  );
}
