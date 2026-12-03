import type { FindingClass, FindingStatus } from "@prisma/client";

/** Terugkerende bevindingen: dezelfde normeis in meerdere audits (puur, getest). */

export type RecFinding = {
  id: string;
  requirementId: string;
  classification: FindingClass;
  status: FindingStatus;
  closedAt: Date | null;
  auditId: string;
  auditDate: Date;
};

export type Recurrence<F extends RecFinding> = {
  requirementId: string;
  findings: F[]; // oud → nieuw
  audits: number; // aantal verschillende audits
  open: number;
  worst: FindingClass;
  /** Een nieuwe bevinding na een eerder afgehandelde: de maatregel was (nog) niet effectief. */
  afterClosed: boolean;
};

const RANK: Record<FindingClass, number> = { MAJOR: 0, MINOR: 1, OBSERVATION: 2 };

export function recurringFindings<F extends RecFinding>(findings: F[], minAudits = 2): Recurrence<F>[] {
  const byReq = new Map<string, F[]>();
  for (const f of findings) byReq.set(f.requirementId, [...(byReq.get(f.requirementId) ?? []), f]);
  const out: Recurrence<F>[] = [];
  for (const [requirementId, list] of byReq) {
    const sorted = [...list].sort((a, b) => a.auditDate.getTime() - b.auditDate.getTime());
    const audits = new Set(sorted.map((f) => f.auditId)).size;
    if (audits < minAudits) continue;
    const afterClosed = sorted.some((f, i) =>
      sorted.slice(0, i).some((p) => p.auditId !== f.auditId && p.status === "CLOSED" && (p.closedAt ?? p.auditDate) <= f.auditDate),
    );
    out.push({
      requirementId,
      findings: sorted,
      audits,
      open: sorted.filter((f) => f.status === "OPEN").length,
      worst: sorted.reduce<FindingClass>((w, f) => (RANK[f.classification] < RANK[w] ? f.classification : w), "OBSERVATION"),
      afterClosed,
    });
  }
  return out.sort(
    (a, b) =>
      b.audits - a.audits ||
      Number(b.afterClosed) - Number(a.afterClosed) ||
      RANK[a.worst] - RANK[b.worst] ||
      b.findings[b.findings.length - 1].auditDate.getTime() - a.findings[a.findings.length - 1].auditDate.getTime(),
  );
}
