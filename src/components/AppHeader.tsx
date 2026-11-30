import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CaretLeft } from "@phosphor-icons/react/ssr";
import { LangSwitch } from "./LangSwitch";
import { UserMenu } from "./UserMenu";
import { NavLinks } from "./NavLinks";
import { displayName, initials, pick } from "@/lib/content";
import type { Session } from "@/lib/session";
import type { Locale } from "@/lib/time";

/** The lab's mark: a rounded square with its initial. */
export function LabMark({ name, size = 30 }: { name: string; size?: number }) {
  const ch = name.trim()[0]?.toUpperCase() ?? "C";
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: size * 0.3, background: "var(--color-accent)", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: size * 0.47, flex: "none" }}>
      {ch}
    </span>
  );
}

/**
 * App header. Desktop: lab mark and name, pill navigation, language, user.
 * Phone: lab name (or a back link), language, avatar. Primary navigation on
 * phones is the bottom TabBar.
 */
export async function AppHeader({ session, back }: { session: Session; back?: { href: string; label: string } }) {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  const { user, lab } = session;
  const labName = pick(lab, "name", locale) || t("brand");
  const links = [
    { href: "/", label: t("nav.now"), match: "now" },
    { href: "/equipment", label: t("nav.equipment"), match: "equipment" },
    { href: "/bookings", label: t("nav.bookings"), match: "bookings" },
    ...(user.role === "admin" ? [{ href: "/admin/equipment", label: t("nav.admin"), match: "admin" }] : []),
  ];
  const menu = (showName: boolean) => (
    <UserMenu initials={initials(user, locale)} name={displayName(user, locale)} email={user.email} weekStart={user.week_start as "mon" | "sun"} showName={showName} />
  );

  return (
    <>
      {/* desktop */}
      <header className="no-print hidden md:flex" style={{ alignItems: "center", gap: "var(--space-6)", padding: "18px 28px", flexWrap: "wrap" }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, color: "inherit", textDecoration: "none" }}>
          <LabMark name={labName} />
          <span style={{ fontWeight: 650, fontSize: 15 }}>{labName}</span>
        </Link>
        <NavLinks links={links} />
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
          <LangSwitch />
          {menu(true)}
        </div>
      </header>
      {/* phone */}
      <header className="no-print flex md:hidden" style={{ alignItems: "center", gap: "var(--space-2)", padding: "14px 16px 8px" }}>
        {back ? (
          <Link href={back.href} aria-label={back.label} style={{ width: 44, height: 44, display: "grid", placeItems: "center", borderRadius: "50%", background: "var(--color-surface)", boxShadow: "var(--shadow-sm)", color: "var(--color-text)", flex: "none" }}>
            <CaretLeft weight="bold" size={20} />
          </Link>
        ) : (
          <Link href="/" style={{ display: "flex", alignItems: "center", gap: 8, color: "inherit", textDecoration: "none", minWidth: 0 }}>
            <LabMark name={labName} size={28} />
            <span style={{ fontWeight: 650, fontSize: 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{labName}</span>
          </Link>
        )}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <LangSwitch />
          {menu(false)}
        </div>
      </header>
    </>
  );
}
