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
import { subtitleFor, xlsxResponse } from "@/lib/register-export";
import type { SheetInput, XCell } from "@/lib/xlsx-writer";

const SCORE_STYLE: Record<string, "good" | "warn" | "bad" | "center"> = { G: "good", Ja: "good", M: "warn", Nee: "warn", S: "bad" };
const VERDICT_STYLE = { APPROVED: "good", CONDITIONAL: "warn", REJECTED: "bad", NEW: "center" } as const;

/**
 * Bijlage van een beoordelingsronde als Excel (auditbewijs): leveranciers als rijen, criteria als kolommen, met
 * samenvatting, toelichtingen en verbeteracties; in de huisstijl met logo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const data = await loadRoundExport(id);
  if (!data) return new Response("Niet gevonden", { status: 404 });
  const { round, evaluations, thresholds } = data;
  const m = roundMatrix(evaluations);
  const subtitle = subtitleFor(user.name);

  const head: XCell[] = [
    "Leverancier",
    "Soort",
    "Beoordelaar",
    "Datum",
    "Status",
    ...m.columns.map((c) => c.code),
    "G",
    "M",
    "S",
    "Voorstel",
    "Eindoordeel",
    "Reden afwijking",
    "Samenvatting",
  ];
  const matrix: XCell[][] = [head];
  for (const r of m.rows)
    matrix.push([
      r.supplier.name,
      SUPPLIER_TYPE_LABEL[r.supplier.type],
      r.evaluator?.name ?? "",
      r.date ? { v: r.date, s: "date" } : "",
      SUPPLIER_EVALUATION_STATUS_LABEL[r.status],
      ...r.values.map((v): XCell => (v ? { v, s: SCORE_STYLE[v] ?? "center" } : "")),
      r.counts.G,
      r.counts.M,
      r.counts.S,
      r.proposed ? SUPPLIER_STATUS_LABEL[r.proposed] : "",
      r.verdict ? { v: SUPPLIER_STATUS_LABEL[r.verdict], s: VERDICT_STYLE[r.verdict] } : "",
      r.verdictReason ?? "",
      r.summary ?? "",
    ]);

  const summary: XCell[][] = [
    ["Onderdeel", "Waarde"],
    ["Ronde", round.version],
    ["Beoordeeld jaar", { v: round.year, s: "text" }],
    ["Uiterlijk vrijgeven", { v: round.dueDate, s: "date" }],
    ["Status ronde", round.status === "OPEN" ? "Open" : `Afgesloten op ${formatDate(round.closedAt)}`],
    ["Aantal beoordelingen", m.rows.length],
    ["Goedgekeurd", m.verdicts.APPROVED],
    ["Voorwaardelijk", m.verdicts.CONDITIONAL],
    ["Afgekeurd", m.verdicts.REJECTED],
    ["Nog niet vrijgegeven", m.verdicts.open],
    [
      "Regels eindoordeel",
      `Afgekeurd bij ${thresholds.rejectS}+ × S; voorwaardelijk bij ${thresholds.conditionalS}+ × S of ${thresholds.conditionalM}+ × M; anders goedgekeurd. Ja telt als G, Nee als M. Afwijken alleen met reden.`,
    ],
    ["VCA-criteria", "Alleen beoordeeld bij leveranciers zonder geldig VCA-certificaat (anders n.v.t.)."],
  ];
  const legend: XCell[][] = [
    ["Code", "Categorie", "Criterium"],
    ...m.columns.map((c): XCell[] => [c.code, SUPPLIER_CRITERION_CATEGORY_LABEL[c.category], c.description]),
  ];
  const notes: XCell[][] = [["Leverancier", "Code", "Criterium", "Score", "Toelichting"]];
  for (const r of m.rows)
    for (const n of r.notes) notes.push([r.supplier.name, n.code, n.description, { v: n.value, s: SCORE_STYLE[n.value] ?? "center" }, n.note]);
  const actions: XCell[][] = [["Leverancier", "Actie", "Omschrijving", "Eigenaar", "Deadline", "Status"]];
  for (const r of m.rows)
    for (const a of r.actions)
      actions.push([
        r.supplier.name,
        `#${a.number}`,
        a.title,
        a.owner ?? "",
        a.deadline ? { v: a.deadline, s: "date" } : "",
        ACTION_STATUS_LABEL[a.status as keyof typeof ACTION_STATUS_LABEL] ?? a.status,
      ]);

  const title = `Leveranciersbeoordeling ${round.version}`;
  const sheets: SheetInput[] = [
    {
      name: "Beoordelingen",
      title,
      subtitle,
      landscape: true,
      widths: [26, 13, 16, 11, 11, ...m.columns.map(() => 5), 5, 5, 5, 13, 14, 24, 30],
      tables: [{ rows: matrix, headerRows: 1, autoFilter: m.rows.length > 0 }],
      notes: [
        `Criteria: ${m.columns.map((c) => `${c.code} ${c.description}`).join(" · ")}. VCA-criteria (V) alleen zonder geldig VCA-certificaat, anders n.v.t.`,
      ],
    },
    {
      name: "Samenvatting",
      title: `${title} – samenvatting`,
      subtitle,
      widths: [26, 90],
      tables: [
        { rows: summary, headerRows: 1 },
        { title: "Criteria", rows: legend, headerRows: 1 },
      ],
    },
    {
      name: "Toelichtingen",
      title: `${title} – toelichtingen`,
      subtitle,
      landscape: true,
      widths: [26, 7, 40, 8, 80],
      tables: [{ rows: notes, headerRows: 1, autoFilter: notes.length > 1 }],
    },
    {
      name: "Verbeteracties",
      title: `${title} – verbeteracties`,
      subtitle,
      landscape: true,
      widths: [26, 8, 60, 22, 12, 14],
      tables: [{ rows: actions, headerRows: 1, autoFilter: actions.length > 1 }],
    },
  ];
  await logAudit({ user, action: "VIEW", entityType: "SupplierEvaluationRound", entityId: id, summary: `${title} geëxporteerd (Excel)` });
  return xlsxResponse(request, sheets, `leveranciersbeoordeling-${round.version}.xlsx`);
}
