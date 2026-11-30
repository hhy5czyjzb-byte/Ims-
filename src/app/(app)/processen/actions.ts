"use server";

import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ProcessStepType, RaciType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { processProblems, type FlowStep } from "@/lib/process-flow";
import { buildProcessSnapshot, nextProcessVersion } from "@/lib/process-version";
import { logAudit } from "@/lib/audit";
import { optionalId, optionalText, parseForm, requiredText } from "@/lib/forms";

const processSchema = z.object({
  name: requiredText(200),
  code: optionalText,
  description: optionalText,
  purpose: optionalText,
  input: optionalText,
  output: optionalText,
  disciplineId: optionalId,
  ownerId: optionalId,
  sortOrder: z.coerce.number().int().default(0),
});

function revalidateProcess(id?: string) {
  revalidatePath("/processen");
  if (id) revalidatePath(`/processen/${id}`);
}

/** Na elke wijziging: een vrijgegeven proces wordt weer concept (tot QHSE opnieuw vrijgeeft). */
async function processChanged(id: string) {
  await prisma.process.updateMany({ where: { id, status: "RELEASED" }, data: { status: "CONCEPT" } });
  revalidateProcess(id);
}

export async function createProcess(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(processSchema, formData);
    const process = await prisma.process.create({ data });
    await logAudit({ user, action: "CREATE", entityType: "Process", entityId: process.id, summary: `Proces "${process.name}" aangemaakt` });
    revalidateProcess();
    redirect(`/processen/${process.id}?bewerken=1`);
  });
}

export async function updateProcess(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(processSchema, formData);
    await prisma.process.update({ where: { id }, data });
    await logAudit({ user, action: "UPDATE", entityType: "Process", entityId: id, summary: `Proces "${data.name}" gewijzigd`, details: { ...data } });
    await processChanged(id);
  });
}

export async function deleteProcess(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const p = await prisma.process.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Process", entityId: id, summary: `Proces "${p.name}" verwijderd` });
    revalidateProcess();
    redirect("/processen");
  });
}

const linksSchema = z.object({
  documentIds: z.array(z.string().min(1)).max(500),
  requirementIds: z.array(z.string().min(1)).max(2000),
});

export async function setProcessLinks(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const { documentIds, requirementIds } = parseForm(linksSchema, formData, ["documentIds", "requirementIds"]);
    await prisma.process.update({
      where: { id },
      data: {
        documents: { set: documentIds.map((d) => ({ id: d })) },
        requirements: { set: requirementIds.map((r) => ({ id: r })) },
      },
    });
    await logAudit({ user, action: "UPDATE", entityType: "Process", entityId: id, summary: "Koppelingen gewijzigd", details: { documentIds, requirementIds } });
    await processChanged(id);
    revalidatePath("/normen", "layout");
  });
}

// ── Processtappen ─────────────────────────────────────────────

const stepSchema = z.object({
  name: requiredText(200),
  type: z.enum(ProcessStepType).default("ACTIVITY"),
  description: optionalText,
  term: optionalText,
  // Alleen een pad binnen de app (bijv. "/meldingen"), geen externe adressen.
  imsLink: optionalText.refine((v) => !v || /^\/(?!\/)[^\s\\]*$/.test(v), "Vul een scherm in het IMS in dat begint met /, bijv. /meldingen."),
});

export async function createStep(processId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(stepSchema, formData);
    const last = await prisma.processStep.findFirst({
      where: { processId },
      orderBy: [{ sortOrder: "desc" }, { createdAt: "desc" }],
      include: { _count: { select: { transitionsOut: true } } },
    });
    const step = await prisma.processStep.create({ data: { ...data, processId, sortOrder: (last?.sortOrder ?? 0) + 10 } });
    // De vorige laatste stap (een activiteit) had nog geen vervolg: die meteen aan de nieuwe stap koppelen. Een beslissing
    // niet: die krijgt overgangen met een label (Ja / Nee), die kiest QHSE zelf.
    if (last && last.type === "ACTIVITY" && last._count.transitionsOut === 0) {
      await prisma.processStepTransition.create({ data: { fromStepId: last.id, toStepId: step.id } });
    }
    await logAudit({ user, action: "CREATE", entityType: "ProcessStep", entityId: step.id, summary: `Stap "${step.name}" toegevoegd` });
    await processChanged(processId);
    redirect(`/processen/${processId}?bewerken=1&wijzig=${step.id}#stap-${step.id}`);
  });
}

