"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { compareClause } from "@/lib/lookups";
import {
  CHAPTER_COLUMN_MODES,
  documentLabel,
  HEADING_REASON,
  matchDocument,
  parentClause,
  parseRelationMatrixSettings,
  RELATION_MATRIX_SETTINGS_KEY,
  type ChapterColumnMode,
} from "@/lib/relation-matrix";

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

// ─── Bewerken in de matrix zelf ───────────────────────────────────────────────

const DOC_FIELDS = { title: "Titel", documentNumber: "Documentnummer", webUrl: "Link naar SharePoint" } as const;

/** Titel, nummer of link van een document (kolom) direct vanuit de matrix; niet voor documenten uit de SharePoint-sync. */
export async function saveMatrixDocumentField(documentId: string, field: keyof typeof DOC_FIELDS, value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    if (!(field in DOC_FIELDS)) throw new UserError("Onbekend veld.");
    const doc = await prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) throw new UserError("Dit document bestaat niet (meer). Ververs de pagina.");
    if (doc.sharePointItemId) throw new UserError("Titel, nummer en link van een document uit SharePoint wijzig je in SharePoint.");
    const v = value.trim();
    if (field === "title" && !v) throw new UserError("Een document heeft een titel nodig.");
    if (field === "webUrl" && v && !/^https:\/\/\S+$/i.test(v)) throw new UserError("Gebruik een https-link naar SharePoint.");
    const next = field === "documentNumber" ? v.slice(0, 50) || null : field === "title" ? v.slice(0, 300) : v.slice(0, 2000);
    const prev = doc[field];
    if ((prev ?? "") === (next ?? "")) return;
    await prisma.document.update({ where: { id: documentId }, data: { [field]: next } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: documentId,
      summary: `Relatiematrix: ${DOC_FIELDS[field].toLowerCase()} van "${documentLabel(doc)}" gewijzigd`,
      details: { changes: [{ field, label: DOC_FIELDS[field], from: prev ?? "", to: next ?? "" }] },
    });
    refresh();
  });
}

const newDocSchema = z.object({
  title: z.string().trim().min(1, "Vul een titel in").max(300),
  documentNumber: z.string().trim().max(50).optional(),
  sectionId: z.string().max(100).optional(),
});

/** Nieuwe kolom: een nieuw document (nog zonder link) onder een hoofdstuk. Een bestaand document kies je met placeDocument. */
export async function addMatrixDocument(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const parsed = newDocSchema.safeParse({
      title: formData.get("title") ?? "",
      documentNumber: formData.get("documentNumber") ?? "",
      sectionId: formData.get("sectionId") ?? "",
    });
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Controleer de invoer.");
    const { title, documentNumber, sectionId } = parsed.data;
    if (sectionId && !(await prisma.handbookSection.findUnique({ where: { id: sectionId } }))) throw new UserError("Dit hoofdstuk bestaat niet (meer).");
    const max = await prisma.document.aggregate({ where: { handbookSectionId: sectionId || null, matrixOrder: { not: null } }, _max: { matrixOrder: true } });
    const doc = await prisma.document.create({
      data: { title, documentNumber: documentNumber || null, webUrl: "", handbookSectionId: sectionId || null, matrixOrder: (max._max.matrixOrder ?? 0) + 10 },
    });
    await logAudit({ user, action: "CREATE", entityType: "Document", entityId: doc.id, summary: `Relatiematrix: kolom "${documentLabel(doc)}" toegevoegd` });
    refresh();
  });
}

/** Een document zonder link en zonder SharePoint-koppeling helemaal weghalen (bijv. een verkeerd ingelezen kolom). */
export async function deleteMatrixDocument(documentId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const doc = await prisma.document.findUnique({
      where: { id: documentId },
      include: { _count: { select: { processes: true, processSteps: true, legalRequirements: true } } },
    });
    if (!doc) return;
    if (doc.sharePointItemId || doc.webUrl)
      throw new UserError("Dit document heeft een link naar SharePoint; haal het uit de matrix of verwijder het in Documentbeheer.");
    if (doc._count.processes + doc._count.processSteps + doc._count.legalRequirements > 0)
      throw new UserError("Dit document is ook aan processen of wettelijke eisen gekoppeld; verwijder het in Documentbeheer.");
    await prisma.document.delete({ where: { id: documentId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "Document",
      entityId: documentId,
      summary: `Relatiematrix: kolom "${documentLabel(doc)}" verwijderd`,
    });
    refresh();
  });
}

