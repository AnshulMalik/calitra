import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CaretLeft } from "@phosphor-icons/react/ssr";
import { LangSwitch } from "./LangSwitch";
import { UserMenu } from "./UserMenu";
import { NavLinks } from "./NavLinks";
import { displayName, initials, pick } from "@/lib/content";
import type { Session } from "@/lib/session";
import type { Locale } from "@/lib/time";

/**
 * App header. Desktop: lab name, nav, language switch, user.
 * Phone: lab name (or a back link), language switch, avatar. Primary
 * navigation on phones is the bottom TabBar.
 */
export async function AppHeader({ session, back }: { session: Session; back?: { href: string; label: string } }) {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const { user, lab } = session;
  const labName = pick(lab, "name", locale) || t("brand");
  const links = [
    { href: "/", label: t("nav.equipment"), match: "equipment" },
    { href: "/bookings", label: t("nav.bookings"), match: "bookings" },
    ...(user.role === "admin"
      ? [
          { href: "/admin/equipment", label: t("nav.adminEq"), match: "adminEq" },
          { href: "/admin/users", label: t("nav.adminUsers"), match: "adminUsers" },
        ]
      : []),
  ];
  const menu = (showName: boolean) => (
    <UserMenu
      initials={initials(user, locale)}
      name={displayName(user, locale)}
      email={user.email}
      weekStart={user.week_start as "mon" | "sun"}
      showName={showName}
    />
  );

  return (
    <>
      {/* desktop */}
      <header className="no-print hidden md:flex" style={{ alignItems: "center", gap: "var(--space-6)", padding: "var(--space-4) var(--space-8)", flexWrap: "wrap" }}>
        <Link href="/" style={{ display: "flex", flexDirection: "column", gap: 2, color: "inherit", textDecoration: "none" }}>
          <span style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 19, lineHeight: 1.15 }}>{labName}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{t("app")}</span>
        </Link>
        <NavLinks links={links} />
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
          <LangSwitch />
          {menu(true)}
        </div>
      </header>
      {/* phone */}
      <header className="no-print flex md:hidden" style={{ alignItems: "center", gap: "var(--space-3)", padding: "var(--space-3) var(--space-4)" }}>
        {back ? (
          <Link href={back.href} style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 44, fontSize: 16, textDecoration: "none" }}>
            <CaretLeft weight="duotone" size={20} />
            {back.label}
          </Link>
        ) : (
          <Link href="/" style={{ fontFamily: "var(--font-heading)", fontWeight: 600, fontSize: 18, lineHeight: 1.15, color: "inherit", textDecoration: "none" }}>
            {labName}
          </Link>
        )}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <LangSwitch size="lg" />
          {menu(false)}
        </div>
      </header>
    </>
  );
}