export async function updateStep(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(stepSchema, formData);
    await prisma.processStep.update({ where: { id: stepId, processId }, data });
    await logAudit({ user, action: "UPDATE", entityType: "ProcessStep", entityId: stepId, summary: `Stap "${data.name}" gewijzigd` });
    await processChanged(processId);
  });
}

export async function moveStep(processId: string, stepId: string, direction: "up" | "down"): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const steps = await prisma.processStep.findMany({ where: { processId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    const idx = steps.findIndex((s) => s.id === stepId);
    const swap = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swap < 0 || swap >= steps.length) return;
    [steps[idx], steps[swap]] = [steps[swap], steps[idx]];
    // Hernummer alle stappen (10, 20, 30…) zodat de volgorde altijd eenduidig is.
    await prisma.$transaction(steps.map((s, i) => prisma.processStep.update({ where: { id: s.id }, data: { sortOrder: (i + 1) * 10 } })));
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ProcessStep",
      entityId: stepId,
      summary: `Stap verplaatst (${direction === "up" ? "omhoog" : "omlaag"})`,
    });
    await processChanged(processId);
  });
}

export async function deleteStep(processId: string, stepId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const s = await prisma.processStep.delete({ where: { id: stepId, processId } });
    await logAudit({ user, action: "DELETE", entityType: "ProcessStep", entityId: stepId, summary: `Stap "${s.name}" verwijderd` });
    await processChanged(processId);
    redirect(`/processen/${processId}?bewerken=1`);
  });
}

export async function setStepLinks(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const { documentIds, requirementIds } = parseForm(linksSchema, formData, ["documentIds", "requirementIds"]);
    await prisma.processStep.update({
      where: { id: stepId, processId },
      data: {
        documents: { set: documentIds.map((d) => ({ id: d })) },
        requirements: { set: requirementIds.map((r) => ({ id: r })) },
      },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ProcessStep",
      entityId: stepId,
      summary: "Koppelingen gewijzigd",
      details: { documentIds, requirementIds },
    });
    await processChanged(processId);
    revalidatePath("/normen", "layout");
  });
}

// ── RACI ──────────────────────────────────────────────────────

const raciSchema = z
  .object({
    type: z.enum(RaciType),
    assignee: requiredText(100), // "f:<functieId>" of "u:<userId>"
    note: optionalText,
  })
  .transform((v) => ({
    type: v.type,
    note: v.note,
    jobFunctionId: v.assignee.startsWith("f:") ? v.assignee.slice(2) : null,
    userId: v.assignee.startsWith("u:") ? v.assignee.slice(2) : null,
  }))
  .refine((v) => v.jobFunctionId || v.userId, { message: "Kies een functie of persoon" });

export async function addRaci(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(raciSchema, formData);
    const step = await prisma.processStep.findFirst({ where: { id: stepId, processId }, include: { raci: true } });
    if (!step) throw new UserError("Processtap niet gevonden.");
    if (data.type === "A" && step.raci.some((r) => r.type === "A")) {
      throw new UserError("Er kan maar één Accountable (eindverantwoordelijke) per processtap zijn.");
    }
    if (step.raci.some((r) => r.type === data.type && r.jobFunctionId === data.jobFunctionId && r.userId === data.userId)) {
      throw new UserError("Deze toewijzing bestaat al.");
    }
    const raci = await prisma.raciAssignment.create({ data: { ...data, stepId } });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "RaciAssignment",
      entityId: raci.id,
      summary: `RACI ${data.type} toegevoegd aan stap "${step.name}"`,
    });
    await processChanged(processId);
  });
}

export async function removeRaci(processId: string, raciId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const raci = await prisma.raciAssignment.findUnique({ where: { id: raciId }, include: { step: true } });
    if (!raci || raci.step.processId !== processId) throw new UserError("RACI-toewijzing niet gevonden.");
    await prisma.raciAssignment.delete({ where: { id: raciId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "RaciAssignment",
      entityId: raciId,
      summary: `RACI ${raci.type} verwijderd van stap "${raci.step.name}"`,
    });
    await processChanged(processId);
  });
}

// ── RACI als matrix per stap ──────────────────────────────────

