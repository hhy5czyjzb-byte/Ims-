"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { optionalText, parseForm, requiredText } from "@/lib/forms";
import { checkEvidenceLink, defaultSourceName, EVIDENCE_MODULES, leavesForClauses, moduleLabel, SUGGESTED_SOURCES } from "@/lib/evidence-sources";

/** Eigen bewijsbronnen (Normenbeheer → Bewijsbronnen): aanmaken, wijzigen, koppelen aan normeisen. Recht `norms.edit`. */

const moduleKeys = new Set(EVIDENCE_MODULES.map((m) => m.value));

const sourceSchema = z.object({
  name: requiredText(200),
  moduleKey: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || moduleKeys.has(v), "Kies een onderdeel uit de lijst."),
  link: z.string().optional(),
  description: optionalText,
  sortOrder: z.coerce.number().int().default(0),
  active: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

const LABELS = { name: "Naam", moduleKey: "Onderdeel", link: "Link", description: "Omschrijving", active: "Actief", sortOrder: "Volgorde" };

function readSource(formData: FormData) {
  const data = parseForm(sourceSchema, formData);
  const link = checkEvidenceLink(data.link);
  if ("error" in link) throw new UserError(link.error);
  return { ...data, link: link.link };
}

function refresh(id?: string) {
  revalidatePath("/normen", "layout");
  // Onderdelen tonen hun eigen bewijsbronnen (blok "Normeisen"), bijv. Context en stakeholders.
  revalidatePath("/", "layout");
  if (id) revalidatePath(`/normen/bewijsbronnen/${id}`);
}

const requirementIdsSchema = z.object({ requirementIds: z.array(z.string().min(1)).max(2000) });

/**
 * Bestaande eisen; bij een hoofdstuk (eis met onderliggende eisen) worden de blad-eisen eronder meegekoppeld, want de
 * dekking telt per blad-eis.
 */
async function existingRequirementIds(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const chosen = await prisma.normRequirement.findMany({
    where: { id: { in: ids } },
    select: { id: true, clause: true, normId: true, norm: { select: { code: true } }, _count: { select: { children: true } } },
  });
  const chapters = chosen.filter((r) => r._count.children > 0);
  if (!chapters.length) return chosen.map((r) => r.id);
  const all = await prisma.normRequirement.findMany({
    where: { normId: { in: [...new Set(chapters.map((c) => c.normId))] } },
    select: { id: true, clause: true, norm: { select: { code: true } }, _count: { select: { children: true } } },
  });
  const leaves = leavesForClauses(
    all.map((r) => ({ id: r.id, clause: r.clause, normCode: r.norm.code, isLeaf: r._count.children === 0 })),
    chapters.map((c) => ({ norm: c.norm.code, clause: c.clause })),
  );
  return [...new Set([...chosen.map((r) => r.id), ...leaves])];
}

export async function createEvidenceSource(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const data = readSource(formData);
    const { requirementIds } = parseForm(requirementIdsSchema, formData, ["requirementIds"]);
    const ids = await existingRequirementIds(requirementIds);
    const count = await prisma.evidenceSource.count();
    const source = await prisma.evidenceSource.create({
      data: { ...data, active: true, sortOrder: data.sortOrder || (count + 1) * 10, requirements: { connect: ids.map((id) => ({ id })) } },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "EvidenceSource",
      entityId: source.id,
      summary: `Bewijsbron "${source.name}" aangemaakt${ids.length ? ` met ${ids.length} normeis(en)` : ""}`,
    });
    refresh();
    redirect(`/normen/bewijsbronnen/${source.id}`);
  });
}

export async function updateEvidenceSource(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const before = await prisma.evidenceSource.findUnique({ where: { id } });
    if (!before) throw new UserError("Deze bewijsbron bestaat niet meer.");
    const data = readSource(formData);
    await prisma.evidenceSource.update({ where: { id }, data });
    const changes = diffFields({ ...before, moduleKey: moduleLabel(before.moduleKey) }, { ...data, moduleKey: moduleLabel(data.moduleKey) }, LABELS);
    if (changes.length)
      await logAudit({
        user,
        action: "UPDATE",
        entityType: "EvidenceSource",
        entityId: id,
        summary: `Bewijsbron "${data.name}" gewijzigd`,
        details: { changes },
      });
    refresh(id);
  });
}

/** Alle normeisen van een bron in één keer (lijst met vinkjes op de pagina van de bron). */
export async function saveEvidenceRequirements(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const source = await prisma.evidenceSource.findUnique({ where: { id }, select: { name: true, requirements: { select: { id: true } } } });
    if (!source) throw new UserError("Deze bewijsbron bestaat niet meer.");
    const { requirementIds } = parseForm(requirementIdsSchema, formData, ["requirementIds"]);
    const ids = await existingRequirementIds(requirementIds);
    const old = new Set(source.requirements.map((r) => r.id));
    const added = ids.filter((r) => !old.has(r)).length;
    const removed = [...old].filter((r) => !ids.includes(r)).length;
    await prisma.evidenceSource.update({ where: { id }, data: { requirements: { set: ids.map((r) => ({ id: r })) } } });
    if (added || removed)
      await logAudit({
        user,
        action: "UPDATE",
        entityType: "EvidenceSource",
        entityId: id,
        summary: `Bewijsbron "${source.name}": normeisen gewijzigd (${old.size} → ${ids.length}; +${added}, −${removed})`,
      });
    refresh(id);
  });
}

