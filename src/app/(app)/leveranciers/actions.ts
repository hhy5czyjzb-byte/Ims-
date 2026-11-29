"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission, requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { optionalDate, optionalId, optionalText, parseForm, requiredText } from "@/lib/forms";
import { can, canFillSupplierEvaluation } from "@/lib/rbac";
import { SUPPLIER_STATUS_LABEL } from "@/lib/labels";
import {
  derivedValue,
  hasValidCertificate,
  isValidValue,
  nextRoundVersion,
  parseNameList,
  proposeVerdict,
  releaseProblems,
  scoreProblems,
  THRESHOLDS_KEY,
  visibleScores,
  type Verdict,
} from "@/lib/supplier-evaluation";
import { evaluationDate, getThresholds } from "@/lib/supplier-data";

const checkbox = z
  .literal("on")
  .optional()
  .transform((v) => v === "on");

function revalidateAll() {
  revalidatePath("/leveranciers", "layout");
  revalidatePath("/");
}

// ── Leveranciers ──────────────────────────────────────────────

const supplierSchema = z.object({
  name: requiredText(200),
  type: z.enum(["SUPPLIER", "SUBCONTRACTOR"]),
  critical: checkbox,
  products: optionalText,
  contactName: optionalText,
  email: optionalText,
  phone: optionalText,
  disciplineId: optionalId,
  notes: optionalText,
});

async function nameTaken(name: string, exceptId?: string) {
  return !!(await prisma.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } }));
}

export async function createSupplier(formData: FormData): Promise<ActionResult> {
  let id = "";
  const r = await safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const data = parseForm(supplierSchema, formData);
    if (await nameTaken(data.name)) throw new UserError(`Leverancier "${data.name}" bestaat al.`);
    const s = await prisma.supplier.create({ data });
    id = s.id;
    await logAudit({ user, action: "CREATE", entityType: "Supplier", entityId: s.id, summary: `Leverancier "${s.name}" toegevoegd` });
    revalidateAll();
  });
  if (r?.error) return r;
  redirect(`/leveranciers/register/${id}`);
}

export async function updateSupplier(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { active, ...data } = parseForm(supplierSchema.extend({ active: checkbox }), formData);
    if (await nameTaken(data.name, id)) throw new UserError(`Leverancier "${data.name}" bestaat al.`);
    await prisma.supplier.update({ where: { id }, data: { ...data, active } });
    await logAudit({ user, action: "UPDATE", entityType: "Supplier", entityId: id, summary: `Leverancier "${data.name}" gewijzigd` });
    revalidateAll();
  });
}

/** Meerdere leveranciers in één keer (een geplakte lijst, één naam per regel). Bestaande namen worden overgeslagen. */
export async function addSuppliersFromList(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { names, type, critical } = parseForm(
      z.object({ names: z.string().max(20000), type: z.enum(["SUPPLIER", "SUBCONTRACTOR"]), critical: checkbox }),
      formData,
    );
    const list = parseNameList(names);
    if (!list.length) throw new UserError("Plak één of meer namen (één per regel).");
    const existing = new Set((await prisma.supplier.findMany({ select: { name: true } })).map((s) => s.name.toLowerCase()));
    const add = list.filter((n) => !existing.has(n.toLowerCase()));
    if (add.length) await prisma.supplier.createMany({ data: add.map((name) => ({ name, type, critical })) });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Supplier",
      summary: `${add.length} leverancier(s) toegevoegd uit een lijst${list.length > add.length ? ` (${list.length - add.length} bestonden al)` : ""}`,
    });
    revalidateAll();
  });
}

export async function deleteSupplier(id: string): Promise<ActionResult> {
  const r = await safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const s = await prisma.supplier.findUnique({ where: { id }, include: { _count: { select: { evaluations: true, reports: true } } } });
    if (!s) throw new UserError("Leverancier niet gevonden.");
    if (s._count.evaluations || s._count.reports)
      throw new UserError("Deze leverancier heeft beoordelingen of meldingen (bewijs). Zet hem op niet actief in plaats van verwijderen.");
    await prisma.supplier.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Supplier", entityId: id, summary: `Leverancier "${s.name}" verwijderd` });
    revalidateAll();
  });
  if (r?.error) return r;
  redirect("/leveranciers/register");
}

// ── Certificaten ──────────────────────────────────────────────

