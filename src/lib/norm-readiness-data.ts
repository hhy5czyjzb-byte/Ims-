import type { FindingClass } from "@prisma/client";
import { prisma } from "./db";
import { notApplicableSet } from "./applicability";
import { isCovered } from "./coverage";
import { coveredEquivalents, equivalentRefs } from "./norm-equivalence";
import { coveredHits, type ChecklistHit } from "./audit-plan";
import { compareRequirementFlat } from "./lookups";
import { matrixRow, normReadiness, type EvidenceCounts, type MatrixRow, type NormReadiness } from "./norm-readiness";

const auditSelect = { id: true, number: true, status: true, plannedDate: true, completedDate: true, title: true } as const;

export type MatrixRequirement = MatrixRow & { clause: string; title: string; evidence: EvidenceCounts };
export type NormMatrix = {
  id: string;
  code: string;
  name: string;
  version: string | null;
  readiness: NormReadiness;
  /** Alleen geladen voor de gekozen norm. */
  rows: MatrixRequirement[];
  /** Open bevindingen die niet aan een blad-eis hangen. */
  extraFindings: { id: string; auditId: string; classification: FindingClass }[];
};

/**
 * Normmatrix voor alle actieve normen (score per norm) en, voor `detailNormId`, de regels per blad-eis.
 * Jaar = het lopende kalenderjaar (cyclus = dit jaar en de 2 jaren ervoor).
 */
export async function loadNormMatrix(year: number, detailNormId?: string): Promise<NormMatrix[]> {
  const [norms, findings] = await Promise.all([
    prisma.norm.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        version: true,
        requirements: {
          select: {
            id: true,
            clause: true,
            title: true,
            parentId: true,
            notApplicable: true,
            _count: {
              select: {
                children: true,
                documents: true,
                processes: true,
                processSteps: true,
                risks: true,
                legalRequirements: true,
                environmentalAspects: true,
                objectives: true,
                evidenceSources: { where: { active: true } },
              },
            },
            checklistItems: { select: { result: true, audit: { select: auditSelect } } },
            coveredByAudits: { select: auditSelect },
          },
        },
      },
    }),
    prisma.auditFinding.findMany({
      where: { status: "OPEN", audit: { status: { not: "CANCELLED" } } },
      select: {
        id: true,
        auditId: true,
        classification: true,
        requirementId: true,
        requirement: { select: { normId: true } },
        audit: { select: { norms: { select: { id: true } } } },
      },
    }),
  ]);

  const nas = new Map(norms.map((n) => [n.id, notApplicableSet(n.requirements)]));
  const equivalents = equivalentRefs(
    norms.map((n) => ({
      code: n.code,
      requirements: n.requirements.map((r) => ({ id: r.id, clause: r.clause, covered: isCovered(r._count), notApplicable: nas.get(n.id)!.has(r.id) })),
    })),
  );
  return norms.map((n) => {
    const na = nas.get(n.id)!;
    const leaves = n.requirements.filter((r) => r._count.children === 0 && !na.has(r.id));
    const leafIds = new Set(leaves.map((r) => r.id));
    const byReq = new Map<string, { classification: FindingClass }[]>();
    const extraFindings: NormMatrix["extraFindings"] = [];
    for (const f of findings) {
      if (f.requirementId && leafIds.has(f.requirementId)) byReq.set(f.requirementId, [...(byReq.get(f.requirementId) ?? []), f]);
      else if (f.requirement ? f.requirement.normId === n.id && !na.has(f.requirementId!) : f.audit.norms.some((x) => x.id === n.id))
        extraFindings.push({ id: f.id, auditId: f.auditId, classification: f.classification });
    }
    const rows: MatrixRequirement[] = leaves.map((r) => {
      const evidence: EvidenceCounts = { ...r._count, equivalents: coveredEquivalents(equivalents.get(r.id)) };
      delete (evidence as Partial<typeof r._count>).children;
      const row = matrixRow(
        {
          id: r.id,
          evidence,
          hits: [...(r.checklistItems as ChecklistHit[]), ...coveredHits(r.coveredByAudits)],
          openFindings: byReq.get(r.id) ?? [],
        },
        year,
      );
      return { ...row, clause: r.clause, title: r.title, evidence };
    });
    rows.sort(compareRequirementFlat);
    return {
      id: n.id,
      code: n.code,
      name: n.name,
      version: n.version,
      readiness: normReadiness(rows, extraFindings),
      rows: n.id === detailNormId ? rows : [],
      extraFindings,
    };
  });
}
