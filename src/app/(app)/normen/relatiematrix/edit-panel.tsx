import Link from "next/link";
import type { ReactNode } from "react";
import { AutoField } from "@/components/auto-field";
import { ActionButton } from "@/components/action-button";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { Field } from "@/components/ui";
import { documentLabel } from "@/lib/relation-matrix";
import { MergeDocumentForm } from "../../documenten/merge-form";
import {
  addHandbookSection,
  addMatrixDocument,
  addMatrixRequirement,
  chapterToDocument,
  deleteHandbookSection,
  deleteMatrixDocument,
  deleteMatrixRequirement,
  documentToChapter,
  moveDocumentColumn,
  moveHandbookSection,
  placeDocument,
  placeDocumentFromForm,
  saveHandbookSectionField,
  saveMatrixDocumentField,
  saveRequirementTitle,
  setRequirementHeading,
  unlinkDocumentFromNorm,
} from "./actions";

type Option = { value: string; label: string };
export type PanelDoc = {
  id: string;
  title: string;
  documentNumber: string | null;
  webUrl: string;
  sharePointItemId: string | null;
  handbookSectionId: string | null;
  matrixOrder: number | null;
};
export type PanelSection = { id: string; number: string; title: string };
export type PanelRequirement = { id: string; clause: string; title: string; childCount: number; documentCount: number; heading: "auto" | "marked" | "none" };

/** Paneel rechts naast de matrix (alleen in de bewerkmodus): wijzigen wat je in de matrix hebt aangeklikt. */
function Panel({ title, close, children }: { title: string; close: string; children: ReactNode }) {
  return (
    <aside className="rm-panel print:hidden" aria-label={title}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="text-base">{title}</h2>
        <Link href={close} className="btn-secondary px-2 py-1 text-xs no-underline" aria-label="Sluiten">
          ✕ Sluiten
        </Link>
      </div>
      <div className="space-y-4 text-sm">{children}</div>
    </aside>
  );
}

