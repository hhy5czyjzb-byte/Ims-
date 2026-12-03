import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { flattenTree } from "@/lib/tree";
import { formatDate } from "@/lib/format";
import { auditCode, coveredHits, cycleCell, cycleSummary, CYCLE_YEARS, type ChecklistHit, type ProgramMarkHit } from "@/lib/audit-plan";
import { AUDIT_STATUS_CLASS, AUDIT_STATUS_LABEL, AUDIT_TYPE_SHORT } from "@/lib/labels";
import { Badge, EmptyState, Field, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { CycleNav } from "@/components/cycle-nav";
import { clause2026Hint } from "@/lib/norm-versions";
import { notApplicableReason, notApplicableSet } from "@/lib/applicability";

export const metadata = { title: "Dekking per normeis" };

export default async function CyclePage({ searchParams }: { searchParams: Promise<{ norm?: string; start?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const start = Number(sp.start) >= 2000 && Number(sp.start) <= 2100 ? Number(sp.start) : thisYear;
  const years = Array.from({ length: CYCLE_YEARS }, (_, i) => start + i);

  const norms = await prisma.norm.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, code: true, version: true, _count: { select: { requirements: true } } },
  });
  const normId = sp.norm && norms.some((n) => n.id === sp.norm) ? sp.norm : norms.find((n) => n._count.requirements > 0)?.id;
  const norm = norms.find((n) => n.id === normId);

  const requirements = normId
    ? await prisma.normRequirement.findMany({
        where: { normId },
        select: {
          id: true,
          clause: true,
          title: true,
          parentId: true,
          sortOrder: true,
          notApplicable: true,
          notApplicableReason: true,
          _count: { select: { children: true } },
          checklistItems: {
            select: {
              result: true,
              audit: { select: { id: true, number: true, status: true, plannedDate: true, completedDate: true } },
            },
          },
          // Getoetst volgens het rapport (normdekking, o.a. ingelezen uit het auditprogramma)
          coveredByAudits: { select: { id: true, number: true, status: true, plannedDate: true, completedDate: true } },
          // Audits van het programma die deze eis toetsen, met hun geplande kwartalen (P)
          programItems: { where: { active: true }, select: { code: true, name: true, marks: { select: { year: true, quarter: true } } } },
        },
      })
    : [];
  const rows = flattenTree(requirements);
  // Eisen die niet van toepassing zijn (zelf of via een bovenliggende eis, bijv. 8.3) tellen niet mee.
  const na = notApplicableSet(requirements);
  const leaves = rows.filter((r) => r._count.children === 0 && !na.has(r.id));
  type Row = (typeof rows)[number];
  const hitsOf = (r: Row): ChecklistHit[] => [...(r.checklistItems as ChecklistHit[]), ...coveredHits(r.coveredByAudits)];
  const marksOf = (r: Row): ProgramMarkHit[] =>
    r.programItems.flatMap((p) => p.marks.map((m) => ({ code: p.code ?? p.name, year: m.year, quarter: m.quarter })));
  const summary = cycleSummary(leaves.map(hitsOf), start, leaves.map(marksOf));

  const audits = normId
    ? await prisma.audit.findMany({
        where: {
          OR: [{ norms: { some: { id: normId } } }, { coveredRequirements: { some: { normId } } }, { checklist: { some: { requirement: { normId } } } }],
          plannedDate: { gte: new Date(Date.UTC(start, 0, 1)), lt: new Date(Date.UTC(start + CYCLE_YEARS, 0, 1)) },
        },
        orderBy: { plannedDate: "asc" },
        select: { id: true, number: true, title: true, type: true, status: true, plannedDate: true, completedDate: true },
      })
    : [];

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: "/audits/cyclus", label: "Auditplanning" },
        ]}
        title="Dekking per normeis"
        description="Per normeis zie je over de cyclus van 3 jaar of de eis in een afgeronde audit is getoetst, alleen gepland is, of nog nergens is afgedekt. Zo plan je audits zó dat alle eisen binnen de cyclus aan bod komen."
      />
      <CycleNav />

      <form className="mb-4 flex flex-wrap items-end gap-2">
        <Field label="Norm">
          <select name="norm" defaultValue={normId} className="input">
            {norms.map((n) => (
              <option key={n.id} value={n.id}>
                {n.code}
                {n._count.requirements === 0 ? " (geen eisen)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Eerste jaar van de cyclus">
          <select name="start" defaultValue={String(start)} className="input">
            {Array.from({ length: 8 }, (_, i) => thisYear - 4 + i).map((y) => (
              <option key={y} value={y}>
                {y} – {y + CYCLE_YEARS - 1}
              </option>
            ))}
          </select>
        </Field>
        <button className="btn-secondary">Tonen</button>
      </form>

      {!norm || leaves.length === 0 ? (
        <EmptyState>Deze norm heeft nog geen eisen. Voer eerst eisen in via Normenbeheer.</EmptyState>
      ) : (
        <>
          <div className="mb-4 grid gap-4 lg:grid-cols-3">
            <section className="card lg:col-span-2">
              <h2 className="mb-2">
                {norm.code} · {start}–{start + CYCLE_YEARS - 1}
              </h2>
              <ProgressBar value={summary.pct} />
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <span>
                  <Badge className="bg-green-100 text-green-800">{summary.assessed}</Badge> getoetst
                </span>
                <span>
                  <Badge className="bg-blue-100 text-blue-800">{summary.planned}</Badge> alleen gepland
                </span>
                <span>
                  <Badge className={summary.uncovered ? "bg-red-100 text-brand-red-dark" : "bg-neutral-100"}>{summary.uncovered}</Badge> niet afgedekt
                </span>
                <span className="text-neutral-500">
                  van {summary.total} eisen
                  {na.size ? ` (${requirements.filter((r) => na.has(r.id) && r._count.children === 0).length} niet van toepassing)` : ""}
                </span>
              </div>
              {summary.uncovered > 0 && (
                <p className="mt-2 text-xs text-neutral-500">
                  Tip: plan een audit voor {norm.code} en zet de niet-afgedekte eisen op de checklist (Audit → Checklist samenstellen).
                </p>
              )}
            </section>
            <section className="card text-sm">
              <h2 className="mb-2">Audits in deze cyclus</h2>
              {audits.length === 0 ? (
                <p className="text-neutral-500">Nog geen audits gepland.</p>
              ) : (
                <ul className="space-y-1">
                  {audits.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/audits/${a.id}`} className="font-mono text-xs">
                        {auditCode(a.number)}
                      </Link>
                      <span className="text-neutral-500">{formatDate(a.completedDate ?? a.plannedDate)}</span>
                      <span>{AUDIT_TYPE_SHORT[a.type]}</span>
                      <Badge className={AUDIT_STATUS_CLASS[a.status]}>{AUDIT_STATUS_LABEL[a.status]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-24">Par.</th>
                  <th>Eis</th>
                  {years.map((y) => (
                    <th key={y} className="w-36 text-center">
                      {y}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const isChapter = r._count.children > 0;
                  const hits = hitsOf(r);
                  const marks = marksOf(r);
                  return (
                    <tr key={r.id} className={isChapter ? "bg-neutral-50" : na.has(r.id) ? "text-neutral-400" : ""}>
                      <td className="tabular-nums" style={{ paddingLeft: `${0.75 + r.depth}rem` }}>
                        {r.clause}
                        {(() => {
                          const hint = clause2026Hint(norm.code, r.clause, norm.version);
                          return hint ? (
                            <span className="ml-1 text-xs whitespace-nowrap text-neutral-400" title="Nummer in de editie 2026">
                              (2026: {hint})
                            </span>
                          ) : null;
                        })()}
                      </td>
                      <td className={isChapter ? "font-semibold" : ""}>{r.title}</td>
                      {na.has(r.id) && !isChapter ? (
                        <td colSpan={years.length} className="text-center text-xs text-neutral-500">
                          <Badge className="bg-neutral-200 text-neutral-700">Niet van toepassing</Badge> {notApplicableReason(requirements, r.id)}
                        </td>
                      ) : null}
                      {years.map((y) => {
                        if (isChapter) return <td key={y} />;
                        if (na.has(r.id)) return null;
                        const cell = cycleCell(hits, y, marks);
                        return (
                          <td key={y} className="text-center">
                            {cell.state === "none" ? (
                              <span className="text-neutral-300">—</span>
                            ) : (
                              <span className="flex flex-wrap justify-center gap-1">
                                {cell.audits.map((a) => (
                                  <Link key={a.id} href={`/audits/${a.id}`} className="no-underline">
                                    <Badge className={cell.state === "assessed" ? "bg-green-100 text-green-800" : "bg-blue-100 text-blue-800"}>
                                      {cell.state === "assessed" ? "✓ " : ""}
                                      {auditCode(a.number)}
                                    </Badge>
                                  </Link>
                                ))}
                                {cell.marks.map((m) => (
                                  <Link key={`${m.code}-${m.quarter}`} href="/audits/cyclus" className="no-underline" title="Gepland in het auditprogramma (P)">
                                    <Badge className="border border-dashed border-blue-300 bg-blue-50 text-blue-800">
                                      {m.code} Q{m.quarter}
                                    </Badge>
                                  </Link>
                                ))}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            ✓ groen = getoetst in een afgeronde audit (checklist of getoetste paragrafen uit het rapport) · blauw = gepland of nog niet getoetst · gestippeld
            (bijv. &quot;S Q2&quot;) = gepland kwartaal (P) in het auditprogramma · — = niet afgedekt in dat jaar. De cyclus loopt per kalenderjaar; koppeling
            aan de certificaatdata volgt met het certificatenarchief.
          </p>
        </>
      )}
    </>
  );
}
