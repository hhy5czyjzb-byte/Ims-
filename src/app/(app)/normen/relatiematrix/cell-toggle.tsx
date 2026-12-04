"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";
import { toggleDocumentRequirement, toggleRequirementNotApplicable } from "./actions";

/**
 * Vakje in de relatiematrix: klik = kruisje zetten of weghalen (direct opgeslagen). Het kruisje zelf is gewone tekst,
 * zodat het ook in de afdruk en de Excel/Word-export staat; de knop ligt er onzichtbaar overheen.
 */
export function CellToggle(props: { documentId?: string; requirementId: string; on: boolean; label: string; notApplicable?: boolean }) {
  const [value, setValue] = useState(props.on);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (next: boolean): Promise<ActionResult> =>
    props.notApplicable ? toggleRequirementNotApplicable(props.requirementId, next) : toggleDocumentRequirement(props.documentId!, props.requirementId, next);
  return (
    <span className={`rm-cell ${pending ? "opacity-50" : ""}`}>
      <span className="rm-mark">{value ? "x" : ""}</span>
      <button
        type="button"
        aria-pressed={value}
        aria-label={props.label}
        title={error ?? `${props.label}: ${value ? "kruisje (klik om weg te halen)" : "geen kruisje (klik om te zetten)"}`}
        disabled={pending}
        onClick={() => {
          const next = !value;
          setValue(next);
          setError(null);
          start(async () => {
            const r = await save(next);
            if (r?.error) {
              setValue(!next);
              setError(r.error);
              alert(r.error);
            }
          });
        }}
      />
    </span>
  );
}
