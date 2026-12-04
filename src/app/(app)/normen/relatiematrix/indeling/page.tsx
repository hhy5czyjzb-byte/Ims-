import Link from "next/link";
import { requirePagePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { documentLabel, matrixLayout } from "@/lib/relation-matrix";
import { Disclosure, EmptyState, Field } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { AutoField } from "@/components/auto-field";
import { NormenNav } from "../../normen-nav";
import { addHandbookSection, deleteHandbookSection, moveDocumentColumn, moveHandbookSection, placeDocument, saveHandbookSectionField } from "../actions";

export const metadata = { title: "Handboekindeling" };

/**
 * Kolommen van de relatiematrix: de hoofdstukken van het handboek met de documenten eronder. Geldt voor de matrix van
 * elke norm. Alles slaat direct op.
 */
export default async function HandbookLayoutPage() {
  await requirePagePermission("norms.edit");
  const [sections, docs] = await Promise.all([
    prisma.handbookSection.findMany({ select: { id: true, number: true, title: true, sortOrder: true } }),
    prisma.document.findMany({ select: { id: true, title: true, documentNumber: true, handbookSectionId: true, matrixOrder: true } }),
  ]);
  const placed = docs.filter((d) => d.matrixOrder !== null);
  const unplaced = docs.filter((d) => d.matrixOrder === null).sort((a, b) => documentLabel(a).localeCompare(documentLabel(b), "nl", { numeric: true }));
  const layout = matrixLayout(sections, placed);
  const sorted = layout.flatMap((c) => (c.kind === "chapter" && c.section ? [c.section] : []));
  const placeOptions = [
    { value: "", label: "Vóór de hoofdstukken" },
    ...sorted.map((s) => ({ value: s.id, label: `${s.number} ${s.title}`.trim() })),
    { value: "-", label: "— Geen kolom in de matrix" },
  ];
  // Documenten per groep (null = vóór de hoofdstukken), in de volgorde van de matrix.
  const groups: { section: (typeof sorted)[number] | null; docs: typeof placed }[] = [{ section: null, docs: [] }];
  for (const c of layout) {
    if (c.kind === "chapter") groups.push({ section: c.section, docs: [] });
    else groups[groups.length - 1].docs.push(c.doc);
  }

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/normen", label: "Normenbeheer" },
          { href: "/normen/relatiematrix", label: "Relatiematrix" },
        ]}
        title="Handboekindeling"
        description="De kolommen van de relatiematrix: de hoofdstukken van het handboek (grijze kolommen) met de documenten eronder. De indeling geldt voor de matrix van elke norm. Wijzigingen worden direct opgeslagen."
      />
      <NormenNav active="relatiematrix" />

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Disclosure summary="Hoofdstuk toevoegen">
          <Form action={addHandbookSection} resetOnSuccess className="grid gap-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
            <Field label="Nummer">
              <input name="number" className="input" placeholder="2.4" maxLength={50} />
            </Field>
            <Field label="Titel">
              <input name="title" className="input" required maxLength={300} placeholder="Procesprocedures" />
            </Field>
            <SubmitButton>Toevoegen</SubmitButton>
          </Form>
        </Disclosure>
        <Disclosure summary={`Document als kolom toevoegen (${unplaced.length} documenten nog zonder kolom)`}>
          {unplaced.length === 0 ? (
            <p className="text-sm text-neutral-600">Alle documenten uit Documentbeheer staan al in de matrix.</p>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-auto text-sm">
              {unplaced.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 py-1">
                  <Link href={`/documenten/${d.id}`}>{documentLabel(d)}</Link>
                  <AutoField
                    kind="select"
                    ariaLabel={`Kolom voor ${documentLabel(d)}`}
                    defaultValue="-"
                    options={placeOptions}
                    save={placeDocument.bind(null, d.id)}
                    className="w-64"
                  />
                </li>
              ))}
            </ul>
          )}
        </Disclosure>
      </div>

      {sections.length === 0 && placed.length === 0 ? (
        <EmptyState>
          Er is nog geen handboekindeling. Lees een relatiematrix uit Excel in (de kolommen worden dan overgenomen) of voeg hierboven hoofdstukken toe.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {groups.map((g, gi) =>
            !g.section && !g.docs.length ? null : (
              <section key={g.section?.id ?? "voor"} className="card p-0">
                <div className={`flex flex-wrap items-center gap-2 rounded-t-lg px-3 py-2 ${g.section ? "bg-neutral-200" : "bg-neutral-50"}`}>
                  {g.section ? (
                    <>
                      <AutoField
                        kind="input"
                        plain
                        ariaLabel="Nummer van het hoofdstuk"
                        defaultValue={g.section.number}
                        save={saveHandbookSectionField.bind(null, g.section.id, "number")}
                        className="w-24"
                      />
                      <AutoField
                        kind="input"
                        plain
                        ariaLabel="Titel van het hoofdstuk"
                        defaultValue={g.section.title}
                        save={saveHandbookSectionField.bind(null, g.section.id, "title")}
                        className="min-w-64 flex-1 font-semibold"
                      />
                      <ActionButton action={moveHandbookSection.bind(null, g.section.id, -1)} label="▲" title="Hoofdstuk naar links" disabled={gi <= 1} />
                      <ActionButton
                        action={moveHandbookSection.bind(null, g.section.id, 1)}
                        label="▼"
                        title="Hoofdstuk naar rechts"
                        disabled={gi === groups.length - 1}
                      />
                      <ActionButton
                        action={deleteHandbookSection.bind(null, g.section.id)}
                        label="✕"
                        title="Hoofdstuk verwijderen"
                        confirm={`Hoofdstuk "${g.section.title}" verwijderen? De documenten blijven bestaan en houden hun kruisjes, maar staan daarna niet meer in de indeling.`}
                      />
                    </>
                  ) : (
                    <span className="text-sm font-semibold">Vóór de hoofdstukken</span>
                  )}
                </div>
                {g.docs.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-neutral-500">Nog geen documenten in dit hoofdstuk.</p>
                ) : (
                  <ul className="divide-y divide-neutral-100 text-sm">
                    {g.docs.map((d, i) => (
                      <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                        <span className="w-20 font-mono text-xs text-neutral-500">{d.documentNumber}</span>
                        <Link href={`/documenten/${d.id}`} className="min-w-48 flex-1">
                          {d.title}
                        </Link>
                        <ActionButton action={moveDocumentColumn.bind(null, d.id, -1)} label="▲" title="Naar links" disabled={i === 0} />
                        <ActionButton action={moveDocumentColumn.bind(null, d.id, 1)} label="▼" title="Naar rechts" disabled={i === g.docs.length - 1} />
                        <AutoField
                          kind="select"
                          ariaLabel={`Hoofdstuk van ${d.title}`}
                          defaultValue={g.section?.id ?? ""}
                          options={placeOptions}
                          save={placeDocument.bind(null, d.id)}
                          className="w-64"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ),
          )}
        </div>
      )}
    </>
  );
}
