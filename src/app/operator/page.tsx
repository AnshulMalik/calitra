import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getOperatorEmail } from "@/lib/operator";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteStates } from "@/lib/invites";
import { localize } from "@/lib/content";
import { CalitraSeal } from "@/components/brand/CalitraSeal";
import { LangSwitch } from "@/components/LangSwitch";
import { SignOut } from "@phosphor-icons/react/ssr";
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
    admin.from("users").select("id, lab_id, email, role, is_active"),
    admin.from("equipment").select("lab_id, status"),
  ]);
  // Whether each admin has signed in yet (from their auth identity).
  const states = await inviteStates((users ?? []).filter((u) => u.role === "admin" && u.is_active).map((u) => u.id));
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
      admins: members.filter((u) => u.role === "admin").map((u) => ({ email: u.email, joined: Boolean(states[u.id]?.joined) })),
      instruments: (equipment ?? []).filter((e) => e.lab_id === l.id && e.status !== "inactive").length,
    };
  });
  return (
    <main className="px-4 pt-4 pb-10 md:px-8 md:pt-5" style={{ width: "100%", maxWidth: 1280, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <CalitraSeal size={32} />
          <span style={{ fontWeight: 650, fontSize: 15 }}>{t("brand")}</span>
        </span>
        <span className="tag tag-neutral" style={{ overflowWrap: "anywhere" }}>{operator}</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <LangSwitch />
          {/* Operators may have no lab, so no app header and user menu: sign out here. */}
          <form action="/auth/signout" method="post">
            <button type="submit" className="btn btn-secondary">
              <SignOut weight="bold" size={16} aria-hidden />{t("common.signOut")}
            </button>
          </form>
        </div>
      </div>
      <OperatorConsole labs={rows} locale={locale} />
    </main>
  );
}
