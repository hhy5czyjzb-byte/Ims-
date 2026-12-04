"use server";

import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getGraphAccessToken, requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { env, sharePointConfigured } from "@/lib/env";
import { listLibraryFiles, mapFields } from "@/lib/graph";
import { optionalDate, optionalText, parseForm, requiredText } from "@/lib/forms";

/**
 * Handmatige registratie (fase 1, zolang de Graph-koppeling nog niet actief is).
 * Er wordt alleen een verwijzing opgeslagen — nooit het bestand zelf.
 */
const manualSchema = z.object({
  title: requiredText(300),
  documentNumber: optionalText,
  webUrl: z.url({ protocol: /^https$/, error: "Gebruik een https-link naar SharePoint" }),
  status: optionalText,
  version: optionalText,
  ownerName: optionalText,
  revisionDate: optionalDate,
});

/** Bij wijzigen mag de link nog leeg zijn (documenten uit de relatiematrix hebben er nog geen). */
const updateSchema = manualSchema.extend({
  webUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "Gebruik een https-link naar SharePoint" })]).default(""),
});

export async function createManualDocument(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const data = parseForm(manualSchema, formData);
    const doc = await prisma.document.create({ data });
    await logAudit({ user, action: "CREATE", entityType: "Document", entityId: doc.id, summary: `Document "${doc.title}" geregistreerd` });
    revalidatePath("/documenten");
    redirect(`/documenten/${doc.id}`);
  });
}

export async function updateManualDocument(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const existing = await prisma.document.findUnique({ where: { id } });
    if (!existing) throw new UserError("Document niet gevonden.");
    if (existing.sharePointItemId) throw new UserError("Metadata van gesynchroniseerde documenten wijzig je in SharePoint.");
    const data = parseForm(updateSchema, formData);
    await prisma.document.update({ where: { id }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: id,
      summary: `Document "${data.title}" gewijzigd`,
      details: { ...data, revisionDate: data.revisionDate?.toISOString() ?? null },
    });
    revalidatePath("/documenten");
    revalidatePath(`/documenten/${id}`);
  });
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const doc = await prisma.document.delete({ where: { id } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "Document",
      entityId: id,
      summary: `Documentverwijzing "${doc.title}" verwijderd (bestand in SharePoint blijft bestaan)`,
    });
    revalidatePath("/documenten");
    redirect("/documenten");
  });
}

const linksSchema = z.object({
  requirementIds: z.array(z.string().min(1)).max(2000),
  processIds: z.array(z.string().min(1)).max(500),
  stepIds: z.array(z.string().min(1)).max(2000),
});

export async function setDocumentLinks(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const { requirementIds, processIds, stepIds } = parseForm(linksSchema, formData, ["requirementIds", "processIds", "stepIds"]);
    await prisma.document.update({
      where: { id },
      data: {
        requirements: { set: requirementIds.map((r) => ({ id: r })) },
        processes: { set: processIds.map((p) => ({ id: p })) },
        processSteps: { set: stepIds.map((s) => ({ id: s })) },
      },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: id,
      summary: "Koppelingen gewijzigd",
      details: { requirementIds, processIds, stepIds },
    });
    revalidatePath(`/documenten/${id}`);
    revalidatePath("/normen", "layout");
    revalidatePath("/processen", "layout");
  });
}

/**
 * Synchroniseer de SharePoint-bibliotheek "IMS-documenten" via Microsoft Graph,
 * met het token (en dus de rechten) van de ingelogde QHSE-gebruiker.
 */
export async function syncSharePoint(): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    if (!sharePointConfigured) throw new UserError("SharePoint is nog niet geconfigureerd (SHAREPOINT_DRIVE_ID in .env).");
    const token = await getGraphAccessToken();
    if (!token) throw new UserError("Geen geldig Microsoft 365-token. Log opnieuw in met Microsoft 365.");

    const files = await listLibraryFiles(token, env.sharePoint.driveId);
    const seen: string[] = [];
    let created = 0;
    let updated = 0;
    for (const f of files) {
      const meta = mapFields(f.listItem?.fields);
      const data = {
        title: meta.title || f.name.replace(/\.[^.]+$/, ""),
        documentNumber: meta.documentNumber ?? null,
        sharePointDriveId: f.parentReference?.driveId ?? env.sharePoint.driveId,
        webUrl: f.webUrl,
        fileType: f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : null,
        status: meta.status ?? null,
        version: meta.version ?? null,
        ownerName: meta.ownerName ?? null,
        revisionDate: meta.revisionDate ?? null,
        lastModifiedAt: f.lastModifiedDateTime ? new Date(f.lastModifiedDateTime) : null,
        lastSyncedAt: new Date(),
        removedInSource: false,
      };
      const existing = await prisma.document.findUnique({ where: { sharePointItemId: f.id }, select: { id: true } });
      if (existing) {
        await prisma.document.update({ where: { id: existing.id }, data });
        updated++;
      } else {
        await prisma.document.create({ data: { ...data, sharePointItemId: f.id } });
        created++;
      }
      seen.push(f.id);
    }
    // Documenten die niet meer in SharePoint staan: markeren, niet verwijderen (koppelingen blijven zichtbaar).
    const removed = await prisma.document.updateMany({
      where: { sharePointItemId: { not: null, notIn: seen } },
      data: { removedInSource: true },
    });

    await logAudit({
      user,
      action: "SYNC",
      entityType: "Document",
      summary: `SharePoint-sync: ${created} nieuw, ${updated} bijgewerkt, ${removed.count} niet meer gevonden`,
    });
    revalidatePath("/documenten");
    redirect(`/documenten?sync=${created}-${updated}-${removed.count}`);
  });
}

