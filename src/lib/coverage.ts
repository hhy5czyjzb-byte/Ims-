import { prisma } from "@/lib/db";
import { notApplicableSet } from "@/lib/applicability";

/**
 * Dekking per norm: een eis telt als 'afgedekt' wanneer er minstens één
 * bewijsstuk aan gekoppeld is (document, proces, processtap, risico, wettelijke eis, milieuaspect, doelstelling, het onderdeel Context en stakeholders of een eigen bewijsbron uit Normenbeheer → Bewijsbronnen).
 * Zie ook de normmatrix en 'audit-ready'-score (norm-readiness.ts).
 */
export function isCovered(c: {
  documents: number;
  processes: number;
  processSteps: number;
  risks: number;
  legalRequirements?: number;
  environmentalAspects?: number;
  objectives?: number;
  contextLinks?: number;
  evidenceSources?: number;
}) {
  return (
    c.documents +
      c.processes +
      c.processSteps +
      c.risks +
      (c.legalRequirements ?? 0) +
      (c.environmentalAspects ?? 0) +
      (c.objectives ?? 0) +
      (c.contextLinks ?? 0) +
      (c.evidenceSources ?? 0) >
    0
  );
}

export async function getNormCoverage() {
  const norms = await prisma.norm.findMany({
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    include: {
      requirements: {
        select: {
          id: true,
          parentId: true,
          notApplicable: true,
          _count: {
            select: {
              documents: true,
              processes: true,
              processSteps: true,
              risks: true,
              legalRequirements: true,
              environmentalAspects: true,
              objectives: true,
              contextLinks: true,
              evidenceSources: { where: { active: true } },
              children: true,
            },
          },
        },
      },
    },
  });
  return norms.map((n) => {
    // Hoofdstukken met onderliggende eisen tellen niet mee; alleen de 'bladeren', en geen eisen die niet van toepassing zijn.
    const na = notApplicableSet(n.requirements);
    const leaves = n.requirements.filter((r) => r._count.children === 0 && !na.has(r.id));
    const covered = leaves.filter((r) => isCovered(r._count)).length;
    return {
      id: n.id,
      code: n.code,
      name: n.name,
      version: n.version,
      category: n.category,
      active: n.active,
      requirementCount: n.requirements.length,
      leafCount: leaves.length,
      covered,
      coveragePct: leaves.length ? (covered / leaves.length) * 100 : 0,
    };
  });
}
