"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, QuestionAnswer } from "@prisma/client";
import { safeAction, UserError } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { ownCode } from "@/lib/audit-program";
import { findingClassFor } from "@/lib/checklists";
import { matchRefs } from "@/lib/doc-coverage";
import type { DocRef } from "@/lib/checklist-doc-import";

const t = (max: number) => z.string().max(max);
const refSchema = z.object({ norm: z.enum(["ISO 9001", "ISO 14001", "VCA"]), clause: t(20).min(1) });
const schema = z.object({
  checklistName: t(200),
  saveChecklist: z.boolean().default(true),
  createAudit: z.boolean(),
  attachToExisting: z.boolean().default(true),
  code: t(40).nullable().default(null),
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
        refs: z.array(refSchema).max(60).optional(),
      }),
    )
    .min(1)
    .max(1000),
});
type Input = z.infer<typeof schema>;

/** Vragen (met antwoorden), bevindingen en acties bij een audit zetten. Een bevinding krijgt de eerste gekoppelde normeis. */
async function addQuestionsAndFindings(
  tx: Prisma.TransactionClient,
  auditId: string,
  d: Input,
  source: string | null,
  userId: string,
  reqOf: (refs: DocRef[] | undefined) => string | null,
) {
  let number = (await tx.auditFinding.aggregate({ where: { auditId }, _max: { number: true } }))._max.number ?? 0;
  let findings = 0;
  let actions = 0;
  for (const [i, q] of d.questions.entries()) {
    const question = await tx.auditQuestion.create({
      data: {
        auditId,
        section: q.section,
        clause: q.clause,
        question: q.question,
        answer: q.answer,
        notes: q.notes,
        advice: q.advice,
        source,
        sortOrder: (i + 1) * 10,
      },
    });
    const cls = findingClassFor(q.answer);
    if (!cls) continue;
    const finding = await tx.auditFinding.create({
      data: {
        auditId,
        number: ++number,
        classification: cls,
        description: `${q.answer === "PARTLY" ? "Verbeterkans: " : ""}${q.notes ?? q.question}`,
        requirementId: reqOf(q.refs),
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
          createdById: userId,
        },
      });
      actions++;
    }
  }
  return { findings, actions };
}

