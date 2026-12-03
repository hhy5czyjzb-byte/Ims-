"use client";

import { useState } from "react";
import { savePageText } from "@/app/(app)/page-text-actions";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { RichTextarea } from "@/components/rich-textarea";

/** Knop "Tekst wijzigen" bij de toelichting onder de paginatitel (alleen QHSE). */
export function PageTextEditor({ pattern, text, isCustom }: { pattern: string; text: string; isCustom: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-1 text-xs text-neutral-400 underline hover:text-brand-red-dark print:hidden"
        title="Tekst onder de titel wijzigen (alleen QHSE)"
      >
        ✎ tekst wijzigen
      </button>
    );
  const action = savePageText.bind(null, pattern);
  return (
    <div className="mt-2 max-w-3xl rounded-md border border-brand-red/40 bg-red-50/40 p-3 print:hidden">
      <Form action={action} onSuccess={() => setOpen(false)} className="space-y-2">
        <label className="block">
          <span className="label">Tekst onder de titel van deze pagina</span>
          <RichTextarea name="text" rows={3} defaultValue={text} maxLength={4000} className="text-sm" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton>Opslaan</SubmitButton>
          <button type="button" onClick={() => setOpen(false)} className="text-sm text-neutral-500 underline">
            Annuleren
          </button>
        </div>
        <p className="text-xs text-neutral-500">Geldt voor alle pagina&apos;s van dit soort. Leegmaken en opslaan zet de standaardtekst terug.</p>
      </Form>
      {isCustom && (
        <Form action={action} onSuccess={() => setOpen(false)} className="mt-2">
          <input type="hidden" name="text" value="" />
          <SubmitButton variant="link">Standaardtekst terugzetten</SubmitButton>
        </Form>
      )}
    </div>
  );
}
