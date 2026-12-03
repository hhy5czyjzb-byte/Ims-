"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionPriority, AuditStatus, AuditType, ChecklistResult, FindingClass, FindingStatus, Prisma } from "@prisma/client";
import { findingCloseProblems } from "@/lib/corrective";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode, findingCode } from "@/lib/audit-plan";
import { optionalDate, optionalId, optionalText, optionalUrl, parseForm, requiredText } from "@/lib/forms";
import { AUDIT_STATUS_LABEL, FINDING_CLASS_SHORT } from "@/lib/labels";
import { copyTemplateIntoAudit } from "@/lib/checklist-data";
import { notApplicableSet } from "@/lib/applicability";
import { cycleGaps, titlesWithCodes } from "@/lib/audit-gaps";
import { nextOwnCode, ownCode } from "@/lib/audit-program";

const requiredDate = z
  .string()
  .trim()
  .min(1, "Datum is verplicht")
  .transform((v, ctx) => {
    const d = new Date(`${v}T00:00:00Z`);
    if (isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Ongeldige datum" });
      return z.NEVER;
    }
    return d;
  });

const auditSchema = z.object({
  type: z.enum(AuditType),
  title: requiredText(300),
  plannedDate: requiredDate,
  auditor: optionalText,
  auditee: optionalText,
  certificationBody: optionalText,
  scope: optionalText,
  locationId: optionalId,
  disciplineId: optionalId,
  reportUrl: optionalUrl,
  normIds: z.array(z.string().min(1)).max(50), // minstens één norm, of een eigen checklist (vragenlijst)
});

function revalidateAudits(id?: string) {
  revalidatePath("/audits", "layout");
  if (id) revalidatePath(`/audits/${id}`, "layout");
  revalidatePath("/");
  revalidatePath("/normen", "layout");
}

/** Alle 'blad'-eisen (zonder onderliggende eisen) van de opgegeven normen, zonder de eisen die niet van toepassing zijn. */
async function leafRequirementIds(normIds: string[]) {
  const reqs = await prisma.normRequirement.findMany({
    where: { normId: { in: normIds } },
    select: { id: true, parentId: true, notApplicable: true, _count: { select: { children: true } } },
  });
  const na = notApplicableSet(reqs);
  return reqs.filter((r) => r._count.children === 0 && !na.has(r.id)).map((r) => r.id);
}

async function loadAudit(id: string) {
  const audit = await prisma.audit.findUnique({ where: { id }, include: { norms: { select: { id: true } } } });
  if (!audit) throw new UserError("Audit niet gevonden.");
  return audit;
}

/** Controleer dat eisen bij de normen van deze audit horen. */
async function assertRequirementsInScope(normIds: string[], requirementIds: string[]) {
  if (!requirementIds.length) return;
  const count = await prisma.normRequirement.count({ where: { id: { in: requirementIds }, normId: { in: normIds } } });
  if (count !== new Set(requirementIds).size) throw new UserError("Een of meer eisen horen niet bij de normen van deze audit.");
}

export async function createAudit(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const { normIds, ...data } = parseForm(auditSchema, formData, ["normIds"]);
    const fillChecklist = formData.get("fillChecklist") === "on";
    const templateId = String(formData.get("templateId") ?? "").trim();
    const programItemIds = [...new Set(formData.getAll("programItemIds").map(String).filter(Boolean))];
    if (normIds.length === 0 && !templateId && programItemIds.length === 0)
      throw new UserError("Kies minstens één norm, een eigen checklist of een onderdeel uit het auditprogramma.");
    const reqIds = fillChecklist ? await leafRequirementIds(normIds) : [];
    // Elke audit een eigen nummer (AUD-JJ-NN): staat er nog geen in de titel, dan krijgt hij het volgende vrije nummer.
    if (!ownCode(data.title)) {
      const year = data.plannedDate.getUTCFullYear();
      data.title = `${nextOwnCode(await titlesWithCodes(year), year)} – ${data.title}`.slice(0, 300);
    }
    const audit = await prisma.audit.create({
      data: {
        ...data,
        norms: { connect: normIds.map((id) => ({ id })) },
        checklist: { create: reqIds.map((requirementId) => ({ requirementId })) },
        programItems: { connect: programItemIds.map((id) => ({ id })) },
      },
    });
    if (templateId) await copyTemplateIntoAudit(audit.id, templateId);
    await logAudit({ user, action: "CREATE", entityType: "Audit", entityId: audit.id, summary: `${auditCode(audit.number)} "${audit.title}" gepland` });
    revalidateAudits();
    redirect(`/audits/${audit.id}`);
  });
}

