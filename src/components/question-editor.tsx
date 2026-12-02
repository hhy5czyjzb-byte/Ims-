"use client";

import type { ActionResult } from "@/lib/action-result";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { EditToggle } from "@/components/auto-field";
import { QuestionFields } from "@/components/question-fields";

/** Knop "Bewerken" onder een vraag: kopje, nr., vraag en bewijslast wijzigen; sluit na opslaan. */
export function QuestionEditor({
  action,
  sections,
  q,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  sections: string[];
  q: { section: string | null; clause: string | null; question: string; guidance: string | null; updatedAt: string };
}) {
  return (
    <EditToggle>
      {(close) => (
        <Form key={q.updatedAt} action={action} onSuccess={close} className="grid gap-2">
          <QuestionFields sections={sections} q={q} compact />
          <div>
            <SubmitButton>Opslaan</SubmitButton>
          </div>
        </Form>
      )}
    </EditToggle>
  );
}

/** Knop "Bewerken" bij een kopje: de naam van het kopje wijzigen (voor alle vragen eronder). */
export function SectionEditor({ action, section, label }: { action: (formData: FormData) => Promise<ActionResult>; section: string; label?: string }) {
  return (
    <EditToggle className="ml-2 inline-block align-middle font-normal" label={label}>
      {(close) => (
        <Form action={action} onSuccess={close} className="flex flex-wrap items-end gap-2">
          <input
            name="section"
            defaultValue={section}
            maxLength={500}
            className="input min-w-72 flex-1 text-sm"
            aria-label="Kopje"
            placeholder="Kopje (leeg = geen kopje)"
          />
          <SubmitButton>Opslaan</SubmitButton>
        </Form>
      )}
    </EditToggle>
  );
}
