"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { MatrixNeed } from "@prisma/client";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { optionalText, parseForm, requiredText } from "@/lib/forms";
import { EVIDENCE_MODULES } from "@/lib/evidence-sources";
import { clauseTokens, parsePastedMatrix, resolveClause, SUGGESTED_MATRIX } from "@/lib/document-matrix";

/** Documentenmatrix (Documentbeheer → Documentenmatrix). Recht `documents.edit`. */

const moduleKeys = new Set(EVIDENCE_MODULES.map((m) => m.value));

const rowSchema = z.object({
  name: requiredText(300),
  description: optionalText,
  kind: z.enum(["DOCUMENT", "RECORD"]),
  groupName: optionalText,
  retention: optionalText,
  ownerText: optionalText,
  moduleKey: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || moduleKeys.has(v), "Kies een onderdeel uit de lijst."),
  note: optionalText,
  sortOrder: z.coerce.number().int().default(0),
  active: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  linkRequirements: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  normIds: z.array(z.string().min(1)).max(100),
  documentIds: z.array(z.string().min(1)).max(500),
});

const LABELS = {
  name: "Naam",
  description: "Toelichting",
  kind: "Soort",
  groupName: "Kopje",
  retention: "Bewaartermijn",
  ownerText: "Eigenaar",
  moduleKey: "Onderdeel van het IMS",
  note: "Vindplaats / opmerking",
  sortOrder: "Volgorde",
  active: "Actief",
  cells: "Normen",
  documents: "Documenten",
};

type Cell = { normId: string; need: MatrixNeed; clause: string | null };

function cellsText(cells: Cell[], codes: Map<string, string>): string {
  return cells
    .map((c) => `${codes.get(c.normId) ?? c.normId}: ${c.need === "RECOMMENDED" ? "aanbevolen" : "verplicht"}${c.clause ? ` ${c.clause}` : ""}`)
    .sort()
    .join("; ");
}

function refresh() {
  revalidatePath("/documenten", "layout");
}

/**
 * Koppelt de documenten van een regel ook als bewijs aan de normeisen uit de matrix (paragraaf → bestaande eis, anders de
 * dichtstbijzijnde bovenliggende; bij een hoofdstuk de blad-eisen eronder). Koppelt nooit iets los.
 */
async function linkDocumentsToRequirements(documentIds: string[], cells: Cell[]): Promise<number> {
  if (!documentIds.length || !cells.length) return 0;
  const reqs = await prisma.normRequirement.findMany({
    where: { normId: { in: [...new Set(cells.map((c) => c.normId))] } },
    select: { id: true, normId: true, clause: true, notApplicable: true, _count: { select: { children: true } } },
  });
  const ids = new Set<string>();
  for (const c of cells) {
    const own = reqs.filter((r) => r.normId === c.normId);
    const clauses = new Set(own.map((r) => r.clause));
    for (const token of clauseTokens(c.clause)) {
      const clause = resolveClause(token, clauses);
      if (!clause) continue;
      for (const r of own) if (!r.notApplicable && r._count.children === 0 && (r.clause === clause || r.clause.startsWith(`${clause}.`))) ids.add(r.id);
    }
  }
  if (!ids.size) return 0;
  for (const documentId of documentIds)
    await prisma.document.update({ where: { id: documentId }, data: { requirements: { connect: [...ids].map((id) => ({ id })) } } });
  return ids.size;
}

