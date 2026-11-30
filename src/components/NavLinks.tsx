"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function activeSection(path: string): string {
  if (path.startsWith("/admin/equipment")) return "adminEq";
  if (path.startsWith("/admin/users")) return "adminUsers";
  if (path.startsWith("/bookings")) return "bookings";
  if (path.startsWith("/scan")) return "scan";
  return "equipment";
}

export function NavLinks({ links }: { links: { href: string; label: string; match: string }[] }) {
  const current = activeSection(usePathname());
  return (
    <nav className="nav" style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match === current ? "page" : undefined} style={{ padding: "var(--space-1) 0", minHeight: 44, display: "inline-flex", alignItems: "center" }}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
