import { NormenNav } from "@/app/(app)/normen/normen-nav";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { loadNormMatrix } from "@/lib/norm-readiness-data";
import {
  cycleYears,
  EVIDENCE_LABELS,
  MAJOR_PENALTY,
  MINOR_PENALTY,
  READINESS_LABEL,
  READINESS_WEIGHTS,
  readinessAdvice,
  type ReadinessLevel,
} from "@/lib/norm-readiness";
import { auditCode } from "@/lib/audit-plan";
import { PageHeader } from "@/components/page-header";
import { Badge, Disclosure, EmptyState, ProgressBar } from "@/components/ui";

export const metadata = { title: "Normmatrix" };

const LEVEL_CLASS: Record<ReadinessLevel, string> = {
  ready: "bg-green-100 text-green-800 ring-1 ring-green-300",
  almost: "bg-amber-50 text-amber-800 ring-1 ring-amber-300",
  work: "bg-red-50 text-brand-red-dark ring-1 ring-brand-red/30",
};
const LEVEL_ICON: Record<ReadinessLevel, string> = { ready: "✓", almost: "!", work: "✕" };

export default async function NormMatrixPage({ searchParams }: { searchParams: Promise<{ norm?: string; toon?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const year = new Date().getUTCFullYear();
  const years = cycleYears(year);
  const norms = await loadNormMatrix(year, sp.norm);
  const detail = norms.find((n) => n.id === sp.norm);
  const onlyGaps = sp.toon === "gaten";
  const rows = detail ? (onlyGaps ? detail.rows.filter((r) => r.gap) : detail.rows) : [];

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/normen", label: "Normenbeheer" }]}
        title="Normmatrix en audit-ready-score"
        description={`Per norm in één oogopslag: hoeveel eisen bewijs hebben, hoeveel in de auditcyclus ${years[0]}–${years[years.length - 1]} getoetst zijn en hoeveel bevindingen nog openstaan. Gebruik dit vóór een externe audit.`}
      />
      <NormenNav active="matrix" />

      <Disclosure summary="Hoe wordt de score berekend?">
        <div className="max-w-3xl space-y-2 text-sm text-neutral-700">
          <p>Alleen de onderste eisen (zonder onderliggende eisen) tellen mee; eisen die niet van toepassing zijn niet.</p>
          <ul className="list-disc pl-5">
            <li>
              <strong>Bewijs</strong> ({READINESS_WEIGHTS.evidence}%): de eis heeft minstens één gekoppeld document, proces, processtap, risico, wettelijke eis,
              milieuaspect, doelstelling of het onderdeel Context en stakeholders.
            </li>
            <li>
              <strong>Getoetst</strong> ({READINESS_WEIGHTS.assessed}%): de eis is in {years.join(", ")} getoetst in een afgeronde audit (checklist, getoetste
              paragrafen of bevinding). Gepland telt nog niet mee.
            </li>
            <li>
              <strong>Bevindingen</strong> ({READINESS_WEIGHTS.findings}%): 100 zonder open major/minor; min {MAJOR_PENALTY} per open major en min{" "}
              {MINOR_PENALTY} per open minor. Observaties tellen niet mee.
            </li>
          </ul>
          <p>
            <strong>Audit-ready</strong> = score 85 of hoger en geen open major. <strong>Bijna</strong> = 65 of hoger. Daaronder: <strong>nog werk</strong>.
          </p>
        </div>
      </Disclosure>

      {norms.length === 0 ? (
        <EmptyState>Nog geen actieve normen.</EmptyState>
      ) : (
        <div className="my-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {norms.map((n) => {
            const r = n.readiness;
            const advice = readinessAdvice(r);
            return (
              <section key={n.id} className={`card flex flex-col ${detail?.id === n.id ? "ring-2 ring-brand-red" : ""}`} aria-labelledby={`norm-${n.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 id={`norm-${n.id}`} className="text-base font-semibold">
                      {n.code}
                    </h2>
                    <div className="text-xs text-neutral-500">
                      {n.name}
                      {n.version ? ` (${n.version})` : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-bold tabular-nums">{r.leaves ? Math.round(r.score) : "—"}</div>
                    {r.leaves ? (
                      <Badge className={LEVEL_CLASS[r.level]}>
                        {LEVEL_ICON[r.level]} {READINESS_LABEL[r.level]}
                      </Badge>
                    ) : (
                      <Badge>Nog geen eisen</Badge>
                    )}
                  </div>
                </div>
                {!r.leaves ? (
                  <p className="mt-3 text-sm text-neutral-600">
                    Er staan nog geen eisen bij deze norm. Voeg ze toe bij <Link href={`/normen/${n.id}`}>de norm</Link>; dan verschijnt hier de score.
                    {r.openMajor + r.openMinor + r.openObservation > 0 &&
                      ` Wel ${r.openMajor + r.openMinor + r.openObservation} open bevinding(en) bij audits van deze norm.`}
                  </p>
                ) : (
                  <dl className="mt-3 grid gap-2 text-sm">
                    <div>
                      <dt className="flex justify-between text-xs text-neutral-600">
                        <span>Bewijs gekoppeld</span>
                        <span className="tabular-nums">
                          {r.withEvidence} van {r.leaves}
                        </span>
                      </dt>
                      <dd>
                        <ProgressBar value={r.evidencePct} />
                      </dd>
                    </div>
                    <div>
                      <dt className="flex justify-between text-xs text-neutral-600">
                        <span>Getoetst in de cyclus</span>
                        <span className="tabular-nums">
                          {r.assessed} van {r.leaves}
                          {r.planned ? ` · ${r.planned} gepland` : ""}
                        </span>
                      </dt>
                      <dd>
                        <ProgressBar value={r.assessedPct} />
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                      <span className="text-neutral-600">Open bevindingen:</span>
                      {r.openMajor + r.openMinor + r.openObservation === 0 ? (
                        <span className="text-green-700">geen</span>
                      ) : (
                        <>
                          {r.openMajor > 0 && <Badge className="bg-red-100 text-brand-red-dark">{r.openMajor} major</Badge>}
                          {r.openMinor > 0 && <Badge className="bg-amber-100 text-amber-800">{r.openMinor} minor</Badge>}
                          {r.openObservation > 0 && <Badge>{r.openObservation} observatie</Badge>}
                        </>
                      )}
                    </div>
                  </dl>
                )}
                {r.leaves > 0 && advice.length > 0 && (
                  <ul className="mt-3 list-disc pl-5 text-xs text-neutral-600">
                    {advice.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto flex gap-3 pt-3 text-sm print:hidden">
                  {r.leaves > 0 && <Link href={`/normen/matrix?norm=${n.id}#eisen`}>Eisen bekijken</Link>}
                  {r.gaps > 0 && <Link href={`/normen/matrix?norm=${n.id}&toon=gaten#eisen`}>Alleen aandachtspunten ({r.gaps})</Link>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {detail && (
        <section id="eisen" className="scroll-mt-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {detail.code} — eisen{onlyGaps ? " met aandachtspunten" : ""}
            </h2>
            <nav className="tabs flex gap-1 text-sm print:hidden" aria-label="Welke eisen">
              <Link
                href={`/normen/matrix?norm=${detail.id}#eisen`}
                className={`badge no-underline ${!onlyGaps ? "bg-brand-red text-white" : "bg-neutral-100 text-neutral-700"}`}
              >
                Alle eisen ({detail.rows.length})
              </Link>
              <Link
                href={`/normen/matrix?norm=${detail.id}&toon=gaten#eisen`}
                className={`badge no-underline ${onlyGaps ? "bg-brand-red text-white" : "bg-neutral-100 text-neutral-700"}`}
              >
                Aandachtspunten ({detail.readiness.gaps})
              </Link>
              <Link href={`/normen/${detail.id}`} className="badge bg-neutral-100 text-neutral-700 no-underline">
                Naar de norm
              </Link>
            </nav>
          </div>
          {detail.extraFindings.length > 0 && (
            <p className="mb-2 text-sm text-neutral-600">
              Daarnaast {detail.extraFindings.length} open {detail.extraFindings.length === 1 ? "bevinding" : "bevindingen"} bij deze norm zonder blad-eis (op
              een hoofdstuk of bij een audit van de norm):{" "}
              {detail.extraFindings.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ", "}
                  <Link href={`/audits/${f.auditId}/bevindingen/${f.id}`}>
                    {f.classification === "MAJOR" ? "major" : f.classification === "MINOR" ? "minor" : "observatie"}
                  </Link>
                </span>
              ))}
              .
            </p>
          )}
          {rows.length === 0 ? (
            <EmptyState>{onlyGaps ? "Geen aandachtspunten: elke eis heeft bewijs, is getoetst en heeft geen open major/minor." : "Geen eisen."}</EmptyState>
          ) : (
            <div className="card overflow-x-auto p-0">
              <table className="table" data-export-name={`${detail.code} matrix`}>
                <thead>
                  <tr>
                    <th>Eis</th>
                    <th>Bewijs</th>
                    <th>
                      Getoetst ({years[0]}–{years[years.length - 1]})
                    </th>
                    <th>Open bevindingen</th>
                    <th>Stand</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={r.gap ? "" : "text-neutral-700"}>
                      <td>
                        <Link href={`/normen/${detail.id}/eisen/${r.id}`} className="font-medium">
                          <span className="font-mono text-xs">{r.clause}</span> {r.title}
                        </Link>
                      </td>
                      <td className="text-xs">
                        {r.evidenceTotal === 0 ? (
                          <span className="font-semibold text-brand-red-dark">geen</span>
                        ) : (
                          <span
                            title={EVIDENCE_LABELS.filter((e) => r.evidence[e.key])
                              .map((e) => `${e.label}: ${r.evidence[e.key]}`)
                              .join("\n")}
                          >
                            {EVIDENCE_LABELS.filter((e) => r.evidence[e.key])
                              .map((e) => `${e.short} ${r.evidence[e.key]}`)
                              .join(" · ")}
                          </span>
                        )}
                      </td>
                      <td className="text-xs whitespace-nowrap">
                        {r.lastAudit ? (
                          <Link href={`/audits/${r.lastAudit.id}`} className="text-green-800">
                            ✓ {auditCode(r.lastAudit.number)} ({(r.lastAudit.completedDate ?? r.lastAudit.plannedDate).getUTCFullYear()})
                          </Link>
                        ) : r.planned ? (
                          <span className="text-blue-800">
                            gepland{" "}
                            {r.plannedAudits.map((a, i) => (
                              <span key={a.id}>
                                {i > 0 && ", "}
                                <Link href={`/audits/${a.id}`}>{auditCode(a.number)}</Link>
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span className="font-semibold text-brand-red-dark">niet getoetst</span>
                        )}
                      </td>
                      <td className="text-xs">
                        {r.openMajor > 0 && <Badge className="mr-1 bg-red-100 text-brand-red-dark">{r.openMajor} major</Badge>}
                        {r.openMinor > 0 && <Badge className="mr-1 bg-amber-100 text-amber-800">{r.openMinor} minor</Badge>}
                        {r.openObservation > 0 && <Badge>{r.openObservation} obs.</Badge>}
                        {r.openMajor + r.openMinor + r.openObservation === 0 && <span className="text-neutral-400">—</span>}
                      </td>
                      <td className="text-xs whitespace-nowrap">
                        {r.gap ? <span className="font-semibold text-amber-800">! aandacht</span> : <span className="text-green-800">✓ in orde</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-neutral-500">Bewijs: {EVIDENCE_LABELS.map((e) => `${e.short} = ${e.label.toLowerCase()}`).join(", ")}.</p>
        </section>
      )}
    </>
  );
}
