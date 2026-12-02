"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { QuestionAnswer } from "@prisma/client";
import { safeAction, UserError } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { findingClassFor } from "@/lib/checklists";

const t = (max: number) => z.string().max(max);
const schema = z.object({
  checklistName: t(200).min(1),
  createAudit: z.boolean(),
  title: t(300).min(1),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  auditor: t(500).nullable(),
  auditee: t(1000).nullable(),
  scope: t(20_000).nullable(),
  conclusion: t(20_000).nullable(),
  normHint: t(40).nullable(),
  questions: z
    .array(
      z.object({
        section: t(500).nullable(),
        clause: t(40).nullable(),
        question: t(5000).min(1),
        notes: t(10_000).nullable(),
        answer: z.enum(QuestionAnswer),
        advice: t(5000).nullable(),
      }),
    )
    .min(1)
    .max(1000),
});

/**
 * Auditverslag (Word) inlezen: de vragen worden een eigen checklist (bestaat er al een met dezelfde naam, dan blijft die
 * ongewijzigd en wordt hij gebruikt) en, als gekozen, een afgeronde interne audit met de antwoorden. "Voldoet deels" wordt een
 * observatie / verbeterpunt ("Verbeterkans: …"), "voldoet niet" een minor; een advies/maatregel wordt een actie bij de bevinding.
 */
export async function importAuditDocument(input: unknown): Promise<{ error?: string; auditId?: string; templateId?: string; summary?: string }> {
  let auditId: string | undefined;
  let templateId: string | undefined;
  let summary: string | undefined;
  const res = await safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new UserError("De gegevens uit het bestand zijn niet geldig. Is dit een auditverslag met een tabel met auditvragen?");
    const d = parsed.data;
    const norm = d.normHint ? await prisma.norm.findFirst({ where: { code: { equals: d.normHint, mode: "insensitive" } }, select: { id: true } }) : null;
    const date = d.date ? new Date(`${d.date}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10));

    if (d.createAudit) {
      const existing = await prisma.audit.findFirst({ where: { title: d.title, plannedDate: date }, select: { number: true } });
      if (existing) throw new UserError(`Deze audit is al ingelezen als ${auditCode(existing.number)}. Verwijder die eerst, of lees alleen de checklist in.`);
    }

    // Checklist: hergebruiken als de naam al bestaat, anders aanmaken met de vragen (zonder antwoorden).
    let template = await prisma.checklistTemplate.findFirst({ where: { name: d.checklistName }, select: { id: true, name: true } });
    const reused = !!template;
    if (!template)
      template = await prisma.checklistTemplate.create({
        data: {
          name: d.checklistName,
          normId: norm?.id ?? null,
          description: `Ingelezen uit het auditverslag "${d.title}".`,
          questions: { create: d.questions.map((q, i) => ({ section: q.section, clause: q.clause, question: q.question, sortOrder: (i + 1) * 10 })) },
        },
        select: { id: true, name: true },
      });
    templateId = template.id;

    let findings = 0;
    let actions = 0;
    if (d.createAudit) {
      const result = await prisma.$transaction(
        async (tx) => {
          const audit = await tx.audit.create({
            data: {
              type: "INTERNAL",
              title: d.title,
              plannedDate: date,
              completedDate: date,
              status: "COMPLETED",
              auditor: d.auditor,
              auditee: d.auditee,
              scope: d.scope,
              conclusion: d.conclusion,
              ...(norm ? { norms: { connect: [{ id: norm.id }] } } : {}),
            },
          });
          let number = 0;
          for (const [i, q] of d.questions.entries()) {
            const question = await tx.auditQuestion.create({
              data: {
                auditId: audit.id,
                section: q.section,
                clause: q.clause,
                question: q.question,
                answer: q.answer,
                notes: q.notes,
                advice: q.advice,
                source: template!.name,
                sortOrder: (i + 1) * 10,
              },
            });
            const cls = findingClassFor(q.answer);
            if (!cls) continue;
            const finding = await tx.auditFinding.create({
              data: {
                auditId: audit.id,
                number: ++number,
                classification: cls,
                description: `${q.answer === "PARTLY" ? "Verbeterkans: " : ""}${q.notes ?? q.question}`,
                questions: { connect: [{ id: question.id }] },
              },
            });
            findings++;
            if (q.advice) {
              await tx.action.create({
                data: {
                  title: q.advice.length > 300 ? `${q.advice.slice(0, 297)}…` : q.advice,
                  description: q.advice.length > 300 ? q.advice : null,
                  source: "AUDIT",
                  kind: cls === "OBSERVATION" ? "IMPROVEMENT" : "CORRECTIVE",
                  status: "OPEN",
                  findingId: finding.id,
                  createdById: user.id,
                },
              });
              actions++;
            }
          }
          return audit;
        },
        { timeout: 30_000 },
      );
      auditId = result.id;
      summary = `${auditCode(result.number)} aangemaakt met ${d.questions.length} vragen, ${findings} bevindingen en ${actions} acties; checklist "${template.name}" ${reused ? "bestond al en is gebruikt" : "aangemaakt"}.`;
      await logAudit({ user, action: "CREATE", entityType: "Audit", entityId: result.id, summary: `Auditverslag ingelezen uit Word: ${summary}` });
    } else {
      summary = reused
        ? `Checklist "${template.name}" bestond al en is niet gewijzigd.`
        : `Checklist "${template.name}" aangemaakt met ${d.questions.length} vragen.`;
    }
    if (!reused)
      await logAudit({
        user,
        action: "CREATE",
        entityType: "ChecklistTemplate",
        entityId: template.id,
        summary: `Checklist "${template.name}" ingelezen uit Word (${d.questions.length} vragen)`,
      });
    revalidatePath("/audits", "layout");
    revalidatePath("/acties");
    revalidatePath("/");
  });
  return { error: res?.error, auditId, templateId, summary };
}
