"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";
import { RichTextarea } from "@/components/rich-textarea";

type Status = "idle" | "saving" | "saved" | "error";

/**
 * Invulveld dat zichzelf direct opslaat: een keuzelijst bij elke keuze, tekst na even niet typen en bij het verlaten van
 * het veld. Zo gaat er nooit invoer verloren als elders op de pagina iets wordt opgeslagen. Toont "Opslaan…" / "✓ Opgeslagen".
 */
export function AutoField({
  kind,
  defaultValue,
  options,
  save,
  className,
  ariaLabel,
  rows = 2,
  placeholder,
  maxLength,
  plain = false,
}: {
  kind: "select" | "textarea" | "input";
  /** Tekstvak zonder opmaak (voor gegevens die het IMS zelf leest, zoals paragraafnummers of kwartalen). */
  plain?: boolean;
  defaultValue: string;
  options?: { value: string; label: string }[];
  save: (value: string) => Promise<ActionResult>;
  className?: string;
  ariaLabel: string;
  rows?: number;
  placeholder?: string;
  maxLength?: number;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const last = useRef(defaultValue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);

  function commit(value: string) {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    if (value === last.current) return;
    setStatus("saving");
    start(async () => {
      const r = await save(value);
      if (r?.error) {
        setStatus("error");
        setError(r.error);
      } else {
        last.current = value;
        setStatus("saved");
        setError(null);
      }
    });
  }

  function later(value: string) {
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(value), 1200);
  }

  // Niet-opgeslagen tekst alsnog opslaan als de pagina wordt verlaten of het veld verdwijnt.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current !== null && pending.current !== last.current) void save(pending.current);
    };
  }, [save]);

  const common = { "aria-label": ariaLabel, className: `input ${className ?? ""}`, placeholder };
  return (
    <div>
      {kind === "select" ? (
        <select {...common} defaultValue={defaultValue} onChange={(e) => commit(e.target.value)}>
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : kind === "textarea" && !plain ? (
        <RichTextarea
          aria-label={ariaLabel}
          className={className}
          placeholder={placeholder}
          defaultValue={defaultValue}
          rows={rows}
          maxLength={maxLength}
          onChange={later}
          onBlur={commit}
        />
      ) : kind === "textarea" ? (
        <textarea
          {...common}
          defaultValue={defaultValue}
          rows={rows}
          maxLength={maxLength}
          onChange={(e) => later(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
        />
      ) : (
        <input {...common} defaultValue={defaultValue} maxLength={maxLength} onChange={(e) => later(e.target.value)} onBlur={(e) => commit(e.target.value)} />
      )}
      <div className="h-4 text-[11px] leading-4 print:hidden" aria-live="polite">
        {status === "saving" && <span className="text-neutral-500">Opslaan…</span>}
        {status === "saved" && <span className="text-green-700">✓ Opgeslagen</span>}
        {status === "error" && <span className="text-brand-red-dark">{error}</span>}
      </div>
    </div>
  );
}

/** Knop "Bewerken" die een bewerkvak opent; het vak sluit na opslaan (via `close`). */
export function EditToggle({
  label = "Bewerken",
  children,
  className,
}: {
  label?: string;
  children: (close: () => void) => React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className={className}>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary px-2 py-0.5 text-xs print:hidden">
          ✎ {label}
        </button>
      ) : (
        <span className="mt-2 block rounded-md border border-brand-red/40 bg-red-50/40 p-3 print:hidden">
          {children(() => setOpen(false))}
          <button type="button" onClick={() => setOpen(false)} className="mt-2 text-xs text-neutral-500 underline">
            Annuleren
          </button>
        </span>
      )}
    </span>
  );
}
