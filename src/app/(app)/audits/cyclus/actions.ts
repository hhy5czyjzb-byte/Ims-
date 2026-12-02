"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuditType } from "@prisma/client";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { optionalText, parseForm, requiredText } from "@/lib/forms";
import { isPlaceholder, quarterLabel, quarterMid } from "@/lib/audit-program";
import { getProgramSettings, saveProgramSettings } from "@/lib/audit-program-data";

/*
 * Auditprogramma: onderdelen met minimale frequentie, projecties per kwartaal, audits inplannen/koppelen, onderbouwing,
 * auditteam en het inlezen van het eigen Excel-programma. Alles met recht audits.edit (QHSE).
 */

const revalidate = () => {
  revalidatePath("/audits", "layout");
};

const frequency = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v > 0 && v <= 120), "Kies een frequentie.");

const itemSchema = z.object({
  group: optionalText,
  name: requiredText(300),
  frequencyMonths: frequency,
  kind: z.enum(AuditType),
  auditor: optionalText,
  focus: optionalText,
});

async function nextOrder() {
  const last = await prisma.auditProgramItem.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}

export async function createProgramItem(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(itemSchema, formData);
    // Achter de laatste van hetzelfde kopje (anders onderaan), daarna de volgorde opnieuw nummeren.
    const lastInGroup = data.group
      ? await prisma.auditProgramItem.findFirst({ where: { group: data.group }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } })
      : null;
    const item = await prisma.auditProgramItem.create({ data: { ...data, sortOrder: lastInGroup ? lastInGroup.sortOrder + 1 : await nextOrder() } });
    if (lastInGroup) {
      const all = await prisma.auditProgramItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
      await prisma.$transaction(all.map((x, k) => prisma.auditProgramItem.update({ where: { id: x.id }, data: { sortOrder: (k + 1) * 10 } })));
    }
    await logAudit({
      user,
      action: "CREATE",
      entityType: "AuditProgramItem",
      entityId: item.id,
      summary: `Auditprogramma: onderdeel "${item.name}" toegevoegd`,
    });
    revalidate();
  });
}

const FIELDS = ["group", "name", "frequencyMonths", "kind", "auditor", "focus"] as const;

/** Eén veld van een onderdeel direct opslaan (vanuit de tabel "Onderdelen"). */
export async function saveProgramItemField(itemId: string, field: (typeof FIELDS)[number], value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    if (!FIELDS.includes(field)) throw new UserError("Onbekend veld.");
    const v = String(value ?? "").trim();
    let data: Record<string, unknown>;
    if (field === "name") {
      if (!v) throw new UserError("Een onderdeel heeft een naam nodig.");
      data = { name: v.slice(0, 300) };
    } else if (field === "frequencyMonths") data = { frequencyMonths: frequency.parse(v) };
    else if (field === "kind") data = { kind: z.enum(AuditType).parse(v) };
    else data = { [field]: v.slice(0, 10_000) || null };
    const item = await prisma.auditProgramItem.update({ where: { id: itemId }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgramItem",
      entityId: itemId,
      summary: `Auditprogramma: "${item.name}" gewijzigd (${field})`,
    });
    revalidate();
  });
}

export async function moveProgramItem(itemId: string, dir: "up" | "down"): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("audits.edit");
    const list = await prisma.auditProgramItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const i = list.findIndex((x) => x.id === itemId);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await prisma.$transaction(list.map((x, k) => prisma.auditProgramItem.update({ where: { id: x.id }, data: { sortOrder: (k + 1) * 10 } })));
    revalidate();
  });
}

export async function deleteProgramItem(itemId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const item = await prisma.auditProgramItem.delete({ where: { id: itemId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "AuditProgramItem",
      entityId: itemId,
      summary: `Auditprogramma: onderdeel "${item.name}" verwijderd (audits blijven bestaan)`,
    });
    revalidate();
  });
}

const quarterArgs = (year: number, quarter: number) => {
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || ![1, 2, 3, 4].includes(quarter)) throw new UserError("Ongeldig kwartaal.");
};

