"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ObjectiveCategory, ObjectiveStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission, requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { canEditObjectiveReview, canReviewObjective } from "@/lib/rbac";
import { diffFields } from "@/lib/audit-diff";
import { optionalDate, optionalId, optionalText, parseForm, requiredText } from "@/lib/forms";
import { addMonths } from "@/lib/compliance";
import { disciplineMap } from "@/lib/masterdata";
import { OBJECTIVE_STATUS_LABEL } from "@/lib/labels";
import {
  objectiveDisplayCode,
  objectiveStateFromReviews,
  reviewProblem,
  smartCheck,
  type SmartInput,
  matchNorms,
  numberFromText,
  parseNumber,
  parseObjectiveCategory,
  parseObjectiveStatus,
} from "@/lib/objectives";
import type { ImportResult, ImportRow } from "@/lib/spreadsheet-import";

function revalidate(id?: string) {
  revalidatePath("/doelstellingen", "layout");
  if (id) revalidatePath(`/doelstellingen/${id}`);
  revalidatePath("/");
  revalidatePath("/acties", "layout");
}

const optionalNumber = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = parseNumber(v);
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "Vul een getal in" });
      return z.NEVER;
    }
    return n;
  });

const objectiveSchema = z.object({
  title: requiredText(300),
  description: optionalText,
  category: z.enum(ObjectiveCategory),
  indicator: optionalText,
  acceptance: optionalText,
  feasibility: optionalText,
  baselineText: optionalText,
  targetText: optionalText,
  unit: optionalText,
  baselineValue: optionalNumber,
  targetValue: optionalNumber,
  startDate: optionalDate,
  deadline: optionalDate,
  termText: optionalText,
  ownerId: optionalId,
  ownerText: optionalText,
  disciplineId: optionalId,
  reductionTargetId: optionalId,
  reviewIntervalMonths: z.coerce.number().int().min(1).max(24).default(3),
  externalRef: optionalText,
  normIds: z.array(z.string().min(1)).max(50),
  requirementIds: z.array(z.string().min(1)).max(500),
});

/** Een doelstelling moet SMART zijn; anders een duidelijke melding met wat er ontbreekt. */
function assertSmart(data: SmartInput) {
  const check = smartCheck(data);
  if (!check.ok) throw new UserError(`De doelstelling is nog niet SMART. Vul nog in: ${check.missing.join("; ")}.`);
}

export async function createObjective(formData: FormData): Promise<ActionResult> {
  let id = "";
  const r = await safeAction(async () => {
    const user = await requirePermission("objectives.edit");
    const { normIds, requirementIds, ...data } = parseForm(objectiveSchema, formData, ["normIds", "requirementIds"]);
    assertSmart(data);
    const o = await prisma.objective.create({
      data: {
        ...data,
        createdById: user.id,
        nextReviewDate: addMonths(data.startDate ?? new Date(), data.reviewIntervalMonths),
        norms: { connect: normIds.map((n) => ({ id: n })) },
        requirements: { connect: requirementIds.map((n) => ({ id: n })) },
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Objective",
      entityId: o.id,
      summary: `Doelstelling ${objectiveDisplayCode(o)} "${o.title}" aangemaakt`,
    });
    id = o.id;
    revalidate();
  });
  if (r?.error) return r;
  redirect(`/doelstellingen/${id}`);
}

export async function updateObjective(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("objectives.edit");
    const { normIds, requirementIds, ...data } = parseForm(objectiveSchema.extend({ active: z.literal("on").optional() }), formData, [
      "normIds",
      "requirementIds",
    ]);
    const { active, ...rest } = data;
    assertSmart(rest);
    const o = await prisma.objective.update({
      where: { id },
      data: {
        ...rest,
        active: active === "on",
        norms: { set: normIds.map((n) => ({ id: n })) },
        requirements: { set: requirementIds.map((n) => ({ id: n })) },
      },
    });
    await logAudit({ user, action: "UPDATE", entityType: "Objective", entityId: id, summary: `Doelstelling ${objectiveDisplayCode(o)} gewijzigd` });
    revalidate(id);
  });
}

