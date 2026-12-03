import { prisma } from "@/lib/db";
import { qIndex, quarterOf, weakestUnit, type Quarter } from "@/lib/audit-program";
import { CYCLE_QUARTERS, proposePlan, type ProposalItem } from "@/lib/plan-proposal";

/** Database-kant van het planningsvoorstel: dezelfde basis als de tijdlijn (laatste audit of het zwakste onderdeel). */
export async function loadPlanProposal(startYear: number, today = new Date()) {
  const items = await prisma.auditProgramItem.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      audits: { where: { status: { not: "CANCELLED" } }, select: { status: true, plannedDate: true, completedDate: true } },
      marks: { select: { year: true, quarter: true } },
      programUnits: { select: { name: true, lastYear: true, lastQuarter: true } },
    },
  });
  const first = startYear * 4;
  const end = first + CYCLE_QUARTERS;
  const input: ProposalItem[] = items.map((it) => {
    const done = it.audits.filter((a) => a.status === "COMPLETED").map((a) => qIndex(quarterOf(a.completedDate ?? a.plannedDate)));
    const units = it.programUnits.map((u) => ({ ...u, last: u.lastYear && u.lastQuarter ? ({ year: u.lastYear, quarter: u.lastQuarter } as Quarter) : null }));
    const basis = weakestUnit(units);
    const lastAudit = done.length ? Math.max(...done) : null;
    const useBasis = !!basis && (lastAudit === null || basis.at > lastAudit);
    const lastDone = useBasis ? basis!.at : lastAudit;
    const fixed = it.audits
      .map((a) => qIndex(quarterOf(a.status === "COMPLETED" ? (a.completedDate ?? a.plannedDate) : a.plannedDate)))
      .filter((q) => q >= first && q < end);
    // Gewoonlijk kwartaal: het meest voorkomende kwartaal van de huidige P's.
    const counts = [0, 0, 0, 0];
    for (const m of it.marks) counts[m.quarter - 1]++;
    const max = Math.max(...counts);
    return {
      id: it.id,
      label: it.code ? `${it.code} · ${it.name}` : it.name,
      external: it.kind !== "INTERNAL",
      frequencyMonths: it.frequencyMonths,
      lastDone,
      lastDoneNote: useBasis ? `onderdeel ${basis!.unit.name}` : basis === null ? "een onderdeel is nog nooit geaudit" : null,
      fixed,
      preferredQuarter: max > 0 ? counts.indexOf(max) + 1 : null,
    };
  });
  return { proposal: proposePlan(input, startYear, qIndex(quarterOf(today))), items };
}
