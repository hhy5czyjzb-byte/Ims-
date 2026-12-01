import { prisma } from "@/lib/db";
import { UserError } from "@/lib/action-result";

/** Database-hulpfuncties voor eigen checklists (geen server-acties: rechten controleert de aanroeper). */

export async function nextAuditOrder(auditId: string) {
  const last = await prisma.auditQuestion.findFirst({ where: { auditId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}

/** De vragen van een checklist overnemen in een audit (achter de bestaande vragen) en de norm van de checklist toevoegen. */
export async function copyTemplateIntoAudit(auditId: string, templateId: string) {
  const t = await prisma.checklistTemplate.findUnique({ where: { id: templateId }, include: { questions: { orderBy: { sortOrder: "asc" } } } });
  if (!t) throw new UserError("Kies een checklist.");
  const start = await nextAuditOrder(auditId);
  await prisma.$transaction([
    prisma.auditQuestion.createMany({
      data: t.questions.map((q, i) => ({
        auditId,
        section: q.section,
        clause: q.clause,
        question: q.question,
        guidance: q.guidance,
        source: t.name,
        sortOrder: start + i * 10,
      })),
    }),
    ...(t.normId ? [prisma.audit.update({ where: { id: auditId }, data: { norms: { connect: { id: t.normId } } } })] : []),
  ]);
  return { name: t.name, count: t.questions.length };
}