const MAX_FILE = 4 * 1024 * 1024;
const certSchema = z.object({
  kind: z.enum(["VCA", "ISO14001", "ISO9001", "OTHER"]),
  name: optionalText,
  number: optionalText,
  validUntil: optionalDate,
  link: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || null)
    .refine((v) => !v || /^https:\/\//i.test(v), "De link moet beginnen met https://"),
});

/** Bijlage: pdf of afbeelding, max. 4 MB; soort op de inhoud gecontroleerd. */
async function readAttachment(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > MAX_FILE) throw new UserError("De bijlage is groter dan 4 MB. Verklein hem of gebruik een link naar SharePoint.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { sniffImage } = await import("@/lib/image-sniff");
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  const type = isPdf ? "application/pdf" : sniffImage(bytes);
  if (!type) throw new UserError("Alleen een pdf of afbeelding (png, jpg) als bijlage.");
  return { fileName: file.name.slice(0, 200), fileType: type, fileSize: bytes.length, fileData: Buffer.from(bytes) };
}

export async function addCertificate(supplierId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const data = parseForm(certSchema, formData);
    const file = await readAttachment(formData);
    const c = await prisma.supplierCertificate.create({ data: { ...data, ...(file ?? {}), supplierId } });
    await logAudit({ user, action: "CREATE", entityType: "SupplierCertificate", entityId: c.id, summary: `Certificaat ${data.kind} toegevoegd` });
    revalidateAll();
  });
}

export async function updateCertificate(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const data = parseForm(certSchema, formData);
    const file = await readAttachment(formData);
    await prisma.supplierCertificate.update({ where: { id }, data: { ...data, ...(file ?? {}) } });
    await logAudit({ user, action: "UPDATE", entityType: "SupplierCertificate", entityId: id, summary: `Certificaat ${data.kind} gewijzigd` });
    revalidateAll();
  });
}

export async function deleteCertificate(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const c = await prisma.supplierCertificate.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "SupplierCertificate", entityId: id, summary: `Certificaat ${c.kind} verwijderd` });
    revalidateAll();
  });
}

// ── Rondes ────────────────────────────────────────────────────

/** Scores klaarzetten uit de actieve criteria (overgenomen, zodat de beoordeling bewijs blijft als criteria wijzigen). */
async function scoreRows(evaluationId: string, skipCriterionIds: Set<string> = new Set()) {
  const criteria = await prisma.supplierCriterion.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  return criteria
    .filter((c) => !skipCriterionIds.has(c.id))
    .map((c) => ({
      evaluationId,
      criterionId: c.id,
      category: c.category,
      description: c.description,
      scoreType: c.scoreType,
      sortOrder: c.sortOrder,
      onlyWithoutVca: c.onlyWithoutVca,
      deriveFrom: c.deriveFrom,
      helpSource: c.helpSource,
    }));
}

async function createEvaluation(roundId: string, supplierId: string, evaluatorId: string | null | undefined) {
  const e = await prisma.supplierEvaluation.create({ data: { roundId, supplierId, evaluatorId: evaluatorId ?? null } });
  const rows = await scoreRows(e.id);
  if (rows.length) await prisma.supplierScore.createMany({ data: rows });
  return e;
}

const roundSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  dueDate: optionalDate,
  evaluatorId: optionalId,
  notes: optionalText,
});

/** Nieuwe ronde: versie automatisch (2025.01, …) en een conceptbeoordeling voor elke actieve kritische leverancier. */
export async function openRound(formData: FormData): Promise<ActionResult> {
  let id = "";
  const r = await safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const data = parseForm(roundSchema, formData);
    if (!(await prisma.supplierCriterion.count({ where: { active: true } }))) throw new UserError("Er zijn nog geen actieve criteria (tabblad Criteria).");
    const versions = (await prisma.supplierEvaluationRound.findMany({ where: { year: data.year }, select: { version: true } })).map((v) => v.version);
    const round = await prisma.supplierEvaluationRound.create({
      data: {
        year: data.year,
        version: nextRoundVersion(data.year, versions),
        dueDate: data.dueDate ?? new Date(Date.UTC(data.year, 11, 31)),
        notes: data.notes,
        createdById: user.id,
      },
    });
    id = round.id;
    const suppliers = await prisma.supplier.findMany({ where: { active: true, critical: true }, select: { id: true } });
    for (const s of suppliers) await createEvaluation(round.id, s.id, data.evaluatorId);
    await logAudit({
      user,
      action: "CREATE",
      entityType: "SupplierEvaluationRound",
      entityId: round.id,
      summary: `Beoordelingsronde ${round.version} geopend met ${suppliers.length} conceptbeoordeling(en)`,
    });
    revalidateAll();
  });
  if (r?.error) return r;
  redirect(`/leveranciers?ronde=${id}`);
}

