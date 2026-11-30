import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { QrCode } from "@phosphor-icons/react/ssr";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/lib/session";
import { ScanCamera } from "./ScanCamera";

export async function generateMetadata() {
  const t = await getTranslations("qr");
  return { title: t("scanTitle") };
}

/** Phone tab "Scan QR": how to scan an instrument label, plus an in-browser scanner where supported. */
export default async function ScanPage() {
  const session = await requireSession("/scan");
  const t = await getTranslations("qr");
  const steps = [t("scanStep1"), t("scanStep2"), t("scanStep3")];

  return (
    <>
      <AppHeader session={session} />
      <main className="px-4 pt-1 pb-8 md:px-7" style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%", maxWidth: 560 }}>
        <div className="card" style={{ padding: 20, gap: 14 }}>
          <span aria-hidden style={{ width: 52, height: 52, borderRadius: 16, background: "var(--color-accent-100)", color: "var(--color-accent)", display: "grid", placeItems: "center" }}>
            <QrCode weight="bold" size={28} />
          </span>
          <h1 style={{ margin: 0, fontSize: 26 }}>{t("scanTitle")}</h1>
          <p style={{ fontSize: 15, margin: 0, color: "var(--color-neutral-800)", textWrap: "pretty" }}>{t("scanIntro")}</p>
          <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
            {steps.map((s, i) => (
              <li key={s} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, background: "var(--color-field)", fontSize: 15 }}>
                <span aria-hidden className="tabular" style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--color-surface)", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 13, flex: "none" }}>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <ScanCamera />
        </div>
        <Link href="/equipment" className="btn btn-secondary btn-block" style={{ minHeight: 52, fontSize: 15 }}>
          {t("scanList")}
        </Link>
      </main>
    </>
  );
}