/** Projectie ("x") voor een onderdeel in een kwartaal aan- of uitzetten. */
export async function toggleProgramMark(itemId: string, year: number, quarter: number): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    quarterArgs(year, quarter);
    const existing = await prisma.auditProgramMark.findUnique({ where: { itemId_year_quarter: { itemId, year, quarter } } });
    if (existing) await prisma.auditProgramMark.delete({ where: { id: existing.id } });
    else await prisma.auditProgramMark.create({ data: { itemId, year, quarter } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgramItem",
      entityId: itemId,
      summary: `Auditprogramma: projectie ${quarterLabel({ year, quarter })} ${existing ? "weggehaald" : "gezet"}`,
    });
    revalidate();
  });
}

/** Een audit inplannen voor een onderdeel in een kwartaal; daarna naar de audit om hem verder in te vullen. */
export async function planProgramAudit(itemId: string, year: number, quarter: number): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    quarterArgs(year, quarter);
    const item = await prisma.auditProgramItem.findUnique({ where: { id: itemId } });
    if (!item) throw new UserError("Onderdeel niet gevonden.");
    const audit = await prisma.audit.create({
      data: {
        type: item.kind,
        title: `${item.kind === "INTERNAL" ? "Interne audit" : item.kind === "CUSTOMER" ? "Klantaudit" : "Externe audit"} ${item.name}`,
        plannedDate: quarterMid({ year, quarter }),
        auditor: item.auditor,
        scope: item.focus ? `Aandachtspunten: ${item.focus}` : null,
        programItems: { connect: [{ id: itemId }] },
      },
    });
    await prisma.auditProgramMark.deleteMany({ where: { itemId, year, quarter } });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Audit",
      entityId: audit.id,
      summary: `${auditCode(audit.number)} ingepland vanuit het auditprogramma (${item.name}, ${quarterLabel({ year, quarter })})`,
    });
    revalidate();
    redirect(`/audits/${audit.id}`);
  });
}

/** Een bestaande audit koppelen aan een onderdeel (de audit dekt het onderdeel af). */
export async function linkProgramAudit(itemId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const auditId = String(formData.get("auditId") ?? "");
    if (!auditId) throw new UserError("Kies een audit.");
    const audit = await prisma.audit.update({ where: { id: auditId }, data: { programItems: { connect: [{ id: itemId }] } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `${auditCode(audit.number)} gekoppeld aan een onderdeel van het auditprogramma`,
    });
    revalidate();
  });
}

export async function unlinkProgramAudit(itemId: string, auditId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const audit = await prisma.audit.update({ where: { id: auditId }, data: { programItems: { disconnect: [{ id: itemId }] } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `${auditCode(audit.number)} losgekoppeld van een onderdeel van het auditprogramma`,
    });
    revalidate();
  });
}

// ── Onderbouwing en auditteam ───────────────────────────────

export async function saveProgramRationale(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const settings = await getProgramSettings();
    settings.rationale =
      String(formData.get("rationale") ?? "")
        .trim()
        .slice(0, 50_000) || null;
    await saveProgramSettings(settings, user.id);
    await logAudit({ user, action: "UPDATE", entityType: "AuditProgram", entityId: "settings", summary: "Auditprogramma: onderbouwing frequenties gewijzigd" });
    revalidate();
  });
}

/** Competentie aan/uit voor een persoon in het auditteam. */
export async function toggleTeamSkill(person: string, skill: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const settings = await getProgramSettings();
    const row = settings.team.rows.find((r) => r.name === person);
    if (!row || !settings.team.columns.includes(skill)) throw new UserError("Niet gevonden; ververs de pagina.");
    row.skills = row.skills.includes(skill) ? row.skills.filter((s) => s !== skill) : [...row.skills, skill];
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "team",
      summary: `Auditteam: ${skill} voor ${person} ${row.skills.includes(skill) ? "aan" : "uit"}`,
    });
    revalidate();
  });
}

