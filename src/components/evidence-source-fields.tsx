import { Field, Select } from "@/components/ui";
import { RichTextarea } from "@/components/rich-textarea";
import { EVIDENCE_MODULES } from "@/lib/evidence-sources";

type Source = { name: string; moduleKey: string | null; link: string | null; description: string | null; active: boolean; sortOrder: number };

/** Velden van een eigen bewijsbron (toevoegen en wijzigen). */
export function EvidenceSourceFields({ source }: { source?: Source }) {
  return (
    <>
      <Field label="Naam" hint="Bijv. Leveranciersbeoordeling, Keuringsregister arbeidsmiddelen, Toolboxregistratie in Appy">
        <input name="name" required maxLength={200} defaultValue={source?.name ?? ""} className="input" />
      </Field>
      <Field label="Onderdeel van het IMS" hint="Leeg laten als het bewijs buiten het IMS staat">
        <Select name="moduleKey" options={EVIDENCE_MODULES} defaultValue={source?.moduleKey} placeholder="— Buiten het IMS —" />
      </Field>
      <Field
        label="Link (optioneel)"
        hint="Pagina in het IMS (begint met /, bijv. /wetgeving/vestigingen) of een webadres (SharePoint, Appy)"
        className="md:col-span-2"
      >
        <input name="link" maxLength={1000} defaultValue={source?.link ?? ""} className="input" placeholder="/leveranciers of https://…" />
      </Field>
      <Field label="Omschrijving: wat is het bewijs en waar vindt de auditor het?" className="md:col-span-2">
        <RichTextarea name="description" rows={3} defaultValue={source?.description ?? ""} />
      </Field>
      {source && (
        <>
          <Field label="Volgorde">
            <input name="sortOrder" type="number" defaultValue={source.sortOrder} className="input" />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={source.active} /> Actief (telt mee in de normdekking)
          </label>
        </>
      )}
    </>
  );
}