const updateSchema = auditSchema.extend({
  status: z.enum(AuditStatus),
  completedDate: optionalDate,
  conclusion: optionalText,
});

export async function updateAudit(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(id);
    const { normIds, ...data } = parseForm(updateSchema, formData, ["normIds"]);
    const programItemIds = [...new Set(formData.getAll("programItemIds").map(String).filter(Boolean))];
    if (normIds.length === 0 && programItemIds.length === 0 && (await prisma.auditQuestion.count({ where: { auditId: id } })) === 0)
      throw new UserError("Kies minstens één norm of een onderdeel uit het auditprogramma, of voeg eerst vragen (een eigen checklist) toe.");
    if (data.status === "COMPLETED" && !data.completedDate) data.completedDate = new Date(new Date().toISOString().slice(0, 10));
    await prisma.audit.update({
      where: { id },
      data: {
        ...data,
        norms: { set: normIds.map((n) => ({ id: n })) },
        ...(formData.has("programItemIdsShown") ? { programItems: { set: programItemIds.map((p) => ({ id: p })) } } : {}),
      },
    });
    // Checklistregels van normen die uit de scope zijn gehaald, vervallen.
    const removed = await prisma.auditChecklistItem.deleteMany({ where: { auditId: id, requirement: { normId: { notIn: normIds } } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: id,
      summary: `${auditCode(audit.number)} gewijzigd${audit.status !== data.status ? ` (status ${AUDIT_STATUS_LABEL[audit.status]} → ${AUDIT_STATUS_LABEL[data.status]})` : ""}${removed.count ? ` — ${removed.count} checklistregel(s) vervallen` : ""}`,
      details: { ...data, plannedDate: data.plannedDate.toISOString(), completedDate: data.completedDate?.toISOString() ?? null, normIds },
    });
    revalidateAudits(id);
  });
}

export async function setAuditStatus(id: string, status: AuditStatus): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(id);
    const parsed = z.enum(AuditStatus).parse(status);
    const completedDate = parsed === "COMPLETED" ? (audit.completedDate ?? new Date(new Date().toISOString().slice(0, 10))) : audit.completedDate;
    await prisma.audit.update({ where: { id }, data: { status: parsed, completedDate } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: id,
      summary: `${auditCode(audit.number)}: status ${AUDIT_STATUS_LABEL[audit.status]} → ${AUDIT_STATUS_LABEL[parsed]}`,
    });
    revalidateAudits(id);
  });
}

export async function deleteAudit(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await prisma.audit.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Audit", entityId: id, summary: `${auditCode(audit.number)} "${audit.title}" verwijderd` });
    revalidateAudits();
    redirect("/audits");
  });
}

// ── Checklist ─────────────────────────────────────────────────

export async function setChecklistItems(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(auditId);
    const { requirementIds } = parseForm(z.object({ requirementIds: z.array(z.string().min(1)).max(3000) }), formData, ["requirementIds"]);
    await assertRequirementsInScope(
      audit.norms.map((n) => n.id),
      requirementIds,
    );
    const [removed, added] = await prisma.$transaction([
      prisma.auditChecklistItem.deleteMany({ where: { auditId, requirementId: { notIn: requirementIds } } }),
      prisma.auditChecklistItem.createMany({ data: requirementIds.map((requirementId) => ({ auditId, requirementId })), skipDuplicates: true }),
    ]);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `Checklist: ${added.count} eis(en) toegevoegd, ${removed.count} verwijderd`,
    });
    revalidateAudits(auditId);
  });
}

