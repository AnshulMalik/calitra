"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarCheck, Flask, QrCode } from "@phosphor-icons/react";
import { activeSection } from "./NavLinks";

/** Phone bottom navigation (Equipment · My bookings · Scan QR). */
export function TabBar() {
  const t = useTranslations("nav");
  const current = activeSection(usePathname());
  const tabs = [
    { key: "equipment", href: "/", label: t("equipment"), Icon: Flask },
    { key: "bookings", href: "/bookings", label: t("bookings"), Icon: CalendarCheck },
    { key: "scan", href: "/scan", label: t("scan"), Icon: QrCode },
  ];
  return (
    <nav
      className="no-print grid md:hidden"
      style={{
        position: "sticky", bottom: 0, zIndex: 30, gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        background: "var(--color-surface)", padding: "var(--space-1) var(--space-2) calc(var(--space-2) + env(safe-area-inset-bottom))",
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
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, minHeight: 60,
              textDecoration: "none", color: on ? "var(--color-accent-700)" : "var(--color-neutral-700)", fontWeight: on ? 600 : 400,
            }}
          >
            <Icon size={24} weight="duotone" />
            <span style={{ fontSize: 12, lineHeight: 1.2, textAlign: "center" }}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