export async function deleteObjective(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("objectives.edit");
    const o = await prisma.objective.findUnique({ where: { id }, include: { _count: { select: { reviews: true, actions: true } } } });
    if (!o) throw new UserError("Doelstelling niet gevonden.");
    if (o._count.reviews || o._count.actions)
      throw new UserError("Deze doelstelling heeft beoordelingen of acties (bewijs). Zet hem op 'vervallen' of 'niet actief' in plaats van verwijderen.");
    await prisma.objective.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Objective", entityId: id, summary: `Doelstelling ${objectiveDisplayCode(o)} verwijderd` });
    revalidate();
    redirect("/doelstellingen");
  });
}

const reviewSchema = z.object({
  date: optionalDate,
  status: z.enum(ObjectiveStatus).refine((s) => s !== "NOT_ASSESSED", "Kies een status"),
  currentValue: optionalNumber,
  progressPct: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Math.max(0, Math.min(100, Math.round(Number(v) || 0))) : null)),
  explanation: optionalText,
});

/** Voortgang beoordelen: legt de status vast (historie); de meest recente beoordeling bepaalt de actuele status. */
export async function reviewObjective(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requireUser();
    const o = await prisma.objective.findUnique({ where: { id } });
    if (!o) throw new UserError("Doelstelling niet gevonden.");
    if (!canReviewObjective(user, o)) throw new UserError("Alleen QHSE of de eigenaar kan de voortgang beoordelen.");
    const data = parseForm(reviewSchema, formData);
    const date = data.date ?? new Date();
    const problem = reviewProblem({ status: data.status, date, explanation: data.explanation });
    if (problem) throw new UserError(problem);
    await prisma.objectiveReview.create({
      data: {
        objectiveId: id,
        date,
        status: data.status,
        currentValue: data.currentValue,
        progressPct: data.progressPct,
        explanation: data.explanation,
        userId: user.id,
      },
    });
    await recalcObjective(id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Objective",
      entityId: id,
      summary: `Doelstelling ${objectiveDisplayCode(o)} beoordeeld: ${OBJECTIVE_STATUS_LABEL[data.status].toLowerCase()}`,
    });
    revalidate(id);
  });
}

/** Status, gemeten waarde en beoordelingsdata van de doelstelling opnieuw uit de (overgebleven) beoordelingen. */
async function recalcObjective(id: string) {
  const o = await prisma.objective.findUniqueOrThrow({
    where: { id },
    select: {
      reviewIntervalMonths: true,
      startDate: true,
      createdAt: true,
      reviews: { select: { date: true, createdAt: true, status: true, currentValue: true } },
    },
  });
  const state = objectiveStateFromReviews(o.reviews, o);
  await prisma.objective.update({ where: { id }, data: state });
  return state;
}

const REVIEW_LABELS = { date: "Datum", status: "Status", currentValue: "Gemeten waarde", progressPct: "Voortgang %", explanation: "Toelichting" };

async function loadEditableReview(reviewId: string) {
  const user = await requireUser();
  const review = await prisma.objectiveReview.findUnique({ where: { id: reviewId }, include: { objective: true } });
  if (!review) throw new UserError("Beoordeling niet gevonden.");
  if (!canEditObjectiveReview(user, review.objective, review)) throw new UserError("Alleen QHSE of degene die de beoordeling vastlegde kan hem wijzigen.");
  return { user, review, o: review.objective };
}

export async function updateObjectiveReview(reviewId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const { user, review, o } = await loadEditableReview(reviewId);
    const data = parseForm(reviewSchema, formData);
    const after = { ...data, date: data.date ?? review.date };
    const problem = reviewProblem({ status: after.status, date: after.date, explanation: after.explanation });
    if (problem) throw new UserError(problem);
    const changes = diffFields(
      { ...review, status: OBJECTIVE_STATUS_LABEL[review.status] },
      { ...after, status: OBJECTIVE_STATUS_LABEL[after.status] },
      REVIEW_LABELS,
    );
    if (changes.length === 0) redirect(`/doelstellingen/${o.id}#beoordelingen`);
    await prisma.objectiveReview.update({
      where: { id: reviewId },
      data: { date: after.date, status: after.status, currentValue: after.currentValue, progressPct: after.progressPct, explanation: after.explanation },
    });
    const state = await recalcObjective(o.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Objective",
      entityId: o.id,
      summary: `Beoordeling van doelstelling ${objectiveDisplayCode(o)} gewijzigd; status nu ${OBJECTIVE_STATUS_LABEL[state.status].toLowerCase()}`,
      details: { reviewId, changes },
    });
    revalidate(o.id);
    redirect(`/doelstellingen/${o.id}#beoordelingen`);
  });
}

