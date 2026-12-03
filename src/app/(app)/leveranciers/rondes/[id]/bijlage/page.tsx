import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { formatDate } from "@/lib/format";
import {
  ACTION_STATUS_LABEL,
  SUPPLIER_CRITERION_CATEGORY_LABEL,
  SUPPLIER_EVALUATION_STATUS_LABEL,
  SUPPLIER_STATUS_LABEL,
  SUPPLIER_TYPE_LABEL,
} from "@/lib/labels";
import { loadRoundExport } from "@/lib/supplier-data";
import { roundMatrix } from "@/lib/supplier-export";
import { PageHeader } from "@/components/page-header";
import { SupplierNav } from "../../../nav";
import { VerdictBadge } from "../../../parts";
import { RichText } from "@/components/rich-text";
import { richToPlain } from "@/lib/rich-text";

export const metadata = { title: "Bijlage leveranciersbeoordeling" };

const CELL_CLASS: Record<string, string> = {
  G: "bg-green-100 text-green-800",
  Ja: "bg-green-100 text-green-800",
  M: "bg-amber-100 text-amber-900",
  Nee: "bg-amber-100 text-amber-900",
  S: "bg-red-100 text-red-800",
  "n.v.t.": "text-neutral-400",
};

/** Bijlage van een ronde (auditbewijs), om af te drukken of als PDF op te slaan: zelfde opzet als de oude Excel-bijlage. */
export default async function RoundAppendixPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const data = await loadRoundExport(id);
  if (!data) notFound();
  const { round, evaluations, thresholds } = data;
  const m = roundMatrix(evaluations);
  await logAudit({
    user,
    action: "VIEW",
    entityType: "SupplierEvaluationRound",
    entityId: id,
    summary: `Bijlage leveranciersbeoordeling ${round.version} bekeken`,
  });
  const notes = m.rows.flatMap((r) => r.notes.filter((n) => n.value !== "G" && n.value !== "Ja").map((n) => ({ ...n, supplier: r.supplier.name })));
  const actions = m.rows.flatMap((r) => r.actions.map((a) => ({ ...a, supplier: r.supplier.name })));

  return (
    <>
      <span hidden data-export-title={`Bijlage leveranciersbeoordeling ${round.version}`} />
      <PageHeader
        title={`Bijlage leveranciersbeoordeling ${round.version}`}
        description={`Beoordeeld jaar ${round.year} · ${round.status === "OPEN" ? "ronde open" : `afgesloten op ${formatDate(round.closedAt)}`} · ${m.rows.length} leveranciers en onderaannemers. Afdrukken / PDF geeft deze bijlage liggend op A4.`}
        breadcrumb={[
          { href: "/leveranciers", label: "Leveranciersbeoordeling" },
          { href: `/leveranciers?ronde=${round.id}`, label: `Ronde ${round.version}` },
        ]}
        excelHref={`/leveranciers/rondes/${round.id}/export`}
      />
      <SupplierNav />

      <section className="card mb-4 text-sm">
        <h2 className="mb-2">Samenvatting</h2>
        <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          <p>
            Goedgekeurd: <strong>{m.verdicts.APPROVED}</strong> · Voorwaardelijk: <strong>{m.verdicts.CONDITIONAL}</strong> · Afgekeurd:{" "}
            <strong>{m.verdicts.REJECTED}</strong>
            {m.verdicts.open ? (
              <>
                {" "}
                · Nog niet vrijgegeven: <strong>{m.verdicts.open}</strong>
              </>
            ) : null}
          </p>
          <p className="text-neutral-600">
            Regels: afgekeurd bij {thresholds.rejectS}+ × S; voorwaardelijk bij {thresholds.conditionalS}+ × S of {thresholds.conditionalM}+ × M; Ja = G, Nee =
            M. Veiligheidszorg (V3) alleen zonder geldig VCA-certificaat; n.v.t. telt niet mee.
          </p>
        </div>
      </section>

      <section className="mb-4">
        <div className="overflow-x-auto">
          <table className="table text-xs" data-export-name="Beoordelingen">
            <thead>
              <tr>
                <th style={{ "--pw": "13%" } as React.CSSProperties}>Leverancier</th>
                <th>Soort</th>
                <th>Beoordelaar</th>
                <th>Datum</th>
                {m.columns.map((c) => (
                  <th key={c.code} className="text-center" title={c.description}>
                    {c.code}
                  </th>
                ))}
                <th className="text-center">G</th>
                <th className="text-center">M</th>
                <th className="text-center">S</th>
                <th>Eindoordeel</th>
              </tr>
            </thead>
            <tbody>
              {m.rows.map((r, i) => (
                <tr key={i}>
                  <td className="font-medium">{r.supplier.name}</td>
                  <td>{SUPPLIER_TYPE_LABEL[r.supplier.type]}</td>
                  <td>{r.evaluator?.name ?? "—"}</td>
                  <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                  {r.values.map((v, j) => (
                    <td key={j} className={`text-center font-semibold ${CELL_CLASS[v] ?? ""}`}>
                      {v}
                    </td>
                  ))}
                  <td className="text-center tabular-nums">{r.counts.G}</td>
                  <td className="text-center tabular-nums">{r.counts.M}</td>
                  <td className="text-center tabular-nums">{r.counts.S}</td>
                  <td>
                    {r.status === "RELEASED" ? (
                      <VerdictBadge verdict={r.verdict} />
                    ) : (
                      <span className="text-neutral-500">
                        {SUPPLIER_EVALUATION_STATUS_LABEL[r.status].toLowerCase()}
                        {r.proposed ? ` (voorstel: ${SUPPLIER_STATUS_LABEL[r.proposed].toLowerCase()})` : ""}
                      </span>
                    )}
                    {r.verdictReason && <div className="text-neutral-500">Reden: {richToPlain(r.verdictReason)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mb-4 text-xs break-inside-avoid">
        <h2 className="mb-2 text-base">Criteria</h2>
        <div className="grid gap-x-6 gap-y-0.5 sm:grid-cols-3">
          {(["QUALITY", "ENVIRONMENT", "VCA"] as const).map((cat) => (
            <div key={cat}>
              <div className="font-semibold text-brand-red-dark">{SUPPLIER_CRITERION_CATEGORY_LABEL[cat]}</div>
              {m.columns
                .filter((c) => c.category === cat)
                .map((c) => (
                  <div key={c.code}>
                    <strong>{c.code}</strong> {c.description}
                  </div>
                ))}
            </div>
          ))}
        </div>
      </section>

      {notes.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2">Toelichtingen bij Matig, Slecht en Nee</h2>
          <div className="overflow-x-auto">
            <table className="table text-xs" data-export-name="Toelichtingen">
              <thead>
                <tr>
                  <th>Leverancier</th>
                  <th>Criterium</th>
                  <th>Score</th>
                  <th>Toelichting</th>
                </tr>
              </thead>
              <tbody>
                {notes.map((n, i) => (
                  <tr key={i}>
                    <td>{n.supplier}</td>
                    <td>
                      {n.code} {n.description}
                    </td>
                    <td className={`text-center font-semibold ${CELL_CLASS[n.value] ?? ""}`}>{n.value}</td>
                    <RichText as="td" text={n.note} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {actions.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2">Verbeteracties</h2>
          <div className="overflow-x-auto">
            <table className="table text-xs" data-export-name="Verbeteracties">
              <thead>
                <tr>
                  <th>Leverancier</th>
                  <th>Actie</th>
                  <th>Eigenaar</th>
                  <th>Deadline</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {actions.map((a) => (
                  <tr key={a.number}>
                    <td>{a.supplier}</td>
                    <td>
                      #{a.number} {a.title}
                    </td>
                    <td>{a.owner ?? "—"}</td>
                    <td className="whitespace-nowrap">{formatDate(a.deadline)}</td>
                    <td>{ACTION_STATUS_LABEL[a.status as keyof typeof ACTION_STATUS_LABEL] ?? a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="text-xs text-neutral-600">
        <h2 className="mb-1 text-base text-neutral-900">Vrijgave</h2>
        <ul className="space-y-0.5">
          {m.rows
            .filter((r) => r.status === "RELEASED")
            .map((r, i) => (
              <li key={i}>
                {r.supplier.name}: vrijgegeven {formatDate(evaluations.find((e) => e.supplier.name === r.supplier.name)?.releasedAt ?? null)} door{" "}
                {evaluations.find((e) => e.supplier.name === r.supplier.name)?.releasedBy ?? "—"}
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}