/** Titel van een normeis (regel) direct vanuit de matrix. */
export async function saveRequirementTitle(requirementId: string, value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const v = value.trim().slice(0, 300);
    if (!v) throw new UserError("Een normeis heeft een titel nodig.");
    const req = await prisma.normRequirement.findUnique({ where: { id: requirementId }, include: { norm: { select: { code: true } } } });
    if (!req) throw new UserError("Deze normeis bestaat niet (meer). Ververs de pagina.");
    if (req.title === v) return;
    await prisma.normRequirement.update({ where: { id: requirementId }, data: { title: v } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `Relatiematrix: titel van ${req.norm.code} ${req.clause} gewijzigd`,
      details: { changes: [{ field: "title", label: "Titel", from: req.title, to: v }] },
    });
    refresh();
  });
}

const newReqSchema = z.object({
  clause: z
    .string()
    .trim()
    .min(1, "Vul het paragraafnummer in")
    .max(30)
    .regex(/^[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/, "Gebruik een paragraafnummer zoals 2.4 of 2.4.1"),
  title: z.string().trim().min(1, "Vul een titel in").max(300),
});

/** Nieuwe regel (normeis) in de matrix; de bovenliggende eis volgt uit het nummer. */
export async function addMatrixRequirement(normId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const parsed = newReqSchema.safeParse({ clause: formData.get("clause") ?? "", title: formData.get("title") ?? "" });
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Controleer de invoer.");
    const { clause, title } = parsed.data;
    const norm = await prisma.norm.findUnique({ where: { id: normId }, select: { id: true, code: true } });
    if (!norm) throw new UserError("Deze norm bestaat niet (meer).");
    const existing = await prisma.normRequirement.findMany({ where: { normId }, select: { id: true, clause: true, sortOrder: true } });
    if (existing.some((r) => r.clause === clause)) throw new UserError(`Paragraaf ${clause} bestaat al bij ${norm.code}.`);
    const parent = parentClause(clause, new Set(existing.map((r) => r.clause)));
    const sortOrder = existing.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 10;
    const req = await prisma.normRequirement.create({
      data: { normId, clause, title, parentId: parent ? existing.find((r) => r.clause === parent)!.id : null, sortOrder },
    });
    await logAudit({ user, action: "CREATE", entityType: "NormRequirement", entityId: req.id, summary: `Relatiematrix: ${norm.code} ${clause} toegevoegd` });
    refresh();
  });
}

/**
 * Regel verwijderen: alleen een normeis zonder onderliggende eisen en zonder enige koppeling of auditgegevens (anders
 * verdwijnt bewijs); alleen documentkruisjes mogen er nog staan, die vervallen mee.
 */
export async function deleteMatrixRequirement(requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const req = await prisma.normRequirement.findUnique({
      where: { id: requirementId },
      include: {
        norm: { select: { code: true } },
        _count: {
          select: {
            children: true,
            legalRequirements: true,
            environmentalAspects: true,
            processes: true,
            processSteps: true,
            risks: true,
            actions: true,
            findings: true,
            checklistItems: true,
            reports: true,
            objectives: true,
            evidenceSources: true,
            programItems: true,
            coveredByAudits: true,
          },
        },
      },
    });
    if (!req) return;
    const { children, ...rest } = req._count;
    if (children) throw new UserError(`${req.clause} heeft onderliggende normeisen; verwijder die eerst.`);
    if (Object.values(rest).some((n) => n > 0))
      throw new UserError(
        `${req.clause} is gekoppeld aan andere onderdelen of audits en blijft daarom bestaan (bewijs). Zet hem eventueel op "Niet van toepassing".`,
      );
    await prisma.normRequirement.delete({ where: { id: requirementId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `Relatiematrix: ${req.norm.code} ${req.clause} ${req.title} verwijderd`,
    });
    refresh();
  });
}

/** Bestaand document als kolom toevoegen (formulier: documentId + sectionId). */
export async function placeDocumentFromForm(formData: FormData): Promise<ActionResult> {
  const documentId = String(formData.get("documentId") ?? "");
  if (!documentId) return { error: "Kies een document." };
  return placeDocument(documentId, String(formData.get("sectionId") ?? ""));
}

/**
 * Regel als kopregel markeren (grijs, telt niet mee) of weer een gewone normeis maken. Alleen voor regels zonder
 * onderliggende eisen: een paragraaf mét onderliggende eisen is vanzelf een kopregel. Werkt via "niet van toepassing"
 * met een eigen reden, zodat de regel overal (normdekking, audits) niet meetelt; onderliggende eisen zijn er niet.
 */
