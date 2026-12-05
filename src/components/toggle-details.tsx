"use client";

/** Knoppen "Alles uitklappen" / "Alles inklappen" voor de `<details>` binnen het element met `targetId`. */
export function ToggleDetails({ targetId }: { targetId: string }) {
  const set = (open: boolean) => document.querySelectorAll<HTMLDetailsElement>(`#${targetId} details[data-toggle-group]`).forEach((d) => (d.open = open));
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
