import Link from "next/link";

const TABS = [
  { key: "overzicht", href: "/directiebeoordeling", label: "Overzicht", edit: false },
  { key: "nieuw", href: "/directiebeoordeling/nieuw", label: "Nieuwe directiebeoordeling", edit: true },
  { key: "import", href: "/directiebeoordeling/import", label: "PowerPoint-template inlezen", edit: true },
] as const;

/** Tabbladen van de directiebeoordeling: het overzicht apart van het aanmaken (op verzoek). */
export function ReviewNav({ active, canEdit }: { active: (typeof TABS)[number]["key"]; canEdit: boolean }) {
  const tabs = TABS.filter((t) => canEdit || !t.edit);
  if (tabs.length < 2) return null;
  return (
    <nav className="tabs mb-4 flex gap-1 border-b border-neutral-200 print:hidden" aria-label="Directiebeoordeling">
      {tabs.map((t) => (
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
