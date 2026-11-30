"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Which top-level section a path belongs to (header pills and phone tabs). */
export function activeSection(path: string): string {
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/bookings")) return "bookings";
  if (path.startsWith("/scan")) return "scan";
  if (path.startsWith("/equipment") || path.startsWith("/q/")) return "equipment";
  return "now";
}

export function NavLinks({ links }: { links: { href: string; label: string; match: string }[] }) {
  const current = activeSection(usePathname());
  return (
    <nav className="nav-pills" aria-label="Main">
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match === current ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
