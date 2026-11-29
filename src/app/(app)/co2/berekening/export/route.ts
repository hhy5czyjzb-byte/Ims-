import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { SCOPE_NAME } from "@/lib/co2";
import { latestDataYear } from "@/lib/co2-data";
import { loadCalculation } from "@/lib/co2-calculation";
import { csvResponse, toCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";

const num = (v: number | null, d = 6) => (v === null ? "" : v.toLocaleString("nl-NL", { maximumFractionDigits: d, useGrouping: false }));

/**
 * Rekenbestand voor de auditor: elke verbruiksregel met alle rekenstappen (hoeveelheid, grens, deel in jaar,
 * toegerekende hoeveelheid, factor, uitstoot) en de herkomst, zodat de berekening in Excel na te rekenen is.
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const sp = new URL(request.url).searchParams;
  const y = Number(sp.get("jaar"));
  const year = y >= 2000 && y <= 2100 ? y : await latestDataYear();
  const calc = await loadCalculation(year);
  const factorById = new Map(calc.usedFactors.map((f) => [f.id, f]));
  const rows: unknown[][] = [
    [
      "Emissiestroom",
      "Scope",
      "Eenheid",
      "Periode begin",
      "Periode eind",
      "Hoeveelheid",
      "Organisatie",
      "Organisatiegrens %",
      `Deel in ${year}`,
      "Toegerekende hoeveelheid",
      "Factor (kg CO2 per eenheid)",
      "Factor geldig vanaf",
      "Bron factor",
      "Uitstoot (kg CO2)",
      "Herkomst",
      "Omschrijving",
      "Vestiging",
      "Ingevoerd door",
      "Ingevoerd op",
      "Gewijzigd op",
    ],
  ];
  for (const s of calc.streams)
    for (const r of s.records) {
      const f = r.factorId ? factorById.get(r.factorId) : undefined;
      rows.push([
        s.name,
        SCOPE_NAME[s.scope],
        s.unit,
        formatDate(r.periodStart),
        formatDate(r.periodEnd),
        num(r.quantity, 4),
        r.organisation ?? "",
        num(r.boundaryPct, 2),
        num(r.fraction),
        num(r.allocated, 4),
        num(r.factorKg),
        f ? formatDate(f.validFrom) : "",
        f?.source ?? "",
        num(r.kg, 3),
        r.source,
        r.description ?? "",
        r.location ?? "",
        r.createdBy ?? "",
        formatDate(r.createdAt),
        formatDate(r.updatedAt),
      ]);
    }
  rows.push([]);
  for (const r of calc.reconciliation) rows.push([`Totaal ${SCOPE_NAME[r.scope]}`, "", "", "", "", "", "", "", "", "", "", "", "", num(r.records, 3)]);
  rows.push(["Totaal", "", "", "", "", "", "", "", "", "", "", "", "", num(calc.inv.totalKg, 3)]);
  await logAudit({ user, action: "VIEW", entityType: "Co2Calculation", entityId: String(year), summary: `Rekenbestand CO2-footprint ${year} gedownload` });
  return csvResponse(toCsv(rows), `berekening-co2-footprint-${year}.csv`);
}
