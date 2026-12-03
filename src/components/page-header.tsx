import Link from "next/link";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { ExportButtons } from "@/components/print-button";
import { PageTextEditor } from "@/components/page-text-editor";
import { BackButton } from "@/components/back-button";
import { pagePattern } from "@/lib/page-texts";
import { getPageTexts } from "@/lib/page-texts-data";
import { currentRole } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { RichText } from "@/components/rich-text";

/**
 * Kop van elke pagina: kruimelpad, titel, toelichting en knoppen. De toelichting kan QHSE per pagina wijzigen
 * ("✎ tekst wijzigen"); een eigen tekst vervangt de standaardtekst (of komt eronder als de standaard geen tekst is).
 */
export async function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  print = true,
  excelHref,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: { href: string; label: string }[];
  /** Knoppen "Afdrukken / PDF", "Excel" en "Word" tonen (standaard op elke pagina). */
  print?: boolean;
  /** Eigen Excel-bestand (bijv. een rekenbestand met formules) in plaats van de tabellen van de pagina. */
  excelHref?: string;
}) {
  const path = (await headers()).get("x-ims-path");
  const pattern = path ? pagePattern(path) : null;
  const [texts, role] = await Promise.all([pattern ? getPageTexts() : Promise.resolve({} as Record<string, string>), currentRole()]);
  const custom = pattern ? texts[pattern] : undefined;
  const canEditText = !!pattern && !!role && can(role, "pagetexts.edit");
  const plain = typeof description === "string";
  // Terugknop op elke pagina behalve het dashboard; zonder vorige pagina naar het bovenliggende onderdeel.
  const parent = breadcrumb?.length ? breadcrumb[breadcrumb.length - 1].href : path ? path.replace(/\/[^/]+$/, "") || "/" : "/";
  const showBack = path !== "/";
  return (
    <div className="mb-6">
      {(showBack || breadcrumb) && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          {showBack && <BackButton fallbackHref={parent} />}
          {breadcrumb && (
            <nav className="text-sm text-neutral-500" aria-label="Kruimelpad">
              {breadcrumb.map((b, i) => (
                <span key={b.href}>
                  {i > 0 && " / "}
                  <Link href={b.href} className="text-neutral-500">
                    {b.label}
                  </Link>
                </span>
              ))}
            </nav>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1>{title}</h1>
          {description && !(plain && custom) && <div className="mt-1 max-w-3xl text-sm text-neutral-600">{description}</div>}
          {custom && <RichText className="mt-1 max-w-3xl text-sm text-neutral-600" text={custom} />}
          {canEditText && <PageTextEditor pattern={pattern!} text={custom ?? (plain ? (description as string) : "")} isCustom={!!custom} />}
        </div>
        {(actions || print) && (
          <div className="flex flex-wrap gap-2 print:hidden">
            {actions}
            {print && <ExportButtons excelHref={excelHref} />}
          </div>
        )}
      </div>
    </div>
  );
}
