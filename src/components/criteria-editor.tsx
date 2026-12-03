"use client";

import { saveProgramRationale } from "@/app/(app)/audits/cyclus/actions";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { EditToggle } from "@/components/auto-field";
import { RichTextarea } from "@/components/rich-textarea";

/** "✎ Bewerken" bij de criteria voor de auditfrequentie (alleen QHSE). */
export function CriteriaEditor({ text }: { text: string }) {
  return (
    <EditToggle>
      {(close) => (
        <Form key={text} action={saveProgramRationale} onSuccess={close} className="space-y-2">
          <RichTextarea name="rationale" rows={14} defaultValue={text} className="text-sm" />
          <p className="text-xs text-neutral-500">
            Lege regel = nieuwe alinea. Een korte regel zonder punt wordt een kopje; &quot;Label: tekst&quot; maakt het label vet.
          </p>
          <SubmitButton>Opslaan</SubmitButton>
        </Form>
      )}
    </EditToggle>
  );
}
