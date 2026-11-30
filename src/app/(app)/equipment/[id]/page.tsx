import { getLocale } from "next-intl/server";
import { requireSession } from "@/lib/session";
import { getEquipment } from "@/lib/data";
import { pick } from "@/lib/content";
import type { Locale } from "@/lib/time";
import { EquipmentWorkspace } from "@/components/booking/Workspace";

export async function generateMetadata({ params }: PageProps<"/equipment/[id]">) {
  const { id } = await params;
  const eq = await getEquipment(id);
  if (!eq) return {};
  const locale = (await getLocale()) as Locale;
  return { title: pick(eq, "name", locale) };
}

/**
 * Screen 03 · Equipment workspace with an instrument selected (FR-3.2, FR-3.3, FR-4.1).
 * URL: ?date=YYYY-MM-DD &view=day|week &book=next &start=<ISO> &edit=<bookingId> &q= &status= &area=
 */
export default async function EquipmentPage({ params, searchParams }: PageProps<"/equipment/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  const session = await requireSession(`/equipment/${id}${qs ? `?${qs}` : ""}`);
  return <EquipmentWorkspace session={session} sp={sp} id={id} />;
}