export function ColumnPanel(props: { doc: PanelDoc; docs: PanelDoc[]; placeOptions: Option[]; close: string; back: string; first: boolean; last: boolean }) {
  const { doc } = props;
  const fromSharePoint = !!doc.sharePointItemId;
  const placeholder = !fromSharePoint && !doc.webUrl;
  return (
    <Panel title="Kolom (document)" close={props.close}>
      {fromSharePoint ? (
        <p>
          <strong>{documentLabel(doc)}</strong>
          <br />
          <span className="text-neutral-600">Uit SharePoint: titel en nummer wijzig je daar.</span>
        </p>
      ) : (
        <div className="space-y-2">
          <Field label="Titel">
            <AutoField
              kind="input"
              plain
              ariaLabel="Titel van het document"
              defaultValue={doc.title}
              save={saveMatrixDocumentField.bind(null, doc.id, "title")}
            />
          </Field>
          <Field label="Documentnummer">
            <AutoField
              kind="input"
              plain
              ariaLabel="Documentnummer"
              defaultValue={doc.documentNumber ?? ""}
              save={saveMatrixDocumentField.bind(null, doc.id, "documentNumber")}
            />
          </Field>
          <Field label="Link naar SharePoint">
            <AutoField
              kind="input"
              plain
              ariaLabel="Link naar SharePoint"
              placeholder="https://…sharepoint.com/…"
              defaultValue={doc.webUrl}
              save={saveMatrixDocumentField.bind(null, doc.id, "webUrl")}
            />
          </Field>
        </div>
      )}

      {!fromSharePoint && (
        <div className={`rounded-md border p-3 ${placeholder ? "border-amber-300 bg-amber-50" : "border-neutral-200"}`}>
          <h3 className="mb-1 font-semibold">Staat dit document al in Documentbeheer?</h3>
          <p className="mb-2 text-xs text-neutral-600">
            Koppel deze kolom aan het bestaande document: de kruisjes gaan mee, het bestaande document krijgt deze plek in de matrix en dit dubbele document
            verdwijnt.
          </p>
          <MergeDocumentForm source={doc} docs={props.docs} back={props.back} />
        </div>
      )}

      <div className="space-y-2">
        <Field label="Hoofdstuk (plek in de matrix)">
          <AutoField
            kind="select"
            ariaLabel="Hoofdstuk"
            defaultValue={doc.matrixOrder === null ? "-" : (doc.handbookSectionId ?? "")}
            options={props.placeOptions}
            save={placeDocument.bind(null, doc.id)}
          />
        </Field>
        {doc.matrixOrder !== null && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-600">Verplaatsen binnen het hoofdstuk:</span>
            <ActionButton action={moveDocumentColumn.bind(null, doc.id, -1)} label="◀ Links" disabled={props.first} />
            <ActionButton action={moveDocumentColumn.bind(null, doc.id, 1)} label="Rechts ▶" disabled={props.last} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3">
        <Link href={`/documenten/${doc.id}`}>Document openen in Documentbeheer</Link>
        {doc.matrixOrder !== null && (
          <ActionButton
            action={placeDocument.bind(null, doc.id, "-")}
            label="Uit de matrix halen"
            confirm="Kolom uit de matrix halen? Het document en de kruisjes blijven bestaan (en tellen mee in de normdekking)."
          />
        )}
        {placeholder && (
          <ActionButton
            action={deleteMatrixDocument.bind(null, doc.id)}
            label="Kolom en document verwijderen"
            confirm="Dit document (zonder link) helemaal verwijderen? Alle kruisjes in deze kolom vervallen."
          />
        )}
        {doc.matrixOrder !== null && (
          <ActionButton
            action={documentToChapter.bind(null, doc.id)}
            label="Dit is een hoofdstuk"
            title="Van deze kolom een hoofdstuk van het handboek maken; de kolommen rechts ervan gaan eronder"
            confirm="Van deze kolom een hoofdstuk maken? De kolommen rechts ervan (in hetzelfde hoofdstuk) komen eronder te staan. Een kolom zonder link wordt verwijderd, anders blijft het document in Documentbeheer."
          />
        )}
      </div>
    </Panel>
  );
}

export function ChapterPanel(props: { section: PanelSection; close: string; first: boolean; last: boolean; addDocument: ReactNode }) {
  const s = props.section;
  return (
    <Panel title="Hoofdstuk van het handboek" close={props.close}>
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <Field label="Nummer">
          <AutoField
            kind="input"
            plain
            ariaLabel="Nummer van het hoofdstuk"
            defaultValue={s.number}
            save={saveHandbookSectionField.bind(null, s.id, "number")}
          />
        </Field>
        <Field label="Titel">
          <AutoField kind="input" plain ariaLabel="Titel van het hoofdstuk" defaultValue={s.title} save={saveHandbookSectionField.bind(null, s.id, "title")} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton action={moveHandbookSection.bind(null, s.id, -1)} label="◀ Hoofdstuk naar links" disabled={props.first} />
        <ActionButton action={moveHandbookSection.bind(null, s.id, 1)} label="Naar rechts ▶" disabled={props.last} />
        <ActionButton
          action={deleteHandbookSection.bind(null, s.id)}
          label="Hoofdstuk verwijderen"
          confirm={`Hoofdstuk "${s.title}" verwijderen? De documenten blijven bestaan en houden hun kruisjes, maar staan daarna niet meer als kolom in de matrix.`}
        />
      </div>
      <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
        <p className="mb-2">
          Is deze kolom bij het inlezen ten onrechte als hoofdstuk herkend? Maak er dan een document van: de kolom blijft op dezelfde plek staan en de
          documenten eronder schuiven door naar het vorige hoofdstuk.
        </p>
        <ActionButton
          action={chapterToDocument.bind(null, s.id)}
          label="Dit is een document, geen hoofdstuk"
          confirm={`Van "${s.title}" een document maken (zonder link; daarna te koppelen aan een bestaand document)?`}
        />
      </div>
      <div className="border-t border-neutral-200 pt-3">
        <h3 className="mb-2 font-semibold">Kolom toevoegen in dit hoofdstuk</h3>
        {props.addDocument}
      </div>
    </Panel>
  );
}

export function RequirementPanel(props: { req: PanelRequirement; normId: string; normCode: string; close: string }) {
  const r = props.req;
  return (
    <Panel title={`Regel ${props.normCode} ${r.clause}`} close={props.close}>
      <Field label="Titel">
        <AutoField kind="input" plain ariaLabel="Titel van de normeis" defaultValue={r.title} save={saveRequirementTitle.bind(null, r.id)} />
      </Field>
      <p className="text-xs text-neutral-600">
        {r.documentCount} {r.documentCount === 1 ? "document" : "documenten"} gekoppeld. Kruisjes zet je in de matrix zelf; &quot;Niet van toepassing&quot; in
        de grijze kolom.
      </p>
      <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
        <h3 className="mb-1 font-semibold">Kopregel (grijs, telt niet mee)</h3>
        {r.heading === "auto" ? (
          <p className="text-xs text-neutral-600">
            Deze regel heeft onderliggende eisen; die zijn de invulling. Daarom is hij vanzelf grijs en telt hij niet mee in de normdekking.
          </p>
        ) : (
          <>
            <p className="mb-2 text-xs text-neutral-600">
              {r.heading === "marked"
                ? "Deze regel is een kopregel en telt niet mee in de normdekking."
                : "Is deze regel alleen een kopje en staat de invulling in de regels eronder? Maak hem dan grijs; hij telt dan niet mee."}
            </p>
            <ActionButton
              action={setRequirementHeading.bind(null, r.id, r.heading !== "marked")}
              label={r.heading === "marked" ? "Weer een gewone normeis" : "Kopregel maken"}
            />
          </>
        )}
      </div>
      <div className="border-t border-neutral-200 pt-3">
        <h3 className="mb-2 font-semibold">Regel toevoegen</h3>
        <NewRequirementForm normId={props.normId} defaultClause={`${r.clause}.`} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3">
        <Link href={`/normen/${props.normId}/eisen/${r.id}`}>Normeis openen (omschrijving, alle koppelingen)</Link>
        {r.childCount === 0 && (
          <ActionButton
            action={deleteMatrixRequirement.bind(null, r.id)}
            label="Regel verwijderen"
            confirm={`${r.clause} ${r.title} verwijderen? Dat kan alleen als de normeis nergens anders aan gekoppeld is; de kruisjes vervallen.`}
          />
        )}
      </div>
    </Panel>
  );
}

export function NewRequirementForm({ normId, defaultClause = "" }: { normId: string; defaultClause?: string }) {
  return (
    <Form action={addMatrixRequirement.bind(null, normId)} resetOnSuccess className="grid grid-cols-[6rem_1fr] items-end gap-2">
      <Field label="Nummer">
        <input name="clause" className="input" required maxLength={30} defaultValue={defaultClause} placeholder="2.4.1" />
      </Field>
      <Field label="Titel">
        <input name="title" className="input" required maxLength={300} />
      </Field>
      <div className="col-span-2">
        <SubmitButton>Regel toevoegen</SubmitButton>
      </div>
    </Form>
  );
}

/** Nieuwe kolom: een nieuw document of een document dat al in Documentbeheer staat. */
export function AddColumnForms({ sectionId, placeOptions, unplaced }: { sectionId?: string; placeOptions: Option[]; unplaced: Option[] }) {
  const sectionField = (
    <Field label="Hoofdstuk">
      <select name="sectionId" className="input" defaultValue={sectionId ?? ""}>
        {placeOptions
          .filter((o) => o.value !== "-")
          .map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
      </select>
    </Field>
  );
  return (
    <div className="space-y-4">
      {unplaced.length > 0 && (
        <Form action={placeDocumentFromForm} className="space-y-2">
          <Field label="Document dat al in Documentbeheer staat">
            <select name="documentId" className="input" required defaultValue="">
              <option value="">— Kies een document —</option>
              {unplaced.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          {sectionId === undefined ? sectionField : <input type="hidden" name="sectionId" value={sectionId} />}
          <SubmitButton>Als kolom toevoegen</SubmitButton>
        </Form>
      )}
      <Form action={addMatrixDocument} resetOnSuccess className="space-y-2 border-t border-neutral-200 pt-3">
        <p className="text-xs text-neutral-600">Of een nieuw document (de link naar SharePoint vul je later aan):</p>
        <div className="grid grid-cols-[6rem_1fr] gap-2">
          <Field label="Nummer">
            <input name="documentNumber" className="input" maxLength={50} />
          </Field>
          <Field label="Titel">
            <input name="title" className="input" required maxLength={300} />
          </Field>
        </div>
        {sectionId === undefined ? sectionField : <input type="hidden" name="sectionId" value={sectionId} />}
        <SubmitButton>Nieuwe kolom toevoegen</SubmitButton>
      </Form>
    </div>
  );
}

export function NewPanel(props: { kind: "kolom" | "hoofdstuk" | "regel"; close: string; normId: string; placeOptions: Option[]; unplaced: Option[] }) {
  if (props.kind === "hoofdstuk")
    return (
      <Panel title="Hoofdstuk toevoegen" close={props.close}>
        <Form action={addHandbookSection} resetOnSuccess className="grid grid-cols-[6rem_1fr] items-end gap-2">
          <Field label="Nummer">
            <input name="number" className="input" maxLength={50} placeholder="2.4" />
          </Field>
          <Field label="Titel">
            <input name="title" className="input" required maxLength={300} />
          </Field>
          <div className="col-span-2">
            <SubmitButton>Hoofdstuk toevoegen</SubmitButton>
          </div>
        </Form>
        <p className="text-xs text-neutral-600">Het hoofdstuk komt achteraan; verplaats het daarna door erop te klikken.</p>
      </Panel>
    );
  if (props.kind === "regel")
    return (
      <Panel title="Regel (normeis) toevoegen" close={props.close}>
        <NewRequirementForm normId={props.normId} />
        <p className="text-xs text-neutral-600">De regel komt op de plek van zijn nummer; de bovenliggende paragraaf volgt uit het nummer.</p>
      </Panel>
    );
  return (
    <Panel title="Kolom toevoegen" close={props.close}>
      <AddColumnForms placeOptions={props.placeOptions} unplaced={props.unplaced} />
    </Panel>
  );
}

/**
 * "Niet in de handboekindeling": documenten met kruisjes bij deze norm die geen plek in de handboekindeling hebben (bijv.
 * gekoppeld via Documentbeheer). De kolom verdwijnt vanzelf als elk document een hoofdstuk heeft of geen kruisjes meer.
 */
export function UnplacedPanel(props: {
  docs: { id: string; title: string; documentNumber: string | null; marks: number }[];
  normId: string;
  normCode: string;
  placeOptions: Option[];
  close: string;
}) {
  return (
    <Panel title="Niet in de handboekindeling" close={props.close}>
      <p className="text-neutral-700">
        Deze kolom is geen hoofdstuk: hier staan documenten die wel kruisjes bij {props.normCode} hebben (bijvoorbeeld gekoppeld in Documentbeheer), maar geen
        plek in de handboekindeling. Zet ze in een hoofdstuk of haal de kruisjes weg; als er niets meer onder staat, verdwijnt de kolom.
      </p>
      {props.docs.length === 0 && <p className="text-neutral-600">Er staan geen documenten (meer) onder.</p>}
      <ul className="space-y-3">
        {props.docs.map((d) => (
          <li key={d.id} className="space-y-1 rounded-md border border-neutral-200 p-2">
            <div className="font-medium">
              <Link href={`/documenten/${d.id}`}>{documentLabel(d)}</Link> <span className="text-xs font-normal text-neutral-500">({d.marks} kruisjes)</span>
            </div>
            <Field label="In hoofdstuk zetten">
              <AutoField
                kind="select"
                ariaLabel={`Hoofdstuk voor ${documentLabel(d)}`}
                defaultValue="-"
                options={props.placeOptions.map((o) => (o.value === "-" ? { ...o, label: "— Kies een hoofdstuk" } : o))}
                save={placeDocument.bind(null, d.id)}
              />
            </Field>
            <ActionButton
              action={unlinkDocumentFromNorm.bind(null, d.id, props.normId)}
              label={`Kruisjes bij ${props.normCode} weghalen`}
              confirm={`Alle ${d.marks} kruisjes van "${documentLabel(d)}" bij ${props.normCode} weghalen? Het document zelf en koppelingen met andere normen blijven.`}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
