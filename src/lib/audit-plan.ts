import type { AuditStatus, ChecklistResult } from "@prisma/client";

/** Auditcode, bijv. AU-007. */
export function auditCode(number: number): string {
  return `AU-${String(number).padStart(3, "0")}`;
}

/** Bevindingscode binnen een audit, bijv. AU-007/2. */
export function findingCode(auditNumber: number, findingNumber: number): string {
  return `${auditCode(auditNumber)}/${findingNumber}`;
}

/** Een certificatiecyclus duurt 3 jaar (certificatie-audit + 2 controle-audits). */
export const CYCLE_YEARS = 3;

export type CycleCellState = "assessed" | "planned" | "none";

export type ChecklistHit = {
  result: ChecklistResult;
  audit: { id: string; number: number; status: AuditStatus; plannedDate: Date; completedDate: Date | null };
};

/**
 * Per normeis en per cyclusjaar: is de eis getoetst (afgeronde audit met een
 * resultaat), alleen gepland (geplande/lopende audit), of niet afgedekt?
 * Geannuleerde audits tellen niet mee.
 */
export function cycleCell(
  hits: ChecklistHit[],
  year: number,
  marks: ProgramMarkHit[] = [],
): { state: CycleCellState; audits: ChecklistHit["audit"][]; marks: ProgramMarkHit[] } {
  const inYear = hits.filter((h) => h.audit.status !== "CANCELLED" && (h.audit.completedDate ?? h.audit.plannedDate).getUTCFullYear() === year);
  const assessed = inYear.filter((h) => h.audit.status === "COMPLETED" && h.result !== "NOT_ASSESSED");
  if (assessed.length) return { state: "assessed", audits: unique(assessed.map((h) => h.audit)), marks: [] };
  const planned = inYear.filter((h) => h.audit.status === "PLANNED" || h.audit.status === "IN_PROGRESS" || h.result === "NOT_ASSESSED");
  const markHits = uniqueMarks(marks.filter((m) => m.year === year));
  if (planned.length || markHits.length) return { state: "planned", audits: unique(planned.map((h) => h.audit)), marks: markHits };
  return { state: "none", audits: [], marks: [] };
}

/**
 * Projectie uit het auditprogramma: de audit van het programma (code, bijv. "S" of "P1") die deze eis toetst (normdekking
 * van het programma) staat met een P op dit kwartaal, nog zonder audit. Telt als 'gepland'.
 */
export type ProgramMarkHit = { code: string; year: number; quarter: number };

/**
 * Getoetste paragrafen volgens het rapport (`Audit.coveredRequirements`, o.a. uit het tabblad Normdekking van het
 * auditprogramma) tellen net als een checklistregel met resultaat: getoetst als de audit is afgerond, anders gepland.
 */
export function coveredHits(audits: ChecklistHit["audit"][]): ChecklistHit[] {
  return audits.map((audit) => ({ result: "CONFORM", audit }));
}

/** Samenvatting over de hele cyclus: aantal eisen getoetst, gepland en niet afgedekt. */
export function cycleSummary(rows: ChecklistHit[][], startYear: number, marks: ProgramMarkHit[][] = []) {
  let assessed = 0;
  let planned = 0;
  for (const [k, hits] of rows.entries()) {
    const states = Array.from({ length: CYCLE_YEARS }, (_, i) => cycleCell(hits, startYear + i, marks[k] ?? []).state);
    if (states.includes("assessed")) assessed++;
    else if (states.includes("planned")) planned++;
  }
  const total = rows.length;
  return { total, assessed, planned, uncovered: total - assessed - planned, pct: total ? (assessed / total) * 100 : 0 };
}

function unique<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((i) => [i.id, i])).values()];
}

function uniqueMarks(items: ProgramMarkHit[]): ProgramMarkHit[] {
  return [...new Map(items.map((m) => [`${m.code}|${m.year}|${m.quarter}`, m])).values()].sort((a, b) => a.quarter - b.quarter || a.code.localeCompare(b.code));
}

/**
 * Gaten in de cyclus: blad-eisen die in geen van de jaren getoetst of gepland zijn, de audit zelf niet meegerekend
 * (`excludeAuditId`, zodat je ziet wat er nog op zijn checklist moet). Projecties (P) tellen hier niet: het gaat om echte audits.
 */
export function coverageGaps(leaves: { id: string; hits: ChecklistHit[] }[], years: number[], excludeAuditId: string): string[] {
  return leaves
    .filter((l) => {
      const hits = l.hits.filter((h) => h.audit.id !== excludeAuditId);
      return years.every((y) => cycleCell(hits, y).state === "none");
    })
    .map((l) => l.id);
}
