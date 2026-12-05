"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { safeAction, UserError } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { CO2_PROJECT_REASON, co2TredeReason, isCo2ProjectRequirement } from "@/lib/co2-trede";
import { getCo2Projects } from "@/lib/co2-projects";

const text = (max: number) => z.string().max(max);
const importSchema = z.object({
  title: text(300).min(1),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  auditor: text(500).nullable(),
  auditee: text(1000).nullable().optional(),
  scope: text(10_000).nullable(),
  conclusion: text(10_000).nullable(),
  requirements: z
    .array(
      z.object({
        clause: text(40).min(1),
        title: text(300).min(1),
        description: text(10_000).nullable(),
        parentClause: text(40).nullable(),
        sortOrder: z.number().int(),
      }),
    )
    .max(1000),
  items: z
    .array(
      z.object({
        clause: text(40).min(1),
        result: z.enum(["CONFORM", "FINDING", "NOT_ASSESSED", "NOT_APPLICABLE"]),
        notes: text(10_000).nullable(),
        finding: z.object({ classification: z.enum(["MAJOR", "MINOR", "OBSERVATION"]), description: text(10_000).min(1) }).nullable(),
        action: z.object({ title: text(5000).min(1), owner: text(200).nullable(), done: z.boolean(), planning: text(500).nullable() }).nullable(),
      }),
    )
    .max(1000),
});

const CO2_NORM = "CO2-prestatieladder";

/**
 * Interne audit CO2-prestatieladder (handboek 4.0) omzetten naar een audit in de app (de opzet van audits verandert niet): ontbrekende normeisen bij de norm
 * CO2-prestatieladder aanmaken (bestaande blijven ongewijzigd), een afgeronde interne audit met checklist (resultaat,
 * toelichting), een bevinding per afwijking/observatie/verbetermogelijkheid en een actie per corrigerende maatregel.
 * Hetzelfde bestand twee keer inlezen kan niet (zelfde titel en datum).
 */
export async function importAuditWorkbook(input: unknown): Promise<{ error?: string; auditId?: string; summary?: string }> {
  let auditId: string | undefined;
  let summary: string | undefined;
  const res = await safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const parsed = importSchema.safeParse(input);
    if (!parsed.success) throw new UserError("De gegevens uit het bestand zijn niet geldig. Is dit een interne audit CO2-prestatieladder (handboek 4.0)?");
    const d = parsed.data;
    const date = d.date ? new Date(`${d.date}T00:00:00Z`) : new Date();
    const existing = await prisma.audit.findFirst({ where: { title: d.title, plannedDate: date }, select: { number: true } });
    if (existing) throw new UserError(`Deze audit is al ingelezen als ${auditCode(existing.number)}. Verwijder die eerst als je hem opnieuw wilt inlezen.`);
    const norm = await prisma.norm.findUnique({ where: { code: CO2_NORM } });
    if (!norm) throw new UserError(`De norm "${CO2_NORM}" ontbreekt in Normenbeheer. Voeg die eerst toe.`);

    // Normeisen: ontbrekende aanmaken in de volgorde van het bestand (ouders eerst); bestaande op paragraaf hergebruiken.
    const reqIds = new Map<string, string>();
    for (const r of await prisma.normRequirement.findMany({ where: { normId: norm.id }, select: { id: true, clause: true } })) reqIds.set(r.clause, r.id);
    let created = 0;
    const { hasProjects } = await getCo2Projects(prisma);
    for (const r of d.requirements) {
      if (reqIds.has(r.clause)) continue;
      const parentId = r.parentClause ? (reqIds.get(r.parentClause) ?? null) : null;
      // Een eis van een hogere trede dan waarop gecertificeerd wordt, komt erbij als n.v.t. (telt nergens mee).
      // Zo ook een projecteis zolang er geen CO2-Prestatieladderprojecten zijn (CO2 → Instellingen).
      const tredeReason = co2TredeReason(r.clause) ?? (!hasProjects && isCo2ProjectRequirement(r) ? CO2_PROJECT_REASON : null);
      const q = await prisma.normRequirement.create({
        data: {
          normId: norm.id,
          clause: r.clause,
          title: r.title,
          description: r.description,
          parentId,
          sortOrder: r.sortOrder,
          ...(tredeReason ? { notApplicable: true, notApplicableReason: tredeReason } : {}),
        },
      });
      reqIds.set(r.clause, q.id);
      created++;
    }

    // Eigenaar van een actie: een gebruiker met precies die naam (of voornaam), anders als tekst.
    const users = await prisma.user.findMany({ where: { active: true }, select: { id: true, name: true } });
    const ownerOf = (name: string | null) => {
      if (!name) return { ownerId: null, ownerText: null };
      const n = name.trim().toLowerCase();
      const hits = users.filter((u) => u.name.toLowerCase() === n || u.name.toLowerCase().startsWith(`${n} `));
      return hits.length === 1 ? { ownerId: hits[0].id, ownerText: null } : { ownerId: null, ownerText: name.trim() };
    };

    const items = d.items.filter((i) => reqIds.has(i.clause));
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
            auditee: d.auditee ?? null,
            scope: d.scope,
            conclusion: d.conclusion,
            norms: { connect: [{ id: norm.id }] },
          },
        });
        await tx.auditChecklistItem.createMany({
          data: items.map((i) => ({ auditId: audit.id, requirementId: reqIds.get(i.clause)!, result: i.result, notes: i.notes })),
          skipDuplicates: true,
        });
        let number = 0;
        let actions = 0;
        for (const i of items) {
          if (!i.finding) continue;
          const requirementId = reqIds.get(i.clause)!;
          const action = i.action;
          // Observatie of verbetermogelijkheid met een uitgevoerde maatregel is afgehandeld; een major/minor blijft open
          // tot bij de corrigerende maatregel de oorzaak is ingevuld (zoals bij elke auditbevinding).
          const closed = i.finding.classification === "OBSERVATION" && !!action?.done;
          const finding = await tx.auditFinding.create({
            data: {
              auditId: audit.id,
              number: ++number,
              classification: i.finding.classification,
              description: i.finding.description,
              requirementId,
              status: closed ? "CLOSED" : "OPEN",
              closedAt: closed ? new Date() : null,
            },
          });
          if (action) {
            await tx.action.create({
              data: {
                title: action.title.slice(0, 300),
                description: action.title.length > 300 ? action.title : action.planning && !action.done ? `Planning: ${action.planning}` : null,
                source: "AUDIT",
                kind: i.finding.classification === "OBSERVATION" ? "IMPROVEMENT" : "CORRECTIVE",
                status: action.done ? "DONE" : "OPEN",
                completedAt: action.done ? date : null,
                findingId: finding.id,
                createdById: user.id,
                ...ownerOf(action.owner),
                requirements: { connect: [{ id: requirementId }] },
              },
            });
            actions++;
          }
        }
        return { audit, findings: number, actions };
      },
      { timeout: 30_000 },
    );
    auditId = result.audit.id;
    summary = `${auditCode(result.audit.number)} aangemaakt: ${items.length} checklistregels, ${result.findings} bevindingen, ${result.actions} acties${created ? `, ${created} nieuwe normeisen bij ${CO2_NORM}` : ""}.`;
    await logAudit({ user, action: "CREATE", entityType: "Audit", entityId: result.audit.id, summary: `Interne audit ingelezen uit Excel: ${summary}` });
    revalidatePath("/audits", "layout");
    revalidatePath("/acties");
    revalidatePath("/normen", "layout");
    revalidatePath("/");
  });
  return { error: res?.error, auditId, summary };
}
