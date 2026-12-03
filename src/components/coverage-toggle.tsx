"use client";

import { useState, useTransition } from "react";
import { toggleAuditCoverage, toggleProgramRequirement } from "@/app/(app)/audits/cyclus/actions";

/**
 * Vakje in de normdekking (alleen QHSE): een paragraaf wel/niet in een audit van het programma (`item`) of als getoetst
 * in een uitgevoerde audit (`audit`). Klein gehouden, zodat de grote tabel niet per vakje een formulier meestuurt.
 */
export function CoverageToggle({
  kind,
  id,
  requirementId,
  on,
  label,
}: {
  kind: "item" | "audit";
  id: string;
  requirementId: string;
  on: boolean;
  label: string;
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState(on);
  const [error, setError] = useState<string | null>(null);
  return (
    <button
      type="button"
      aria-pressed={state}
      title={error ?? `${label}: ${state ? "wel (klik om weg te halen)" : "niet (klik om aan te zetten)"}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setError(null);
          setState(!state);
          const r = kind === "item" ? await toggleProgramRequirement(id, requirementId) : await toggleAuditCoverage(id, requirementId);
          if (r?.error) {
            setState(state);
            setError(r.error);
          }
        })
      }
      className={`h-6 w-7 rounded text-xs font-semibold ${error ? "ring-2 ring-brand-red" : ""} ${
        state
          ? kind === "item"
            ? "bg-amber-100 text-amber-900"
            : "bg-green-100 text-green-800"
          : "text-neutral-300 hover:bg-neutral-100 hover:text-neutral-500"
      }`}
    >
      {pending ? "…" : state ? "x" : "·"}
    </button>
  );
}
