"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/leveranciers", label: "Beoordelingen" },
  { href: "/leveranciers/register", label: "Leveranciers" },
  { href: "/leveranciers/rondes", label: "Rondes" },
  { href: "/leveranciers/criteria", label: "Criteria en drempels" },
];

/** Tabbladen binnen de module Leveranciersbeoordeling. */
export function SupplierNav() {
  const pathname = usePathname();
  const active = (href: string) =>
    href === "/leveranciers" ? pathname === "/leveranciers" || pathname.startsWith("/leveranciers/beoordeling") : pathname.startsWith(href);
  return (
    <nav className="tabs mb-6 flex gap-1 border-b border-neutral-200 print:hidden" aria-label="Leveranciersbeoordeling">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={`-mb-px border-b-2 px-3 py-2 text-sm no-underline hover:no-underline ${
            active(t.href) ? "border-brand-red font-medium text-brand-red-dark" : "border-transparent text-neutral-600 hover:text-neutral-900"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