export async function addSupplierToRound(roundId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { supplierId, evaluatorId } = parseForm(z.object({ supplierId: requiredText(100), evaluatorId: optionalId }), formData);
    const round = await prisma.supplierEvaluationRound.findUnique({ where: { id: roundId } });
    if (!round || round.status !== "OPEN") throw new UserError("Deze ronde is niet (meer) open.");
    if (await prisma.supplierEvaluation.findUnique({ where: { roundId_supplierId: { roundId, supplierId } } }))
      throw new UserError("Deze leverancier staat al in de ronde.");
    const e = await createEvaluation(roundId, supplierId, evaluatorId);
    await logAudit({ user, action: "CREATE", entityType: "SupplierEvaluation", entityId: e.id, summary: `Leverancier toegevoegd aan ronde ${round.version}` });
    revalidateAll();
  });
}

export async function closeRound(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const open = await prisma.supplierEvaluation.count({ where: { roundId: id, status: { not: "RELEASED" } } });
    if (open) throw new UserError(`Nog ${open} beoordeling(en) niet vrijgegeven. Geef ze vrij of haal ze uit de ronde.`);
    const r = await prisma.supplierEvaluationRound.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
    await logAudit({ user, action: "UPDATE", entityType: "SupplierEvaluationRound", entityId: id, summary: `Beoordelingsronde ${r.version} afgesloten` });
    revalidateAll();
  });
}

export async function reopenRound(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const r = await prisma.supplierEvaluationRound.update({ where: { id }, data: { status: "OPEN", closedAt: null } });
    await logAudit({ user, action: "UPDATE", entityType: "SupplierEvaluationRound", entityId: id, summary: `Beoordelingsronde ${r.version} heropend` });
    revalidateAll();
  });
}

export async function updateRound(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { dueDate, notes } = parseForm(z.object({ dueDate: optionalDate, notes: optionalText }), formData);
    const r = await prisma.supplierEvaluationRound.update({ where: { id }, data: { ...(dueDate ? { dueDate } : {}), notes } });
    await logAudit({ user, action: "UPDATE", entityType: "SupplierEvaluationRound", entityId: id, summary: `Beoordelingsronde ${r.version} gewijzigd` });
    revalidateAll();
  });
}

// ── Beoordelingen ─────────────────────────────────────────────

async function loadForFill(id: string) {
  const user = await requireUser();
  const e = await prisma.supplierEvaluation.findUnique({
    where: { id },
    include: { round: true, supplier: { include: { certificates: { select: { kind: true, validUntil: true } } } }, scores: true },
  });
  if (!e) throw new UserError("Beoordeling niet gevonden.");
  if (!canFillSupplierEvaluation(user, { evaluatorId: e.evaluatorId, status: e.status, roundStatus: e.round.status }))
    throw new UserError("Je kunt deze beoordeling niet (meer) wijzigen.");
  return { user, e };
}

const STEPS = ["kwaliteit", "milieu", "vca", "afronden"] as const;

