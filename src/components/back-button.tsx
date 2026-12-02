"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const KEY = "ims-pages-visited";

/**
 * Knop "← Terug" bovenaan elke pagina: terug naar de vorige pagina in de app (zoals de terugknop van de browser).
 * Is er in dit tabblad nog geen vorige pagina in de app (bijv. een link in een nieuw tabblad), dan naar het
 * bovenliggende onderdeel.
 */
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();
  const pathname = usePathname();

  // Tellen hoeveel pagina's in dit tabblad zijn bezocht (per tabblad, via sessionStorage).
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, String(Number(sessionStorage.getItem(KEY) ?? "0") + 1));
    } catch {
      /* geen opslag beschikbaar: dan altijd naar het bovenliggende onderdeel */
    }
  }, [pathname]);

  return (
    <button
      type="button"
      onClick={() => {
        let visited = 0;
        try {
          visited = Number(sessionStorage.getItem(KEY) ?? "0");
        } catch {
          visited = 0;
        }
        if (visited > 1) {
          try {
            sessionStorage.setItem(KEY, String(visited - 2)); // de terugstap telt bij het laden weer op
          } catch {
            /* niets */
          }
          router.back();
        } else router.push(fallbackHref);
      }}
      className="btn-secondary inline-flex items-center gap-1 px-3 py-1 text-sm print:hidden"
      title="Terug naar de vorige pagina"
    >
      <span aria-hidden>←</span> Terug
    </button>
  );
}