export async function deleteObjectiveReview(reviewId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { user, review, o } = await loadEditableReview(reviewId);
    await prisma.objectiveReview.delete({ where: { id: reviewId } });
    const state = await recalcObjective(o.id);
    await logAudit({
      user,
      action: "DELETE",
      entityType: "Objective",
      entityId: o.id,
      summary: `Beoordeling van ${review.date.toISOString().slice(0, 10)} (${OBJECTIVE_STATUS_LABEL[review.status].toLowerCase()}) bij doelstelling ${objectiveDisplayCode(o)} verwijderd; status nu ${OBJECTIVE_STATUS_LABEL[state.status].toLowerCase()}`,
      details: {
        reviewId,
        removed: {
          date: review.date,
          status: review.status,
          currentValue: review.currentValue?.toString() ?? null,
          progressPct: review.progressPct,
          explanation: review.explanation,
        },
      },
    });
    revalidate(o.id);
    redirect(`/doelstellingen/${o.id}#beoordelingen`);
  });
}

const actionSchema = z.object({ title: requiredText(300), ownerId: optionalId, ownerText: optionalText, deadline: optionalDate });

export async function createObjectiveAction(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("actions.create");
    const o = await prisma.objective.findUnique({ where: { id }, include: { requirements: { select: { id: true } } } });
    if (!o) throw new UserError("Doelstelling niet gevonden.");
    const data = parseForm(actionSchema, formData);
    const a = await prisma.action.create({
      data: {
        ...data,
        source: "OBJECTIVE",
        kind: "IMPROVEMENT",
        objectiveId: id,
        disciplineId: o.disciplineId,
        createdById: user.id,
        requirements: { connect: o.requirements },
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Action",
      entityId: a.id,
      summary: `Actie #${a.number} "${a.title}" bij doelstelling ${objectiveDisplayCode(o)}`,
    });
    revalidate(id);
  });
}

// ── Import ────────────────────────────────────────────────────

const txt = (max: number) => z.string().trim().max(max).optional();
const importRowSchema = z.object({
  rowNumber: z.number().int().min(1),
  externalRef: txt(100),
  title: z.string().trim().min(1).max(2000),
  category: txt(200),
  indicator: txt(5000),
  baselineText: txt(500),
  targetText: txt(500),
  owner: txt(200),
  deadline: txt(100),
  discipline: txt(200),
  status: txt(200),
  explanation: txt(5000),
  description: txt(5000),
  acceptance: txt(2000),
  feasibility: txt(5000),
  unit: txt(50),
  baselineValue: txt(100),
  targetValue: txt(100),
  startDate: txt(100),
  reviewInterval: txt(10),
  norms: txt(500),
});

function parseDateText(v: string | undefined): Date | null {
  if (!v) return null;
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const nl = v.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (nl) return new Date(Date.UTC(+nl[3], +nl[2] - 1, +nl[1]));
  const y = v.match(/^(20\d{2})$/);
  if (y) return new Date(Date.UTC(+y[1], 11, 31));
  return null;
}