export async function saveMatrixDocument(id: string | null, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const { normIds, documentIds, linkRequirements, ...data } = parseForm(rowSchema, formData, ["normIds", "documentIds"]);
    const norms = await prisma.norm.findMany({ where: { id: { in: normIds } }, select: { id: true, code: true } });
    const codes = new Map(norms.map((n) => [n.id, n.code]));
    const cells: Cell[] = [];
    for (const n of norms) {
      const need = String(formData.get(`need_${n.id}`) ?? "");
      if (need !== "REQUIRED" && need !== "RECOMMENDED") continue;
      const clause = String(formData.get(`clause_${n.id}`) ?? "")
        .trim()
        .slice(0, 200);
      cells.push({ normId: n.id, need, clause: clause || null });
    }
    const docs = await prisma.document.findMany({ where: { id: { in: documentIds } }, select: { id: true, title: true } });

    if (id) {
      const before = await prisma.matrixDocument.findUnique({ where: { id }, include: { norms: true, documents: { select: { id: true, title: true } } } });
      if (!before) throw new UserError("Regel niet gevonden.");
      // Alleen de normen die in het formulier stonden worden vervangen (een inactieve norm blijft staan).
      await prisma.$transaction([
        prisma.matrixDocumentNorm.deleteMany({ where: { matrixDocumentId: id, normId: { in: norms.map((n) => n.id) } } }),
        prisma.matrixDocument.update({
          where: { id },
          data: { ...data, documents: { set: docs.map((d) => ({ id: d.id })) }, norms: { createMany: { data: cells } } },
        }),
      ]);
      const beforeCells = before.norms.filter((c) => codes.has(c.normId));
      const changes = diffFields(
        {
          ...before,
          cells: cellsText(beforeCells, codes),
          documents: before.documents
            .map((d) => d.title)
            .sort()
            .join("; "),
        },
        {
          ...data,
          cells: cellsText(cells, codes),
          documents: docs
            .map((d) => d.title)
            .sort()
            .join("; "),
        },
        LABELS,
      );
      const linked = linkRequirements
        ? await linkDocumentsToRequirements(
            docs.map((d) => d.id),
            cells,
          )
        : 0;
      await logAudit({
        user,
        action: "UPDATE",
        entityType: "MatrixDocument",
        entityId: id,
        summary: `Documentenmatrix: "${data.name}" gewijzigd${linked ? ` (documenten gekoppeld aan ${linked} normeisen)` : ""}`,
        details: { changes },
      });
      refresh();
      redirect(`/documenten/matrix#regel-${id}`);
    }

    const created = await prisma.matrixDocument.create({
      data: { ...data, documents: { connect: docs.map((d) => ({ id: d.id })) }, norms: { createMany: { data: cells } } },
    });
    const linked = linkRequirements
      ? await linkDocumentsToRequirements(
          docs.map((d) => d.id),
          cells,
        )
      : 0;
    await logAudit({
      user,
      action: "CREATE",
      entityType: "MatrixDocument",
      entityId: created.id,
      summary: `Documentenmatrix: "${created.name}" toegevoegd${linked ? ` (documenten gekoppeld aan ${linked} normeisen)` : ""}`,
      details: { cells: cellsText(cells, codes), documents: docs.map((d) => d.title) },
    });
    refresh();
    redirect(`/documenten/matrix#regel-${created.id}`);
  });
}

export async function deleteMatrixDocument(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const row = await prisma.matrixDocument.findUnique({ where: { id } });
    if (!row) throw new UserError("Regel niet gevonden.");
    await prisma.matrixDocument.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "MatrixDocument", entityId: id, summary: `Documentenmatrix: "${row.name}" verwijderd` });
    refresh();
    redirect("/documenten/matrix");
  });
}

/**
 * Plakken uit Excel: bijwerken op naam (hoofdletterongevoelig), anders nieuw. Lege cellen in de gewone kolommen wissen
 * niets; in een normkolom is de geplakte cel leidend (leeg = niet nodig voor die norm).
 */
