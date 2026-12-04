"use client";

import { askConfirm } from "@/components/confirm-dialog";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";

/** Kleine knop die een server-actie uitvoert (omhoog, omlaag, verwijderen, overnemen), met foutmelding ernaast. */
export function ActionButton(props: { action: () => Promise<ActionResult>; label: string; title?: string; disabled?: boolean; confirm?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        className="btn-secondary px-2 py-1 text-xs"
        title={props.title}
        disabled={props.disabled || pending}
        onClick={async () => {
          if (props.confirm && !(await askConfirm(props.confirm))) return;
          setError(null);
          start(async () => {
            const r = await props.action();
            if (r?.error) setError(r.error);
          });
        }}
      >
        {pending ? "…" : props.label}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-brand-red-dark">
          {error}
        </span>
      )}
    </span>
  );
}
