import { prisma } from "@/lib/db";
import { notApplicableSet } from "@/lib/applicability";
import { coverageGaps, coveredHits, CYCLE_YEARS, type ChecklistHit } from "@/lib/audit-plan";

/**
 * Database-kant van de gaten in de cyclus en de checklist uit het auditprogramma. De rekenregels zelf zijn puur
 * (`coverageGaps` in audit-plan.ts, `notApplicableSet` in applicability.ts).
 */

const auditSelect = { id: true, number: true, status: true, plannedDate: true, completedDate: true } as const;

/**
 * Blad-eisen van deze normen die in de cyclus t/m `year` (3 kalenderjaren) nergens getoetst of in een andere audit gepland
 * zijn, zonder eisen die niet van toepassing zijn. Gesorteerd per norm en paragraaf.
 */
export async function cycleGaps(normIds: string[], year: number, excludeAuditId: string) {
  if (!normIds.length) return [];
  const reqs = await prisma.normRequirement.findMany({
    where: { normId: { in: normIds } },
    select: {
      id: true,
      clause: true,
      title: true,
      parentId: true,
      notApplicable: true,
      sortOrder: true,
      norm: { select: { code: true, sortOrder: true } },
      _count: { select: { children: true } },
      checklistItems: { select: { result: true, audit: { select: auditSelect } } },
      coveredByAudits: { select: auditSelect },
    },
  });
  const na = notApplicableSet(reqs);
  const leaves = reqs.filter((r) => r._count.children === 0 && !na.has(r.id));
  const years = Array.from({ length: CYCLE_YEARS }, (_, i) => year - CYCLE_YEARS + 1 + i);
  const ids = new Set(
    coverageGaps(
      leaves.map((r) => ({ id: r.id, hits: [...(r.checklistItems as ChecklistHit[]), ...coveredHits(r.coveredByAudits)] })),
      years,
      excludeAuditId,
    ),
  );
  const parts = (c: string) => c.split(".").map(Number);
  return leaves
    .filter((r) => ids.has(r.id))
    .sort((a, b) => a.norm.sortOrder - b.norm.sortOrder || a.norm.code.localeCompare(b.norm.code) || cmp(parts(a.clause), parts(b.clause)))
    .map((r) => ({ id: r.id, clause: r.clause, title: r.title, normCode: r.norm.code }));
}

function cmp(a: number[], b: number[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d) return d;
  }
  return 0;
}

/**
 * De blad-eisen onder deze eisen (een paragraaf met onderliggende eisen telt voor al zijn bladeren), zonder eisen die niet van
 * toepassing zijn; plus de normen ervan. Voor de checklist van een audit die uit het auditprogramma wordt ingepland.
 */
export async function leavesUnder(requirementIds: string[]): Promise<{ leafIds: string[]; normIds: string[] }> {
  if (!requirementIds.length) return { leafIds: [], normIds: [] };
  const picked = await prisma.normRequirement.findMany({ where: { id: { in: requirementIds } }, select: { normId: true } });
  const normIds = [...new Set(picked.map((r) => r.normId))];
  const all = await prisma.normRequirement.findMany({
    where: { normId: { in: normIds } },
    select: { id: true, parentId: true, notApplicable: true, _count: { select: { children: true } } },
  });
  const na = notApplicableSet(all);
  const children = new Map<string, string[]>();
  for (const r of all) if (r.parentId) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r.id]);
  const leafSet = new Set(all.filter((r) => r._count.children === 0 && !na.has(r.id)).map((r) => r.id));
  const out = new Set<string>();
  const walk = (id: string, seen: Set<string>) => {
    if (seen.has(id)) return;
    seen.add(id);
    if (leafSet.has(id)) out.add(id);
    for (const c of children.get(id) ?? []) walk(c, seen);
  };
  for (const id of requirementIds) walk(id, new Set());
  return { leafIds: [...out], normIds };
}

/** Alle titels met een eigen nummer van dat jaar (AUD-JJ-…), om het volgende vrije nummer te bepalen. */
export async function titlesWithCodes(year: number): Promise<string[]> {
  const yy = String(year % 100).padStart(2, "0");
  return (await prisma.audit.findMany({ where: { title: { contains: `-${yy}-` } }, select: { title: true } })).map((a) => a.title);
}