const raciMatrixSchema = z.object({
  R: z.array(z.string().min(1)).max(100),
  A: z.string().trim().default(""),
  C: z.array(z.string().min(1)).max(100),
  I: z.array(z.string().min(1)).max(100),
});

/**
 * RACI van een stap in één keer opslaan (functies als rollen): R één of meer, A precies één, C en I nul of meer.
 * Toewijzingen aan personen blijven staan; een A bij een persoon vervalt als er hier een A is gekozen (precies één A).
 */
export async function saveStepRaci(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(raciMatrixSchema, formData, ["R", "C", "I"]);
    const step = await prisma.processStep.findFirst({ where: { id: stepId, processId }, include: { raci: true } });
    if (!step) throw new UserError("Processtap niet gevonden.");
    if (!data.A) throw new UserError("Kies precies één A (eindverantwoordelijke) voor deze stap.");
    if (!data.R.length) throw new UserError("Kies minstens één R (wie voert de stap uit).");
    const wanted = new Set([...data.R.map((f) => `R:${f}`), `A:${data.A}`, ...data.C.map((f) => `C:${f}`), ...data.I.map((f) => `I:${f}`)]);
    const ids = [...new Set([...data.R, data.A, ...data.C, ...data.I])];
    const known = await prisma.jobFunction.count({ where: { id: { in: ids } } });
    if (known !== ids.length) throw new UserError("Onbekende rol gekozen. Vernieuw de pagina en probeer het opnieuw.");
    const existing = step.raci.filter((r) => r.jobFunctionId);
    const has = new Set(existing.map((r) => `${r.type}:${r.jobFunctionId}`));
    const remove = [
      ...existing.filter((r) => !wanted.has(`${r.type}:${r.jobFunctionId}`)).map((r) => r.id),
      ...step.raci.filter((r) => r.userId && r.type === "A").map((r) => r.id),
    ];
    const add = [...wanted].filter((k) => !has.has(k)).map((k) => ({ type: k.slice(0, 1) as RaciType, jobFunctionId: k.slice(2), stepId }));
    await prisma.$transaction([
      prisma.raciAssignment.deleteMany({ where: { id: { in: remove } } }),
      prisma.raciAssignment.createMany({ data: add }),
      prisma.processStep.update({ where: { id: stepId }, data: { updatedAt: new Date() } }),
    ]);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ProcessStep",
      entityId: stepId,
      summary: `RACI van stap "${step.name}" opgeslagen`,
      details: { R: data.R, A: data.A, C: data.C, I: data.I },
    });
    await processChanged(processId);
  });
}

// ── Overgangen in het processchema ───────────────────────────

const transitionSchema = z.object({
  toStepId: requiredText(100),
  label: optionalText.refine((v) => !v || v.length <= 60, "Label is te lang (max. 60 tekens)."),
});

export async function addTransition(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const data = parseForm(transitionSchema, formData);
    const [from, to] = await Promise.all([
      prisma.processStep.findFirst({ where: { id: stepId, processId }, include: { transitionsOut: true } }),
      prisma.processStep.findFirst({ where: { id: data.toStepId, processId } }),
    ]);
    if (!from || !to) throw new UserError("Processtap niet gevonden.");
    if (from.id === to.id) throw new UserError("Een stap kan niet naar zichzelf verwijzen.");
    if (from.type === "END") throw new UserError("Dit is een einde-stap: die heeft geen vervolg. Maak er eerst een activiteit of beslissing van.");
    if (from.type === "DECISION" && !data.label) throw new UserError("Een beslissing heeft bij elke overgang een label nodig, bijv. Ja of Nee.");
    if (from.transitionsOut.some((t) => t.toStepId === to.id)) throw new UserError("Deze overgang bestaat al.");
    const t = await prisma.processStepTransition.create({
      data: { fromStepId: from.id, toStepId: to.id, label: data.label, sortOrder: from.transitionsOut.length },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "ProcessStepTransition",
      entityId: t.id,
      summary: `Overgang "${from.name}" → "${to.name}"${data.label ? ` (${data.label})` : ""} toegevoegd`,
    });
    await processChanged(processId);
  });
}

