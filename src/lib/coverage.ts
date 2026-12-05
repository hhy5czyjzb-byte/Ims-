import { prisma } from "@/lib/db";
import { notApplicableSet } from "@/lib/applicability";
import { coveredEquivalents, equivalentRefs } from "@/lib/norm-equivalence";

/**
 * Dekking per norm: een eis telt als 'afgedekt' wanneer er minstens één
 * bewijsstuk aan gekoppeld is (document, proces, processtap, risico, wettelijke eis, milieuaspect, doelstelling of een bewijsbron uit Normenbeheer → Bewijsbronnen, zoals de context- en stakeholderanalyse).
 * Een gelijke paragraaf in een andere norm met bewijs telt ook (`equivalents`, zie norm-equivalence.ts: deel 1 CO2 ↔ ISO 14001).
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
  evidenceSources?: number;
  equivalents?: number;
}) {
  return (
    c.documents +
      c.processes +
      c.processSteps +
      c.risks +
      (c.legalRequirements ?? 0) +
      (c.environmentalAspects ?? 0) +
      (c.objectives ?? 0) +
      (c.evidenceSources ?? 0) +
      (c.equivalents ?? 0) >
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
          clause: true,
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
              evidenceSources: { where: { active: true } },
              children: true,
            },
          },
        },
      },
    },
  });
  const nas = new Map(norms.map((n) => [n.id, notApplicableSet(n.requirements)]));
  const equivalents = equivalentRefs(
    norms.map((n) => ({
      code: n.code,
      requirements: n.requirements.map((r) => ({ id: r.id, clause: r.clause, covered: isCovered(r._count), notApplicable: nas.get(n.id)!.has(r.id) })),
    })),
  );
  return norms.map((n) => {
    // Hoofdstukken met onderliggende eisen tellen niet mee; alleen de 'bladeren', en geen eisen die niet van toepassing zijn.
    const na = nas.get(n.id)!;
    const leaves = n.requirements.filter((r) => r._count.children === 0 && !na.has(r.id));
    const covered = leaves.filter((r) => isCovered({ ...r._count, equivalents: coveredEquivalents(equivalents.get(r.id)) })).length;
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