/** Doelstellingen inlezen (bijv. uit de managementreview of een eigen lijst). Bijwerken op nummer, anders op titel. */
export async function importObjectives(rowsInput: ImportRow[], options: { updateExisting: boolean }): Promise<ImportResult> {
  try {
    const user = await requirePermission("objectives.edit");
    if (!Array.isArray(rowsInput) || rowsInput.length === 0) return { error: "Geen regels om te importeren." };
    if (rowsInput.length > 2000) return { error: "Maximaal 2000 regels per import." };
    const key = (s: string) => s.trim().toLowerCase();
    const [disciplines, users, norms] = await Promise.all([
      prisma.discipline.findMany({ select: { id: true, name: true, aliases: true } }),
      prisma.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true } }),
      prisma.norm.findMany({ where: { active: true }, select: { id: true, code: true, name: true } }),
    ]);
    const discMap = disciplineMap(disciplines);
    const userMap = new Map(users.flatMap((u) => [[key(u.name), u.id] as const, [key(u.email), u.id] as const]));
    const warnings: string[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let notSmart = 0;
    for (const input of rowsInput) {
      const p = importRowSchema.safeParse(input);
      if (!p.success) {
        skipped++;
        continue;
      }
      const r = p.data;
      const title = r.title.length > 300 ? `${r.title.slice(0, 297)}…` : r.title;
      const deadline = parseDateText(r.deadline);
      const ownerId = r.owner ? userMap.get(key(r.owner)) : undefined;
      const status = r.status ? parseObjectiveStatus(r.status) : null;
      if (r.status && !status) warnings.push(`Rij ${r.rowNumber}: status "${r.status}" niet herkend — niet overgenomen`);
      const baselineValue = r.baselineValue ? parseNumber(r.baselineValue) : numberFromText(r.baselineText);
      const targetValue = r.targetValue ? parseNumber(r.targetValue) : numberFromText(r.targetText);
      const interval = r.reviewInterval ? Number.parseInt(r.reviewInterval, 10) : NaN;
      const normMatch = matchNorms(r.norms, norms);
      if (normMatch.unknown.length) warnings.push(`Rij ${r.rowNumber}: norm(en) niet gevonden: ${normMatch.unknown.join(", ")}`);
      const discipline = r.discipline ? discMap.get(key(r.discipline)) : undefined;
      if (r.discipline && !discipline) warnings.push(`Rij ${r.rowNumber}: bedrijfsonderdeel "${r.discipline}" niet gevonden — bedrijfsbreed`);
      const values = {
        externalRef: r.externalRef,
        description: r.description,
        acceptance: r.acceptance,
        feasibility: r.feasibility,
        unit: r.unit,
        startDate: parseDateText(r.startDate) ?? undefined,
        reviewIntervalMonths: interval >= 1 && interval <= 24 ? interval : undefined,
        title,
        category: (r.category ? parseObjectiveCategory(r.category) : null) ?? parseObjectiveCategory(`${r.title} ${r.indicator ?? ""}`) ?? undefined,
        indicator: r.indicator,
        baselineText: r.baselineText,
        targetText: r.targetText,
        baselineValue: baselineValue ?? undefined,
        targetValue: targetValue ?? undefined,
        deadline: deadline ?? undefined,
        termText: r.deadline && !deadline ? r.deadline : undefined,
        ownerId,
        ownerText: r.owner && !ownerId ? r.owner : undefined,
        disciplineId: discipline,
      };
      const normLink = normMatch.ids.length ? { norms: { connect: normMatch.ids.map((id) => ({ id })) } } : {};
      const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Prisma.ObjectiveUncheckedUpdateInput;
      const existing = options.updateExisting
        ? r.externalRef
          ? await prisma.objective.findUnique({ where: { externalRef: r.externalRef } })
          : await prisma.objective.findFirst({ where: { title: { equals: title, mode: "insensitive" } } })
        : null;
      try {
        const obj = existing
          ? await prisma.objective.update({ where: { id: existing.id }, data: { ...data, ...normLink } })
          : await prisma.objective.create({
              data: {
                ...(data as Prisma.ObjectiveUncheckedCreateInput),
                title,
                category: (values.category ?? "OTHER") as ObjectiveCategory,
                createdById: user.id,
                nextReviewDate: addMonths(values.startDate ?? new Date(), values.reviewIntervalMonths ?? 3),
                ...normLink,
              },
            });
        if (existing) updated++;
        else created++;
        if (!smartCheck(obj).ok) notSmart++;
        if (status && status !== obj.status) {
          const now = new Date();
          await prisma.objectiveReview.create({
            data: { objectiveId: obj.id, date: now, status, explanation: r.explanation ?? "Overgenomen uit import", userId: user.id },
          });
          await prisma.objective.update({
            where: { id: obj.id },
            data: { status, lastReviewDate: now, nextReviewDate: FINAL.includes(status) ? null : addMonths(now, obj.reviewIntervalMonths) },
          });
        }
      } catch (err) {
        skipped++;
        console.error("[import] doelstelling mislukt", err);
        warnings.push(`Rij ${r.rowNumber}: opslaan mislukt — overgeslagen`);
      }
    }
    if (notSmart) warnings.unshift(`${notSmart} doelstelling(en) zijn nog niet SMART (zie het kenmerk in de lijst) — vul die aan op de detailpagina.`);
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Objective",
      summary: `Import doelstellingen: ${created} nieuw, ${updated} bijgewerkt, ${skipped} overgeslagen`,
      details: { warnings: warnings.slice(0, 200) },
    });
    revalidate();
    return { created, updated, skipped, warnings };
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    console.error("[import] doelstellingen", err);
    return { error: "Import mislukt." };
  }
}
const FINAL: ObjectiveStatus[] = ["ACHIEVED", "NOT_ACHIEVED", "PARTIAL", "CANCELLED"];