export async function removeTransition(processId: string, transitionId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const t = await prisma.processStepTransition.findUnique({ where: { id: transitionId }, include: { fromStep: true, toStep: true } });
    if (!t || t.fromStep.processId !== processId) throw new UserError("Overgang niet gevonden.");
    await prisma.processStepTransition.delete({ where: { id: transitionId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "ProcessStepTransition",
      entityId: transitionId,
      summary: `Overgang "${t.fromStep.name}" → "${t.toStep.name}" verwijderd`,
    });
    await processChanged(processId);
  });
}

// ── Eenvoudig bewerken: één stap in één formulier ─────────────

const simpleStepSchema = z.object({
  name: requiredText(200),
  type: z.enum(ProcessStepType),
  description: optionalText,
  term: optionalText,
  imsLink: stepSchema.shape.imsLink,
  manageTransitions: z.string().optional(),
  next: optionalText,
  extraTo: optionalText,
  extraLabel: optionalText,
  yesTo: optionalText,
  noTo: optionalText,
  A: optionalText,
  R: z.array(z.string().min(1)).max(100),
  C: z.array(z.string().min(1)).max(100),
  I: z.array(z.string().min(1)).max(100),
});

/**
 * Eén stap opslaan vanuit het eenvoudige formulier: naam, soort, omschrijving, termijn, vervolg (activiteit: daarna + een
 * eventuele extra vertakking; vraag: Ja / Nee) en de rollen (A één keuze, R/C/I vinkjes; functies). Toewijzingen aan
 * personen en toelichtingen blijven staan. Vertakkingen die dit formulier niet kan tonen (`manageTransitions` leeg)
 * blijven ongewijzigd; die beheer je onder "Uitgebreid".
 */
export async function saveStepSimple(processId: string, stepId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.edit");
    const d = parseForm(simpleStepSchema, formData, ["R", "C", "I"]);
    const step = await prisma.processStep.findFirst({ where: { id: stepId, processId }, include: { raci: true } });
    if (!step) throw new UserError("Processtap niet gevonden.");
    const stepIds = new Set((await prisma.processStep.findMany({ where: { processId }, select: { id: true } })).map((x) => x.id));

    // Vervolg bepalen en controleren.
    const manage = d.manageTransitions === "1";
    const transitions: { toStepId: string; label: string | null }[] = [];
    if (manage) {
      if (d.type === "DECISION") {
        if (!d.yesTo || !d.noTo) throw new UserError("Kies bij een vraag waar het bij Ja en waar het bij Nee naartoe gaat.");
        if (d.yesTo === d.noTo) throw new UserError("Ja en Nee gaan naar dezelfde stap; kies twee verschillende stappen.");
        transitions.push({ toStepId: d.yesTo, label: "Ja" }, { toStepId: d.noTo, label: "Nee" });
      } else if (d.type === "ACTIVITY") {
        if (d.next) transitions.push({ toStepId: d.next, label: null });
        if (d.extraTo && !d.extraLabel) throw new UserError("Geef de extra vertakking een naam, bijv. 'Meldplicht'.");
        if (d.extraLabel && !d.extraTo) throw new UserError("Kies naar welke stap de extra vertakking gaat.");
        if (d.extraTo) {
          if (d.extraTo === d.next) throw new UserError("De extra vertakking gaat naar dezelfde stap als 'Daarna'; kies een andere stap.");
          transitions.push({ toStepId: d.extraTo, label: d.extraLabel! });
        }
      }
      for (const t of transitions) {
        if (t.toStepId === stepId) throw new UserError("Een stap kan niet naar zichzelf gaan.");
        if (!stepIds.has(t.toStepId)) throw new UserError("Onbekende vervolgstap. Vernieuw de pagina en probeer het opnieuw.");
      }
    }

    // Rollen (functies).
    const ids = [...new Set([...d.R, ...(d.A ? [d.A] : []), ...d.C, ...d.I])];
    if (ids.length && (await prisma.jobFunction.count({ where: { id: { in: ids } } })) !== ids.length) {
      throw new UserError("Onbekende rol gekozen. Vernieuw de pagina en probeer het opnieuw.");
    }
    const wanted = new Set([...d.R.map((f) => `R:${f}`), ...(d.A ? [`A:${d.A}`] : []), ...d.C.map((f) => `C:${f}`), ...d.I.map((f) => `I:${f}`)]);
    const fnRaci = step.raci.filter((r) => r.jobFunctionId);
    const has = new Set(fnRaci.map((r) => `${r.type}:${r.jobFunctionId}`));
    const removeRaciIds = [
      ...fnRaci.filter((r) => !wanted.has(`${r.type}:${r.jobFunctionId}`)).map((r) => r.id),
      ...(d.A ? step.raci.filter((r) => r.userId && r.type === "A").map((r) => r.id) : []),
    ];
    const addRaciRows = [...wanted].filter((k) => !has.has(k)).map((k) => ({ stepId, type: k.slice(0, 1) as RaciType, jobFunctionId: k.slice(2) }));

    await prisma.$transaction([
      prisma.processStep.update({
        where: { id: stepId },
        data: { name: d.name, type: d.type, description: d.description ?? null, term: d.term ?? null, imsLink: d.imsLink ?? null },
      }),
      prisma.raciAssignment.deleteMany({ where: { id: { in: removeRaciIds } } }),
      prisma.raciAssignment.createMany({ data: addRaciRows }),
      ...(manage
        ? [
            prisma.processStepTransition.deleteMany({ where: { fromStepId: stepId } }),
            prisma.processStepTransition.createMany({
              data: transitions.map((t, i) => ({ fromStepId: stepId, toStepId: t.toStepId, label: t.label, sortOrder: i })),
            }),
          ]
        : []),
    ]);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ProcessStep",
      entityId: stepId,
      summary: `Stap "${d.name}" gewijzigd`,
      details: { type: d.type, transitions: manage ? transitions : "ongewijzigd", A: d.A ?? null, R: d.R, C: d.C, I: d.I },
    });
    await processChanged(processId);
    redirect(`/processen/${processId}?bewerken=1#rij-${stepId}`);
  });
}