export async function addAllRequirements(auditId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(auditId);
    const ids = await leafRequirementIds(audit.norms.map((n) => n.id));
    const added = await prisma.auditChecklistItem.createMany({ data: ids.map((requirementId) => ({ auditId, requirementId })), skipDuplicates: true });
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Checklist: alle eisen toegevoegd (${added.count} nieuw)` });
    revalidateAudits(auditId);
  });
}

/**
 * De gaten in de cyclus op de checklist zetten: eisen van de normen van deze audit die in de 3 jaar t/m het jaar van de
 * audit nergens zijn getoetst en ook niet in een andere audit gepland staan (niet-toepasselijke eisen blijven buiten).
 */
export async function addCoverageGaps(auditId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(auditId);
    const normIds = audit.norms.map((n) => n.id);
    if (!normIds.length) throw new UserError("Deze audit heeft nog geen normen. Kies eerst de normen bij 'Audit wijzigen'.");
    const year = (audit.completedDate ?? audit.plannedDate).getUTCFullYear();
    const gaps = await cycleGaps(normIds, year, auditId);
    if (!gaps.length) throw new UserError("Er zijn geen gaten: alle eisen zijn in deze cyclus al getoetst of elders gepland.");
    const added = await prisma.auditChecklistItem.createMany({ data: gaps.map((g) => ({ auditId, requirementId: g.id })), skipDuplicates: true });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `Checklist: ${added.count} gaten uit de cyclus ${year - 2}–${year} toegevoegd (${gaps
        .slice(0, 20)
        .map((g) => `${g.normCode} ${g.clause}`)
        .join(", ")}${gaps.length > 20 ? " …" : ""})`,
    });
    revalidateAudits(auditId);
  });
}

export async function saveChecklistResults(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const items = await prisma.auditChecklistItem.findMany({ where: { auditId } });
    const resultEnum = z.enum(ChecklistResult);
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    let changed = 0;
    for (const item of items) {
      const rawResult = formData.get(`result_${item.id}`);
      if (rawResult === null) continue;
      const result = resultEnum.parse(String(rawResult));
      const notesRaw = String(formData.get(`notes_${item.id}`) ?? "")
        .trim()
        .slice(0, 5000);
      const notes = notesRaw === "" ? null : notesRaw;
      if (result !== item.result || notes !== item.notes) {
        changed++;
        updates.push(prisma.auditChecklistItem.update({ where: { id: item.id }, data: { result, notes } }));
      }
    }
    if (updates.length) await prisma.$transaction(updates);
    await logAudit({ user, action: "UPDATE", entityType: "Audit", entityId: auditId, summary: `Checklist ingevuld (${changed} regel(s) gewijzigd)` });
    revalidateAudits(auditId);
  });
}

// ── Bevindingen ───────────────────────────────────────────────

const findingSchema = z.object({
  classification: z.enum(FindingClass),
  requirementId: optionalId,
  description: requiredText(5000),
  rootCause: optionalText,
  dueDate: optionalDate,
});

/** Vragen uit de vragenlijst bij een bevinding (meerdere mogelijk); alleen vragen van deze audit. */
async function findingQuestionIds(auditId: string, formData: FormData): Promise<string[]> {
  const ids = [...new Set(formData.getAll("questionIds").map(String).filter(Boolean))].slice(0, 500);
  if (ids.length === 0) return [];
  const found = await prisma.auditQuestion.count({ where: { id: { in: ids }, auditId } });
  if (found !== ids.length) throw new UserError("Een gekozen vraag hoort niet bij deze audit.");
  return ids;
}

export async function createFinding(auditId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await loadAudit(auditId);
    const data = parseForm(findingSchema, formData);
    const questionIds = await findingQuestionIds(auditId, formData);
    if (data.requirementId)
      await assertRequirementsInScope(
        audit.norms.map((n) => n.id),
        [data.requirementId],
      );

    // Volgnummer binnen de audit; bij gelijktijdig toevoegen opnieuw proberen.
    let finding;
    for (let attempt = 0; attempt < 3 && !finding; attempt++) {
      try {
        finding = await prisma.$transaction(async (tx) => {
          const last = await tx.auditFinding.findFirst({ where: { auditId }, orderBy: { number: "desc" }, select: { number: true } });
          const created = await tx.auditFinding.create({
            data: { ...data, auditId, number: (last?.number ?? 0) + 1, questions: { connect: questionIds.map((id) => ({ id })) } },
          });
          if (data.requirementId) {
            // De eis op de checklist markeren als 'bevinding'.
            await tx.auditChecklistItem.upsert({
              where: { auditId_requirementId: { auditId, requirementId: data.requirementId } },
              update: { result: "FINDING" },
              create: { auditId, requirementId: data.requirementId, result: "FINDING" },
            });
          }
          return created;
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      }
    }
    if (!finding) throw new UserError("Opslaan mislukt door gelijktijdige wijziging. Probeer het opnieuw.");
    await logAudit({
      user,
      action: "CREATE",
      entityType: "AuditFinding",
      entityId: finding.id,
      summary: `Bevinding ${findingCode(audit.number, finding.number)} (${FINDING_CLASS_SHORT[finding.classification]}) vastgelegd`,
    });
    revalidateAudits(auditId);
  });
}

async function loadFinding(auditId: string, findingId: string) {
  const finding = await prisma.auditFinding.findFirst({
    where: { id: findingId, auditId },
    include: { audit: { include: { norms: { select: { id: true } } } }, actions: { select: { status: true, kind: true, rootCause: true } } },
  });
  if (!finding) throw new UserError("Bevinding niet gevonden.");
  return finding;
}

export async function updateFinding(auditId: string, findingId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const finding = await loadFinding(auditId, findingId);
    const data = parseForm(findingSchema, formData);
    const questionIds = await findingQuestionIds(auditId, formData);
    if (data.requirementId)
      await assertRequirementsInScope(
        finding.audit.norms.map((n) => n.id),
        [data.requirementId],
      );
    await prisma.auditFinding.update({ where: { id: findingId }, data: { ...data, questions: { set: questionIds.map((id) => ({ id })) } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditFinding",
      entityId: findingId,
      summary: `Bevinding ${findingCode(finding.audit.number, finding.number)} gewijzigd`,
      details: { ...data, dueDate: data.dueDate?.toISOString() ?? null, questionIds },
    });
    revalidateAudits(auditId);
  });
}

export async function setFindingStatus(auditId: string, findingId: string, status: FindingStatus): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const finding = await loadFinding(auditId, findingId);
    const parsed = z.enum(FindingStatus).parse(status);
    if (parsed === "CLOSED") {
      const problems = findingCloseProblems(finding);
      if (problems.length) throw new UserError(`Afhandelen kan nog niet: ${problems.join(" ")}`);
    }
    await prisma.auditFinding.update({ where: { id: findingId }, data: { status: parsed, closedAt: parsed === "CLOSED" ? new Date() : null } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditFinding",
      entityId: findingId,
      summary: `Bevinding ${findingCode(finding.audit.number, finding.number)} ${parsed === "CLOSED" ? "afgehandeld" : "heropend"}`,
    });
    revalidateAudits(auditId);
  });
}

export async function deleteFinding(auditId: string, findingId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const finding = await loadFinding(auditId, findingId);
    await prisma.auditFinding.delete({ where: { id: findingId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "AuditFinding",
      entityId: findingId,
      summary: `Bevinding ${findingCode(finding.audit.number, finding.number)} verwijderd`,
    });
    revalidateAudits(auditId);
    redirect(`/audits/${auditId}`);
  });
}

const findingActionSchema = z.object({
  title: requiredText(300),
  kind: z.enum(["CORRECTION", "CORRECTIVE", "IMPROVEMENT"]).default("CORRECTIVE"),
  rootCause: optionalText,
  description: optionalText,
  ownerId: optionalId,
  deadline: optionalDate,
  priority: z.enum(ActionPriority).default("MEDIUM"),
});

/** Corrigerende maatregel als actie, gekoppeld aan de bevinding (bron: Audit). */
export async function createFindingAction(auditId: string, findingId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("actions.create");
    const finding = await loadFinding(auditId, findingId);
    const parsed = parseForm(findingActionSchema, formData);
    // De oorzaak vul je later in bij de actie (bij het aanmaken is die vaak nog niet bekend); een oorzaak die vroeger bij de
    // bevinding is ingevuld wordt overgenomen.
    const data = { ...parsed, rootCause: parsed.rootCause ?? (parsed.kind === "CORRECTIVE" ? finding.rootCause : null) };
    const action = await prisma.action.create({
      data: {
        ...data,
        source: "AUDIT",
        findingId,
        createdById: user.id,
        locationId: finding.audit.locationId,
        disciplineId: finding.audit.disciplineId,
        requirements: finding.requirementId ? { connect: [{ id: finding.requirementId }] } : undefined,
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Action",
      entityId: action.id,
      summary: `Actie #${action.number} aangemaakt vanuit bevinding ${findingCode(finding.audit.number, finding.number)}`,
    });
    revalidateAudits(auditId);
    revalidatePath("/acties");
  });
}

