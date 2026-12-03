"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/audits/cyclus", label: "Auditprogramma" },
  { href: "/audits/cyclus/normdekking", label: "Normdekking" },
  { href: "/audits/cyclus/normeisen", label: "Per normeis per jaar" },
  { href: "/audits/cyclus/bevindingen", label: "Terugkerende bevindingen" },
];

/** Tabbladen binnen de auditplanning. */
export function CycleNav() {
  const pathname = usePathname();
  const active = (href: string) => (href === "/audits/cyclus" ? pathname === href : pathname.startsWith(href));
  return (
    <nav className="tabs mb-6 flex gap-1 border-b border-neutral-200 print:hidden" aria-label="Auditplanning">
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