export async function setRequirementHeading(requirementId: string, on: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const req = await prisma.normRequirement.findUnique({
      where: { id: requirementId },
      select: {
        id: true,
        clause: true,
        notApplicable: true,
        notApplicableReason: true,
        norm: { select: { code: true } },
        _count: { select: { children: true } },
      },
    });
    if (!req) throw new UserError("Deze normeis bestaat niet (meer). Ververs de pagina.");
    if (req._count.children) throw new UserError(`${req.clause} heeft onderliggende eisen en is daarom al een kopregel.`);
    const isHeading = req.notApplicable && req.notApplicableReason === HEADING_REASON;
    if (on === isHeading) return;
    if (!on && !isHeading) return;
    await prisma.normRequirement.update({
      where: { id: requirementId },
      data: on ? { notApplicable: true, notApplicableReason: HEADING_REASON } : { notApplicable: false, notApplicableReason: null },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `Relatiematrix: ${req.norm.code} ${req.clause} ${on ? "kopregel gemaakt (telt niet mee)" : "weer een gewone normeis"}`,
      details: {
        changes: [
          {
            field: "notApplicable",
            label: "Kopregel / niet van toepassing",
            from: req.notApplicable ? (req.notApplicableReason ?? "ja") : "nee",
            to: on ? HEADING_REASON : "nee",
          },
        ],
      },
    });
    refresh();
  });
}

/** Weergave van de hoofdstukkolommen (grijs / gewone kolom / niet tonen), voor iedereen. */
export async function saveChapterColumnMode(value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const option = CHAPTER_COLUMN_MODES.find((m) => m.value === value);
    if (!option) throw new UserError("Ongeldige keuze.");
    const mode = option.value;
    const row = await prisma.appSetting.findUnique({ where: { key: RELATION_MATRIX_SETTINGS_KEY } });
    const old = parseRelationMatrixSettings(row?.value);
    if (old.chapterColumns === mode) return;
    const json = JSON.stringify({ ...old, chapterColumns: mode });
    await prisma.appSetting.upsert({
      where: { key: RELATION_MATRIX_SETTINGS_KEY },
      create: { key: RELATION_MATRIX_SETTINGS_KEY, value: json, updatedById: user.id },
      update: { value: json, updatedById: user.id },
    });
    const label = (m: ChapterColumnMode) => CHAPTER_COLUMN_MODES.find((x) => x.value === m)?.label ?? m;
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "RelationMatrix",
      entityId: RELATION_MATRIX_SETTINGS_KEY,
      summary: `Relatiematrix: hoofdstukken als kolom → ${label(mode)}`,
      details: { changes: [{ field: "chapterColumns", label: "Hoofdstukken als kolom", from: label(old.chapterColumns), to: label(mode) }] },
    });
    refresh();
  });
}

const sortSections = <T extends { sortOrder: number; number: string }>(list: T[]) =>
  [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.number.localeCompare(b.number, "nl", { numeric: true }));

/**
 * Een kolom die bij het inlezen als hoofdstuk is herkend, is eigenlijk een document: het hoofdstuk vervalt, op zijn plek
 * komt een document (zonder link; daarna te koppelen aan een bestaand document) en de documenten eronder schuiven door
 * naar het vorige hoofdstuk, zodat de volgorde van de kolommen gelijk blijft.
 */
export async function chapterToDocument(sectionId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const sections = sortSections(await prisma.handbookSection.findMany({ select: { id: true, number: true, title: true, sortOrder: true } }));
    const idx = sections.findIndex((x) => x.id === sectionId);
    if (idx < 0) throw new UserError("Dit hoofdstuk bestaat niet (meer).");
    const section = sections[idx];
    const previous = idx > 0 ? sections[idx - 1] : null;
    const [before, under] = await Promise.all([
      prisma.document.aggregate({ where: { handbookSectionId: previous?.id ?? null, matrixOrder: { not: null } }, _max: { matrixOrder: true } }),
      prisma.document.findMany({ where: { handbookSectionId: section.id, matrixOrder: { not: null } }, orderBy: { matrixOrder: "asc" }, select: { id: true } }),
    ]);
    let order = before._max.matrixOrder ?? 0;
    const doc = await prisma.$transaction(async (tx) => {
      order += 10;
      const created = await tx.document.create({
        data: {
          title: section.title || section.number,
          documentNumber: section.number || null,
          webUrl: "",
          handbookSectionId: previous?.id ?? null,
          matrixOrder: order,
        },
      });
      for (const d of under) {
        order += 10;
        await tx.document.update({ where: { id: d.id }, data: { handbookSectionId: previous?.id ?? null, matrixOrder: order } });
      }
      await tx.handbookSection.delete({ where: { id: section.id } });
      return created;
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "RelationMatrix",
      entityId: doc.id,
      summary: `Relatiematrix: hoofdstuk ${section.number} ${section.title} is een document geworden`.replace(/\s+/g, " "),
      details: { changes: [{ field: "kind", label: "Soort kolom", from: "Hoofdstuk", to: "Document" }] },
    });
    refresh();
  });
}

