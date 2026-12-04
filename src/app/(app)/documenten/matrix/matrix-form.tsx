import Link from "next/link";
import { Field } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { RichTextarea } from "@/components/rich-textarea";
import { EVIDENCE_MODULES } from "@/lib/evidence-sources";
import { MATRIX_KIND_LABEL } from "@/lib/labels";
import { deleteMatrixDocument, saveMatrixDocument } from "./actions";

type Row = {
  id: string;
  name: string;
  description: string | null;
  kind: "DOCUMENT" | "RECORD";
  groupName: string | null;
  retention: string | null;
  ownerText: string | null;
  moduleKey: string | null;
  note: string | null;
  active: boolean;
  sortOrder: number;
  updatedAt: Date;
  norms: { normId: string; need: "REQUIRED" | "RECOMMENDED"; clause: string | null }[];
  documents: { id: string }[];
};

/** Formulier voor één regel van de documentenmatrix (nieuw of wijzigen), met per norm verplicht/aanbevolen + paragraaf. */
export function MatrixForm({
  row,
  norms,
  documents,
  groups,
  nextOrder,
}: {
  row: Row | null;
  norms: { id: string; code: string }[];
  documents: { value: string; label: string }[];
  groups: string[];
  nextOrder: number;
}) {
  return (
    <div id="bewerken" className="card mb-6 scroll-mt-4 print:hidden">
      <h2 className="mb-3">{row ? `Wijzigen: ${row.name}` : "Document of registratie toevoegen"}</h2>
      <Form key={row?.updatedAt.toISOString() ?? "nieuw"} action={saveMatrixDocument.bind(null, row?.id ?? null)} className="grid gap-4 md:grid-cols-4">
        <Field label="Document of registratie" className="md:col-span-2">
          <input
            name="name"
            required
            maxLength={300}
            defaultValue={row?.name}
            className="input"
            placeholder="Bijv. Documentenmatrix, Noodplan, Keuringsregister"
          />
        </Field>
        <Field label="Soort">
          <select name="kind" defaultValue={row?.kind ?? "DOCUMENT"} className="input">
            {Object.entries(MATRIX_KIND_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Kopje" hint="Groepeert de regels in de matrix">
          <input name="groupName" defaultValue={row?.groupName ?? ""} list="matrix-groups" className="input" />
          <datalist id="matrix-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>

        <div className="md:col-span-4">
          <div className="label">Welke normen vragen dit?</div>
          <p className="mb-2 text-xs text-neutral-500">
            Kies per norm verplicht of aanbevolen en vul de paragraaf in (bijv. 7.5.3 of 9.2, 9.3). Leeg = deze norm vraagt het niet.
          </p>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {norms.map((n) => {
              const cell = row?.norms.find((c) => c.normId === n.id);
              return (
                <div key={n.id} className="flex items-center gap-2 rounded border border-neutral-200 px-2 py-1.5">
                  <input type="hidden" name="normIds" value={n.id} />
                  <span className="w-24 shrink-0 text-sm font-medium break-words">{n.code}</span>
                  <select name={`need_${n.id}`} defaultValue={cell?.need ?? ""} className="input w-28 py-1 text-sm" aria-label={`${n.code}: nodig?`}>
                    <option value="">—</option>
                    <option value="REQUIRED">Verplicht</option>
                    <option value="RECOMMENDED">Aanbevolen</option>
                  </select>
                  <input
                    name={`clause_${n.id}`}
                    defaultValue={cell?.clause ?? ""}
                    maxLength={200}
                    className="input min-w-0 flex-1 py-1 text-sm"
                    placeholder="§"
                    aria-label={`${n.code}: paragraaf`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <Field label="Geregeld met documenten uit Documentbeheer" className="md:col-span-2" group>
          {documents.length ? (
            <CheckboxPicker
              name="documentIds"
              groups={[{ label: "Documenten", options: documents }]}
              selected={row?.documents.map((d) => d.id) ?? []}
              height="12rem"
            />
          ) : (
            <p className="text-sm text-neutral-500">
              Nog geen documenten geregistreerd in <Link href="/documenten">Documentbeheer</Link>.
            </p>
          )}
          <label className="mt-2 flex items-start gap-2 text-sm">
            <input type="checkbox" name="linkRequirements" defaultChecked className="mt-1" />
            <span>Gekoppelde documenten ook als bewijs aan deze normeisen koppelen (telt mee in de normdekking; er wordt niets losgekoppeld)</span>
          </label>
        </Field>
        <div className="space-y-4 md:col-span-2">
          <Field label="Of geregeld in het IMS" hint="Bijv. Directiebeoordeling of Audits: de registratie staat dan in het IMS zelf">
            <select name="moduleKey" defaultValue={row?.moduleKey ?? ""} className="input">
              <option value="">—</option>
              {EVIDENCE_MODULES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vindplaats / opmerking" hint="Bijv. map in SharePoint, Appy, keuringsregister van de leverancier">
            <input name="note" defaultValue={row?.note ?? ""} maxLength={1000} className="input" />
          </Field>
        </div>

        <Field label="Eigenaar">
          <input name="ownerText" defaultValue={row?.ownerText ?? ""} maxLength={200} className="input" placeholder="Functie, bijv. QHSE-coördinator" />
        </Field>
        <Field label="Bewaartermijn">
          <input name="retention" defaultValue={row?.retention ?? ""} maxLength={200} className="input" placeholder="Bijv. 5 jaar" />
        </Field>
        <Field label="Volgorde">
          <input name="sortOrder" type="number" defaultValue={row?.sortOrder ?? nextOrder} className="input" />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={row?.active ?? true} />
          Actief (telt mee)
        </label>
        <Field label="Toelichting" className="md:col-span-4">
          <RichTextarea name="description" defaultValue={row?.description ?? ""} rows={2} />
        </Field>

        <div className="flex flex-wrap items-center gap-3 md:col-span-4">
          <SubmitButton>Opslaan</SubmitButton>
          <Link href="/documenten/matrix" className="text-sm">
            Annuleren
          </Link>
        </div>
      </Form>
      {row && (
        <Form action={deleteMatrixDocument.bind(null, row.id)} className="mt-4 border-t border-neutral-200 pt-3">
          <SubmitButton variant="link" confirm={`"${row.name}" uit de documentenmatrix verwijderen? De documenten zelf blijven bestaan.`}>
            Regel verwijderen
          </SubmitButton>
        </Form>
      )}
    </div>
  );
}
