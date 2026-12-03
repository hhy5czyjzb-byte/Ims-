import type { Supplier } from "@prisma/client";
import { Field } from "@/components/ui";
import { SUPPLIER_TYPE_LABEL } from "@/lib/labels";
import { RichTextarea } from "@/components/rich-textarea";

/** Velden van een leverancier (toevoegen en wijzigen). */
export function SupplierFields({ s, disciplines }: { s?: Supplier; disciplines: { id: string; name: string }[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-4">
      <Field label="Naam" className="md:col-span-2">
        <input name="name" required maxLength={200} defaultValue={s?.name} className="input" />
      </Field>
      <Field label="Soort">
        <select name="type" defaultValue={s?.type ?? "SUPPLIER"} className="input">
          {(["SUPPLIER", "SUBCONTRACTOR"] as const).map((t) => (
            <option key={t} value={t}>
              {SUPPLIER_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" name="critical" defaultChecked={s?.critical ?? true} /> Kritisch (jaarlijks beoordelen)
      </label>
      <Field label="Product, dienst of materieel" className="md:col-span-2">
        <input name="products" maxLength={500} defaultValue={s?.products ?? ""} className="input" />
      </Field>
      <Field label="Bedrijfsonderdeel">
        <select name="disciplineId" defaultValue={s?.disciplineId ?? ""} className="input">
          <option value="">Bedrijfsbreed</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Contactpersoon">
        <input name="contactName" maxLength={200} defaultValue={s?.contactName ?? ""} className="input" />
      </Field>
      <Field label="E-mail">
        <input name="email" type="email" maxLength={200} defaultValue={s?.email ?? ""} className="input" />
      </Field>
      <Field label="Telefoon">
        <input name="phone" maxLength={50} defaultValue={s?.phone ?? ""} className="input" />
      </Field>
      <Field label="Opmerkingen" className="md:col-span-2">
        <RichTextarea rows={1} name="notes" maxLength={2000} defaultValue={s?.notes ?? ""} />
      </Field>
    </div>
  );
}
