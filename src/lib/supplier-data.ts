import { cache } from "react";
import type { ReportType, SupplierCriterionCategory } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  CATEGORY_ORDER,
  categoryLight,
  hasValidCertificate,
  parseThresholds,
  proposeVerdict,
  THRESHOLDS_KEY,
  visibleScores,
  type Light,
  type HelpSource,
  type Thresholds,
} from "@/lib/supplier-evaluation";

/** Gegevens voor de leveranciersbeoordeling (database). De rekenregels staan in `supplier-evaluation.ts`. */

export const getThresholds = cache(async (): Promise<Thresholds> => {
  const row = await prisma.appSetting.findUnique({ where: { key: THRESHOLDS_KEY } });
  return parseThresholds(row?.value);
});

/** Hulpgetallen uit Meldingen: klachten en afwijkingen, veiligheidsincidenten en milieu-incidenten. */
export const HELP_TYPES: Record<HelpSource, ReportType[]> = {
  complaints: ["COMPLAINT", "NONCONFORMITY"],
  incidents: ["ACCIDENT", "NEAR_MISS", "UNSAFE_SITUATION"],
  environment: ["ENVIRONMENTAL_INCIDENT"],
};

/** Aantal meldingen van deze leverancier in het jaar, per hulpbron. */
export async function helpCounts(supplierId: string, year: number) {
  const range = { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
  const [complaints, incidents, environment] = await Promise.all(
    (["complaints", "incidents", "environment"] as const).map((k) =>
      prisma.report.count({ where: { supplierId, type: { in: HELP_TYPES[k] }, occurredAt: range } }),
    ),
  );
  return { complaints, incidents, environment };
}

/** Beoordelingsdatum voor certificaten: de ingevulde datum, anders vandaag (of het einde van de ronde als dat eerder is). */
export function evaluationDate(e: { date: Date | null; round: { dueDate: Date } }, today = new Date()): Date {
  return e.date ?? (e.round.dueDate < today ? e.round.dueDate : today);
}

const evaluationInclude = {
  supplier: { select: { id: true, name: true, type: true, critical: true, active: true, certificates: { select: { kind: true, validUntil: true } } } },
  evaluator: { select: { id: true, name: true } },
  round: { select: { id: true, version: true, year: true, status: true, dueDate: true } },
  scores: { select: { category: true, value: true, onlyWithoutVca: true, scoreType: true } },
  actions: { select: { status: true } },
} as const;

export type EvaluationSummary = Awaited<ReturnType<typeof summarize>>;

/** Overzichtsregel: stoplicht per categorie, voorstel en eindoordeel. */
function summarize(e: Awaited<ReturnType<typeof loadEvaluations>>[number], t: Thresholds) {
  const on = evaluationDate(e);
  const vca = e.vcaCertified ?? hasValidCertificate(e.supplier.certificates, "VCA", on);
  const visible = visibleScores(e.scores, vca);
  const lights = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, categoryLight(visible.filter((s) => s.category === c))])) as Record<
    SupplierCriterionCategory,
    Light
  >;
  const filled = visible.filter((s) => s.value).length;
  return {
    ...e,
    vca,
    lights,
    filled,
    total: visible.length,
    proposed: e.proposedVerdict ?? proposeVerdict(visible, t),
    openActions: e.actions.filter((a) => a.status === "OPEN" || a.status === "IN_PROGRESS").length,
  };
}

function loadEvaluations(where: { roundId?: string; supplierId?: string }) {
  return prisma.supplierEvaluation.findMany({ where, include: evaluationInclude, orderBy: [{ round: { year: "desc" } }, { supplier: { name: "asc" } }] });
}

export async function evaluationSummaries(where: { roundId?: string; supplierId?: string }) {
  const [rows, t] = await Promise.all([loadEvaluations(where), getThresholds()]);
  return rows.map((e) => summarize(e, t));
}

/** Rondes, nieuwste eerst, met aantallen per status. */
export async function loadRounds() {
  const rounds = await prisma.supplierEvaluationRound.findMany({
    orderBy: [{ year: "desc" }, { version: "desc" }],
    include: { evaluations: { select: { status: true } } },
  });
  return rounds.map((r) => ({
    ...r,
    count: r.evaluations.length,
    released: r.evaluations.filter((e) => e.status === "RELEASED").length,
    submitted: r.evaluations.filter((e) => e.status === "SUBMITTED").length,
  }));
}

/** Signaleringen (dashboard): certificaten die binnen 60 dagen verlopen, achterstallige beoordelingen en verlopen verbeteracties. */
export async function supplierSignals(today = new Date()) {
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const [expiring, expired, overdue, lateActions] = await Promise.all([
    prisma.supplierCertificate.count({
      where: { validUntil: { gte: day, lte: new Date(day.getTime() + 60 * 86_400_000) }, supplier: { active: true } },
    }),
    prisma.supplierCertificate.count({ where: { validUntil: { lt: day }, supplier: { active: true, critical: true } } }),
    prisma.supplierEvaluation.count({ where: { status: { not: "RELEASED" }, round: { status: "OPEN", dueDate: { lt: today } } } }),
    prisma.action.count({ where: { source: "SUPPLIER_EVALUATION", status: { in: ["OPEN", "IN_PROGRESS"] }, deadline: { lt: day } } }),
  ]);
  return { expiring, expired, overdue, lateActions, any: expiring + expired + overdue + lateActions > 0 };
}

/** Ronde met alle beoordelingen voor de bijlage (Excel en PDF). */
export async function loadRoundExport(roundId: string) {
  const round = await prisma.supplierEvaluationRound.findUnique({ where: { id: roundId } });
  if (!round) return null;
  const [rows, t] = await Promise.all([
    prisma.supplierEvaluation.findMany({
      where: { roundId },
      include: {
        supplier: { select: { name: true, type: true, critical: true, certificates: { select: { kind: true, validUntil: true } } } },
        evaluator: { select: { name: true } },
        releasedBy: { select: { name: true } },
        scores: { orderBy: { sortOrder: "asc" } },
        actions: { orderBy: { number: "asc" }, include: { owner: { select: { name: true } } } },
      },
    }),
    getThresholds(),
  ]);
  const evaluations = rows.map((e) => {
    const vca = e.vcaCertified ?? hasValidCertificate(e.supplier.certificates, "VCA", evaluationDate({ date: e.date, round }));
    return {
      supplier: { name: e.supplier.name, type: e.supplier.type, critical: e.supplier.critical },
      evaluator: e.evaluator,
      releasedBy: e.releasedBy?.name ?? null,
      releasedAt: e.releasedAt,
      date: e.date,
      status: e.status,
      vca,
      proposed: e.proposedVerdict ?? proposeVerdict(visibleScores(e.scores, vca), t),
      verdict: e.verdict,
      verdictReason: e.verdictReason,
      summary: e.summary,
      scores: e.scores,
      actions: e.actions.map((a) => ({ number: a.number, title: a.title, status: a.status, deadline: a.deadline, owner: a.owner?.name ?? a.ownerText })),
    };
  });
  return { round, evaluations, thresholds: t };
}
