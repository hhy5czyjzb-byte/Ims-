"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FILTER_SEPARATOR, filterValues } from "@/lib/filter-values";

type Opt = { value: string; label: string };

/**
 * Keuzelijst met vinkjes voor filters: meerdere keuzes tegelijk (binnen één filter geldt "een van de keuzes").
 * Verstuurt één verborgen veld `name` met de waarden gescheiden door "|" (zie `filter-values.ts`), zodat links,
 * exports en bestaande enkele waarden (`?status=OPEN`) blijven werken.
 */
export function MultiSelect({
  name,
  options,
  defaultValue,
  placeholder = "Alle",
  className,
}: {
  name: string;
  options: Opt[];
  defaultValue?: string | null;
  placeholder?: string;
  className?: string;
}) {
  const [selected, setSelected] = useState<string[]>(() => filterValues(defaultValue));
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggle = (v: string) => setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]));
  // Volgorde van de lijst aanhouden; een gekozen waarde die niet (meer) in de lijst staat blijft bewaard.
  const ordered = [...options.filter((o) => selected.includes(o.value)).map((o) => o.value), ...selected.filter((v) => !options.some((o) => o.value === v))];
  const labels = ordered.map((v) => options.find((o) => o.value === v)?.label ?? v);
  const summary = labels.length === 0 ? placeholder : labels.length <= 2 ? labels.join(", ") : `${labels[0]} + ${labels.length - 1} andere`;

  return (
    <div ref={ref} className={`relative ${className ?? ""}`}>
      <input type="hidden" name={name} value={ordered.join(FILTER_SEPARATOR)} />
      <button
        type="button"
        className={`input flex min-w-36 items-center justify-between gap-2 text-left ${labels.length ? "font-medium" : "text-neutral-600"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        title={labels.join(", ") || placeholder}
      >
        <span className="max-w-56 truncate">{summary}</span>
        <span aria-hidden className="text-xs text-neutral-500">
          {labels.length > 1 ? `(${labels.length}) ` : ""}▾
        </span>
      </button>
      {open && (
        <div
          id={id}
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 z-30 mt-1 max-h-80 min-w-full overflow-auto rounded-md border border-neutral-200 bg-white p-1 text-sm shadow-lg"
          style={{ width: "max-content", maxWidth: "min(24rem, calc(100vw - 2rem))" }}
        >
          {options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-neutral-50">
              <input type="checkbox" className="mt-0.5" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
              <span>{o.label}</span>
            </label>
          ))}
          {options.length === 0 && <p className="px-2 py-1.5 text-neutral-500">Geen keuzes</p>}
          <div className="sticky bottom-0 mt-1 flex justify-between gap-2 border-t border-neutral-100 bg-white px-2 pt-1.5 pb-1">
            <button type="button" className="btn-link text-xs" onClick={() => setSelected([])} disabled={!selected.length}>
              Alles wissen
            </button>
            <button type="button" className="btn-link text-xs font-semibold" onClick={() => setOpen(false)}>
              Klaar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
