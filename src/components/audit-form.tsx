import type { Audit, Norm } from "@prisma/client";
import type { ActionResult } from "@/lib/action-result";
import { Field, Select } from "@/components/ui";
import { Form } from "@/components/form";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { SubmitButton } from "@/components/submit-button";
import { AUDIT_STATUS_LABEL, AUDIT_TYPE_LABEL, options } from "@/lib/labels";
import { toDateInput } from "@/lib/format";
import { RichTextarea } from "@/components/rich-textarea";

type Opt = { value: string; label: string };

export function AuditForm({
  audit,
  formAction,
  lookups,
  normOptions,
  templateOptions = [],
  programGroups = [],
  submitLabel,
}: {
  audit?: Audit & { norms: Pick<Norm, "id">[]; programItems?: { id: string }[] };
  formAction: (formData: FormData) => Promise<ActionResult>;
  lookups: { disciplines: Opt[]; locations: Opt[] };
  normOptions: Opt[];
  templateOptions?: Opt[];
  /** Onderdelen uit het auditprogramma, per kopje (welke onderdelen deze audit afdekt). */
  programGroups?: { label: string; options: Opt[] }[];
  submitLabel: string;
}) {
  return (
    <Form action={formAction} className="grid gap-4 md:grid-cols-4">
      <Field label="Soort audit">
        <Select name="type" options={options(AUDIT_TYPE_LABEL)} defaultValue={audit?.type ?? "INTERNAL"} />
      </Field>
      <Field
        label="Titel"
        className="md:col-span-3"
        hint={
          audit
            ? undefined
            : "Begint de titel niet met een eigen nummer (bijv. AUD-27-03), dan krijgt de audit automatisch het volgende vrije nummer van dat jaar."
        }
      >
        <input name="title" required maxLength={300} defaultValue={audit?.title} className="input" placeholder="Bijv. Interne audit ISO 9001 productie beton" />
      </Field>
      <Field label="Geplande datum">
        <input name="plannedDate" type="date" required defaultValue={toDateInput(audit?.plannedDate)} className="input" />
      </Field>
      <Field label="Auditor(s)">
        <input name="auditor" defaultValue={audit?.auditor ?? ""} className="input" placeholder="Naam / namen" />
      </Field>
      <Field label="Auditee(s)" hint="Wie wordt er geaudit (naam en functie)">
        <input name="auditee" defaultValue={audit?.auditee ?? ""} className="input" placeholder="Bijv. uitvoerder sloop, QHSE-coördinator" />
      </Field>
      <Field label="Certificatie-instelling / klant" hint="Bij een externe of klantaudit">
        <input name="certificationBody" defaultValue={audit?.certificationBody ?? ""} className="input" />
      </Field>
      <Field label="Locatie">
        <Select name="locationId" options={lookups.locations} defaultValue={audit?.locationId} placeholder="Alle locaties" />
      </Field>
      <Field label="Discipline">
        <Select name="disciplineId" options={lookups.disciplines} defaultValue={audit?.disciplineId} placeholder="Bedrijfsbreed" />
      </Field>
      <Field label="Link naar auditrapport (SharePoint)" className="md:col-span-3">
        <input name="reportUrl" type="url" pattern="https://.*" defaultValue={audit?.reportUrl ?? ""} className="input" placeholder="https://…" />
      </Field>
      <Field label="Scope / onderwerpen" className="md:col-span-4">
        <RichTextarea name="scope" rows={2} defaultValue={audit?.scope ?? ""} />
      </Field>
      {programGroups.length > 0 && (
        <Field label="Onderdelen uit het auditprogramma (welke dekt deze audit af?)" className="md:col-span-4" group>
          <input type="hidden" name="programItemIdsShown" value="1" />
          <CheckboxPicker name="programItemIds" groups={programGroups} selected={audit?.programItems?.map((p) => p.id) ?? []} height="12rem" />
        </Field>
      )}
      <Field label="Normen" className="md:col-span-2" group>
        <CheckboxPicker name="normIds" groups={[{ label: "Normen", options: normOptions }]} selected={audit?.norms.map((n) => n.id) ?? []} height="10rem" />
      </Field>
      {audit ? (
        <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <Field label="Status">
            <Select name="status" options={options(AUDIT_STATUS_LABEL)} defaultValue={audit.status} />
          </Field>
          <Field label="Uitgevoerd op">
            <input name="completedDate" type="date" defaultValue={toDateInput(audit.completedDate)} className="input" />
          </Field>
          <Field label="Conclusie / samenvatting" className="md:col-span-2">
            <RichTextarea name="conclusion" rows={4} defaultValue={audit.conclusion ?? ""} />
          </Field>
        </div>
      ) : (
        <div className="space-y-3 md:col-span-2">
          <Field label="Eigen checklist (vragenlijst)" hint="De vragen worden overgenomen in de audit; je kunt ze daarna per audit aanpassen.">
            <Select name="templateId" options={templateOptions} placeholder="— Geen —" />
          </Field>
          <label className="flex items-start gap-2 self-start text-sm">
            <input type="checkbox" name="fillChecklist" className="mt-1" />
            <span>
              Ook alle normeisen van de gekozen normen afvinken (checklist per normeis)
              <span className="block text-xs text-neutral-500">Je kunt die checklist daarna inperken tot de eisen die je echt toetst.</span>
            </span>
          </label>
        </div>
      )}
      <div className="md:col-span-4">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </Form>
  );
}
