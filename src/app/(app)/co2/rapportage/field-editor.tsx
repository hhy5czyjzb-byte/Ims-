"use client";

import { useState, useTransition } from "react";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { RichTextEditor } from "@/components/rich-text-editor";
import type { RichField } from "@/lib/report-html";
import { loadReportField, saveReportField, uploadReportInlineImage } from "./actions";

/**
 * "Tekst bewerken" onder een onderdeel van het jaarverslag. De teksteditor (en de tekst) wordt pas geladen als je hem
 * opent, zodat de pagina niet alle teksten twee keer meestuurt.
 */
export function FieldEditor({ field, label }: { field: RichField; label: string }) {
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = () => {
    if (open) return setOpen(false);
    setOpen(true);
    setError(null);
    start(async () => {
      const res = await loadReportField(field);
      if (res.error) setError(res.error);
      else setHtml(res.html ?? "");
    });
  };

  return (
    <div>
      <button type="button" onClick={toggle} className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-brand-red-dark" aria-expanded={open}>
        <span aria-hidden>{open ? "▾" : "▸"}</span> {label}
      </button>
      {open && (
        <div className="mt-2">
          {error && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {pending || html === null ? (
            <p className="text-sm text-neutral-500">Tekst laden…</p>
          ) : (
            <Form action={saveReportField.bind(null, field)} className="space-y-3">
              <RichTextEditor name="html" label="Tekst" defaultValue={html} onUploadImage={uploadReportInlineImage} />
              <SubmitButton>Tekst opslaan</SubmitButton>
            </Form>
          )}
        </div>
      )}
    </div>
  );
}
