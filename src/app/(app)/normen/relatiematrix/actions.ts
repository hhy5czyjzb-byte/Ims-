"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { compareClause } from "@/lib/lookups";
import { documentLabel, matchDocument, parentClause } from "@/lib/relation-matrix";

/**
 * Relatiematrix (Normenbeheer → Relatiematrix): normeisen × de documenten van het handboek. Een kruisje is de gewone
 * koppeling document ↔ normeis; de kolommen volgen de handboekindeling (HandbookSection + Document.matrixOrder).
 * Alles met recht `norms.edit`.
 */

/** Reden die het IMS invult als een paragraaf in de matrix op "Niet van toepassing" wordt gezet. */
const NA_REASON = "Niet van toepassing volgens de relatiematrix";

function refresh() {
  revalidatePath("/normen", "layout");
  revalidatePath("/documenten", "layout");
}

/** Eén vakje aan of uit: het document dekt deze normeis wel of niet af. */
export async function toggleDocumentRequirement(documentId: string, requirementId: string, on: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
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

/** De kolom "Niet van toepassing": de paragraaf (en wat eronder valt) telt niet mee in de normdekking. */
export async function toggleRequirementNotApplicable(requirementId: string, on: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const req = await prisma.normRequirement.findUnique({
      where: { id: requirementId },
      select: { id: true, clause: true, notApplicable: true, notApplicableReason: true, norm: { select: { code: true } } },
    });
    if (!req) throw new UserError("Deze normeis bestaat niet (meer). Ververs de pagina.");
    await prisma.normRequirement.update({
      where: { id: requirementId },
      data: { notApplicable: on, notApplicableReason: on ? req.notApplicableReason || NA_REASON : null },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `Relatiematrix: ${req.norm.code} ${req.clause} ${on ? "niet van toepassing" : "weer van toepassing"}`,
      details: { changes: [{ field: "notApplicable", label: "Niet van toepassing", from: req.notApplicable ? "ja" : "nee", to: on ? "ja" : "nee" }] },
    });
    refresh();
  });
}

const importSchema = z.object({
  normId: z.string().min(1),
  replace: z.boolean(),
  layout: z.boolean(),
  requirements: z
    .array(z.object({ clause: z.string().regex(/^\d+(\.\d+)*$/), title: z.string().trim().min(1).max(500) }))
    .min(1)
    .max(2000),
  columns: z
    .array(z.object({ kind: z.enum(["chapter", "document"]), number: z.string().trim().max(50).nullable(), title: z.string().trim().min(1).max(300) }))
    .min(1)
    .max(1000),
  links: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(100_000),
  hasNaColumn: z.boolean(),
  notApplicable: z.array(z.number().int().min(0)).max(2000),
});

export type RelationImport = z.infer<typeof importSchema>;

/**
 * Relatiematrix uit Excel inlezen voor één norm. Ontbrekende paragrafen worden normeisen (bestaande blijven zoals ze
 * zijn); de kolommen worden de handboekindeling (hoofdstukken + documenten, ook zonder kruisje); ontbrekende documenten
 * worden handmatige documenten zonder link (later aan te vullen met de SharePoint-link) en de kruisjes worden
 * koppelingen. Met `layout` wordt de indeling (hoofdstuk en volgorde) van alle kolommen overgenomen, anders krijgen
 * alleen documenten die nog nergens staan een plek. Met `replace` worden koppelingen van deze documenten met deze norm
 * die niet in het bestand staan weggehaald, en n.v.t. uit een eerdere matrix teruggezet.
 */