/**
 * Auditverslag (Word) inlezen.
 * - Vragenlijst (zoals BRL SVMS-007): de vragen worden een eigen checklist (bestaande naam = hergebruikt, ongewijzigd) en, als
 *   gekozen, een afgeronde interne audit met de antwoorden. "Voldoet deels" wordt een observatie / verbeterpunt, "voldoet niet"
 *   een minor; een advies/maatregel wordt een actie bij de bevinding.
 * - Rapport ISO 9001/14001/VCA met referentiekolommen: de paragrafen uit de kolommen 9 / 14 / VCA worden de getoetste
 *   paragrafen van de audit (`coveredRequirements`, normdekking) en de audit krijgt die normen. Staat het auditnummer
 *   (bijv. AUD-25-01) in de bestandsnaam en bestaat die audit al, dan wordt die aangevuld in plaats van een nieuwe gemaakt;
 *   vragen en bevindingen komen er alleen bij als de audit nog geen vragen en bevindingen heeft (opnieuw inlezen maakt niets dubbel).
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
    if (d.saveChecklist && !d.checklistName.trim()) throw new UserError("Geef de checklist een naam, of kies om geen checklist te bewaren.");
    const hintNorm = d.normHint ? await prisma.norm.findFirst({ where: { code: { equals: d.normHint, mode: "insensitive" } }, select: { id: true } }) : null;
    const date = d.date ? new Date(`${d.date}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10));

    // Getoetste paragrafen uit de referentiekolommen koppelen aan de normeisen.
    const refs = d.questions.flatMap((q) => q.refs ?? []);
    const norms = refs.length ? await prisma.norm.findMany({ select: { id: true, code: true, active: true } }) : [];
    const reqs = refs.length
      ? await prisma.normRequirement.findMany({
          where: { normId: { in: norms.map((n) => n.id) } },
          select: { id: true, normId: true, clause: true, parentId: true },
        })
      : [];
    const match = matchRefs(refs, norms, reqs);
    const coveredIds = [...new Set(match.matched.flatMap((m) => m.ids))];
    const normIds = [...new Set([...match.normIds, ...(hintNorm ? [hintNorm.id] : [])])];
    const reqOf = (qRefs: DocRef[] | undefined) => {
      for (const r of qRefs ?? []) {
        const m = match.matched.find((x) => x.ref.norm === r.norm && x.ref.clause === r.clause);
        if (m) return m.ids[0];
      }
      return null;
    };
    const missing = [...new Set(match.missing.map((m) => `${m.norm} ${m.clause}`))];

    // Bestaande audit met hetzelfde nummer (bijv. ingelezen uit het auditprogramma)?
    const existing =
      d.code && d.attachToExisting
        ? (
            await prisma.audit.findMany({
              where: { title: { contains: d.code, mode: "insensitive" } },
              select: {
                id: true,
                number: true,
                title: true,
                scope: true,
                conclusion: true,
                auditor: true,
                auditee: true,
                _count: { select: { questions: true, findings: true } },
              },
            })
          ).find((a) => ownCode(a.title) === d.code)
        : undefined;

    if (d.createAudit && !existing) {
      const dup = await prisma.audit.findFirst({ where: { title: d.title, plannedDate: date }, select: { number: true } });
      if (dup) throw new UserError(`Deze audit is al ingelezen als ${auditCode(dup.number)}. Verwijder die eerst, of lees alleen de checklist in.`);
    }

    // Checklist: hergebruiken als de naam al bestaat, anders aanmaken met de vragen (zonder antwoorden).
    let template: { id: string; name: string } | null = null;
    let reused = false;
    if (d.saveChecklist) {
      template = await prisma.checklistTemplate.findFirst({ where: { name: d.checklistName.trim() }, select: { id: true, name: true } });
      reused = !!template;
      if (!template)
        template = await prisma.checklistTemplate.create({
          data: {
            name: d.checklistName.trim(),
            normId: hintNorm?.id ?? null,
            description: `Ingelezen uit het auditverslag "${d.title}".`,
            questions: { create: d.questions.map((q, i) => ({ section: q.section, clause: q.clause, question: q.question, sortOrder: (i + 1) * 10 })) },
          },
          select: { id: true, name: true },
        });
      templateId = template.id;
    }
    const source = template?.name ?? null;
    const coverageText = coveredIds.length ? `, ${coveredIds.length} getoetste normeisen gekoppeld` : "";
    const missingText = missing.length ? ` Niet gevonden in de app: ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? " …" : ""}.` : "";

    if (existing) {
      const fill = existing._count.questions === 0 && existing._count.findings === 0;
      const counts = await prisma.$transaction(
        async (tx) => {
          await tx.audit.update({
            where: { id: existing.id },
            data: {
              coveredRequirements: { connect: coveredIds.map((id) => ({ id })) },
              norms: { connect: normIds.map((id) => ({ id })) },
              ...(existing.scope ? {} : { scope: d.scope }),
              ...(existing.conclusion ? {} : { conclusion: d.conclusion }),
              ...(existing.auditor ? {} : { auditor: d.auditor }),
              ...(existing.auditee ? {} : { auditee: d.auditee }),
            },
          });
          return fill ? addQuestionsAndFindings(tx, existing.id, d, source, user.id, reqOf) : { findings: 0, actions: 0 };
        },
        { timeout: 30_000 },
      );
      auditId = existing.id;
      summary =
        `${auditCode(existing.number)} (${d.code}) bestond al en is aangevuld${coverageText}` +
        (fill
          ? `; ${d.questions.length} vragen, ${counts.findings} bevindingen en ${counts.actions} acties toegevoegd`
          : "; vragen en bevindingen stonden er al en zijn niet opnieuw toegevoegd") +
        "." +
        missingText;
      await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: existing.id, summary: `Auditverslag ingelezen uit Word: ${summary}` });
    } else if (d.createAudit) {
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
              norms: { connect: normIds.map((id) => ({ id })) },
              coveredRequirements: { connect: coveredIds.map((id) => ({ id })) },
            },
          });
          const counts = await addQuestionsAndFindings(tx, audit.id, d, source, user.id, reqOf);
          return { audit, ...counts };
        },
        { timeout: 30_000 },
      );
      auditId = result.audit.id;
      summary =
        `${auditCode(result.audit.number)} aangemaakt met ${d.questions.length} vragen, ${result.findings} bevindingen en ${result.actions} acties${coverageText}` +
        (template ? `; checklist "${template.name}" ${reused ? "bestond al en is gebruikt" : "aangemaakt"}` : "") +
        "." +
        missingText;
      await logAudit({ user, action: "CREATE", entityType: "Audit", entityId: result.audit.id, summary: `Auditverslag ingelezen uit Word: ${summary}` });
    } else {
      summary = template
        ? reused
          ? `Checklist "${template.name}" bestond al en is niet gewijzigd.`
          : `Checklist "${template.name}" aangemaakt met ${d.questions.length} vragen.`
        : "Niets ingelezen: kies een checklist of de audit.";
    }
    if (template && !reused)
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
