import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { suggestDocuments } from "@/lib/document-match";
import { mergeDocument } from "./actions";

type Doc = { id: string; documentNumber: string | null; title: string; webUrl: string };

const label = (d: { documentNumber: string | null; title: string }) => (d.documentNumber ? `${d.documentNumber} ${d.title}` : d.title);

/**
 * "Koppelen aan een bestaand document": kies het document dat al in Documentbeheer staat (voorstellen bovenaan); de
 * koppelingen en de kolom in de relatiematrix gaan daarheen en dit dubbele document verdwijnt.
 * `back` = waarheen na het koppelen ({id} = het bestaande document).
 */
export function MergeDocumentForm({ source, docs, back, compact }: { source: Doc; docs: Doc[]; back?: string; compact?: boolean }) {
  const suggestions = suggestDocuments(source, docs);
  const suggested = new Set(suggestions.map((s) => s.id));
  const others = docs
    .filter((d) => d.id !== source.id && !suggested.has(d.id))
    .sort((a, b) => Number(!a.webUrl) - Number(!b.webUrl) || label(a).localeCompare(label(b), "nl", { numeric: true }));
  if (!suggestions.length && !others.length) return <p className="text-sm text-neutral-600">Er staan nog geen andere documenten in Documentbeheer.</p>;
  return (
    <Form action={mergeDocument.bind(null, source.id)} className={compact ? "flex flex-wrap items-end gap-2" : "space-y-2"}>
      {back && <input type="hidden" name="back" value={back} />}
      <label className={compact ? "min-w-64 flex-1" : "block"}>
        <span className="mb-1 block text-xs text-neutral-600">Bestaand document in Documentbeheer</span>
        <select name="targetId" className="input" required defaultValue={suggestions[0]?.id ?? ""}>
          <option value="">— Kies een document —</option>
          {suggestions.length > 0 && (
            <optgroup label="Voorstel (lijkt op dit document)">
              {suggestions.map((d) => (
                <option key={d.id} value={d.id}>
                  {label(d)}
                  {d.webUrl ? "" : " (nog geen link)"}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={suggestions.length ? "Overige documenten" : "Documenten"}>
            {others.map((d) => (
              <option key={d.id} value={d.id}>
                {label(d)}
                {d.webUrl ? "" : " (nog geen link)"}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <SubmitButton>Koppelen</SubmitButton>
    </Form>
  );
}