export async function importRelationMatrix(input: RelationImport): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const parsed = importSchema.safeParse(input);
    if (!parsed.success) throw new UserError("Het bestand bevat onverwachte gegevens; controleer de opbouw van de matrix.");
    const data = parsed.data;
    const norm = await prisma.norm.findUnique({ where: { id: data.normId }, select: { id: true, code: true } });
    if (!norm) throw new UserError("Kies een norm.");
    for (const [r, c] of data.links)
      if (r >= data.requirements.length || c >= data.columns.length || data.columns[c].kind !== "document")
        throw new UserError("Ongeldige kruisjes in het bestand.");
    if (data.notApplicable.some((r) => r >= data.requirements.length)) throw new UserError("Ongeldige kruisjes bij Niet van toepassing.");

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

    // 2. Niet van toepassing.
    if (data.hasNaColumn) {
      const marked = new Set(data.notApplicable.map((i) => reqIds[i]));
      if (marked.size)
        await prisma.normRequirement.updateMany({
          where: { id: { in: [...marked] }, notApplicable: false },
          data: { notApplicable: true, notApplicableReason: NA_REASON },
        });
      if (data.replace)
        await prisma.normRequirement.updateMany({
          where: { id: { in: reqIds.filter((id) => !marked.has(id)) }, notApplicable: true, notApplicableReason: NA_REASON },
          data: { notApplicable: false, notApplicableReason: null },
        });
    }

    // 3. Kolommen: hoofdstukken en documenten, in de volgorde van het bestand.
    const sections = await prisma.handbookSection.findMany();
    const sectionKey = (number: string | null, title: string) => (number ? `n:${number}` : `t:${title.toLowerCase()}`);
    const sectionByKey = new Map(sections.map((s) => [sectionKey(s.number || null, s.title), s]));
    const docs = await prisma.document.findMany({ select: { id: true, documentNumber: true, title: true, matrixOrder: true, handbookSectionId: true } });
    const columnDocIds: (string | null)[] = [];
    let currentSection: string | null = null;
    let createdDocs = 0;
    let createdSections = 0;
    for (const [i, col] of data.columns.entries()) {
      const pos = (i + 1) * 10;
      if (col.kind === "chapter") {
        let s = sectionByKey.get(sectionKey(col.number, col.title));
        if (!s) {
          s = await prisma.handbookSection.create({ data: { number: col.number ?? "", title: col.title, sortOrder: pos } });
          sectionByKey.set(sectionKey(col.number, col.title), s);
          createdSections++;
        } else if (data.layout && (s.title !== col.title || s.sortOrder !== pos)) {
          s = await prisma.handbookSection.update({ where: { id: s.id }, data: { title: col.title, sortOrder: pos } });
        }
        currentSection = s.id;
        columnDocIds.push(null);
        continue;
      }
      let doc = matchDocument(col, docs);
      if (!doc) {
        doc = await prisma.document.create({
          data: { title: col.title, documentNumber: col.number, webUrl: "", handbookSectionId: currentSection, matrixOrder: pos },
          select: { id: true, documentNumber: true, title: true, matrixOrder: true, handbookSectionId: true },
        });
        docs.push(doc);
        createdDocs++;
      } else if (data.layout || doc.matrixOrder === null) {
        if (doc.matrixOrder !== pos || doc.handbookSectionId !== currentSection) {
          await prisma.document.update({ where: { id: doc.id }, data: { handbookSectionId: currentSection, matrixOrder: pos } });
          doc.matrixOrder = pos;
          doc.handbookSectionId = currentSection;
        }
      }
      columnDocIds.push(doc.id);
    }

    // 4. Kruisjes = koppelingen.
    const perDoc = new Map<string, Set<string>>();
    for (const [r, c] of data.links) {
      const id = columnDocIds[c]!;
      if (!perDoc.has(id)) perDoc.set(id, new Set());
      perDoc.get(id)!.add(reqIds[r]);
    }
    let removed = 0;
    for (const id of new Set(columnDocIds.filter((d): d is string => !!d))) {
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
      summary: `Relatiematrix ${norm.code} ingelezen: ${createdReqs} normeisen, ${createdSections} hoofdstukken en ${createdDocs} documenten nieuw, ${data.links.length} kruisjes${removed ? `, ${removed} koppelingen weggehaald` : ""}`,
      details: {
        requirements: data.requirements.length,
        columns: data.columns.length,
        links: data.links.length,
        notApplicable: data.notApplicable.length,
        createdReqs,
        createdSections,
        createdDocs,
        removed,
        layout: data.layout,
      },
    });
    refresh();
    redirect(`/normen/relatiematrix?norm=${norm.id}&ingelezen=${createdReqs}-${createdDocs}-${data.links.length}-${removed}-${createdSections}`);
  });
}

// ─── Handboekindeling (kolommen) ────────────────────────────────────────────────────────────────────────────────────

const sectionSchema = z.object({ number: z.string().trim().max(50), title: z.string().trim().min(1, "Vul een titel in.").max(300) });

export async function addHandbookSection(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const parsed = sectionSchema.safeParse({ number: formData.get("number") ?? "", title: formData.get("title") ?? "" });
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Ongeldige invoer.");
    const max = await prisma.handbookSection.aggregate({ _max: { sortOrder: true } });
    const s = await prisma.handbookSection.create({ data: { ...parsed.data, sortOrder: (max._max.sortOrder ?? 0) + 10 } });
    await logAudit({ user, action: "CREATE", entityType: "HandbookSection", entityId: s.id, summary: `Hoofdstuk handboek ${s.number} ${s.title} toegevoegd` });
    refresh();
  });
}

