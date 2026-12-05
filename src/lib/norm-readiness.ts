import type { FindingClass } from "@prisma/client";
import { cycleCell, CYCLE_YEARS, type ChecklistHit } from "./audit-plan";

/**
 * Normmatrix en audit-ready-score per norm (`/normen/matrix`). Puur, getest in norm-readiness.test.ts.
 *
 * Per blad-eis (zonder eisen die niet van toepassing zijn):
 * - **bewijs**: minstens één gekoppeld bewijsstuk (zoals de normdekking, `isCovered`);
 * - **getoetst**: in de cyclus (dit kalenderjaar en de 2 jaren ervoor) getoetst in een afgeronde audit;
 *   anders 'gepland' als er een geplande audit voor de eis is;
 * - **open bevindingen** op de eis.
 *
 * Score (0–100) = 50 % bewijs + 30 % getoetst + 20 % bevindingen. Het bevindingendeel is 100 zonder open major/minor,
 * min 25 per open major en 10 per open minor (niet onder 0). Een open major maakt de norm nooit 'audit-ready'.
 */

export const READINESS_WEIGHTS = { evidence: 50, assessed: 30, findings: 20 } as const;
export const MAJOR_PENALTY = 25;
export const MINOR_PENALTY = 10;

export type EvidenceCounts = {
  documents: number;
  processes: number;
  processSteps: number;
  risks: number;
  legalRequirements: number;
  environmentalAspects: number;
  objectives: number;
  evidenceSources: number;
  /** Gelijke paragrafen in een andere norm met bewijs (deel 1 CO2 ↔ ISO 14001). */
  equivalents?: number;
};

export const EVIDENCE_LABELS: { key: keyof EvidenceCounts; short: string; label: string }[] = [
  { key: "documents", short: "Doc", label: "Documenten" },
  { key: "processes", short: "Proc", label: "Processen" },
  { key: "processSteps", short: "Stap", label: "Processtappen" },
  { key: "risks", short: "Risico", label: "Risico's en kansen" },
  { key: "legalRequirements", short: "Wet", label: "Wettelijke eisen" },
  { key: "environmentalAspects", short: "Aspect", label: "Milieuaspecten" },
  { key: "objectives", short: "Doel", label: "Doelstellingen" },
  { key: "evidenceSources", short: "Bron", label: "Bewijsbronnen (o.a. context, leveranciers, audits)" },
  { key: "equivalents", short: "Gelijk", label: "Gelijke paragraaf in een andere norm (bijv. ISO 14001)" },
];

export type MatrixInput = {
  id: string;
  evidence: EvidenceCounts;
  hits: ChecklistHit[];
  openFindings: { classification: FindingClass }[];
};

export type MatrixRow = {
  id: string;
  evidenceTotal: number;
  hasEvidence: boolean;
  assessed: boolean;
  planned: boolean;
  /** Laatste afgeronde audit in de cyclus die de eis toetste. */
  lastAudit: ChecklistHit["audit"] | null;
  plannedAudits: ChecklistHit["audit"][];
  openMajor: number;
  openMinor: number;
  openObservation: number;
  /** Aandachtspunt: geen bewijs, niet getoetst of open major/minor. */
  gap: boolean;
};

export function cycleYears(year: number): number[] {
  return Array.from({ length: CYCLE_YEARS }, (_, i) => year - CYCLE_YEARS + 1 + i);
}

export function matrixRow(input: MatrixInput, year: number): MatrixRow {
  const evidenceTotal = Object.values(input.evidence).reduce((s: number, n) => s + (n ?? 0), 0);
  const cells = cycleYears(year).map((y) => cycleCell(input.hits, y));
  const assessedAudits = cells.filter((c) => c.state === "assessed").flatMap((c) => c.audits);
  const plannedAudits = cells.filter((c) => c.state === "planned").flatMap((c) => c.audits);
  const lastAudit = assessedAudits.sort((a, b) => (b.completedDate ?? b.plannedDate).getTime() - (a.completedDate ?? a.plannedDate).getTime())[0] ?? null;
  const count = (c: FindingClass) => input.openFindings.filter((f) => f.classification === c).length;
  const openMajor = count("MAJOR");
  const openMinor = count("MINOR");
  const assessed = assessedAudits.length > 0;
  return {
    id: input.id,
    evidenceTotal,
    hasEvidence: evidenceTotal > 0,
    assessed,
    planned: !assessed && plannedAudits.length > 0,
    lastAudit,
    plannedAudits: [...new Map(plannedAudits.map((a) => [a.id, a])).values()],
    openMajor,
    openMinor,
    openObservation: count("OBSERVATION"),
    gap: evidenceTotal === 0 || !assessed || openMajor + openMinor > 0,
  };
}

