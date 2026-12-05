"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";

/** Adres om naartoe te gaan na opslaan in een wijzigvak (het vak sluit dan). */
const EditCloseContext = createContext<string | null>(null);

export function useEditClose() {
  return useContext(EditCloseContext);
}

/**
 * Wijzigvak bovenaan een detailpagina (op verzoek: niet ingeklapt onderaan). Opent met de knop "Wijzigen" in de kop
 * (`?wijzig=1#wijzigen`); na opslaan van een formulier erin sluit het vak (zie `Form`).
 */
export function EditSection({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  return (
    <EditCloseContext.Provider value={closeHref}>
      <section id="wijzigen" className="card mb-6 scroll-mt-4 border-2 border-brand-red/40 print:hidden" aria-labelledby="wijzigen-titel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="wijzigen-titel">{title}</h2>
          <Link href={closeHref} className="btn-secondary px-3 py-1 text-sm" scroll={false}>
            ✕ Sluiten
          </Link>
        </div>
        {children}
      </section>
    </EditCloseContext.Provider>
  );
}

/** Knop in de kop van een detailpagina die het wijzigvak opent. */
export function EditButton({ href, label = "Wijzigen" }: { href: string; label?: string }) {
  return (
    <Link href={href} className="btn">
      ✎ {label}
    </Link>
  );
}