/** Scores en toelichtingen opslaan (tussentijds, als concept). Velden: v_<scoreId>, n_<scoreId>, plus datum en samenvatting. */
export async function saveScores(id: string, formData: FormData): Promise<ActionResult> {
  const next = String(formData.get("next") ?? "");
  const r = await safeAction(async () => {
    const { user, e } = await loadForFill(id);
    const ops = [];
    for (const s of e.scores) {
      if (!formData.has(`v_${s.id}`) && !formData.has(`n_${s.id}`)) continue;
      const raw = String(formData.get(`v_${s.id}`) ?? "");
      const value = raw === "" ? null : isValidValue(s.scoreType, raw) ? raw : s.value;
      const note = formData.has(`n_${s.id}`)
        ? String(formData.get(`n_${s.id}`) ?? "")
            .trim()
            .slice(0, 2000) || null
        : s.note;
      if (value !== s.value || note !== s.note) ops.push(prisma.supplierScore.update({ where: { id: s.id }, data: { value, note } }));
    }
    const extra: { date?: Date | null; summary?: string | null } = {};
    if (formData.has("date")) {
      const d = String(formData.get("date") ?? "");
      extra.date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`) : null;
    }
    if (formData.has("summary"))
      extra.summary =
        String(formData.get("summary") ?? "")
          .trim()
          .slice(0, 4000) || null;
    if (Object.keys(extra).length) ops.push(prisma.supplierEvaluation.update({ where: { id }, data: extra }));
    if (ops.length) await prisma.$transaction(ops);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "SupplierEvaluation",
      entityId: id,
      summary: `Beoordeling ${e.supplier.name} ${e.round.version} opgeslagen (${ops.length} score(s))`,
    });
    revalidateAll();
  });
  if (r?.error) return r;
  if ((STEPS as readonly string[]).includes(next)) redirect(`/leveranciers/beoordeling/${id}?stap=${next}`);
}

/** Lege afgeleide scores (bijv. ISO 14001) vullen uit de certificaten; de beoordelaar kan ze daarna wijzigen. */
export async function fillDerivedScores(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { e } = await loadForFill(id);
    const on = evaluationDate(e);
    const ops = e.scores
      .filter((s) => s.deriveFrom && !s.value)
      .map((s) => prisma.supplierScore.update({ where: { id: s.id }, data: { value: derivedValue(s.deriveFrom, e.supplier.certificates, on) } }));
    if (ops.length) await prisma.$transaction(ops);
    revalidateAll();
  });
}

async function checkComplete(e: Awaited<ReturnType<typeof loadForFill>>["e"]) {
  const on = evaluationDate(e);
  const vca = hasValidCertificate(e.supplier.certificates, "VCA", on);
  const visible = visibleScores(e.scores, vca);
  const problems = scoreProblems(visible, { certs: e.supplier.certificates, on });
  if (problems.length) throw new UserError(problems.join(" "));
  return { on, vca, visible };
}

/** Indienen door de beoordelaar: alles ingevuld en toelichting waar nodig; het voorstel voor het eindoordeel wordt vastgelegd. */
export async function submitEvaluation(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { user, e } = await loadForFill(id);
    const { on, visible } = await checkComplete(e);
    const proposed = proposeVerdict(visible, await getThresholds());
    await prisma.supplierEvaluation.update({
      where: { id },
      data: { status: "SUBMITTED", submittedAt: new Date(), proposedVerdict: proposed, date: e.date ?? on },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "SupplierEvaluation",
      entityId: id,
      summary: `Beoordeling ${e.supplier.name} ${e.round.version} ingediend (voorstel: ${proposed ? SUPPLIER_STATUS_LABEL[proposed].toLowerCase() : "—"})`,
    });
    revalidateAll();
  });
}

/** Terug naar concept (QHSE), met een reden voor de beoordelaar. */
export async function returnEvaluation(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { reason } = parseForm(z.object({ reason: requiredText(1000) }), formData);
    const e = await prisma.supplierEvaluation.findUnique({ where: { id }, include: { supplier: true, round: true } });
    if (!e || e.status !== "SUBMITTED") throw new UserError("Alleen een ingediende beoordeling kan terug naar concept.");
    await prisma.supplierEvaluation.update({ where: { id }, data: { status: "DRAFT", proposedVerdict: null } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "SupplierEvaluation",
      entityId: id,
      summary: `Beoordeling ${e.supplier.name} ${e.round.version} teruggezet naar concept: ${reason}`,
    });
    revalidateAll();
  });
}

const releaseSchema = z.object({ verdict: z.enum(["APPROVED", "CONDITIONAL", "REJECTED"]), verdictReason: optionalText });

/** Vrijgeven (QHSE): eindoordeel (voorstel of overschreven met reden); bij voorwaardelijk/afgekeurd minimaal één verbeteractie. Daarna alleen-lezen. */
export async function releaseEvaluation(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { e } = await loadForFill(id);
    const { verdict, verdictReason } = parseForm(releaseSchema, formData);
    const { on, vca, visible } = await checkComplete(e);
    const proposed = proposeVerdict(visible, await getThresholds());
    const actions = await prisma.action.count({ where: { supplierEvaluationId: id, status: { not: "CANCELLED" } } });
    const problems = releaseProblems({ verdict: verdict as Verdict, proposed, reason: verdictReason, openActions: actions });
    if (problems.length) throw new UserError(problems.join(" "));
    await prisma.supplierEvaluation.update({
      where: { id },
      data: {
        status: "RELEASED",
        verdict,
        proposedVerdict: proposed,
        verdictReason: verdict !== proposed ? verdictReason : null,
        vcaCertified: vca,
        date: e.date ?? on,
        submittedAt: e.submittedAt ?? new Date(),
        releasedAt: new Date(),
        releasedById: user.id,
      },
    });
    // Laatste oordeel van de leverancier: van de meest recente vrijgegeven ronde.
    const latest = await prisma.supplierEvaluation.findFirst({
      where: { supplierId: e.supplierId, status: "RELEASED" },
      orderBy: [{ round: { year: "desc" } }, { round: { version: "desc" } }],
      select: { verdict: true },
    });
    if (latest?.verdict) await prisma.supplier.update({ where: { id: e.supplierId }, data: { status: latest.verdict } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "SupplierEvaluation",
      entityId: id,
      summary: `Beoordeling ${e.supplier.name} ${e.round.version} vrijgegeven: ${SUPPLIER_STATUS_LABEL[verdict].toLowerCase()}${verdict !== proposed ? ` (voorstel ${proposed ? SUPPLIER_STATUS_LABEL[proposed].toLowerCase() : "—"}; reden: ${verdictReason})` : ""}`,
    });
    revalidateAll();
  });
}

export async function assignEvaluator(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { evaluatorId } = parseForm(z.object({ evaluatorId: optionalId }), formData);
    const e = await prisma.supplierEvaluation.findUnique({ where: { id }, include: { supplier: true } });
    if (!e || e.status === "RELEASED") throw new UserError("Een vrijgegeven beoordeling kan niet meer wijzigen.");
    await prisma.supplierEvaluation.update({ where: { id }, data: { evaluatorId } });
    await logAudit({ user, action: "UPDATE", entityType: "SupplierEvaluation", entityId: id, summary: `Beoordelaar gewijzigd voor ${e.supplier.name}` });
    revalidateAll();
  });
}

/** Leverancier uit de ronde halen (niet vrijgegeven), bijv. als er dat jaar niets is afgenomen. */
export async function removeEvaluation(id: string): Promise<ActionResult> {
  const r = await safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const e = await prisma.supplierEvaluation.findUnique({ where: { id }, include: { supplier: true, round: true } });
    if (!e) throw new UserError("Beoordeling niet gevonden.");
    if (e.status === "RELEASED") throw new UserError("Een vrijgegeven beoordeling is bewijs en kan niet worden verwijderd.");
    await prisma.supplierEvaluation.delete({ where: { id } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "SupplierEvaluation",
      entityId: id,
      summary: `${e.supplier.name} uit ronde ${e.round.version} gehaald`,
    });
    revalidateAll();
  });
  if (r?.error) return r;
  redirect("/leveranciers");
}

/** Nieuwe criteria (na het openen van de ronde) toevoegen aan een niet-vrijgegeven beoordeling. */
export async function addNewCriteria(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { e } = await loadForFill(id);
    const rows = await scoreRows(id, new Set(e.scores.map((s) => s.criterionId).filter(Boolean) as string[]));
    if (rows.length) await prisma.supplierScore.createMany({ data: rows });
    revalidateAll();
  });
}

const actionSchema = z.object({ title: requiredText(300), ownerId: optionalId, ownerText: optionalText, deadline: optionalDate });

/** Verbeteractie bij een beoordeling (komt in de actielijst, bron Leveranciersbeoordeling). */
export async function createSupplierAction(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requireUser();
    const e = await prisma.supplierEvaluation.findUnique({ where: { id }, include: { supplier: true, round: true } });
    if (!e) throw new UserError("Beoordeling niet gevonden.");
    const mayFill = canFillSupplierEvaluation(user, { evaluatorId: e.evaluatorId, status: e.status, roundStatus: e.round.status });
    if (!mayFill && !can(user.role, "suppliers.manage")) throw new UserError("Je hebt geen rechten voor deze handeling.");
    if (e.status === "RELEASED" && !can(user.role, "suppliers.manage")) throw new UserError("Deze beoordeling is vrijgegeven.");
    const data = parseForm(actionSchema, formData);
    const a = await prisma.action.create({
      data: {
        ...data,
        source: "SUPPLIER_EVALUATION",
        kind: "IMPROVEMENT",
        description: `Verbeteractie leverancier ${e.supplier.name} (beoordeling ${e.round.version}).`,
        supplierEvaluationId: id,
        createdById: user.id,
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Action",
      entityId: a.id,
      summary: `Actie #${a.number} "${a.title}" bij leveranciersbeoordeling ${e.supplier.name} ${e.round.version}`,
    });
    revalidateAll();
    revalidatePath("/acties");
  });
}

