import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { compareClause } from "@/lib/lookups";
import { notApplicableSet } from "@/lib/applicability";
import { CHAPTER_COLUMN_MODES, documentLabel, HEADING_REASON, matrixLayout, matrixRowKind } from "@/lib/relation-matrix";
import { getRelationMatrixSettings } from "@/lib/relation-matrix-settings";
import { AutoField } from "@/components/auto-field";
import { Disclosure, EmptyState, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { NormenNav } from "../normen-nav";
import { CellToggle, HeadingToggle } from "./cell-toggle";
import { RelationImport } from "./relation-import";
import { saveChapterColumnMode } from "./actions";
import { AddColumnForms, ChapterPanel, ColumnPanel, NewPanel, RequirementPanel, UnplacedPanel } from "./edit-panel";

export const metadata = { title: "Relatiematrix" };

type SP = {
  norm?: string;
  ingelezen?: string;
  leeg?: string;
  compact?: string;
  eisen?: string;
  bewerken?: string;
  kolom?: string;
  hoofdstuk?: string;
  eis?: string;
  nieuw?: string;
};

export default async function RelationMatrixPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "norms.edit");
  // Bewerkmodus (knop "Matrix bewerken"): vakjes aanklikken en kolommen, hoofdstukken en regels wijzigen in een paneel.
  const editing = canEdit && sp.bewerken === "1";

  const norms = await prisma.norm.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, _count: { select: { requirements: true } } },
  });
  const linkedCounts = await prisma.normRequirement.groupBy({ by: ["normId"], where: { documents: { some: {} } }, _count: { _all: true } });
  const withLinks = new Map(linkedCounts.map((c) => [c.normId, c._count._all]));
  const norm = norms.find((n) => n.id === sp.norm) ?? norms.find((n) => withLinks.has(n.id)) ?? norms[0];

  const docSelect = { id: true, title: true, documentNumber: true, handbookSectionId: true, matrixOrder: true, webUrl: true, sharePointItemId: true } as const;
  const [requirements, sections, layoutDocs, linkedDocs] = norm
    ? await Promise.all([
        prisma.normRequirement.findMany({
          where: { normId: norm.id },
          select: {
            id: true,
            clause: true,
            title: true,
            parentId: true,
            notApplicable: true,
            notApplicableReason: true,
            _count: { select: { children: true } },
          },
        }),
        prisma.handbookSection.findMany({ select: { id: true, number: true, title: true, sortOrder: true } }),
        prisma.document.findMany({ where: { matrixOrder: { not: null } }, select: docSelect }),
        prisma.document.findMany({
          where: { requirements: { some: { normId: norm.id } } },
          select: { ...docSelect, requirements: { where: { normId: norm.id }, select: { id: true } } },
        }),
      ])
    : [[], [], [], []];

  const rows = [...requirements].sort((a, b) => compareClause(a.clause, b.clause));
  const naSet = notApplicableSet(requirements);
  const linked = new Set(linkedDocs.flatMap((d) => d.requirements.map((r) => `${d.id}:${r.id}`)));
  const linkedIds = new Set(linkedDocs.map((d) => d.id));
  const docs = [...layoutDocs, ...linkedDocs.filter((d) => !layoutDocs.some((l) => l.id === d.id))];
  const compact = sp.compact === "1";
  // Hoofdstukken als grijze kolom, als gewone kolom (zoals in Excel) of niet tonen: instelling van QHSE.
  const { chapterColumns } = await getRelationMatrixSettings();
  const chapterClass = chapterColumns === "grey" ? "rm-chapter-col" : "rm-chapter-plain";
  let layout = matrixLayout(sections, docs);
  if (chapterColumns === "hidden") layout = layout.filter((c) => c.kind === "document");
  if (compact) {
    // Alleen kolommen met een kruisje, met hun hoofdstuk.
    layout = layout.filter((c, i) => {
      if (c.kind === "document") return linkedIds.has(c.doc.id);
      const next = layout.slice(i + 1);
      const end = next.findIndex((n) => n.kind === "chapter");
      return (end < 0 ? next : next.slice(0, end)).some((n) => n.kind === "document" && linkedIds.has(n.doc.id));
    });
  }
  const docColumns = layout.filter((c) => c.kind === "document").map((c) => c.doc);
  const docsPerReq = (reqId: string) => docColumns.filter((d) => linked.has(`${d.id}:${reqId}`)).length;
  const leaves = rows.filter((r) => r._count.children === 0 && !naSet.has(r.id));
  const covered = leaves.filter((r) => docsPerReq(r.id) > 0).length;
  const pct = leaves.length ? Math.round((covered / leaves.length) * 100) : 0;
  const onlyEmpty = sp.leeg === "ja";
  const onlyCounting = sp.eisen === "tellen";
  const shown = onlyEmpty
    ? rows.filter((r) => r._count.children === 0 && !naSet.has(r.id) && docsPerReq(r.id) === 0)
    : onlyCounting
      ? rows.filter((r) => r._count.children === 0 && !naSet.has(r.id))
      : rows;
  const imported = sp.ingelezen?.split("-").map(Number);
  const href = (extra: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ norm: norm?.id, leeg: sp.leeg, compact: sp.compact, eisen: sp.eisen, bewerken: editing ? "1" : undefined, ...extra }))
      if (v) p.set(k, v);
    return `/normen/relatiematrix?${p.toString()}`;
  };
  const closeHref = href({});

  // Gegevens voor het bewerkpaneel.
  const allDocs = editing ? await prisma.document.findMany({ select: docSelect }) : [];
  const allSectionsSorted = [...sections].sort((a, b) => a.sortOrder - b.sortOrder || a.number.localeCompare(b.number, "nl", { numeric: true }));
  const placeOptions = [
    { value: "", label: "Vóór de hoofdstukken" },
    ...allSectionsSorted.map((x) => ({ value: x.id, label: `${x.number} ${x.title}`.trim() })),
    { value: "-", label: "— Geen kolom in de matrix" },
  ];
  const unplaced = allDocs
    .filter((d) => d.matrixOrder === null)
    .map((d) => ({ value: d.id, label: documentLabel(d) + (d.webUrl ? "" : " (nog geen link)") }))
    .sort((a, b) => a.label.localeCompare(b.label, "nl", { numeric: true }));
  const panelDoc = editing && sp.kolom ? allDocs.find((d) => d.id === sp.kolom) : undefined;
  const panelSection = editing && sp.hoofdstuk ? sections.find((x) => x.id === sp.hoofdstuk) : undefined;
  const panelReq = editing && sp.eis ? rows.find((r) => r.id === sp.eis) : undefined;
  const siblingsOf = (d: { handbookSectionId: string | null; matrixOrder: number | null }) =>
    layout.filter((c) => c.kind === "document" && c.doc.handbookSectionId === d.handbookSectionId && c.doc.matrixOrder !== null);
  let panel: ReactNode = null;
  if (norm && panelDoc) {
    const sib = siblingsOf(panelDoc);
    const idx = sib.findIndex((c) => c.kind === "document" && c.doc.id === panelDoc.id);
    panel = (
      <ColumnPanel
        doc={panelDoc}
        docs={allDocs}
        placeOptions={placeOptions}
        close={closeHref}
        back={`${closeHref}&kolom={id}`}
        first={idx <= 0}
        last={idx < 0 || idx === sib.length - 1}
      />
    );
  } else if (norm && panelSection) {
    const idx = allSectionsSorted.findIndex((x) => x.id === panelSection.id);
    panel = (
      <ChapterPanel
        section={panelSection}
        close={closeHref}
        first={idx <= 0}
        last={idx === allSectionsSorted.length - 1}
        addDocument={<AddColumnForms sectionId={panelSection.id} placeOptions={placeOptions} unplaced={unplaced} />}
      />
    );
  } else if (norm && panelReq) {
    panel = (
      <RequirementPanel
        req={{
          id: panelReq.id,
          clause: panelReq.clause,
          title: panelReq.title,
          childCount: panelReq._count.children,
          documentCount: docsPerReq(panelReq.id),
          heading: panelReq._count.children ? "auto" : panelReq.notApplicable && panelReq.notApplicableReason === HEADING_REASON ? "marked" : "none",
        }}
        normId={norm.id}
        normCode={norm.code}
        close={closeHref}
      />
    );
  } else if (norm && editing && sp.hoofdstuk === "rest") {
    const sectionIds = new Set(sections.map((x) => x.id));
    const rest = linkedDocs
      .filter((d) => d.matrixOrder === null || (d.handbookSectionId && !sectionIds.has(d.handbookSectionId)))
      .map((d) => ({ id: d.id, title: d.title, documentNumber: d.documentNumber, marks: d.requirements.length }));
    panel = <UnplacedPanel docs={rest} normId={norm.id} normCode={norm.code} placeOptions={placeOptions} close={closeHref} />;
  } else if (norm && editing && (sp.nieuw === "kolom" || sp.nieuw === "hoofdstuk" || sp.nieuw === "regel")) {
    panel = <NewPanel kind={sp.nieuw} close={closeHref} normId={norm.id} placeOptions={placeOptions} unplaced={unplaced} />;
  }
  const withoutLink = docColumns.filter((d) => !d.webUrl).length;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/normen", label: "Normenbeheer" }]}
        title="Relatiematrix"
        description="Per norm welke documenten van het handboek elke normeis afdekken, zoals de relatietabellen in het handboek (bijv. de relatiematrix SVMS-007). Een kruisje is een koppeling tussen document en normeis en telt mee in de normdekking."
        actions={
          canEdit ? (
            <>
              {editing ? (
                <Link href={href({ bewerken: undefined })} className="btn">
                  ✓ Klaar met bewerken
                </Link>
              ) : (
                <Link href={href({ bewerken: "1" })} className="btn">
                  ✎ Matrix bewerken
                </Link>
              )}
              <Link href="/normen/relatiematrix/indeling" className="btn-secondary">
                Handboekindeling (lijst)
              </Link>
            </>
          ) : undefined
        }
      />
      <NormenNav active="relatiematrix" />

      {imported && (
        <div role="status" className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          Relatiematrix ingelezen: {imported[0]} normeisen, {imported[4] ?? 0} hoofdstukken en {imported[1]} documenten nieuw, {imported[2]} kruisjes
          {imported[3] ? `, ${imported[3]} koppelingen weggehaald` : ""}.
          {imported[1] > 0 && (
            <>
              {" "}
              Nieuwe documenten hebben nog geen link naar SharePoint: vul die aan in <Link href="/documenten?filter=zonderlink">Documentbeheer</Link>.
            </>
          )}
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5 print:hidden" role="tablist" aria-label="Norm">
        {norms.map((n) => (
          <Link
            key={n.id}
            href={`/normen/relatiematrix?norm=${n.id}${compact ? "&compact=1" : ""}`}
            aria-current={n.id === norm?.id ? "page" : undefined}
            title={withLinks.has(n.id) ? `${withLinks.get(n.id)} normeisen met een document` : "Nog geen documenten gekoppeld"}
            className={`rounded-full border px-3 py-1 text-sm no-underline ${
              n.id === norm?.id
                ? "border-brand-red bg-brand-red text-white"
                : withLinks.has(n.id)
                  ? "border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500"
                  : "border-dashed border-neutral-300 bg-white text-neutral-400 hover:text-neutral-700"
            }`}
          >
            {n.code}
          </Link>
        ))}
      </div>

      {canEdit && (
        <div className="mb-4 print:hidden">
          <Disclosure summary="Relatiematrix uit Excel inlezen" open={!!norm && norm._count.requirements === 0 && !imported}>
            <RelationImport
              norms={norms.map((n) => ({ id: n.id, code: n.code, name: n.name }))}
              defaultNormId={norm?.id ?? ""}
              hasLayout={sections.length > 0}
            />
          </Disclosure>
        </div>
      )}

      {!norm ? (
        <EmptyState>Er zijn nog geen normen.</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState>
          {norm.code} heeft nog geen normeisen in het IMS.{" "}
          {canEdit ? "Lees de relatiematrix uit Excel in; de paragrafen worden dan als normeisen aangemaakt." : ""}
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm print:hidden">
            <div className="min-w-56">
              <div className="text-xs text-neutral-500">
                {covered} van {leaves.length} normeisen met een document
              </div>
              <ProgressBar value={pct} />
            </div>
            {leaves.length - covered > 0 && (
              <Link href={href({ leeg: onlyEmpty ? undefined : "ja" })} className="text-brand-red-dark">
                {onlyEmpty ? "Alle normeisen tonen" : `${leaves.length - covered} normeisen zonder document`}
              </Link>
            )}
            {leaves.length < rows.length && !onlyEmpty && (
              <Link href={href({ eisen: onlyCounting ? undefined : "tellen" })}>
                {onlyCounting ? "Alle regels (met kopregels en n.v.t.)" : `Alleen de ${leaves.length} eisen die meetellen`}
              </Link>
            )}
            <Link href={href({ compact: compact ? undefined : "1" })}>
              {compact ? "Alle kolommen van het handboek tonen" : "Alleen kolommen met een kruisje"}
            </Link>
            {canEdit && (
              <label className="flex items-center gap-2" title="Hoe de hoofdstukken van de handboekindeling in de matrix staan (voor iedereen)">
                <span className="text-xs text-neutral-600">Hoofdstukken:</span>
                <AutoField
                  kind="select"
                  ariaLabel="Hoofdstukken in de matrix"
                  defaultValue={chapterColumns}
                  options={CHAPTER_COLUMN_MODES}
                  save={saveChapterColumnMode}
                  className="w-auto py-1 text-sm"
                />
              </label>
            )}
            {canEdit && withoutLink > 0 && (
              <Link href="/documenten?filter=zonderlink" className="text-amber-800">
                {withoutLink} documenten nog zonder SharePoint-link
              </Link>
            )}
          </div>

          {docColumns.length === 0 && (
            <p className="mb-3 text-sm text-neutral-600">
              Er is nog geen handboekindeling. {canEdit ? "Lees een relatiematrix uit Excel in of stel de kolommen in onder Handboekindeling." : ""}
            </p>
          )}

          {editing && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-brand-red/40 bg-red-50/50 px-3 py-2 text-sm print:hidden">
              <strong>Bewerken:</strong>
              <span className="text-neutral-700">
                klik op een vakje voor een kruisje, op een kolomkop om het document te wijzigen of aan een bestaand document te koppelen, op een hoofdstukkolom
                voor het hoofdstuk (ook: &quot;Dit is een document, geen hoofdstuk&quot;) en op een regel voor de normeis. Met &quot;kop&quot; bij het nummer
                maak je een regel grijs (kopregel, telt niet mee); een paragraaf met onderliggende eisen is vanzelf grijs. Alles wordt direct opgeslagen.
              </span>
              <span className="ml-auto flex flex-wrap gap-2">
                <Link href={href({ nieuw: "kolom" })} className="btn-secondary px-2 py-1 text-xs no-underline">
                  + Kolom
                </Link>
                <Link href={href({ nieuw: "hoofdstuk" })} className="btn-secondary px-2 py-1 text-xs no-underline">
                  + Hoofdstuk
                </Link>
                <Link href={href({ nieuw: "regel" })} className="btn-secondary px-2 py-1 text-xs no-underline">
                  + Regel
                </Link>
              </span>
            </div>
          )}
          {panel}

          <div className={`rm-wrap ${editing ? "rm-editing" : ""}`}>
            <table className="rm-table" data-export-name={`Relatiematrix ${norm.code}`}>
              <thead>
                <tr>
                  <th className="rm-sticky rm-corner" colSpan={2}>
                    {norm.code}
                    {norm.name !== norm.code && <span className="block text-xs font-normal">{norm.name}</span>}
                  </th>
                  <th className="rm-head rm-na-col">
                    <span className="rm-rot">Niet van toepassing</span>
                  </th>
                  {layout.map((c) =>
                    c.kind === "chapter" ? (
                      <th
                        key={`s-${c.section?.id ?? "rest"}`}
                        className={`rm-head ${chapterClass} ${(c.section ? c.section.id === panelSection?.id : sp.hoofdstuk === "rest") ? "rm-selected" : ""}`}
                        title={
                          editing
                            ? c.section
                              ? "Klik om het hoofdstuk te wijzigen"
                              : "Documenten met kruisjes zonder plek in de handboekindeling: klik om ze in een hoofdstuk te zetten of de kruisjes weg te halen"
                            : `${c.number ?? ""} ${c.title}`.trim()
                        }
                      >
                        {editing ? (
                          <Link href={href({ hoofdstuk: c.section?.id ?? "rest" })} className="rm-rot font-bold">
                            {c.title}
                          </Link>
                        ) : (
                          <span className="rm-rot font-bold">{c.title}</span>
                        )}
                      </th>
                    ) : (
                      <th
                        key={c.doc.id}
                        className={`rm-head ${c.doc.id === panelDoc?.id ? "rm-selected" : ""} ${editing && !c.doc.webUrl ? "rm-nolink" : ""}`}
                        title={
                          editing
                            ? `${documentLabel(c.doc)} — klik om te wijzigen of te koppelen${c.doc.webUrl ? "" : " (nog geen link)"}`
                            : documentLabel(c.doc)
                        }
                      >
                        <Link href={editing ? href({ kolom: c.doc.id }) : `/documenten/${c.doc.id}`} className="rm-rot">
                          {c.doc.title}
                        </Link>
                      </th>
                    ),
                  )}
                </tr>
                <tr className="rm-numbers">
                  <th className="rm-sticky" colSpan={2} />
                  <th className="rm-na-col" />
                  {layout.map((c) =>
                    c.kind === "chapter" ? (
                      <th key={`sn-${c.section?.id ?? "rest"}`} className={`${chapterClass} font-bold`}>
                        {c.number}
                      </th>
                    ) : (
                      <th key={`n-${c.doc.id}`}>{c.doc.documentNumber}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const depth = r.clause.split(".").length - 1;
                  const top = depth === 0;
                  const notApplicable = naSet.has(r.id);
                  const inheritedNa = notApplicable && !r.notApplicable;
                  const leafWithout = r._count.children === 0 && !notApplicable && docsPerReq(r.id) === 0;
                  const kind = matrixRowKind({ ...r, childCount: r._count.children });
                  const markedHeading = r.notApplicable && r.notApplicableReason === HEADING_REASON;
                  const rowClass = top ? "rm-top" : notApplicable && !markedHeading ? "rm-na" : kind === "heading" ? "rm-sub" : "";
                  return (
                    <tr key={r.id} className={`${rowClass} ${r.id === panelReq?.id ? "rm-selected-row" : ""}`}>
                      <td className={`rm-sticky rm-clause ${depth >= 2 ? "text-right" : ""}`}>
                        {editing && !top && r._count.children === 0 && (!notApplicable || markedHeading) && (
                          <HeadingToggle requirementId={r.id} on={markedHeading} clause={r.clause} />
                        )}
                        {r.clause}
                      </td>
                      <td
                        className="rm-sticky rm-title"
                        title={
                          kind === "heading" && !markedHeading
                            ? "Kopregel: de onderliggende eisen zijn de invulling; deze regel telt niet mee"
                            : (r.notApplicableReason ?? undefined)
                        }
                      >
                        <Link href={editing ? href({ eis: r.id }) : `/normen/${norm.id}/eisen/${r.id}`}>{r.title}</Link>
                        {leafWithout && !top && (
                          <span className="ml-1 text-brand-red-dark print:hidden" title="Nog geen document">
                            ●
                          </span>
                        )}
                      </td>
                      <td className="rm-na-col">
                        {top || markedHeading ? null : editing && !inheritedNa ? (
                          <CellToggle
                            requirementId={r.id}
                            on={r.notApplicable}
                            label={r._count.children ? `${r.clause} met alles eronder niet van toepassing` : `${r.clause} niet van toepassing`}
                            notApplicable
                          />
                        ) : notApplicable ? (
                          <span className="rm-mark">x</span>
                        ) : null}
                      </td>
                      {layout.map((c) => {
                        if (c.kind === "chapter") return <td key={`s-${c.section?.id ?? "rest"}`} className={chapterClass} />;
                        const on = linked.has(`${c.doc.id}:${r.id}`);
                        return (
                          <td key={c.doc.id}>
                            {editing && !top ? (
                              <CellToggle documentId={c.doc.id} requirementId={r.id} on={on} label={`${r.clause} × ${documentLabel(c.doc)}`} />
                            ) : on ? (
                              <span className="rm-mark">x</span>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-neutral-500 print:hidden">
            {editing
              ? "Klik op een vakje om een kruisje te zetten of weg te halen; het wordt direct opgeslagen. Oranje streep onder een kolomkop = document nog zonder link naar SharePoint (klik erop om het aan een bestaand document te koppelen). "
              : canEdit
                ? "Kruisjes zetten, kolommen en regels wijzigen: knop Matrix bewerken. "
                : ""}
            Een kruisje is dezelfde koppeling als bij het document (Koppelingen wijzigen) en bij de normeis. ● = nog geen document. Grijze regel = kopregel (de
            regels eronder zijn de invulling); telt niet mee. Normeisen en documenten openen met een klik.
          </p>
        </>
      )}
    </>
  );
}