/**
 * Omgekeerd: een documentkolom is eigenlijk een hoofdstuk. Er komt een hoofdstuk direct na het huidige hoofdstuk en de
 * documenten rechts ervan (binnen hetzelfde hoofdstuk) gaan eronder. Het document gaat uit de matrix, of wordt verwijderd
 * als het een lege kolom was (geen link en nergens aan gekoppeld). Een kolom met kruisjes kan geen hoofdstuk worden.
 */
export async function documentToChapter(documentId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const doc = await prisma.document.findUnique({
      where: { id: documentId },
      include: { _count: { select: { requirements: true, processes: true, processSteps: true, legalRequirements: true } } },
    });
    if (!doc || doc.matrixOrder === null) throw new UserError("Deze kolom staat niet (meer) in de matrix.");
    if (doc._count.requirements > 0)
      throw new UserError("Deze kolom heeft kruisjes (koppelingen met normeisen); een hoofdstuk kan dat niet hebben. Haal eerst de kruisjes weg.");
    const sections = sortSections(await prisma.handbookSection.findMany({ select: { id: true, number: true, title: true, sortOrder: true } }));
    const at = doc.handbookSectionId ? sections.findIndex((x) => x.id === doc.handbookSectionId) + 1 : 0;
    const emptyColumn = !doc.webUrl && !doc.sharePointItemId && doc._count.processes + doc._count.processSteps + doc._count.legalRequirements === 0;
    const section = await prisma.$transaction(async (tx) => {
      const created = await tx.handbookSection.create({
        data: { number: (doc.documentNumber ?? "").slice(0, 50), title: doc.title.slice(0, 300), sortOrder: 0 },
      });
      const ordered = [...sections.slice(0, at), created, ...sections.slice(at)];
      for (const [i, s] of ordered.entries()) await tx.handbookSection.update({ where: { id: s.id }, data: { sortOrder: (i + 1) * 10 } });
      await tx.document.updateMany({
        where: { handbookSectionId: doc.handbookSectionId, matrixOrder: { gt: doc.matrixOrder! } },
        data: { handbookSectionId: created.id },
      });
      if (emptyColumn) await tx.document.delete({ where: { id: doc.id } });
      else await tx.document.update({ where: { id: doc.id }, data: { handbookSectionId: null, matrixOrder: null } });
      return created;
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "RelationMatrix",
      entityId: section.id,
      summary: `Relatiematrix: kolom "${documentLabel(doc)}" is een hoofdstuk geworden${emptyColumn ? "" : " (het document blijft in Documentbeheer)"}`,
      details: { changes: [{ field: "kind", label: "Soort kolom", from: "Document", to: "Hoofdstuk" }] },
    });
    refresh();
  });
}

/**
 * Alle kruisjes van één document bij één norm weghalen (vanuit "Niet in de handboekindeling": zo verdwijnt een document
 * dat alleen via Documentbeheer aan de norm hing uit de matrix). De koppelingen met andere normen blijven.
 */
export async function unlinkDocumentFromNorm(documentId: string, normId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const doc = await prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, title: true, documentNumber: true, requirements: { where: { normId }, select: { id: true, clause: true } } },
    });
    if (!doc) throw new UserError("Dit document bestaat niet (meer).");
    if (!doc.requirements.length) return;
    const norm = await prisma.norm.findUnique({ where: { id: normId }, select: { code: true } });
    await prisma.document.update({ where: { id: documentId }, data: { requirements: { disconnect: doc.requirements.map((r) => ({ id: r.id })) } } });
    const clauses = doc.requirements.map((r) => r.clause).sort(compareClause);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Document",
      entityId: documentId,
      summary: `Relatiematrix: kruisjes van "${documentLabel(doc)}" bij ${norm?.code ?? "de norm"} weggehaald (${clauses.length})`,
      details: { changes: [{ field: "requirements", label: `Normeisen ${norm?.code ?? ""}`.trim(), from: clauses.join(", "), to: "" }] },
    });
    refresh();
  });
}