export async function addTeamEntry(kind: "person" | "skill", formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const name = String(formData.get("name") ?? "")
      .trim()
      .slice(0, 200);
    if (!name) throw new UserError(kind === "person" ? "Vul een naam in." : "Vul een competentie in.");
    const settings = await getProgramSettings();
    if (kind === "person") {
      if (settings.team.rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new UserError("Deze persoon staat er al.");
      settings.team.rows.push({ name, skills: [] });
    } else {
      if (settings.team.columns.some((c) => c.toLowerCase() === name.toLowerCase())) throw new UserError("Deze competentie staat er al.");
      settings.team.columns.push(name);
    }
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "team",
      summary: `Auditteam: ${kind === "person" ? "persoon" : "competentie"} "${name}" toegevoegd`,
    });
    revalidate();
  });
}

export async function removeTeamEntry(kind: "person" | "skill", name: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const settings = await getProgramSettings();
    if (kind === "person") settings.team.rows = settings.team.rows.filter((r) => r.name !== name);
    else {
      settings.team.columns = settings.team.columns.filter((c) => c !== name);
      for (const r of settings.team.rows) r.skills = r.skills.filter((s) => s !== name);
    }
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "team",
      summary: `Auditteam: ${kind === "person" ? "persoon" : "competentie"} "${name}" verwijderd`,
    });
    revalidate();
  });
}

// ── Inlezen van het eigen auditprogramma (Excel) ─────────────

const importSchema = z.object({
  fromYear: z.number().int().min(2000).max(2100),
  rationale: z.string().max(50_000).nullable(),
  team: z
    .object({
      columns: z.array(z.string().max(200)).max(50),
      rows: z.array(z.object({ name: z.string().max(200), skills: z.array(z.string().max(200)).max(50) })).max(200),
    })
    .nullable(),
  items: z
    .array(
      z.object({
        group: z.string().max(300).nullable(),
        name: z.string().min(1).max(300),
        frequencyMonths: z.number().int().min(1).max(120).nullable(),
        auditor: z.string().max(300).nullable(),
        kind: z.enum(AuditType),
        focus: z.string().max(10_000).nullable(),
        cells: z
          .array(
            z.object({ year: z.number().int(), quarter: z.number().int().min(1).max(4), token: z.string().max(60), done: z.boolean(), external: z.boolean() }),
          )
          .max(500),
      }),
    )
    .min(1)
    .max(500),
});

/**
 * Het eigen auditprogramma inlezen. Onderdelen worden bijgewerkt op kopje + naam (nieuwe aangemaakt, niets verwijderd).
 * Vanaf het gekozen jaar wordt elk auditnummer één audit in de app (bestaat er al een audit met dat nummer in de titel,
 * dan wordt die gekoppeld), gekoppeld aan alle onderdelen waar het nummer staat; groen = afgerond, anders gepland.
 * "x" en nummers zonder volgnummer ("AUD-26-xx") worden projecties.
 */
