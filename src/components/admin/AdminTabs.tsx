import Link from "next/link";
import { getTranslations } from "next-intl/server";

/** Page-level switch between the admin screens (links, not ARIA tabs: each is its own page). */
export async function AdminTabs({ current }: { current: "equipment" | "users" | "reports" }) {
  const t = await getTranslations("adm");
  const items = [
    { key: "equipment", href: "/admin/equipment", label: t("eqTitle") },
    { key: "users", href: "/admin/users", label: t("usersTitle") },
    { key: "reports", href: "/admin/reports", label: t("repTitle") },
  ] as const;
  return (
    <nav aria-label={t("sections")} className="no-print" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: "var(--color-neutral-200)", flex: "none" }}>
      {items.map((it) => {
        const on = it.key === current;
        return (
          <Link
            key={it.key}
            href={it.href}
            aria-current={on ? "page" : undefined}
            style={{
              display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 10,
              fontSize: 14, fontWeight: on ? 600 : 500, textDecoration: "none",
              background: on ? "var(--color-surface)" : "transparent",
              color: on ? "var(--color-text)" : "var(--color-neutral-800)",
              boxShadow: on ? "var(--shadow-sm)" : "none",
            }}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
