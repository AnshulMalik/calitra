import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { EquipmentAdmin } from "@/components/admin/EquipmentAdmin";
import { futureBookingsByEquipment } from "@/components/admin/counts";
import { listEquipment } from "@/lib/data";
import { requireAdminPage } from "@/lib/session";
import { equipmentView } from "@/lib/views";
import type { Locale } from "@/lib/time";

export async function generateMetadata() {
  const t = await getTranslations("adm");
  return { title: t("eqTitle") };
}

/**
 * Admin · Equipment (FR-2.1–2.5): every instrument, including inactive ones.
 * Rows are resolved to the admin's language before reaching the client.
 */
export default async function AdminEquipmentPage() {
  const session = await requireAdminPage();
  const locale = (await getLocale()) as Locale;
  const [rows, future] = await Promise.all([listEquipment({ includeInactive: true }), futureBookingsByEquipment()]);
  const equipment = rows.map((e) => equipmentView(e, locale));
  return (
    <>
      <AppHeader session={session} />
      <EquipmentAdmin equipment={equipment} future={future} tz={session.lab.timezone} locale={locale} />
    </>
  );
}