/**
 * Vanaf de pagina van een onderdeel (blok "Normeisen", `ModuleEvidenceCard`): de normeisen van de bewijsbron van dat onderdeel.
 * Gelijk aan de lijst met vinkjes op de pagina van de bron; bestaat er nog geen bron voor het onderdeel, dan wordt hij aangemaakt.
 */
export async function saveModuleEvidence(moduleKey: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    if (!moduleKeys.has(moduleKey)) throw new UserError("Onbekend onderdeel.");
    const { requirementIds } = parseForm(requirementIdsSchema, formData, ["requirementIds"]);
    const ids = await existingRequirementIds(requirementIds);
    const source = await prisma.evidenceSource.findFirst({
      where: { moduleKey },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, requirements: { select: { id: true } } },
    });
    if (!source) {
      const name = defaultSourceName(moduleKey);
      const created = await prisma.evidenceSource.create({
        data: {
          name,
          moduleKey,
          description: SUGGESTED_SOURCES.find((s) => s.moduleKey === moduleKey)?.description ?? null,
          requirements: { connect: ids.map((id) => ({ id })) },
        },
      });
      await logAudit({
        user,
        action: "CREATE",
        entityType: "EvidenceSource",
        entityId: created.id,
        summary: `Bewijsbron "${name}" aangemaakt met ${ids.length} normeis(en)`,
      });
      refresh(created.id);
      return;
    }
    const old = new Set(source.requirements.map((r) => r.id));
    const added = ids.filter((r) => !old.has(r)).length;
    const removed = [...old].filter((r) => !ids.includes(r)).length;
    await prisma.evidenceSource.update({ where: { id: source.id }, data: { requirements: { set: ids.map((r) => ({ id: r })) } } });
    if (added || removed)
      await logAudit({
        user,
        action: "UPDATE",
        entityType: "EvidenceSource",
        entityId: source.id,
        summary: `Bewijsbron "${source.name}": normeisen gewijzigd (${old.size} → ${ids.length}; +${added}, −${removed})`,
      });
    refresh(source.id);
  });
}

export async function deleteEvidenceSource(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const source = await prisma.evidenceSource.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "EvidenceSource", entityId: id, summary: `Bewijsbron "${source.name}" verwijderd` });
    refresh();
    redirect("/normen/bewijsbronnen");
  });
}

/** Vanaf de pagina van een normeis: een bestaande bron aan deze eis koppelen. */
export async function linkEvidenceSource(requirementId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const { sourceId } = parseForm(z.object({ sourceId: requiredText(100) }), formData);
    const [source, req] = await Promise.all([
      prisma.evidenceSource.findUnique({ where: { id: sourceId }, select: { name: true } }),
      prisma.normRequirement.findUnique({ where: { id: requirementId }, select: { clause: true, norm: { select: { code: true } } } }),
    ]);
    if (!source || !req) throw new UserError("Bewijsbron of normeis bestaat niet meer.");
    const ids = await existingRequirementIds([requirementId]);
    await prisma.evidenceSource.update({ where: { id: sourceId }, data: { requirements: { connect: ids.map((id) => ({ id })) } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "EvidenceSource",
      entityId: sourceId,
      summary: `Bewijsbron "${source.name}" gekoppeld aan ${req.norm.code} ${req.clause}${ids.length > 1 ? ` (met ${ids.length - 1} onderliggende eis(en))` : ""}`,
    });
    refresh(sourceId);
  });
}

export async function unlinkEvidenceSource(sourceId: string, requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const req = await prisma.normRequirement.findUnique({ where: { id: requirementId }, select: { clause: true, norm: { select: { code: true } } } });
    const source = await prisma.evidenceSource.update({
      where: { id: sourceId },
      data: { requirements: { disconnect: { id: requirementId } } },
      select: { name: true },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "EvidenceSource",
      entityId: sourceId,
      summary: `Bewijsbron "${source.name}" losgekoppeld van ${req ? `${req.norm.code} ${req.clause}` : "een normeis"}`,
    });
    refresh(sourceId);
  });
}

/** Voorstel: onderdelen van het IMS die zelf bewijs zijn (leveranciersbeoordeling, audits, …). Bestaande namen blijven. */
export async function addSuggestedSources(): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const [existing, reqs] = await Promise.all([
      prisma.evidenceSource.findMany({ select: { name: true } }),
      prisma.normRequirement.findMany({ select: { id: true, clause: true, norm: { select: { code: true } }, _count: { select: { children: true } } } }),
    ]);
    const names = new Set(existing.map((s) => s.name.toLowerCase()));
    const flat = reqs.map((r) => ({ id: r.id, clause: r.clause, normCode: r.norm.code, isLeaf: r._count.children === 0 }));
    let order = (existing.length + 1) * 10;
    let created = 0;
    for (const s of SUGGESTED_SOURCES) {
      if (names.has(s.name.toLowerCase())) continue;
      const ids = leavesForClauses(flat, s.clauses);
      const source = await prisma.evidenceSource.create({
        data: {
          name: s.name,
          moduleKey: s.moduleKey,
          link: s.link ?? null,
          description: s.description,
          sortOrder: order,
          requirements: { connect: ids.map((id) => ({ id })) },
        },
      });
      order += 10;
      created++;
      await logAudit({
        user,
        action: "CREATE",
        entityType: "EvidenceSource",
        entityId: source.id,
        summary: `Bewijsbron "${s.name}" toegevoegd uit het voorstel (${ids.length} normeis(en))`,
      });
    }
    if (!created) throw new UserError("Alle voorgestelde bewijsbronnen staan er al.");
    refresh();
  });
}
