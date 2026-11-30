import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { QrLabel, type StickerText } from "@/components/admin/QrLabel";
import { LOCALES, isLocale } from "@/i18n/locales";
import { getEquipment } from "@/lib/data";
import { requireAdminPage } from "@/lib/session";
import { localize, pick } from "@/lib/content";
import type { Locale } from "@/lib/time";

export async function generateMetadata({ params }: PageProps<"/admin/equipment/[id]/qr">) {
  const t = await getTranslations("adm");
  const eq = await getEquipment((await params).id);
  const locale = (await getLocale()) as Locale;
  return { title: eq ? `${t("qrTitle")} · ${pick(eq, "name", locale)}` : t("qrTitle") };
}

/**
 * FR-2.5 printable QR sticker. A shared physical label, so it is the one place
 * text appears in more than one language: the admin picks up to two, and the
 * sticker shows its text in each (see QrLabel).
 */
export default async function QrPrintPage({ params }: PageProps<"/admin/equipment/[id]/qr">) {
  const session = await requireAdminPage();
  const { id } = await params;
  const eq = await getEquipment(id);
  if (!eq) notFound();
  const t = await getTranslations("adm");
  const locale = (await getLocale()) as Locale;
  const { lab } = session;

  const texts: StickerText[] = await Promise.all(
    LOCALES.map(async (l) => {
      const msgs = (await import(`../../../../../../../messages/${l}/adm.json`)).default as { adm: { qrScan: string } };
      return {
        lang: l,
        name: pick(eq, "name", l) || eq.code,
        location: pick(eq, "location", l),
        lab: localize(lab.name, l),
        scan: msgs.adm.qrScan,
      };
    }),
  );
  // Default: two languages: the admin's, then the lab's default, then the rest in config order.
  const defaultLangs = [...new Set([locale, lab.default_language, ...LOCALES])].filter((l) => isLocale(l)).slice(0, 2);

  return (
    <>
      <AppHeader session={session} back={{ href: "/admin/equipment", label: t("eqTitle") }} />
      <QrLabel
        id={eq.id}
        code={eq.code}
        title={pick(eq, "name", locale)}
        inactive={eq.status === "inactive"}
        texts={texts}
        defaultLangs={defaultLangs}
      />
    </>
  );
}
