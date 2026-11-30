import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getOperatorEmail } from "@/lib/operator";
import { createAdminClient } from "@/lib/supabase/admin";
import { localize } from "@/lib/content";
import { LangSwitch } from "@/components/LangSwitch";
import type { Locale } from "@/lib/time";
import { OperatorConsole, type LabRow } from "./OperatorConsole";

export async function generateMetadata() {
  const t = await getTranslations("operator");
  return { title: t("title") };
}

/** Calitra operator console: every lab, create, disable. Not visible to anyone else (404). */
export default async function OperatorPage() {
  const operator = await getOperatorEmail();
  if (!operator) notFound();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations();
  const admin = createAdminClient();
  const [{ data: labs }, { data: users }, { data: equipment }] = await Promise.all([
    admin.from("labs").select("id, name, timezone, default_language, is_active, created_via, created_at").order("created_at", { ascending: false }),
    admin.from("users").select("lab_id, email, role, is_active"),
    admin.from("equipment").select("lab_id, status"),
  ]);
  const rows: LabRow[] = (labs ?? []).map((l) => {
    const members = (users ?? []).filter((u) => u.lab_id === l.id && u.is_active);
    return {
      id: l.id,
      name: localize(l.name, locale) || "—",
      timezone: l.timezone,
      isActive: l.is_active,
      via: l.created_via as LabRow["via"],
      createdAt: l.created_at,
      members: members.length,
      admins: members.filter((u) => u.role === "admin").map((u) => u.email),
      instruments: (equipment ?? []).filter((e) => e.lab_id === l.id && e.status !== "inactive").length,
    };
  });
  return (
    <main className="px-4 pt-3 pb-10 md:px-8" style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", paddingTop: "var(--space-2)" }}>
        <span style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 19 }}>{t("brand")}</span>
        <span className="text-muted" style={{ fontSize: 13 }}>{operator}</span>
        <div style={{ marginLeft: "auto" }}><LangSwitch /></div>
      </div>
      <OperatorConsole labs={rows} locale={locale} />
    </main>
  );
}
