import { prisma } from "@/lib/db";
import { notApplicableSet } from "@/lib/applicability";
import { isCovered } from "@/lib/coverage";
import { equivalentRefs, NORM_EQUIVALENCES, type EquivalentRef } from "@/lib/norm-equivalence";

const countSelect = {
  documents: true,
  processes: true,
  processSteps: true,
  risks: true,
  legalRequirements: true,
  environmentalAspects: true,
  objectives: true,
  evidenceSources: { where: { active: true } },
} as const;

/** Gelijke paragrafen (met of zonder bewijs) voor de eisen van één norm; leeg als de norm geen gelijke paragrafen heeft. */
export async function loadEquivalents(normCode: string, requirements: { id: string; clause: string }[]): Promise<Map<string, EquivalentRef[]>> {
  const eqs = NORM_EQUIVALENCES.filter((e) => e.norm === normCode);
  if (!eqs.length) return new Map();
  const sources = await prisma.norm.findMany({
    where: { code: { in: [...new Set(eqs.map((e) => e.source))] } },
    select: { code: true, requirements: { select: { id: true, clause: true, parentId: true, notApplicable: true, _count: { select: countSelect } } } },
  });
  return equivalentRefs(
    [
      ...sources.map((n) => {
        const na = notApplicableSet(n.requirements);
        return {
          code: n.code,
          requirements: n.requirements.map((r) => ({ id: r.id, clause: r.clause, covered: isCovered(r._count), notApplicable: na.has(r.id) })),
        };
      }),
      { code: normCode, requirements: requirements.map((r) => ({ id: r.id, clause: r.clause, covered: false })) },
    ],
    eqs,
  );
}