const mergeSchema = z.object({ targetId: z.string().min(1, "Kies het document om aan te koppelen"), back: z.string().max(500).optional() });

/**
 * Een document (bijv. een kolom uit de relatiematrix zonder link) samenvoegen met een document dat al in Documentbeheer
 * staat: alle koppelingen (normeisen, processen, processtappen, wettelijke eisen) gaan naar het bestaande document, dat
 * ook de plek in de relatiematrix en het documentnummer overneemt als het die zelf nog niet heeft. Daarna verdwijnt het
 * dubbele document. Een document uit de SharePoint-synchronisatie kan niet verdwijnen (dat komt bij de volgende sync terug).
 */
export async function mergeDocument(sourceId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const { targetId, back } = parseForm(mergeSchema, formData);
    if (targetId === sourceId) throw new UserError("Kies een ander document.");
    const include = {
      requirements: { select: { id: true } },
      processes: { select: { id: true } },
      processSteps: { select: { id: true } },
      legalRequirements: { select: { id: true } },
    } as const;
    const [source, target] = await Promise.all([
      prisma.document.findUnique({ where: { id: sourceId }, include }),
      prisma.document.findUnique({ where: { id: targetId }, include }),
    ]);
    if (!source || !target) throw new UserError("Document niet gevonden. Ververs de pagina.");
    if (source.sharePointItemId)
      throw new UserError("Dit document komt uit SharePoint en kan niet in een ander document opgaan. Koppel het andere document hieraan.");
    const ids = (k: keyof typeof include) => source[k].map((x) => ({ id: x.id }));
    const takeColumn = target.matrixOrder === null && source.matrixOrder !== null;
    const data = {
      requirements: { connect: ids("requirements") },
      processes: { connect: ids("processes") },
      processSteps: { connect: ids("processSteps") },
      legalRequirements: { connect: ids("legalRequirements") },
      ...(takeColumn ? { handbookSectionId: source.handbookSectionId, matrixOrder: source.matrixOrder } : {}),
      ...(!target.documentNumber && source.documentNumber ? { documentNumber: source.documentNumber } : {}),
      ...(!target.webUrl && source.webUrl ? { webUrl: source.webUrl } : {}),
    };
    await prisma.$transaction([prisma.document.update({ where: { id: targetId }, data }), prisma.document.delete({ where: { id: sourceId } })]);
    const label = (d: { documentNumber: string | null; title: string }) => (d.documentNumber ? `${d.documentNumber} ${d.title}` : d.title);
    const moved = {
      requirements: source.requirements.length,
      processes: source.processes.length,
      processSteps: source.processSteps.length,
      legalRequirements: source.legalRequirements.length,
    };
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: targetId,
      summary: `Document "${label(source)}" samengevoegd met "${label(target)}"`,
      details: {
        mergedFrom: { id: sourceId, title: source.title, documentNumber: source.documentNumber },
        moved,
        changes: [
          ...(takeColumn ? [{ field: "matrixOrder", label: "Kolom in de relatiematrix", from: "geen", to: "overgenomen" }] : []),
          ...("documentNumber" in data ? [{ field: "documentNumber", label: "Documentnummer", from: "", to: source.documentNumber }] : []),
        ],
      },
    });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "Document",
      entityId: sourceId,
      summary: `Documentverwijzing "${label(source)}" opgegaan in "${label(target)}"`,
    });
    revalidatePath("/documenten", "layout");
    revalidatePath("/normen", "layout");
    revalidatePath("/processen", "layout");
    revalidatePath("/wetgeving", "layout");
    redirect(back && back.startsWith("/") && !back.startsWith("//") ? back.replace("{id}", targetId) : `/documenten/${targetId}?samengevoegd=1`);
  });
}
