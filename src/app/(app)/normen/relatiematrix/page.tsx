import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { compareClause } from "@/lib/lookups";
import { notApplicableSet } from "@/lib/applicability";
import { documentLabel, matrixLayout } from "@/lib/relation-matrix";
import { Disclosure, EmptyState, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { NormenNav } from "../normen-nav";
import { CellToggle } from "./cell-toggle";
import { RelationImport } from "./relation-import";

export const metadata = { title: "Relatiematrix" };

type SP = { norm?: string; ingelezen?: string; leeg?: string; compact?: string };

export default async function RelationMatrixPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "norms.edit");

  const norms = await prisma.norm.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, _count: { select: { requirements: true } } },
  });
  const linkedCounts = await prisma.normRequirement.groupBy({ by: ["normId"], where: { documents: { some: {} } }, _count: { _all: true } });
  const withLinks = new Map(linkedCounts.map((c) => [c.normId, c._count._all]));
  const norm = norms.find((n) => n.id === sp.norm) ?? norms.find((n) => withLinks.has(n.id)) ?? norms[0];

  const docSelect = { id: true, title: true, documentNumber: true, handbookSectionId: true, matrixOrder: true, webUrl: true } as const;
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
  let layout = matrixLayout(sections, docs);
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
  const shown = onlyEmpty ? rows.filter((r) => r._count.children === 0 && !naSet.has(r.id) && docsPerReq(r.id) === 0) : rows;
  const imported = sp.ingelezen?.split("-").map(Number);
  const href = (extra: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ norm: norm?.id, leeg: sp.leeg, compact: sp.compact, ...extra })) if (v) p.set(k, v);
    return `/normen/relatiematrix?${p.toString()}`;
  };
  const withoutLink = docColumns.filter((d) => !d.webUrl).length;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/normen", label: "Normenbeheer" }]}
        title="Relatiematrix"
        description="Per norm welke documenten van het handboek elke normeis afdekken, zoals de relatietabellen in het handboek (bijv. de relatiematrix SVMS-007). Een kruisje is een koppeling tussen document en normeis en telt mee in de normdekking."
        actions={
          canEdit ? (
            <Link href="/normen/relatiematrix/indeling" className="btn-secondary">
              Handboekindeling (kolommen)
            </Link>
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
            <Link href={href({ compact: compact ? undefined : "1" })}>
              {compact ? "Alle kolommen van het handboek tonen" : "Alleen kolommen met een kruisje"}
            </Link>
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

          <div className="rm-wrap">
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
                      <th key={`s-${c.section?.id ?? "rest"}`} className="rm-head rm-chapter-col" title={`${c.number ?? ""} ${c.title}`.trim()}>
                        <span className="rm-rot font-bold">{c.title}</span>
                      </th>
                    ) : (
                      <th key={c.doc.id} className="rm-head" title={documentLabel(c.doc)}>
                        <Link href={`/documenten/${c.doc.id}`} className="rm-rot">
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
                      <th key={`sn-${c.section?.id ?? "rest"}`} className="rm-chapter-col font-bold">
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
                  return (
                    <tr key={r.id} className={top ? "rm-top" : notApplicable ? "rm-na" : ""}>
                      <td className={`rm-sticky rm-clause ${depth >= 2 ? "text-right" : ""}`}>{r.clause}</td>
                      <td className="rm-sticky rm-title" title={r.notApplicableReason ?? undefined}>
                        <Link href={`/normen/${norm.id}/eisen/${r.id}`}>{r.title}</Link>
                        {leafWithout && !top && (
                          <span className="ml-1 text-brand-red-dark print:hidden" title="Nog geen document">
                            ●
                          </span>
                        )}
                      </td>
                      <td className="rm-na-col">
                        {top ? null : canEdit && !inheritedNa ? (
                          <CellToggle requirementId={r.id} on={r.notApplicable} label={`${r.clause} niet van toepassing`} notApplicable />
                        ) : notApplicable ? (
                          <span className="rm-mark">x</span>
                        ) : null}
                      </td>
                      {layout.map((c) => {
                        if (c.kind === "chapter") return <td key={`s-${c.section?.id ?? "rest"}`} className="rm-chapter-col" />;
                        const on = linked.has(`${c.doc.id}:${r.id}`);
                        return (
                          <td key={c.doc.id}>
                            {canEdit && !top ? (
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
            {canEdit ? "Klik op een vakje om een kruisje te zetten of weg te halen; het wordt direct opgeslagen. " : ""}
            Een kruisje is dezelfde koppeling als bij het document (Koppelingen wijzigen) en bij de normeis. ● = nog geen document. Normeisen en documenten
            openen met een klik.
          </p>
        </>
      )}
    </>
  );
}
