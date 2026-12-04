"use client";

import { useState, useTransition } from "react";
import { toggleDocumentRequirement } from "./actions";

/** Vakje in de relatiematrix: klik = document wel/niet koppelen aan de normeis (direct opgeslagen). */
export function CellToggle({ documentId, requirementId, on, label }: { documentId: string; requirementId: string; on: boolean; label: string }) {
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {/* Knoppen staan niet op papier; daar alleen het kruisje. */}
      <span className="hidden print:inline">{value ? "x" : ""}</span>
      <button
        type="button"
        aria-pressed={value}
        aria-label={label}
        title={error ?? `${label}: ${value ? "gekoppeld (klik om los te koppelen)" : "niet gekoppeld (klik om te koppelen)"}`}
        disabled={pending}
        onClick={() => {
          const next = !value;
          setValue(next);
          setError(null);
          start(async () => {
            const r = await toggleDocumentRequirement(documentId, requirementId, next);
            if (r?.error) {
              setValue(!next);
              setError(r.error);
              alert(r.error);
            }
          });
        }}
        className={`h-6 w-6 rounded border text-xs font-bold ${value ? "border-brand-red bg-brand-red text-white" : "border-transparent hover:border-neutral-300 hover:bg-neutral-50"} ${pending ? "opacity-60" : ""}`}
      >
        {value ? "x" : ""}
      </button>
    </>
  );
}
