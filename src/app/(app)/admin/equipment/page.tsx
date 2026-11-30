import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/AppHeader";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { EquipmentAdmin } from "@/components/admin/EquipmentAdmin";
import { bookingsStartingBetween, futureBookingsByEquipment } from "@/components/admin/counts";
import { listEquipment } from "@/lib/data";
import { requireAdminPage } from "@/lib/session";
import { equipmentView } from "@/lib/views";
import { addDays, dayKey, startOfDay, startOfWeek, type Locale } from "@/lib/time";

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
  const tz = session.lab.timezone;
  // "This week" in the lab's time zone, starting on the admin's first day of the week.
  const weekKey = startOfWeek(dayKey(new Date(), tz), session.user.week_start === "sun" ? "sun" : "mon");
  const [rows, future, week] = await Promise.all([
    listEquipment({ includeInactive: true }),
    futureBookingsByEquipment(),
    bookingsStartingBetween(startOfDay(weekKey, tz), startOfDay(addDays(weekKey, 7), tz)),
  ]);
  const equipment = rows.map((e) => equipmentView(e, locale));
  const stats = {
    total: rows.length,
    active: rows.filter((e) => e.status === "active").length,
    maintenance: rows.filter((e) => e.status === "maintenance").length,
    week,
  };
  return (
    <>
      <AppHeader session={session} />
      <EquipmentAdmin equipment={equipment} future={future} stats={stats} tabs={<AdminTabs current="equipment" />} tz={tz} locale={locale} />
    </>
  );
}