const requirementTextSchema = z.object({ title: requiredText(300), description: optionalText });

/**
 * Tekst van een normeis wijzigen vanuit de checklist van een audit (titel en omschrijving/auditvraag). Het is de tekst van de
 * norm zelf, dus geldt voor elke audit met deze eis; paragraafnummer en plek in de boom wijzig je in Normenbeheer.
 */
export async function updateChecklistRequirement(auditId: string, requirementId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const data = parseForm(requirementTextSchema, formData);
    const item = await prisma.auditChecklistItem.findFirst({
      where: { auditId, requirementId },
      select: { requirement: { select: { normId: true, clause: true, title: true, description: true } } },
    });
    if (!item) throw new UserError("Deze eis staat niet (meer) op de checklist van deze audit.");
    await prisma.normRequirement.update({ where: { id: requirementId }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `Tekst van eis ${item.requirement.clause} gewijzigd (vanuit de checklist van een audit)`,
      details: { before: { title: item.requirement.title, description: item.requirement.description }, after: data },
    });
    revalidatePath("/audits", "layout");
    revalidatePath(`/normen/${item.requirement.normId}`, "layout");
    redirect(`/audits/${auditId}#checklist`);
  });
}

/** Eén veld van een checklistregel (normeis) direct opslaan: resultaat of toelichting. */
export async function saveChecklistItemField(auditId: string, itemId: string, field: "result" | "notes", value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const item = await prisma.auditChecklistItem.findFirst({ where: { id: itemId, auditId }, select: { requirement: { select: { clause: true } } } });
    if (!item) throw new UserError("Deze checklistregel bestaat niet meer. Ververs de pagina.");
    let data: { result: ChecklistResult } | { notes: string | null };
    if (field === "result") {
      if (!(Object.values(ChecklistResult) as string[]).includes(value)) throw new UserError("Kies een resultaat.");
      data = { result: value as ChecklistResult };
    } else if (field === "notes") {
      data = {
        notes:
          String(value ?? "")
            .trim()
            .slice(0, 5000) || null,
      };
    } else throw new UserError("Onbekend veld.");
    await prisma.auditChecklistItem.update({ where: { id: itemId }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `Checklist eis ${item.requirement.clause}: ${field === "result" ? `resultaat ${value}` : "toelichting"} opgeslagen`,
    });
    revalidateAudits(auditId);
  });
}
