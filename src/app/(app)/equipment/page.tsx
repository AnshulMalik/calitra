import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/session";
import { EquipmentWorkspace } from "@/components/booking/Workspace";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("equipment") };
}

/**
 * Equipment workspace without a chosen instrument: on the web the first one
 * matching the filters is shown; on phones, the instrument list.
 * URL: ?q= &status= &area=
 */
export default async function EquipmentListPage({ searchParams }: PageProps<"/equipment">) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  const session = await requireSession(`/equipment${qs ? `?${qs}` : ""}`);
  return <EquipmentWorkspace session={session} sp={sp} id={null} />;
}
