import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { compareClause } from "@/lib/lookups";
import { filterValues, joinFilter } from "@/lib/filter-values";
import { notApplicableSet } from "@/lib/applicability";
import { documentLabel } from "@/lib/relation-matrix";
import { Disclosure, EmptyState, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { CellToggle } from "./cell-toggle";
import { RelationImport } from "./relation-import";

export const metadata = { title: "Relatiematrix" };

type SP = { norm?: string; extra?: string; ingelezen?: string; leeg?: string };

/** Ongenummerde documenten eerst (zoals RI&E of personeelsdossier in de handboektabellen), daarna op nummer. */
function compareDocs(a: { documentNumber: string | null; title: string }, b: { documentNumber: string | null; title: string }) {
  if (!a.documentNumber !== !b.documentNumber) return a.documentNumber ? 1 : -1;
  return compareClause(a.documentNumber ?? "", b.documentNumber ?? "") || a.title.localeCompare(b.title, "nl");
}

export default async function RelationMatrixPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "documents.edit");
  const canImport = canEdit && can(user, "norms.edit");

  const norms = await prisma.norm.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, _count: { select: { requirements: true } } },
  });
  const linkedCounts = await prisma.normRequirement.groupBy({ by: ["normId"], where: { documents: { some: {} } }, _count: { _all: true } });
  const withLinks = new Map(linkedCounts.map((c) => [c.normId, c._count._all]));
  const norm = norms.find((n) => n.id === sp.norm) ?? norms.find((n) => withLinks.has(n.id)) ?? norms[0];

  const extraIds = filterValues(sp.extra);
  const [requirements, linkedDocs, extraDocs, allDocs] = norm
    ? await Promise.all([
        prisma.normRequirement.findMany({
          where: { normId: norm.id },
          select: {
            id: true,
            clause: true,
            title: true,
            parentId: true,
            notApplicable: true,
            _count: { select: { children: true } },
          },
        }),
        prisma.document.findMany({
          where: { requirements: { some: { normId: norm.id } } },
          select: { id: true, title: true, documentNumber: true, removedInSource: true, requirements: { where: { normId: norm.id }, select: { id: true } } },
        }),
        extraIds.length
          ? prisma.document.findMany({ where: { id: { in: extraIds } }, select: { id: true, title: true, documentNumber: true, removedInSource: true } })
          : Promise.resolve([]),
        canEdit
          ? prisma.document.findMany({ select: { id: true, title: true, documentNumber: true }, orderBy: [{ documentNumber: "asc" }, { title: "asc" }] })
          : [],
      ])
    : [[], [], [], []];

  const rows = [...requirements].sort((a, b) => compareClause(a.clause, b.clause));
  const naSet = notApplicableSet(requirements);
  const na = (id: string) => naSet.has(id);
  const columns = [
    ...linkedDocs,
    ...extraDocs.filter((d) => !linkedDocs.some((l) => l.id === d.id)).map((d) => ({ ...d, requirements: [] as { id: string }[] })),
  ].sort(compareDocs);
  const linked = new Set(columns.flatMap((d) => d.requirements.map((r) => `${d.id}:${r.id}`)));
  const docsPerReq = (reqId: string) => columns.filter((d) => linked.has(`${d.id}:${reqId}`)).length;
  const leaves = rows.filter((r) => r._count.children === 0 && !na(r.id));
  const covered = leaves.filter((r) => docsPerReq(r.id) > 0).length;
  const pct = leaves.length ? Math.round((covered / leaves.length) * 100) : 0;
  const onlyEmpty = sp.leeg === "ja";
  const shown = onlyEmpty ? rows.filter((r) => r._count.children === 0 && !na(r.id) && docsPerReq(r.id) === 0) : rows;
  const imported = sp.ingelezen?.split("-").map(Number);
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ norm: norm?.id, extra: sp.extra, leeg: sp.leeg, ...extra })) if (v) p.set(k, v);
    return `/documenten/relatiematrix?${p.toString()}`;
  };
  const addable = allDocs.filter((d) => !columns.some((c) => c.id === d.id));

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/documenten", label: "Documentbeheer" }]}
        title="Relatiematrix"
        description="Per norm welke documenten elke normeis afdekken, zoals de relatietabellen in het handboek (bijv. de relatiematrix SVMS-007). Een kruisje is een koppeling tussen document en normeis en telt mee in de normdekking."
      />

      {imported && (
        <div role="status" className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          Relatiematrix ingelezen: {imported[0]} normeisen en {imported[1]} documenten nieuw, {imported[2]} kruisjes
          {imported[3] ? `, ${imported[3]} koppelingen weggehaald` : ""}.
          {imported[1] > 0 && (
            <>
              {" "}
              Vul bij de nieuwe documenten de link naar SharePoint aan in <Link href="/documenten">Documentbeheer</Link>.
            </>
          )}
        </div>
      )}

      <nav className="tabs mb-4 flex gap-1 border-b border-neutral-200 print:hidden" aria-label="Normen">
        {norms.map((n) => (
          <Link
            key={n.id}
            href={`/documenten/relatiematrix?norm=${n.id}`}
            aria-current={n.id === norm?.id ? "page" : undefined}
            title={withLinks.has(n.id) ? `${withLinks.get(n.id)} normeisen met een document` : "Nog geen documenten gekoppeld"}
            className={`-mb-px border-b-2 px-3 py-2 text-sm no-underline ${
              n.id === norm?.id
                ? "border-brand-red font-semibold text-brand-red-dark"
                : withLinks.has(n.id)
                  ? "border-transparent text-neutral-700 hover:text-neutral-900"
                  : "border-transparent text-neutral-400 hover:text-neutral-700"
            }`}
          >
            {n.code}
          </Link>
        ))}
      </nav>

      {canImport && (
        <div className="mb-4 print:hidden">
          <Disclosure summary="Relatiematrix uit Excel inlezen" open={!!norm && norm._count.requirements === 0 && !imported}>
            <RelationImport norms={norms.map((n) => ({ id: n.id, code: n.code, name: n.name }))} defaultNormId={norm?.id ?? ""} />
          </Disclosure>
        </div>
      )}

      {!norm ? (
        <EmptyState>Er zijn nog geen normen.</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState>
          {norm.code} heeft nog geen normeisen in het IMS.{" "}
          {canImport ? "Lees de relatiematrix uit Excel in; de paragrafen worden dan als normeisen aangemaakt." : ""}
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 grid gap-3 md:grid-cols-3">
            <div className="card text-sm md:col-span-1">
              <div className="font-semibold">{norm.code}</div>
              <div className="mt-1 text-xs text-neutral-500">
                {covered} van {leaves.length} normeisen met een document · {columns.length} documenten
              </div>
              <div className="mt-2">
                <ProgressBar value={pct} />
              </div>
              {leaves.length - covered > 0 && (
                <Link href={href({ leeg: onlyEmpty ? undefined : "ja" })} className="mt-1 inline-block text-xs text-brand-red-dark">
                  {onlyEmpty ? "Alle normeisen tonen" : `${leaves.length - covered} normeisen zonder document tonen`}
                </Link>
              )}
            </div>
            {canEdit && (
              <form className="card flex flex-wrap items-end gap-2 text-sm md:col-span-2 print:hidden" role="search">
                <input type="hidden" name="norm" value={norm.id} />
                {onlyEmpty && <input type="hidden" name="leeg" value="ja" />}
                <label className="min-w-0 flex-1">
                  <span className="label">Document als kolom toevoegen</span>
                  <select name="extra" className="input" defaultValue="">
                    {sp.extra && <option value={sp.extra}>— (geen nieuwe kolom)</option>}
                    <option value="">Kies een document uit Documentbeheer…</option>
                    {addable.map((d) => (
                      <option key={d.id} value={joinFilter([...extraIds, d.id])}>
                        {documentLabel(d)}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn-secondary">Toevoegen</button>
                <span className="w-full text-xs text-neutral-500">
                  Een nieuwe kolom blijft staan zodra je er een kruisje in zet. Klik op een vakje om een document aan een normeis te koppelen of los te
                  koppelen.
                </span>
              </form>
            )}
          </div>

          {columns.length === 0 && (
            <p className="mb-3 text-sm text-neutral-600">
              Nog geen documenten gekoppeld aan {norm.code}. {canEdit ? "Voeg hierboven een document als kolom toe of lees de matrix uit Excel in." : ""}
            </p>
          )}

          <div className="card overflow-x-auto p-0">
            <table className="table relation-matrix" data-export-name={`Relatiematrix ${norm.code}`}>
              <thead>
                <tr>
                  <th className="align-bottom">§</th>
                  <th className="min-w-56 align-bottom">Normeis</th>
                  {columns.map((d) => (
                    <th key={d.id} className="px-1 align-bottom" title={documentLabel(d)}>
                      <Link href={`/documenten/${d.id}`} className="relation-head font-normal normal-case">
                        {d.documentNumber && <b className="mr-1">{d.documentNumber}</b>}
                        {d.title}
                      </Link>
                    </th>
                  ))}
                  <th className="align-bottom">Aantal</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const chapter = r._count.children > 0;
                  const notApplicable = na(r.id);
                  const n = docsPerReq(r.id);
                  const depth = r.clause.split(".").length - 1;
                  return (
                    <tr key={r.id} className={notApplicable ? "opacity-50" : chapter ? "bg-neutral-50" : ""}>
                      <td className={`font-mono text-xs whitespace-nowrap ${chapter ? "font-semibold" : ""}`}>{r.clause}</td>
                      <td className={chapter ? "font-semibold" : ""} style={{ paddingLeft: `${0.75 + depth * 0.75}rem` }}>
                        <Link href={`/normen/${norm.id}/eisen/${r.id}`} className="text-inherit">
                          {r.title}
                        </Link>
                        {notApplicable && <span className="ml-1 text-xs text-neutral-500">(n.v.t.)</span>}
                      </td>
                      {columns.map((d) => {
                        const on = linked.has(`${d.id}:${r.id}`);
                        return (
                          <td key={d.id} className="px-1 text-center">
                            {canEdit && !notApplicable ? (
                              <CellToggle documentId={d.id} requirementId={r.id} on={on} label={`${r.clause} × ${documentLabel(d)}`} />
                            ) : on ? (
                              <span className="font-bold text-brand-red">x</span>
                            ) : null}
                          </td>
                        );
                      })}
                      <td className={`text-center text-xs tabular-nums ${!chapter && !notApplicable && n === 0 ? "font-semibold text-brand-red-dark" : ""}`}>
                        {chapter ? "" : n}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            Normeisen en documenten openen met een klik. Ook bij een document (Koppelingen wijzigen) en bij een normeis zie je dezelfde koppelingen.
          </p>
        </>
      )}
    </>
  );
}
