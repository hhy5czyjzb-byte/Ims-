"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";
import { setRequirementHeading, toggleDocumentRequirement, toggleRequirementNotApplicable } from "./actions";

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

/** Knopje bij het paragraafnummer (bewerkmodus): regel grijs maken als kopregel (telt niet mee) of weer gewoon. */
export function HeadingToggle({ requirementId, on, clause }: { requirementId: string; on: boolean; clause: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={`rm-heading-toggle ${on ? "is-on" : ""}`}
      aria-pressed={on}
      disabled={pending}
      title={
        on
          ? `${clause} is een kopregel (telt niet mee). Klik om er weer een gewone normeis van te maken.`
          : `${clause} grijs maken als kopregel (telt niet mee)`
      }
      aria-label={on ? `${clause}: weer gewone normeis` : `${clause}: kopregel maken`}
      onClick={() =>
        start(async () => {
          const r = await setRequirementHeading(requirementId, !on);
          if (r?.error) alert(r.error);
        })
      }
    >
      {on ? "kop ✓" : "kop"}
    </button>
  );
}
