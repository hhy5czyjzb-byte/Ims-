"use client";

import { useEffect, useState } from "react";
import { brand } from "@/theme/brand";

const fmt = () => new Date().toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" });

/** Tekst veilig in een CSS-string (`content: "…"`). */
export function cssString(text: string): string {
  return `"${text.replace(/[\\"]/g, (c) => `\\${c}`).replace(/[\n\r]+/g, " ")}"`;
}

/** Chrome en Edge vanaf versie 131 tonen tekst en afbeeldingen in de paginakop (`@page { @top-left … }`). */
function supportsPageMarginBoxes(): boolean {
  const m = navigator.userAgent.match(/(?:Chrome|Chromium|Edg)\/(\d+)/);
  return !!m && Number(m[1]) >= 131 && !/Firefox\//.test(navigator.userAgent);
}

/**
 * Kop van elke uitdraai (PDF / afdrukken): logo links en 'Integraal managementsysteem · uitgedraaid op … door …' rechts,
 * in de koptekst van de pagina zelf (bovenmarge), op elke pagina. Browsers zonder paginakoppen krijgen dezelfde kop
 * bovenaan de eerste pagina.
 */
export function PrintHeader({ userName }: { userName: string }) {
  const [now, setNow] = useState("");
  const [marginBoxes, setMarginBoxes] = useState(false);
  useEffect(() => {
    setNow(fmt());
    const ok = supportsPageMarginBoxes();
    setMarginBoxes(ok);
    if (ok) document.documentElement.dataset.pageHeader = "1";
    const update = () => setNow(fmt());
    window.addEventListener("beforeprint", update);
    return () => window.removeEventListener("beforeprint", update);
  }, []);
  // Twee regels: CSS-strings achter elkaar, met "\\A" (regelafbreking) ertussen.
  const info = `${cssString("Integraal managementsysteem")} "\\A" ${cssString(`Uitgedraaid op ${now} door ${userName}`)}`;
  return (
    <>
      {marginBoxes && now && (
        // Tekst rechts in de paginakop; het logo links staat vast in globals.css.
        <style>{`@media print { @page { @top-right { content: ${info}; } } }`}</style>
      )}
      <div className="print-header hidden print:flex" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brand.logo.color} alt="Rouwmaat Groep" className="h-[12mm] w-auto" />
        <div className="text-right text-[8pt] leading-tight text-neutral-500">
          <div>Integraal managementsysteem</div>
          <div suppressHydrationWarning>
            Uitgedraaid op {now} door {userName}
          </div>
        </div>
      </div>
    </>
  );
}