export async function importMatrix(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const text = String(formData.get("text") ?? "");
    if (text.length > 500_000) throw new UserError("Te veel tekst in één keer (max. 500.000 tekens).");
    const norms = await prisma.norm.findMany({ select: { id: true, code: true } });
    const parsed = parsePastedMatrix(text, norms);
    if (parsed.error) throw new UserError(parsed.error);
    const existing = await prisma.matrixDocument.findMany({
      select: { id: true, name: true, sortOrder: true, norms: { select: { normId: true, clause: true } } },
    });
    const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
    let nextOrder = existing.reduce((m, e) => Math.max(m, e.sortOrder), 0) + 10;
    let created = 0;
    let updated = 0;
    const normIds = parsed.normColumns.map((c) => c.normId);
    for (const row of parsed.rows) {
      const fields = {
        ...(row.kind ? { kind: row.kind } : {}),
        ...(row.groupName ? { groupName: row.groupName } : {}),
        ...(row.retention ? { retention: row.retention } : {}),
        ...(row.ownerText ? { ownerText: row.ownerText } : {}),
        ...(row.description ? { description: row.description } : {}),
        ...(row.note ? { note: row.note } : {}),
      };
      const found = byName.get(row.name.toLowerCase());
      // Een "x" zonder paragraaf houdt de paragraaf die er al stond.
      const cells = normIds.flatMap((normId) => {
        const c = row.cells[normId];
        return c ? [{ normId, need: c.need, clause: c.clause ?? found?.norms.find((n) => n.normId === normId)?.clause ?? null }] : [];
      });
      if (found) {
        // Een kopregel uit de plaklijst verplaatst een bestaande regel niet; een kolom Kopje wel.
        if (row.groupFromHeading) delete (fields as { groupName?: string }).groupName;
        await prisma.$transaction([
          prisma.matrixDocumentNorm.deleteMany({ where: { matrixDocumentId: found.id, normId: { in: normIds } } }),
          prisma.matrixDocument.update({ where: { id: found.id }, data: { ...fields, norms: { createMany: { data: cells } } } }),
        ]);
        updated++;
      } else {
        const rec = await prisma.matrixDocument.create({
          data: { name: row.name, ...fields, sortOrder: nextOrder, norms: { createMany: { data: cells } } },
        });
        nextOrder += 10;
        byName.set(row.name.toLowerCase(), { id: rec.id, name: rec.name, sortOrder: rec.sortOrder, norms: cells });
        created++;
      }
    }
    await logAudit({
      user,
      action: "CREATE",
      entityType: "MatrixDocument",
      summary: `Documentenmatrix geplakt: ${created} nieuw, ${updated} bijgewerkt (normen: ${parsed.normColumns.map((c) => c.code).join(", ")})`,
      details: { created, updated, norms: parsed.normColumns.map((c) => c.code), unknownColumns: parsed.unknownColumns },
    });
    refresh();
    const unknown = parsed.unknownColumns.length ? `&onbekend=${encodeURIComponent(parsed.unknownColumns.join("|"))}` : "";
    redirect(`/documenten/matrix?geplakt=${created}-${updated}${unknown}`);
  });
}

/** Voorstel (ISO 9001, ISO 14001, VCA**) toevoegen; bestaande namen en normen die niet in de app staan worden overgeslagen. */
export async function addSuggestedMatrix(): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const [existing, norms] = await Promise.all([
      prisma.matrixDocument.findMany({ select: { name: true, sortOrder: true } }),
      prisma.norm.findMany({ select: { id: true, code: true } }),
    ]);
    const names = new Set(existing.map((e) => e.name.toLowerCase()));
    const normByCode = new Map(norms.map((n) => [n.code, n.id]));
    let order = existing.reduce((m, e) => Math.max(m, e.sortOrder), 0) + 10;
    let added = 0;
    for (const s of SUGGESTED_MATRIX) {
      if (names.has(s.name.toLowerCase())) continue;
      const cells = s.norms.flatMap((n) => {
        const normId = normByCode.get(n.norm);
        return normId ? [{ normId, need: n.need ?? ("REQUIRED" as const), clause: n.clause }] : [];
      });
      if (!cells.length) continue;
      await prisma.matrixDocument.create({
        data: { name: s.name, kind: s.kind, groupName: s.groupName, moduleKey: s.moduleKey ?? null, sortOrder: order, norms: { createMany: { data: cells } } },
      });
      order += 10;
      added++;
    }
    await logAudit({ user, action: "CREATE", entityType: "MatrixDocument", summary: `Documentenmatrix: voorstel toegevoegd (${added} regels)` });
    refresh();
  });
}
