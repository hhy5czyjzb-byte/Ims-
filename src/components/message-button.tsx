"use client";

import { askConfirm } from "@/components/confirm-dialog";
import { useState, useTransition } from "react";
import type { MessageResult } from "@/lib/message-action";

/** Knop voor een server-actie die een melding teruggeeft (groen) of een fout (rood), naast de knop. */
export function MessageButton(props: {
  action: () => Promise<MessageResult>;
  label: string;
  confirm?: string;
  disabled?: boolean;
  primary?: boolean;
  title?: string;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<MessageResult | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={props.primary ? "btn" : "btn-secondary"}
        title={props.title}
        disabled={props.disabled || pending}
        onClick={async () => {
          if (props.confirm && !(await askConfirm(props.confirm))) return;
          setResult(null);
          start(async () => setResult(await props.action()));
        }}
      >
        {pending ? "Bezig…" : props.label}
      </button>
      {result?.error && (
        <span role="alert" className="text-sm text-brand-red-dark">
          {result.error}
        </span>
      )}
      {result?.message && (
        <span role="status" className="text-sm text-green-700">
          ✓ {result.message}
        </span>
      )}
    </span>
  );
}
