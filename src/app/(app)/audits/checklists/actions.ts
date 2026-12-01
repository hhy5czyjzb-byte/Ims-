"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { QuestionAnswer } from "@prisma/client";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { optionalId, optionalText, parseForm, requiredText } from "@/lib/forms";
import { parsePastedQuestions } from "@/lib/checklists";
import { copyTemplateIntoAudit, nextAuditOrder } from "@/lib/checklist-data";

/*
 * Eigen checklists (vragenlijsten) en de vragenlijst van een audit. Alles met recht audits.edit (QHSE).
 */

const templateSchema = z.object({ name: requiredText(200), description: optionalText, normId: optionalId });
const questionSchema = z.object({ section: optionalText, clause: optionalText, question: requiredText(5000), guidance: optionalText });

const revalidateTemplates = (id?: string) => {
  revalidatePath("/audits/checklists");
  if (id) revalidatePath(`/audits/checklists/${id}`);
};

async function nextTemplateOrder(templateId: string) {
  const last = await prisma.checklistTemplateQuestion.findFirst({ where: { templateId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}

// ── Checklists ──────────────────────────────────────────────

export async function createTemplate(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(templateSchema, formData);
    const pasted = parsePastedQuestions(String(formData.get("questions") ?? ""));
    const t = await prisma.checklistTemplate.create({
      data: { ...data, questions: { create: pasted.map((q, i) => ({ ...q, sortOrder: (i + 1) * 10 })) } },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "ChecklistTemplate",
      entityId: t.id,
      summary: `Checklist "${t.name}" aangemaakt (${pasted.length} vragen)`,
    });
    revalidateTemplates();
    redirect(`/audits/checklists/${t.id}`);
  });
}

export async function updateTemplate(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(templateSchema.extend({ active: z.string().optional() }), formData);
    const { active, ...rest } = data;
    await prisma.checklistTemplate.update({ where: { id }, data: { ...rest, active: active === "on" } });
    await logAudit({ user, action: "UPDATE", entityType: "ChecklistTemplate", entityId: id, summary: `Checklist "${rest.name}" gewijzigd` });
    revalidateTemplates(id);
  });
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const t = await prisma.checklistTemplate.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "ChecklistTemplate", entityId: id, summary: `Checklist "${t.name}" verwijderd` });
    revalidateTemplates();
    redirect("/audits/checklists");
  });
}

export async function copyTemplate(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const src = await prisma.checklistTemplate.findUnique({ where: { id }, include: { questions: { orderBy: { sortOrder: "asc" } } } });
    if (!src) throw new UserError("Checklist niet gevonden.");
    const t = await prisma.checklistTemplate.create({
      data: {
        name: `${src.name} (kopie)`,
        description: src.description,
        normId: src.normId,
        questions: {
          create: src.questions.map((q) => ({ section: q.section, clause: q.clause, question: q.question, guidance: q.guidance, sortOrder: q.sortOrder })),
        },
      },
    });
    await logAudit({ user, action: "CREATE", entityType: "ChecklistTemplate", entityId: t.id, summary: `Checklist "${t.name}" gekopieerd van "${src.name}"` });
    revalidateTemplates();
    redirect(`/audits/checklists/${t.id}`);
  });
}

export async function addTemplateQuestion(templateId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(questionSchema, formData);
    await prisma.checklistTemplateQuestion.create({ data: { ...data, templateId, sortOrder: await nextTemplateOrder(templateId) } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ChecklistTemplate",
      entityId: templateId,
      summary: `Vraag toegevoegd: ${data.question.slice(0, 80)}`,
    });
    revalidateTemplates(templateId);
  });
}

export async function pasteTemplateQuestions(templateId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const pasted = parsePastedQuestions(String(formData.get("questions") ?? ""));
    if (pasted.length === 0) throw new UserError("Plak minstens één vraag (één vraag per regel).");
    const start = await nextTemplateOrder(templateId);
    await prisma.checklistTemplateQuestion.createMany({ data: pasted.map((q, i) => ({ ...q, templateId, sortOrder: start + i * 10 })) });
    await logAudit({ user, action: "UPDATE", entityType: "ChecklistTemplate", entityId: templateId, summary: `${pasted.length} vragen toegevoegd (geplakt)` });
    revalidateTemplates(templateId);
  });
}

export async function updateTemplateQuestion(templateId: string, questionId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(questionSchema, formData);
    await prisma.checklistTemplateQuestion.update({ where: { id: questionId, templateId }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ChecklistTemplate",
      entityId: templateId,
      summary: `Vraag gewijzigd: ${data.question.slice(0, 80)}`,
    });
    revalidateTemplates(templateId);
    redirect(`/audits/checklists/${templateId}#vraag-${questionId}`);
  });
}

export async function deleteTemplateQuestion(templateId: string, questionId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const q = await prisma.checklistTemplateQuestion.delete({ where: { id: questionId, templateId } });
    await logAudit({ user, action: "UPDATE", entityType: "ChecklistTemplate", entityId: templateId, summary: `Vraag verwijderd: ${q.question.slice(0, 80)}` });
    revalidateTemplates(templateId);
  });
}