export async function importAuditProgram(input: unknown): Promise<{ error?: string; summary?: string }> {
  let summary: string | undefined;
  const res = await safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const parsed = importSchema.safeParse(input);
    if (!parsed.success) throw new UserError("De gegevens uit het bestand zijn niet geldig.");
    const d = parsed.data;

    // 1. Onderdelen
    const existing = await prisma.auditProgramItem.findMany();
    // Herkennen op kopje + naam + uitvoerder (dezelfde richtlijn kan intern én extern in het programma staan).
    const key = (g: string | null, n: string, a: string | null) =>
      `${(g ?? "").toLowerCase().trim()}|${n.toLowerCase().trim()}|${(a ?? "").toLowerCase().trim()}`;
    const byKey = new Map(existing.map((i) => [key(i.group, i.name, i.auditor), i]));
    const idOf = new Map<number, string>();
    let created = 0;
    let order = 10;
    for (const [idx, it] of d.items.entries()) {
      const data = {
        group: it.group,
        name: it.name,
        frequencyMonths: it.frequencyMonths,
        auditor: it.auditor,
        kind: it.kind,
        sortOrder: order,
        ...(it.focus ? { focus: it.focus } : {}),
      };
      order += 10;
      const found = byKey.get(key(it.group, it.name, it.auditor));
      const row = found ? await prisma.auditProgramItem.update({ where: { id: found.id }, data }) : await prisma.auditProgramItem.create({ data });
      if (!found) {
        created++;
        byKey.set(key(it.group, it.name, it.auditor), row);
      }
      idOf.set(idx, row.id);
    }

    // 2. Audits per nummer (vanaf het gekozen jaar) en projecties
    type Code = { year: number; quarter: number; done: boolean; external: boolean; items: Set<string> };
    const codes = new Map<string, Code>();
    const marks: { itemId: string; year: number; quarter: number }[] = [];
    let historic = 0;
    for (const [idx, it] of d.items.entries()) {
      const itemId = idOf.get(idx)!;
      for (const c of it.cells) {
        if (c.year < d.fromYear) {
          historic++;
          continue;
        }
        if (c.token === "x" || isPlaceholder(c.token)) {
          marks.push({ itemId, year: c.year, quarter: c.quarter });
          continue;
        }
        const k = c.token.toUpperCase();
        const cur = codes.get(k);
        if (!cur) codes.set(k, { year: c.year, quarter: c.quarter, done: c.done, external: c.external || it.kind === "EXTERNAL", items: new Set([itemId]) });
        else {
          cur.items.add(itemId);
          cur.done ||= c.done;
          if (c.year * 4 + c.quarter < cur.year * 4 + cur.quarter) Object.assign(cur, { year: c.year, quarter: c.quarter });
        }
      }
    }
    const audits = await prisma.audit.findMany({ select: { id: true, title: true } });
    let linked = 0;
    let newAudits = 0;
    for (const [code, c] of codes) {
      const connect = [...c.items].map((id) => ({ id }));
      const match = audits.find((a) => a.title.toUpperCase().includes(code));
      if (match) {
        await prisma.audit.update({ where: { id: match.id }, data: { programItems: { connect } } });
        linked++;
        continue;
      }
      const date = quarterMid({ year: c.year, quarter: c.quarter });
      const names = d.items.filter((_, i) => c.items.has(idOf.get(i)!)).map((i) => i.name);
      await prisma.audit.create({
        data: {
          type: c.external ? "EXTERNAL" : "INTERNAL",
          title: code,
          plannedDate: date,
          status: c.done ? "COMPLETED" : "PLANNED",
          completedDate: c.done ? date : null,
          scope: `Uit het auditprogramma: ${names.join(", ")}`,
          programItems: { connect },
        },
      });
      newAudits++;
    }
    const marked = marks.length ? (await prisma.auditProgramMark.createMany({ data: marks, skipDuplicates: true })).count : 0;

    // 3. Onderbouwing en auditteam (alleen als het bestand ze bevat)
    const settings = await getProgramSettings();
    if (d.rationale) settings.rationale = d.rationale;
    if (d.team && d.team.rows.length) settings.team = d.team;
    await saveProgramSettings(settings, user.id);

    summary = `${d.items.length} onderdelen (${created} nieuw), ${newAudits} audits aangemaakt, ${linked} bestaande audits gekoppeld, ${marked} projecties${historic ? `; ${historic} oudere vermeldingen (vóór ${d.fromYear}) niet overgenomen` : ""}.`;
    await logAudit({ user, action: "CREATE", entityType: "AuditProgram", entityId: "import", summary: `Auditprogramma ingelezen uit Excel: ${summary}` });
    revalidate();
  });
  return { error: res?.error, summary };
}

/** Kopje (afdeling) hernoemen voor alle onderdelen eronder (leeg = geen kopje). */
export async function renameProgramGroup(oldGroup: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const group =
      String(formData.get("section") ?? "")
        .trim()
        .slice(0, 300) || null;
    const r = await prisma.auditProgramItem.updateMany({ where: { group: oldGroup }, data: { group } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "groups",
      summary: `Auditprogramma: kopje "${oldGroup}" → "${group ?? "(geen)"}" (${r.count} onderdelen)`,
    });
    revalidate();
  });
}

/** Een hele afdeling (kopje) met al zijn onderdelen uit het programma halen; de audits zelf blijven bestaan. */
export async function deleteProgramGroup(group: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const r = await prisma.auditProgramItem.deleteMany({ where: { group } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "AuditProgram",
      entityId: "groups",
      summary: `Auditprogramma: afdeling "${group}" verwijderd (${r.count} onderdelen; audits blijven bestaan)`,
    });
    revalidate();
  });
}