export async function saveHandbookSectionField(id: string, field: "number" | "title", value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const v = value.trim().slice(0, field === "number" ? 50 : 300);
    if (field === "title" && !v) throw new UserError("Vul een titel in.");
    const s = await prisma.handbookSection.findUnique({ where: { id } });
    if (!s) throw new UserError("Dit hoofdstuk bestaat niet (meer).");
    if (s[field] === v) return;
    await prisma.handbookSection.update({ where: { id }, data: { [field]: v } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "HandbookSection",
      entityId: id,
      summary: `Hoofdstuk handboek ${s.number} ${s.title} gewijzigd`,
      details: { changes: [{ field, label: field === "number" ? "Nummer" : "Titel", from: s[field], to: v }] },
    });
    refresh();
  });
}

export async function deleteHandbookSection(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const s = await prisma.handbookSection.findUnique({ where: { id } });
    if (!s) throw new UserError("Dit hoofdstuk bestaat niet (meer).");
    // De documenten blijven bestaan en houden hun kruisjes; ze staan daarna onder "Niet in de handboekindeling".
    await prisma.document.updateMany({ where: { handbookSectionId: id }, data: { handbookSectionId: null, matrixOrder: null } });
    await prisma.handbookSection.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "HandbookSection", entityId: id, summary: `Hoofdstuk handboek ${s.number} ${s.title} verwijderd` });
    refresh();
  });
}

/** Hoofdstuk één plek omhoog of omlaag. */
export async function moveHandbookSection(id: string, dir: -1 | 1): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("norms.edit");
    const all = await prisma.handbookSection.findMany({ orderBy: [{ sortOrder: "asc" }, { number: "asc" }] });
    const i = all.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    await prisma.$transaction(all.map((s, k) => prisma.handbookSection.update({ where: { id: s.id }, data: { sortOrder: (k + 1) * 10 } })));
    refresh();
  });
}

/** Document in de indeling zetten: onder een hoofdstuk ("" = vóór de hoofdstukken), of "-" = geen kolom meer. */
export async function placeDocument(documentId: string, sectionId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const doc = await prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        title: true,
        documentNumber: true,
        handbookSectionId: true,
        matrixOrder: true,
        handbookSection: { select: { number: true, title: true } },
      },
    });
    if (!doc) throw new UserError("Dit document bestaat niet (meer).");
    let target: { id: string; number: string; title: string } | null = null;
    if (sectionId && sectionId !== "-") {
      target = await prisma.handbookSection.findUnique({ where: { id: sectionId }, select: { id: true, number: true, title: true } });
      if (!target) throw new UserError("Dit hoofdstuk bestaat niet (meer).");
    }
    let matrixOrder: number | null = null;
    if (sectionId !== "-") {
      const max = await prisma.document.aggregate({
        where: { handbookSectionId: target?.id ?? null, matrixOrder: { not: null } },
        _max: { matrixOrder: true },
      });
      matrixOrder = (max._max.matrixOrder ?? 0) + 10;
    }
    await prisma.document.update({ where: { id: documentId }, data: { handbookSectionId: target?.id ?? null, matrixOrder } });
    const label = (s: { number: string; title: string } | null, inMatrix: boolean) =>
      !inMatrix ? "geen kolom" : s ? `${s.number} ${s.title}`.trim() : "vóór de hoofdstukken";
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: documentId,
      summary: `Relatiematrix: "${documentLabel(doc)}" → ${label(target, sectionId !== "-")}`,
      details: {
        changes: [
          {
            field: "handbookSectionId",
            label: "Kolom in de relatiematrix",
            from: label(doc.handbookSection, doc.matrixOrder !== null),
            to: label(target, sectionId !== "-"),
          },
        ],
      },
    });
    refresh();
  });
}

/** Documentkolom één plek naar links of rechts binnen zijn hoofdstuk. */
export async function moveDocumentColumn(documentId: string, dir: -1 | 1): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("norms.edit");
    const doc = await prisma.document.findUnique({ where: { id: documentId }, select: { handbookSectionId: true, matrixOrder: true } });
    if (!doc || doc.matrixOrder === null) return;
    const siblings = await prisma.document.findMany({
      where: { handbookSectionId: doc.handbookSectionId, matrixOrder: { not: null } },
      orderBy: [{ matrixOrder: "asc" }, { documentNumber: "asc" }, { title: "asc" }],
      select: { id: true },
    });
    const i = siblings.findIndex((s) => s.id === documentId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= siblings.length) return;
    [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
    await prisma.$transaction(siblings.map((s, k) => prisma.document.update({ where: { id: s.id }, data: { matrixOrder: (k + 1) * 10 } })));
    refresh();
  });
}
