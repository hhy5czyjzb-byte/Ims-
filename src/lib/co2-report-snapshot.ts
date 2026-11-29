import { prisma } from "@/lib/db";
import { latestDataYear, loadInventory, loadProgress } from "@/lib/co2-data";
import { loadPlanData } from "@/lib/co2-plan-data";
import { getReportFigures, getReportImages, getReportTexts } from "@/lib/co2-report";
import { fromSnapshotJson, toSnapshotJson } from "@/lib/snapshot-json";

/**
 * Alle gegevens van het CO2-jaarverslag van één jaar. Live (concept) uit de database, of bevroren in een vastgestelde
 * versie (`Co2ReportVersion.snapshot`), zodat de vastgestelde versie later precies zo blijft als bij de vaststelling.
 * Van het plan van aanpak alleen wat het verslag toont.
 */
export async function loadReportData(year: number) {
  const first = await prisma.energyConsumption.findFirst({ orderBy: { periodStart: "asc" }, select: { periodStart: true } });
  const firstYear = Math.max(first?.periodStart.getUTCFullYear() ?? year, year - 5);
  const [inv, progress, plan, texts, fleetManual, fleetVehicles, img, figs] = await Promise.all([
    loadInventory(year),
    loadProgress(firstYear, year),
    loadPlanData(),
    getReportTexts(),
    prisma.fleetCount.findMany({ select: { year: true, vehicleType: true, kind: true, value: true, count: true } }),
    prisma.equipment.findMany({
      where: { vehicleType: { not: null } },
      select: { vehicleType: true, fuelType: true, euroClass: true, inServiceFrom: true, inServiceUntil: true, active: true },
    }),
    getReportImages(),
    getReportFigures(),
  ]);
  return {
    year,
    firstYear,
    generatedAt: new Date(),
    inv,
    progress,
    plan: {
      calc: {
        measures: plan.calc.measures.map((m) => ({ id: m.id, kg: m.kg, totalPct: m.totalPct })),
        scopes: plan.calc.scopes.map((s) => ({ scope: s.scope, totalPct: s.totalPct })),
        energyTotalPct: plan.calc.energyTotalPct,
      },
      pva: { target: plan.pva.target ? { text12: plan.pva.target.text12, textAll: plan.pva.target.textAll, totalGjPct: plan.pva.target.totalGjPct } : null },
      target: plan.target ? { title: plan.target.title, description: plan.target.description } : null,
      baseYear: plan.baseYear,
      targetYear: plan.targetYear,
      measures: plan.measures.map((m) => ({ id: m.id, title: m.title, description: m.description })),
    },
    texts,
    fleetManual,
    fleetVehicles,
    img,
    figs,
  };
}
export type ReportData = Awaited<ReturnType<typeof loadReportData>>;

/** Momentopname naar JSON en terug (datums blijven datums). */
export const toSnapshot = (data: ReportData): string => toSnapshotJson(data);
export const fromSnapshot = (json: string): ReportData => fromSnapshotJson<ReportData>(json);

/** Standaard verslagjaar: laatste volledige jaar met verbruik. */
export const defaultReportYear = () => latestDataYear();