/** Vraag een plek omhoog of omlaag (wisselt de volgorde met de buurvraag). */
export async function moveTemplateQuestion(templateId: string, questionId: string, dir: "up" | "down"): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("audits.edit");
    const list = await prisma.checklistTemplateQuestion.findMany({
      where: { templateId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const i = list.findIndex((q) => q.id === questionId);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await prisma.$transaction(list.map((q, k) => prisma.checklistTemplateQuestion.update({ where: { id: q.id }, data: { sortOrder: (k + 1) * 10 } })));
    revalidateTemplates(templateId);
  });
}

// ── Vragenlijst van een audit ───────────────────────────────

const revalidateAudit = (auditId: string) => revalidatePath(`/audits/${auditId}`);

/** Checklist bij een audit gebruiken: de vragen worden overgenomen (achter de bestaande vragen) en de norm wordt toegevoegd. */
export async function addTemplateToAudit(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const templateId = String(formData.get("templateId") ?? "");
    const added = await copyTemplateIntoAudit(auditId, templateId);
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Checklist "${added.name}" toegevoegd (${added.count} vragen)` });
    revalidateAudit(auditId);
  });
}

export async function addAuditQuestion(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(questionSchema, formData);
    await prisma.auditQuestion.create({ data: { ...data, auditId, sortOrder: await nextAuditOrder(auditId) } });
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Vraag toegevoegd: ${data.question.slice(0, 80)}` });
    revalidateAudit(auditId);
  });
}

export async function pasteAuditQuestions(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const pasted = parsePastedQuestions(String(formData.get("questions") ?? ""));
    if (pasted.length === 0) throw new UserError("Plak minstens één vraag (één vraag per regel).");
    const start = await nextAuditOrder(auditId);
    await prisma.auditQuestion.createMany({ data: pasted.map((q, i) => ({ ...q, auditId, sortOrder: start + i * 10 })) });
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `${pasted.length} vragen toegevoegd (geplakt)` });
    revalidateAudit(auditId);
  });
}

export async function updateAuditQuestion(auditId: string, questionId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(questionSchema, formData);
    await prisma.auditQuestion.update({ where: { id: questionId, auditId }, data });
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Vraag gewijzigd: ${data.question.slice(0, 80)}` });
    revalidateAudit(auditId);
    redirect(`/audits/${auditId}#vraag-${questionId}`);
  });
}

export async function deleteAuditQuestion(auditId: string, questionId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const q = await prisma.auditQuestion.findFirst({ where: { id: questionId, auditId }, include: { _count: { select: { findings: true } } } });
    if (!q) return;
    if (q._count.findings) throw new UserError("Bij deze vraag hoort een bevinding. Verwijder of verplaats eerst de bevinding.");
    await prisma.auditQuestion.delete({ where: { id: questionId } });
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Vraag verwijderd: ${q.question.slice(0, 80)}` });
    revalidateAudit(auditId);
  });
}

/** Alle antwoorden, bevindingen/bewijs en adviezen van de vragenlijst in één keer opslaan. */
export async function saveAuditAnswers(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const list = await prisma.auditQuestion.findMany({ where: { auditId } });
    const answers = new Set<string>(Object.values(QuestionAnswer));
    const text = (v: FormDataEntryValue | null) => {
      const s = typeof v === "string" ? v.trim().slice(0, 10_000) : "";
      return s || null;
    };
    const updates = list.flatMap((q) => {
      const a = formData.get(`answer_${q.id}`);
      if (a === null) return [];
      const answer = (answers.has(String(a)) ? String(a) : q.answer) as QuestionAnswer;
      const notes = text(formData.get(`notes_${q.id}`));
      const advice = text(formData.get(`advice_${q.id}`));
      if (answer === q.answer && notes === q.notes && advice === q.advice) return [];
      return [prisma.auditQuestion.update({ where: { id: q.id }, data: { answer, notes, advice } })];
    });
    if (updates.length) await prisma.$transaction(updates);
    const audit = await prisma.audit.findUnique({ where: { id: auditId }, select: { number: true } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `${auditCode(audit?.number ?? 0)}: vragenlijst opgeslagen (${updates.length} gewijzigd)`,
    });
    revalidateAudit(auditId);
  });
}

/** De vragen van deze audit bewaren als nieuwe checklist (zonder antwoorden), om bij een volgende audit te gebruiken. */
export async function saveAuditQuestionsAsTemplate(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const name = parseForm(z.object({ name: requiredText(200) }), formData).name;
    const list = await prisma.auditQuestion.findMany({ where: { auditId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    if (list.length === 0) throw new UserError("Deze audit heeft nog geen vragen.");
    const t = await prisma.checklistTemplate.create({
      data: {
        name,
        questions: {
          create: list.map((q, i) => ({ section: q.section, clause: q.clause, question: q.question, guidance: q.guidance, sortOrder: (i + 1) * 10 })),
        },
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "ChecklistTemplate",
      entityId: t.id,
      summary: `Checklist "${name}" gemaakt uit de vragen van een audit (${list.length} vragen)`,
    });
    revalidateTemplates();
    redirect(`/audits/checklists/${t.id}`);
  });
}
