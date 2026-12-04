import { AutoField } from "@/components/auto-field";
import { ActionButton } from "@/components/action-button";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { Field } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { reviewDocumentComparator } from "@/lib/review-documents";
import { addReviewDocument, deleteReviewDocument, saveReviewDocumentField } from "./actions";

export type ReviewDocumentRow = { id: string; kind: string; title: string; url: string; sortOrder: number; createdAt: Date };

/** Soort als keuzelijst; een eigen soort die al gebruikt is blijft kiesbaar. */
function kindOptions(kinds: readonly string[], current?: string) {
  const list: string[] = [...kinds];
  if (current && !list.some((k) => k.toLowerCase() === current.toLowerCase())) list.push(current);
  return list.map((k) => ({ value: k, label: k }));
}

/**
 * "Bestanden in SharePoint" bij een directiebeoordeling: presentatie, notulen, verslag, bijlagen … als links. Ook bij
 * een vastgestelde beoordeling aan te vullen (notulen komen vaak later).
 */
export function ReviewDocuments({
  reviewId,
  documents,
  canEdit,
  kinds,
}: {
  reviewId: string;
  documents: ReviewDocumentRow[];
  canEdit: boolean;
  /** Keuzelijst "Soort bestand" (Stamgegevens → Keuzelijsten). */
  kinds: readonly string[];
}) {
  const docs = [...documents].sort(reviewDocumentComparator(kinds));
  return (
    <section id="bestanden" className="card mt-4 scroll-mt-4">
      <h2 className="mb-1">Bestanden in SharePoint</h2>
      <p className="mb-3 text-sm text-neutral-600">
        De bestanden van deze directiebeoordeling (presentatie, notulen, verslag, bijlagen). Ze staan in SharePoint; hier staat de link.
      </p>
      {docs.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-500">Nog geen bestanden gekoppeld.</p>
      ) : canEdit ? (
        <table className="table mb-4" data-export-name="Bestanden">
          <thead>
            <tr>
              <th style={{ width: "11rem" }}>Soort</th>
              <th>Titel</th>
              <th>Link</th>
              <th className="print:hidden" />
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <td>
                  <AutoField
                    kind="select"
                    ariaLabel="Soort bestand"
                    defaultValue={d.kind}
                    options={kindOptions(kinds, d.kind)}
                    save={saveReviewDocumentField.bind(null, d.id, "kind")}
                  />
                </td>
                <td>
                  <AutoField kind="input" plain ariaLabel="Titel" defaultValue={d.title} save={saveReviewDocumentField.bind(null, d.id, "title")} />
                </td>
                <td>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <AutoField kind="input" plain ariaLabel="Link" defaultValue={d.url} save={saveReviewDocumentField.bind(null, d.id, "url")} />
                    </div>
                    <a href={d.url} target="_blank" rel="noopener noreferrer" className="btn-secondary px-2 py-1 text-xs whitespace-nowrap no-underline">
                      Openen ↗
                    </a>
                  </div>
                </td>
                <td className="print:hidden">
                  <ActionButton
                    action={deleteReviewDocument.bind(null, d.id)}
                    label="✕"
                    title="Link weghalen"
                    confirm={`Link naar "${d.title}" weghalen? Het bestand in SharePoint blijft bestaan.`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="mb-3 divide-y divide-neutral-100 text-sm">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <span className="w-28 shrink-0 text-xs font-medium text-neutral-500 uppercase">{d.kind}</span>
              <a href={d.url} target="_blank" rel="noopener noreferrer">
                {d.title} ↗
              </a>
              <span className="text-xs text-neutral-400">toegevoegd {formatDate(d.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Form
          resetOnSuccess
          action={addReviewDocument.bind(null, reviewId)}
          className="grid gap-3 border-t border-neutral-200 pt-3 sm:grid-cols-6 print:hidden"
        >
          <Field label="Soort" className="sm:col-span-1">
            <select name="kind" required className="input" defaultValue="">
              <option value="" disabled>
                — Kies —
              </option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Link naar het bestand in SharePoint" className="sm:col-span-3">
            <input name="url" required type="url" className="input" placeholder="https://…sharepoint.com/…" />
          </Field>
          <Field label="Titel (leeg = bestandsnaam)" className="sm:col-span-2">
            <input name="title" className="input" />
          </Field>
          <div className="sm:col-span-6">
            <SubmitButton variant="secondary">Bestand toevoegen</SubmitButton>
          </div>
        </Form>
      )}
    </section>
  );
}
