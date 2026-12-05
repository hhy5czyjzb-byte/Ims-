"use client";

import { useEffect } from "react";

/**
 * Knoppen "Alles uitklappen" / "Alles inklappen" voor de `<details>` binnen het element met `targetId`.
 * Wijst het adres naar iets in een ingeklapt onderdeel (bijv. `#vraag-…`), dan klapt dat onderdeel open.
 */
export function ToggleDetails({ targetId }: { targetId: string }) {
  const set = (open: boolean) => document.querySelectorAll<HTMLDetailsElement>(`#${targetId} details[data-toggle-group]`).forEach((d) => (d.open = open));

  useEffect(() => {
    const reveal = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      const details = el?.closest<HTMLDetailsElement>(`#${targetId} details[data-toggle-group]`);
      if (!el || !details || details.open) return;
      details.open = true;
      el.scrollIntoView({ block: "start" });
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [targetId]);

  return (
    <span className="flex gap-3 text-xs print:hidden">
      <button type="button" className="text-brand-red-dark hover:underline" onClick={() => set(true)}>
        Alles uitklappen
      </button>
      <button type="button" className="text-brand-red-dark hover:underline" onClick={() => set(false)}>
        Alles inklappen
      </button>
    </span>
  );
}
