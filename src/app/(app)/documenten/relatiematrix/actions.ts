"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { compareClause } from "@/lib/lookups";
import { documentLabel, matchDocument, parentClause } from "@/lib/relation-matrix";

/** Relatiematrix (Documentbeheer → Relatiematrix): kruisjes = koppelingen document ↔ normeis. */

function refresh() {
  revalidatePath("/documenten", "layout");
  revalidatePath("/normen", "layout");
}

/** Eén vakje aan of uit: het document dekt deze normeis wel of niet af. Recht `documents.edit`. */
export async function toggleDocumentRequirement(documentId: string, requirementId: string, on: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const [doc, req] = await Promise.all([
      prisma.document.findUnique({ where: { id: documentId }, select: { id: true, title: true, documentNumber: true } }),
      prisma.normRequirement.findUnique({ where: { id: requirementId }, select: { id: true, clause: true, norm: { select: { code: true } } } }),
    ]);
    if (!doc || !req) throw new UserError("Document of normeis bestaat niet (meer). Ververs de pagina.");
    await prisma.document.update({
      where: { id: documentId },
      data: { requirements: on ? { connect: { id: requirementId } } : { disconnect: { id: requirementId } } },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: documentId,
      summary: `Relatiematrix: "${documentLabel(doc)}" ${on ? "gekoppeld aan" : "losgekoppeld van"} ${req.norm.code} ${req.clause}`,
      details: { changes: [{ field: "requirements", label: `${req.norm.code} ${req.clause}`, from: on ? "nee" : "ja", to: on ? "ja" : "nee" }] },
    });
    refresh();
  });
}

const importSchema = z.object({
  normId: z.string().min(1),
  replace: z.boolean(),
  requirements: z
    .array(z.object({ clause: z.string().regex(/^\d+(\.\d+)*$/), title: z.string().trim().min(1).max(500) }))
    .min(1)
    .max(2000),
  documents: z
    .array(z.object({ number: z.string().trim().max(50).nullable(), title: z.string().trim().min(1).max(300) }))
    .min(1)
    .max(500),
  links: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(50_000),
});

export type RelationImport = z.infer<typeof importSchema>;

/**
 * Relatiematrix uit Excel inlezen voor één norm. Ontbrekende paragrafen worden normeisen (bestaande blijven zoals ze
 * zijn), ontbrekende documenten worden handmatige documenten zonder link (later aan te vullen met de SharePoint-link) en
 * de kruisjes worden koppelingen. Met `replace` worden koppelingen van deze documenten met deze norm die niet in het
 * bestand staan weggehaald. Rechten `norms.edit` en `documents.edit`.
 */
export async function importRelationMatrix(input: RelationImport): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    if (!can(user, "documents.edit")) throw new UserError("Je hebt geen recht om documenten te koppelen.");
    const parsed = importSchema.safeParse(input);
    if (!parsed.success) throw new UserError("Het bestand bevat onverwachte gegevens; controleer de opbouw van de matrix.");
    const data = parsed.data;
    const norm = await prisma.norm.findUnique({ where: { id: data.normId }, select: { id: true, code: true } });
    if (!norm) throw new UserError("Kies een norm.");
    for (const [r, d] of data.links) if (r >= data.requirements.length || d >= data.documents.length) throw new UserError("Ongeldige kruisjes in het bestand.");

    // 1. Normeisen: ontbrekende aanmaken, in volgorde van het nummer zodat de bovenliggende er al is.
    const existing = await prisma.normRequirement.findMany({ where: { normId: norm.id }, select: { id: true, clause: true, sortOrder: true } });
    const byClause = new Map(existing.map((r) => [r.clause, r.id]));
    let order = existing.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    let createdReqs = 0;
    for (const q of [...data.requirements].sort((a, b) => compareClause(a.clause, b.clause))) {
      if (byClause.has(q.clause)) continue;
      const parent = parentClause(q.clause, new Set(byClause.keys()));
      order += 10;
      const created = await prisma.normRequirement.create({
        data: { normId: norm.id, clause: q.clause, title: q.title, parentId: parent ? byClause.get(parent)! : null, sortOrder: order },
      });
      byClause.set(q.clause, created.id);
      createdReqs++;
    }
    const reqIds = data.requirements.map((q) => byClause.get(q.clause)!);

    // 2. Documenten: bestaande op nummer + titel, anders nieuw (handmatig, nog zonder link).
    const docs = await prisma.document.findMany({ select: { id: true, documentNumber: true, title: true } });
    const docIds: string[] = [];
    let createdDocs = 0;
    for (const col of data.documents) {
      const found = matchDocument(col, docs);
      if (found) {
        docIds.push(found.id);
        continue;
      }
      const doc = await prisma.document.create({
        data: { title: col.title, documentNumber: col.number, webUrl: "" },
        select: { id: true, documentNumber: true, title: true },
      });
      docs.push(doc);
      docIds.push(doc.id);
      createdDocs++;
    }

    // 3. Kruisjes = koppelingen.
    const perDoc = new Map<string, Set<string>>();
    for (const [r, d] of data.links) {
      const id = docIds[d];
      if (!perDoc.has(id)) perDoc.set(id, new Set());
      perDoc.get(id)!.add(reqIds[r]);
    }
    let removed = 0;
    for (const id of new Set(docIds)) {
      const want = perDoc.get(id) ?? new Set<string>();
      const current = await prisma.document.findUnique({ where: { id }, select: { requirements: { where: { normId: norm.id }, select: { id: true } } } });
      const have = new Set(current?.requirements.map((r) => r.id) ?? []);
      const add = [...want].filter((r) => !have.has(r));
      const drop = data.replace ? [...have].filter((r) => !want.has(r)) : [];
      removed += drop.length;
      if (add.length || drop.length)
        await prisma.document.update({
          where: { id },
          data: { requirements: { connect: add.map((r) => ({ id: r })), disconnect: drop.map((r) => ({ id: r })) } },
        });
    }

    await logAudit({
      user,
      action: "CREATE",
      entityType: "RelationMatrix",
      entityId: norm.id,
      summary: `Relatiematrix ${norm.code} ingelezen: ${createdReqs} normeisen en ${createdDocs} documenten nieuw, ${data.links.length} kruisjes${removed ? `, ${removed} koppelingen weggehaald` : ""}`,
      details: { requirements: data.requirements.length, documents: data.documents.length, links: data.links.length, createdReqs, createdDocs, removed },
    });
    refresh();
    redirect(`/documenten/relatiematrix?norm=${norm.id}&ingelezen=${createdReqs}-${createdDocs}-${data.links.length}-${removed}`);
  });
}