// ── Criteria en drempels ──────────────────────────────────────

const criterionSchema = z.object({
  category: z.enum(["QUALITY", "ENVIRONMENT", "VCA"]),
  description: requiredText(300),
  scoreType: z.enum(["GMS", "YES_NO"]),
  onlyWithoutVca: checkbox,
  deriveFrom: z
    .union([z.enum(["VCA", "ISO14001", "ISO9001", "OTHER"]), z.literal("")])
    .optional()
    .transform((v) => v || null),
  helpSource: z
    .union([z.enum(["complaints", "incidents", "environment"]), z.literal("")])
    .optional()
    .transform((v) => v || null),
});

export async function createCriterion(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const data = parseForm(criterionSchema, formData);
    const last = await prisma.supplierCriterion.aggregate({ _max: { sortOrder: true } });
    const c = await prisma.supplierCriterion.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 10 } });
    await logAudit({ user, action: "CREATE", entityType: "SupplierCriterion", entityId: c.id, summary: `Criterium "${c.description}" toegevoegd` });
    revalidateAll();
  });
}

export async function updateCriterion(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const { active, ...data } = parseForm(criterionSchema.extend({ active: checkbox }), formData);
    await prisma.supplierCriterion.update({ where: { id }, data: { ...data, active } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "SupplierCriterion",
      entityId: id,
      summary: `Criterium "${data.description}" gewijzigd${active ? "" : " (niet actief)"}`,
    });
    revalidateAll();
  });
}