export type ReadinessLevel = "ready" | "almost" | "work";

export const READINESS_LABEL: Record<ReadinessLevel, string> = {
  ready: "Audit-ready",
  almost: "Bijna",
  work: "Nog werk",
};

export type NormReadiness = {
  leaves: number;
  withEvidence: number;
  assessed: number;
  planned: number;
  openMajor: number;
  openMinor: number;
  openObservation: number;
  gaps: number;
  evidencePct: number;
  assessedPct: number;
  findingsScore: number;
  score: number;
  level: ReadinessLevel;
};

/**
 * Samenvatting per norm. `extraFindings` = open bevindingen bij de norm die niet aan een blad-eis hangen
 * (op een hoofdstuk, of bij een audit van de norm zonder eis); die tellen mee in het bevindingendeel.
 */
export function normReadiness(rows: MatrixRow[], extraFindings: { classification: FindingClass }[] = []): NormReadiness {
  const leaves = rows.length;
  const withEvidence = rows.filter((r) => r.hasEvidence).length;
  const assessed = rows.filter((r) => r.assessed).length;
  const extra = (c: FindingClass) => extraFindings.filter((f) => f.classification === c).length;
  const openMajor = rows.reduce((s, r) => s + r.openMajor, 0) + extra("MAJOR");
  const openMinor = rows.reduce((s, r) => s + r.openMinor, 0) + extra("MINOR");
  const openObservation = rows.reduce((s, r) => s + r.openObservation, 0) + extra("OBSERVATION");
  const evidencePct = leaves ? (withEvidence / leaves) * 100 : 0;
  const assessedPct = leaves ? (assessed / leaves) * 100 : 0;
  const findingsScore = Math.max(0, 100 - MAJOR_PENALTY * openMajor - MINOR_PENALTY * openMinor);
  const score = leaves
    ? (READINESS_WEIGHTS.evidence * evidencePct + READINESS_WEIGHTS.assessed * assessedPct + READINESS_WEIGHTS.findings * findingsScore) / 100
    : 0;
  const level: ReadinessLevel = openMajor === 0 && score >= 85 ? "ready" : score >= 65 ? "almost" : "work";
  return {
    leaves,
    withEvidence,
    assessed,
    planned: rows.filter((r) => r.planned).length,
    openMajor,
    openMinor,
    openObservation,
    gaps: rows.filter((r) => r.gap).length,
    evidencePct,
    assessedPct,
    findingsScore,
    score,
    level,
  };
}

/** Wat het meest oplevert voor de score: de grootste achterstand eerst (voor de tekst bij de norm). */
export function readinessAdvice(r: NormReadiness): string[] {
  const out: string[] = [];
  if (r.openMajor) out.push(`${r.openMajor} open major ${r.openMajor === 1 ? "bevinding" : "bevindingen"} afhandelen`);
  if (r.openMinor) out.push(`${r.openMinor} open minor ${r.openMinor === 1 ? "bevinding" : "bevindingen"} afhandelen`);
  const noEvidence = r.leaves - r.withEvidence;
  if (noEvidence) out.push(`bewijs koppelen aan ${noEvidence} ${noEvidence === 1 ? "eis" : "eisen"}`);
  const notAssessed = r.leaves - r.assessed;
  if (notAssessed) out.push(`${notAssessed} ${notAssessed === 1 ? "eis" : "eisen"} nog toetsen in de cyclus${r.planned ? ` (${r.planned} gepland)` : ""}`);
  return out;
}
