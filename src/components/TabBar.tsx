"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarCheck, Flask, House, QrCode } from "@phosphor-icons/react";
import { activeSection } from "./NavLinks";

/** Phone bottom navigation: Now · Equipment · My bookings · Scan. */
export function TabBar() {
  const t = useTranslations("nav");
  const current = activeSection(usePathname());
  const tabs = [
    { key: "now", href: "/", label: t("now"), Icon: House },
    { key: "equipment", href: "/equipment", label: t("equipment"), Icon: Flask },
    { key: "bookings", href: "/bookings", label: t("bookings"), Icon: CalendarCheck },
    { key: "scan", href: "/scan", label: t("scan"), Icon: QrCode },
  ];
  return (
    <nav
      className="no-print grid md:hidden"
      style={{
        position: "sticky", bottom: 0, zIndex: 30, gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
        background: "var(--color-surface)", borderTop: "1px solid var(--color-neutral-200)",
        padding: "6px 8px calc(10px + env(safe-area-inset-bottom))",
      }}
    >
      {tabs.map(({ key, href, label, Icon }) => {
        const on = key === current;
        return (
          <Link
            key={key}
            href={href}
            aria-current={on ? "page" : undefined}
            style={{
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, minHeight: 54,
              textDecoration: "none", color: on ? "var(--color-accent)" : "var(--color-neutral-700)", fontWeight: on ? 600 : 500,
            }}
          >
            <Icon size={23} weight={on ? "fill" : "regular"} />
            <span style={{ fontSize: 11.5, lineHeight: 1.2, textAlign: "center" }}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