// ── Versie en vrijgave ───────────────────────────────────────

const releaseSchema = z.object({ kind: z.enum(["minor", "major"]).default("minor"), note: optionalText });

/**
 * Proces vrijgeven (alleen QHSE): het schema moet compleet zijn; eerste vrijgave = 1.0, daarna kleine (1.1) of grote (2.0)
 * wijziging met een korte omschrijving. Bewaart een momentopname (ProcessVersion) als bewijs.
 */
export async function releaseProcess(processId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("processes.release");
    const d = parseForm(releaseSchema, formData);
    const process = await prisma.process.findUnique({
      where: { id: processId },
      include: {
        owner: { select: { name: true } },
        discipline: { select: { name: true } },
        steps: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          include: {
            raci: { include: { jobFunction: { select: { name: true } }, user: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
            transitionsOut: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { toStepId: true, label: true } },
            documents: { select: { id: true, title: true }, orderBy: { title: "asc" } },
            requirements: { select: { id: true, normId: true, clause: true, title: true, norm: { select: { code: true } } } },
          },
        },
      },
    });
    if (!process) throw new UserError("Proces niet gevonden.");
    if (process.status === "RELEASED" && process.version) throw new UserError(`Er is niets gewijzigd sinds versie ${process.version}.`);
    if (!process.steps.length) throw new UserError("Voeg eerst stappen toe.");
    const flow: FlowStep[] = process.steps.map((s) => ({ id: s.id, name: s.name, type: s.type, raci: s.raci }));
    const transitions = process.steps.flatMap((s) => s.transitionsOut.map((t) => ({ fromStepId: s.id, toStepId: t.toStepId, label: t.label })));
    const problems = processProblems(flow, transitions);
    if (problems.length) {
      throw new UserError(
        `Vrijgeven kan nog niet; het proces is niet compleet: ${problems.slice(0, 3).join(" ")}${problems.length > 3 ? ` (en nog ${problems.length - 3})` : ""}`,
      );
    }
    const version = nextProcessVersion(process.version, d.kind);
    const note = d.note ?? (process.version ? null : "Eerste vrijgave");
    if (!note) throw new UserError("Schrijf kort op wat er is gewijzigd ten opzichte van de vorige versie.");
    const snapshot = buildProcessSnapshot(process);
    await prisma.$transaction([
      prisma.processVersion.create({
        data: { processId, version, note, releasedById: user.id, releasedByName: user.name ?? user.email ?? "onbekend", snapshot },
      }),
      prisma.process.update({ where: { id: processId }, data: { version, status: "RELEASED" } }),
    ]);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Process",
      entityId: processId,
      summary: `Proces "${process.name}" vrijgegeven als versie ${version}`,
      details: { version, note },
    });
    revalidateProcess(processId);
  });
}