export async function moveCriterion(id: string, direction: "up" | "down"): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("suppliers.manage");
    const c = await prisma.supplierCriterion.findUnique({ where: { id } });
    if (!c) throw new UserError("Criterium niet gevonden.");
    const all = await prisma.supplierCriterion.findMany({ where: { category: c.category }, orderBy: { sortOrder: "asc" } });
    const i = all.findIndex((x) => x.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= all.length) return;
    const [a, b] = [all[i], all[j]];
    await prisma.$transaction([
      prisma.supplierCriterion.update({ where: { id: a.id }, data: { sortOrder: b.sortOrder } }),
      prisma.supplierCriterion.update({ where: { id: b.id }, data: { sortOrder: a.sortOrder } }),
    ]);
    revalidateAll();
  });
}

export async function deleteCriterion(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const c = await prisma.supplierCriterion.findUnique({ where: { id }, include: { _count: { select: { scores: true } } } });
    if (!c) throw new UserError("Criterium niet gevonden.");
    if (c._count.scores) throw new UserError("Dit criterium is al gebruikt in beoordelingen. Zet het op niet actief in plaats van verwijderen.");
    await prisma.supplierCriterion.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "SupplierCriterion", entityId: id, summary: `Criterium "${c.description}" verwijderd` });
    revalidateAll();
  });
}

const thresholdSchema = z.object({
  rejectS: z.coerce.number().int().min(1).max(50),
  conditionalS: z.coerce.number().int().min(1).max(50),
  conditionalM: z.coerce.number().int().min(1).max(50),
});

export async function saveThresholds(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("suppliers.manage");
    const t = parseForm(thresholdSchema, formData);
    if (t.conditionalS > t.rejectS) throw new UserError("Het aantal S voor voorwaardelijk kan niet hoger zijn dan voor afgekeurd.");
    await prisma.appSetting.upsert({
      where: { key: THRESHOLDS_KEY },
      create: { key: THRESHOLDS_KEY, value: JSON.stringify(t), updatedById: user.id },
      update: { value: JSON.stringify(t), updatedById: user.id },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AppSetting",
      entityId: THRESHOLDS_KEY,
      summary: `Drempels leveranciersbeoordeling: afgekeurd vanaf ${t.rejectS}× S, voorwaardelijk vanaf ${t.conditionalS}× S of ${t.conditionalM}× M`,
    });
    revalidateAll();
  });
}
