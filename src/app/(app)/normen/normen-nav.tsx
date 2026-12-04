import Link from "next/link";

const TABS = [
  { key: "normen", href: "/normen", label: "Normen en dekking" },
  { key: "relatiematrix", href: "/normen/relatiematrix", label: "Relatiematrix" },
  { key: "bewijsbronnen", href: "/normen/bewijsbronnen", label: "Bewijsbronnen" },
  { key: "matrix", href: "/normen/matrix", label: "Audit-ready-score" },
] as const;

/** Tabbladen van Normenbeheer, zodat elk onderdeel (o.a. de relatiematrix en de audit-ready-score) apart staat. */
export function NormenNav({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="tabs mb-4 flex gap-1 border-b border-neutral-200 print:hidden" aria-label="Normenbeheer">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap no-underline ${
            t.key === active ? "border-brand-red font-semibold text-brand-red-dark" : "border-transparent text-neutral-600 hover:text-neutral-900"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
