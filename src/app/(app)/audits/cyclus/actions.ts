"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normEdition, translateClause } from "@/lib/norm-versions";
import { notApplicableSet } from "@/lib/applicability";
import { AuditType } from "@prisma/client";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { optionalText, parseForm, requiredText } from "@/lib/forms";
import { isPlaceholder, nextOwnCode, ownCode, quarterLabel, quarterMid } from "@/lib/audit-program";
import { leavesUnder, titlesWithCodes } from "@/lib/audit-gaps";
import { loadPlanProposal } from "@/lib/plan-proposal-data";
import { codeYear, quarterFromText } from "@/lib/audit-program-v2";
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
  code: optionalText,
  units: optionalText,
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

const FIELDS = ["group", "name", "frequencyMonths", "kind", "auditor", "focus", "code", "units", "norms", "lastDone", "notes"] as const;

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
    else if (field === "code") data = { code: v.slice(0, 20) || null };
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
    const item = await prisma.auditProgramItem.findUnique({ where: { id: itemId }, include: { requirements: { select: { id: true } } } });
    if (!item) throw new UserError("Onderdeel niet gevonden.");
    const audit = await createProgramAudit(item, year, quarter);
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

/**
 * Planningsvoorstel accepteren: de P's van de audits met een frequentie in de 3 jaar vanaf `startYear` worden vervangen door
 * het voorstel (opnieuw berekend, dus precies wat op het scherm stond). Optioneel worden de audits van het eerste jaar direct
 * aangemaakt als geplande audit, met nummer en checklist.
 */
export async function acceptPlanProposal(startYear: number, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    if (!Number.isInteger(startYear) || startYear < 2000 || startYear > 2100) throw new UserError("Ongeldig startjaar.");
    const withAudits = formData.get("audits") === "on";
    const { proposal, items } = await loadPlanProposal(startYear);
    const planned = proposal.rows.filter((r) => r.quarters.length);
    if (!planned.length) throw new UserError("Het voorstel is leeg: er hoeft in deze cyclus niets extra ingepland te worden.");
    const years = [startYear, startYear + 1, startYear + 2];
    const withFrequency = items.filter((it) => it.frequencyMonths).map((it) => it.id);
    const toAudit = withAudits ? planned.flatMap((r) => r.quarters.filter((q) => q.year === startYear).map((q) => ({ itemId: r.id, ...q }))) : [];
    const marks = planned.flatMap((r) =>
      r.quarters.filter((q) => !toAudit.some((a) => a.itemId === r.id && a.year === q.year && a.quarter === q.quarter)).map((q) => ({ itemId: r.id, ...q })),
    );
    await prisma.$transaction([
      prisma.auditProgramMark.deleteMany({ where: { itemId: { in: withFrequency }, year: { in: years } } }),
      prisma.auditProgramMark.createMany({ data: marks, skipDuplicates: true }),
    ]);
    const created: string[] = [];
    for (const a of toAudit) {
      const item = await prisma.auditProgramItem.findUnique({ where: { id: a.itemId }, include: { requirements: { select: { id: true } } } });
      if (!item) continue;
      const audit = await createProgramAudit(item, a.year, a.quarter);
      created.push(ownCode(audit.title) ?? auditCode(audit.number));
    }
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "programma",
      summary: `Planningsvoorstel ${startYear}–${startYear + 2} geaccepteerd: ${marks.length} kwartalen gepland (P)${
        created.length ? `, ${created.length} audits aangemaakt (${created.join(", ")})` : ""
      }`,
    });
    revalidate();
    redirect(`/audits/cyclus?van=${startYear}`);
  });
}

/**
 * Geplande audit aanmaken voor een audit van het programma in een kwartaal: eigen nummer (AUD-JJ-NN), soort, uitvoerder en
 * aandachtspunten overgenomen, en de normen + checklist uit de normdekking van het programma (de paragrafen van deze code,
 * zonder niet-toepasselijke eisen).
 */
async function createProgramAudit(
  item: {
    id: string;
    kind: AuditType;
    name: string;
    code: string | null;
    units: string | null;
    auditor: string | null;
    focus: string | null;
    requirements: { id: string }[];
  },
  year: number,
  quarter: number,
) {
  const { leafIds, normIds } = await leavesUnder(item.requirements.map((r) => r.id));
  const code = nextOwnCode(await titlesWithCodes(year), year);
  const kind = item.kind === "INTERNAL" ? "Interne audit" : item.kind === "CUSTOMER" ? "Klantaudit" : "Externe audit";
  return prisma.audit.create({
    data: {
      type: item.kind,
      title: `${code} – ${kind} ${item.code ? `${item.code}: ` : ""}${item.name}`.slice(0, 300),
      plannedDate: quarterMid({ year, quarter }),
      auditor: item.auditor,
      scope:
        [item.units ? `Onderdelen/locaties: ${item.units}` : null, item.focus ? `Aandachtspunten: ${item.focus}` : null].filter(Boolean).join("\n\n") || null,
      programItems: { connect: [{ id: item.id }] },
      norms: { connect: normIds.map((id) => ({ id })) },
      checklist: { create: leafIds.map((requirementId) => ({ requirementId })) },
    },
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

// ── Onderdelen en locaties (dekking per onderdeel) ───────────

const UNIT_FIELDS = ["group", "name", "norms", "itemId", "last", "lastAudit", "source"] as const;

/** "Q2 2026" → kwartaal; "nooit" of leeg → null. */
function parseLast(v: string): { lastYear: number | null; lastQuarter: number | null } {
  if (!v || /nooit|^-+$|^–$/i.test(v)) return { lastYear: null, lastQuarter: null };
  const q = quarterFromText(v);
  if (!q) throw new UserError('Vul het kwartaal in als "Q2 2026", of laat het leeg (nooit geaudit).');
  return { lastYear: q.year, lastQuarter: q.quarter };
}

export async function createProgramUnit(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const data = parseForm(
      z.object({ group: optionalText, name: requiredText(300), itemId: optionalText, last: z.string().trim().default(""), lastAudit: optionalText }),
      formData,
    );
    const last = await prisma.auditProgramUnit.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const unit = await prisma.auditProgramUnit.create({
      data: {
        group: data.group,
        name: data.name,
        itemId: data.itemId,
        lastAudit: data.lastAudit?.toUpperCase() ?? null,
        ...parseLast(data.last),
        sortOrder: (last?.sortOrder ?? 0) + 10,
      },
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "AuditProgramUnit",
      entityId: unit.id,
      summary: `Auditprogramma: onderdeel/locatie "${unit.name}" toegevoegd`,
    });
    revalidate();
  });
}

export async function saveProgramUnitField(unitId: string, field: (typeof UNIT_FIELDS)[number], value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    if (!UNIT_FIELDS.includes(field)) throw new UserError("Onbekend veld.");
    const v = String(value ?? "").trim();
    let data: Record<string, unknown>;
    if (field === "name") {
      if (!v) throw new UserError("Een onderdeel heeft een naam nodig.");
      data = { name: v.slice(0, 300) };
    } else if (field === "last") data = parseLast(v);
    else if (field === "lastAudit") data = { lastAudit: v.toUpperCase().slice(0, 40) || null };
    else data = { [field]: v.slice(0, 1000) || null };
    const unit = await prisma.auditProgramUnit.update({ where: { id: unitId }, data });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgramUnit",
      entityId: unitId,
      summary: `Auditprogramma: "${unit.name}" gewijzigd (${field})`,
    });
    revalidate();
  });
}

export async function deleteProgramUnit(unitId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const unit = await prisma.auditProgramUnit.delete({ where: { id: unitId } });
    await logAudit({
      user,
      action: "DELETE",
      entityType: "AuditProgramUnit",
      entityId: unitId,
      summary: `Auditprogramma: onderdeel/locatie "${unit.name}" verwijderd`,
    });
    revalidate();
  });
}

// ── Normdekking ──────────────────────────────────────────────

/** Een paragraaf wel/niet laten toetsen in een audit van het programma. */
export async function toggleProgramRequirement(itemId: string, requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const has = await prisma.auditProgramItem.count({ where: { id: itemId, requirements: { some: { id: requirementId } } } });
    const item = await prisma.auditProgramItem.update({
      where: { id: itemId },
      data: { requirements: has ? { disconnect: { id: requirementId } } : { connect: { id: requirementId } } },
      select: { name: true, code: true },
    });
    const req = await prisma.normRequirement.findUnique({ where: { id: requirementId }, select: { clause: true, norm: { select: { code: true } } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgramItem",
      entityId: itemId,
      summary: `Normdekking: ${req?.norm.code} ${req?.clause} ${has ? "niet meer" : "wel"} in ${item.code ?? item.name}`,
    });
    revalidate();
  });
}

/** Vastleggen dat een (uitgevoerde) audit een paragraaf heeft getoetst, of dat weer weghalen. */
export async function toggleAuditCoverage(auditId: string, requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const has = await prisma.audit.count({ where: { id: auditId, coveredRequirements: { some: { id: requirementId } } } });
    const audit = await prisma.audit.update({
      where: { id: auditId },
      data: { coveredRequirements: has ? { disconnect: { id: requirementId } } : { connect: { id: requirementId } } },
      select: { title: true },
    });
    const req = await prisma.normRequirement.findUnique({ where: { id: requirementId }, select: { clause: true, norm: { select: { code: true } } } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Audit",
      entityId: auditId,
      summary: `Normdekking: ${req?.norm.code} ${req?.clause} ${has ? "niet" : "wel"} getoetst in "${audit.title}"`,
    });
    revalidate();
  });
}

export async function addCoverageRequirements(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const ids = formData.getAll("requirementIds").map(String).filter(Boolean);
    if (!ids.length) throw new UserError("Kies één of meer paragrafen.");
    const found = await prisma.normRequirement.findMany({ where: { id: { in: ids } }, select: { id: true } });
    const settings = await getProgramSettings();
    const list = settings.coverage.requirementIds;
    for (const r of found) if (!list.includes(r.id)) list.push(r.id);
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "normdekking",
      summary: `Normdekking: ${found.length} paragraaf/paragrafen toegevoegd`,
    });
    revalidate();
  });
}

/**
 * Een normparagraaf niet van toepassing verklaren (bijv. ISO 9001 8.3 zonder ontwerp en ontwikkeling, uitgesloten in het
 * toepassingsgebied), met reden. Geldt ook voor onderliggende eisen; telt dan niet mee in dekking, planning en checklists.
 */
export async function setRequirementNotApplicable(requirementId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const reason = String(formData.get("reason") ?? "")
      .trim()
      .slice(0, 1000);
    if (!reason) throw new UserError("Geef een reden, bijv. 'Uitgesloten in het toepassingsgebied: geen ontwerp en ontwikkeling'.");
    const req = await prisma.normRequirement.update({
      where: { id: requirementId },
      data: { notApplicable: true, notApplicableReason: reason },
      select: { clause: true, norm: { select: { code: true } } },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `${req.norm.code} ${req.clause} niet van toepassing: ${reason}`,
    });
    revalidate();
    revalidatePath("/normen", "layout");
  });
}

/** Een normparagraaf weer van toepassing maken. */
export async function clearRequirementNotApplicable(requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("norms.edit");
    const req = await prisma.normRequirement.update({
      where: { id: requirementId },
      data: { notApplicable: false, notApplicableReason: null },
      select: { clause: true, norm: { select: { code: true } } },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "NormRequirement",
      entityId: requirementId,
      summary: `${req.norm.code} ${req.clause} weer van toepassing`,
    });
    revalidate();
    revalidatePath("/normen", "layout");
  });
}

export async function removeCoverageRequirement(requirementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const settings = await getProgramSettings();
    settings.coverage.requirementIds = settings.coverage.requirementIds.filter((id) => id !== requirementId);
    delete settings.coverage.notes[requirementId];
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "normdekking",
      summary: "Normdekking: paragraaf uit het overzicht gehaald",
    });
    revalidate();
  });
}

export async function saveCoverageNote(requirementId: string, value: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const settings = await getProgramSettings();
    const v = String(value ?? "")
      .trim()
      .slice(0, 2000);
    if (v) settings.coverage.notes[requirementId] = v;
    else delete settings.coverage.notes[requirementId];
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "normdekking",
      summary: "Normdekking: opmerking bij een paragraaf gewijzigd",
    });
    revalidate();
  });
}

// ── Inlezen van het nieuwe programma (codes S, V, P1…, met P/U per kwartaal) ──

const quarterSchema = z.object({ year: z.number().int().min(2000).max(2100), quarter: z.number().int().min(1).max(4) });
const s300 = z.string().max(300).nullable();
const v2Schema = z.object({
  replace: z.boolean(),
  rationale: z.string().max(50_000).nullable(),
  items: z
    .array(
      z.object({
        code: z.string().min(1).max(20),
        name: z.string().min(1).max(300),
        group: s300,
        units: z.string().max(2000).nullable(),
        norms: z.string().max(1000).nullable(),
        lastDone: z.string().max(2000).nullable(),
        focus: z.string().max(10_000).nullable(),
        auditor: s300,
        notes: z.string().max(5000).nullable(),
        kind: z.enum(AuditType),
        frequencyMonths: z.number().int().min(1).max(120).nullable(),
        cells: z.array(z.object({ year: z.number().int(), quarter: z.number().int().min(1).max(4), mark: z.enum(["P", "U"]) })).max(200),
        auditCodes: z.array(z.object({ code: z.string().max(40), year: z.number().int().nullable() })).max(50),
        basisCodes: z.array(z.object({ code: z.string().max(40), quarter: quarterSchema.nullable() })).max(50),
      }),
    )
    .min(1)
    .max(300),
  units: z
    .array(
      z.object({
        group: s300,
        name: z.string().min(1).max(300),
        norms: s300,
        itemCode: z.string().max(20).nullable(),
        last: quarterSchema.nullable(),
        lastAudit: z.string().max(40).nullable(),
        source: s300,
      }),
    )
    .max(500),
  executed: z
    .array(
      z.object({
        code: z.string().max(40),
        month: z.object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12) }).nullable(),
        subject: z.string().max(2000).nullable(),
      }),
    )
    .max(500),
  coverage: z
    .array(
      z.object({
        norm: z.string().max(200),
        clause: z.string().max(40),
        title: z.string().max(500),
        note: z.string().max(2000).nullable(),
        audits: z.array(z.string().max(40)).max(100),
        items: z.array(z.string().max(20)).max(100),
        edition: z.enum(["2015", "2026"]).nullable().default(null),
      }),
    )
    .max(2000),
});

const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9*]/g, "");

/**
 * Het nieuwe auditprogramma inlezen. Audits van het programma worden bijgewerkt op code (anders kopje + naam); met
 * "vervangen" verdwijnen de oude onderdelen uit het programma (de audits zelf blijven bestaan). Per kwartaal wordt P een
 * projectie en U een uitgevoerde audit (het auditnummer uit "Auditnummer(s)" of de basis, anders een nieuwe audit).
 * Auditnummers uit de basis (bij audits zonder onderdelen), het tabblad Onderdelen, Uitgevoerde audits en Normdekking
 * worden audits in de app (bestaat er al een met dat nummer in de titel, dan wordt die gebruikt). Normdekking: de
 * paragrafen per audit van het programma en wat de uitgevoerde audits hebben getoetst; ontbrekende paragrafen worden
 * bij de norm aangemaakt.
 */
export async function importAuditProgramV2(input: unknown): Promise<{ error?: string; summary?: string }> {
  let summary: string | undefined;
  const res = await safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const parsed = v2Schema.safeParse(input);
    if (!parsed.success) throw new UserError("De gegevens uit het bestand zijn niet geldig.");
    const d = parsed.data;
    const today = new Date();
    const warnings: string[] = [];

    // 1. Audits van het programma
    const existing = await prisma.auditProgramItem.findMany();
    const byCode = new Map(existing.filter((i) => i.code).map((i) => [i.code!.toUpperCase(), i]));
    const byName = new Map(existing.map((i) => [`${(i.group ?? "").toLowerCase()}|${i.name.toLowerCase()}`, i]));
    const idOf = new Map<string, string>();
    let created = 0;
    for (const [k, it] of d.items.entries()) {
      const data = {
        code: it.code,
        name: it.name,
        group: it.group,
        units: it.units,
        norms: it.norms,
        lastDone: it.lastDone,
        focus: it.focus,
        auditor: it.auditor,
        notes: it.notes,
        kind: it.kind,
        frequencyMonths: it.frequencyMonths,
        sortOrder: (k + 1) * 10,
        active: true,
      };
      const found = byCode.get(it.code.toUpperCase()) ?? byName.get(`${(it.group ?? "").toLowerCase()}|${it.name.toLowerCase()}`);
      const row = found ? await prisma.auditProgramItem.update({ where: { id: found.id }, data }) : await prisma.auditProgramItem.create({ data });
      if (!found) created++;
      idOf.set(it.code, row.id);
    }
    const keep = new Set(idOf.values());
    const removed = d.replace ? (await prisma.auditProgramItem.deleteMany({ where: { id: { notIn: [...keep] } } })).count : 0;

    // 2. Onderdelen en locaties: vervangen door de lijst uit het bestand (als die er is)
    if (d.units.length) {
      await prisma.auditProgramUnit.deleteMany({});
      await prisma.auditProgramUnit.createMany({
        data: d.units.map((u, k) => ({
          group: u.group,
          name: u.name,
          norms: u.norms,
          itemId: u.itemCode ? (idOf.get(u.itemCode) ?? null) : null,
          lastYear: u.last?.year ?? null,
          lastQuarter: u.last?.quarter ?? null,
          lastAudit: u.lastAudit,
          source: u.source,
          sortOrder: (k + 1) * 10,
        })),
      });
    }

    // 3. Audits per nummer: datum uit Uitgevoerde audits > Onderdelen > basis > jaar van het nummer
    const dateOf = new Map<string, Date>();
    const subjectOf = new Map<string, string>();
    for (const e of d.executed) {
      if (e.month) dateOf.set(e.code, new Date(Date.UTC(e.month.year, e.month.month - 1, 15)));
      if (e.subject) subjectOf.set(e.code, e.subject);
    }
    for (const u of d.units) if (u.lastAudit && u.last && !dateOf.has(u.lastAudit)) dateOf.set(u.lastAudit, quarterMid(u.last));
    for (const it of d.items) for (const b of it.basisCodes) if (b.quarter && !dateOf.has(b.code)) dateOf.set(b.code, quarterMid(b.quarter));
    const externalCodes = new Set(
      d.items.filter((i) => i.kind === "EXTERNAL").flatMap((i) => [...i.basisCodes.map((b) => b.code), ...i.auditCodes.map((a) => a.code)]),
    );

    const audits = await prisma.audit.findMany({ select: { id: true, title: true, scope: true } });
    let newAudits = 0;
    let redated = 0;
    const touched = new Set<string>();
    const ensureAudit = async (code: string, fallback?: Date): Promise<string> => {
      const match = audits.find((a) => ownCode(a.title) === code) ?? audits.find((a) => a.title.toUpperCase().includes(code));
      if (match) {
        // Alleen audits die eerder zelf uit een auditprogramma zijn aangemaakt (titel = nummer, geschatte datum) krijgen
        // de datum en het onderwerp uit dit bestand; audits die in de app zijn ingevuld blijven zoals ze zijn.
        const date = dateOf.get(code);
        if (!touched.has(match.id) && match.title.toUpperCase() === code && (match.scope ?? "").startsWith("Uit het auditprogramma") && date) {
          touched.add(match.id);
          const subject = subjectOf.get(code);
          const done = date <= today;
          await prisma.audit.update({
            where: { id: match.id },
            data: {
              plannedDate: date,
              status: done ? "COMPLETED" : "PLANNED",
              completedDate: done ? date : null,
              ...(subject ? { title: `${code} – ${subject}`.slice(0, 300), scope: subject } : {}),
            },
          });
          redated++;
        }
        return match.id;
      }
      const date = dateOf.get(code) ?? fallback ?? quarterMid({ year: codeYear(code), quarter: 2 });
      const subject = subjectOf.get(code);
      const done = date <= today;
      const a = await prisma.audit.create({
        data: {
          type: externalCodes.has(code) || /^RIK-/.test(code) ? "EXTERNAL" : "INTERNAL",
          title: (subject ? `${code} – ${subject}` : code).slice(0, 300),
          plannedDate: date,
          status: done ? "COMPLETED" : "PLANNED",
          completedDate: done ? date : null,
          scope: subject ?? "Uit het auditprogramma",
        },
        select: { id: true, title: true, scope: true },
      });
      audits.push(a);
      newAudits++;
      return a.id;
    };

    // 4. Per audit van het programma: U = uitgevoerd, P = projectie; basis bij audits zonder onderdelen
    const unitItems = new Set(d.units.map((u) => u.itemCode).filter(Boolean));
    let linked = 0;
    const marks: { itemId: string; year: number; quarter: number }[] = [];
    for (const it of d.items) {
      const itemId = idOf.get(it.code)!;
      const link = new Set<string>();
      const candidates = [
        ...it.auditCodes.map((a) => ({ code: a.code, year: a.year ?? codeYear(a.code) })),
        ...it.basisCodes.map((b) => ({ code: b.code, year: b.quarter?.year ?? codeYear(b.code) })),
      ];
      const used = new Set<string>();
      for (const c of it.cells) {
        if (c.mark === "P") {
          marks.push({ itemId, year: c.year, quarter: c.quarter });
          continue;
        }
        const q = { year: c.year, quarter: c.quarter };
        const hit = candidates.find((x) => x.year === c.year && !used.has(x.code));
        if (hit) {
          used.add(hit.code);
          if (!dateOf.has(hit.code)) dateOf.set(hit.code, quarterMid(q));
          link.add(await ensureAudit(hit.code));
        } else {
          const title = `${it.code} – ${it.name} (${quarterLabel(q)})`;
          const same = audits.find((a) => a.title === title);
          if (same) link.add(same.id);
          else {
            const date = quarterMid(q);
            const a = await prisma.audit.create({
              data: {
                type: it.kind,
                title,
                plannedDate: date,
                status: "COMPLETED",
                completedDate: date,
                scope: it.units ?? "Uit het auditprogramma",
                auditor: it.auditor,
              },
              select: { id: true, title: true, scope: true },
            });
            audits.push(a);
            newAudits++;
            link.add(a.id);
          }
        }
      }
      if (!unitItems.has(it.code)) for (const b of it.basisCodes) link.add(await ensureAudit(b.code));
      if (link.size) {
        await prisma.auditProgramItem.update({ where: { id: itemId }, data: { audits: { connect: [...link].map((id) => ({ id })) } } });
        linked += link.size;
      }
    }
    // Projecties van het programma vervangen door die uit het bestand
    await prisma.auditProgramMark.deleteMany({ where: { itemId: { in: [...keep] } } });
    const marked = marks.length ? (await prisma.auditProgramMark.createMany({ data: marks, skipDuplicates: true })).count : 0;
    // Laatste audits van de onderdelen bestaan ook als audit (voor de link en de normdekking)
    for (const u of d.units) if (u.lastAudit) await ensureAudit(u.lastAudit);

    // 5. Normdekking
    const settings = await getProgramSettings();
    let paragraphs = 0;
    let newReqs = 0;
    if (d.coverage.length) {
      const norms = await prisma.norm.findMany({ select: { id: true, code: true, name: true, version: true } });
      const normFor = new Map<string, string | null>();
      const findNorm = (label: string) => {
        if (normFor.has(label)) return normFor.get(label)!;
        const k = normKey(label);
        const digits = /\d{4,5}/.exec(label)?.[0];
        const n =
          norms.find((x) => normKey(x.code) === k) ??
          (digits ? norms.find((x) => x.code.includes(digits)) : undefined) ??
          norms.find((x) => normKey(x.code).replace(/\*/g, "") === k.replace(/\*/g, ""));
        if (!n) warnings.push(`Norm "${label}" niet gevonden in de app; die paragrafen zijn overgeslagen.`);
        normFor.set(label, n?.id ?? null);
        return n?.id ?? null;
      };
      const normIds = [...new Set(d.coverage.map((r) => findNorm(r.norm)).filter((x): x is string => !!x))];
      const reqs = await prisma.normRequirement.findMany({ where: { normId: { in: normIds } }, select: { id: true, normId: true, clause: true } });
      const reqOf = (normId: string, clause: string) => reqs.find((r) => r.normId === normId && r.clause === clause);
      const ids: string[] = [];
      const notes: Record<string, string> = {};
      const itemReqs = new Map<string, Set<string>>();
      const auditReqs = new Map<string, Set<string>>();
      // Eisen die bij een eerdere import met het nummer uit een andere editie zijn gekoppeld (bijv. ISO 14001 6.1.4 uit 2026
      // aan 6.1.4 uit 2015); die worden bij de audits uit dit bestand weer losgekoppeld als ze niet (meer) getoetst zijn.
      const stale = new Set<string>();
      let translated = 0;
      for (const [k, row] of d.coverage.entries()) {
        const normId = findNorm(row.norm);
        if (!normId) continue;
        const norm = norms.find((n) => n.id === normId)!;
        // Paragraafnummer omzetten naar de editie van de norm in de app (bijv. 2026-nummers bij een 2015-norm).
        const targets = row.edition ? translateClause(norm.code, row.clause, row.edition, normEdition(norm.version)) : [row.clause];
        const clauses = targets.length ? targets : [row.clause]; // geen tegenhanger (nieuw in 2026): als eigen paragraaf
        if (clauses.length !== 1 || clauses[0] !== row.clause) {
          translated++;
          const raw = reqOf(normId, row.clause);
          if (raw) stale.add(raw.id);
        }
        for (const clause of clauses) {
          let req = reqOf(normId, clause);
          if (!req) {
            const parts = clause.split(".");
            let parent: { id: string } | undefined;
            for (let n = parts.length - 1; n > 0 && !parent; n--) parent = reqOf(normId, parts.slice(0, n).join("."));
            req = await prisma.normRequirement.create({
              data: { normId, parentId: parent?.id ?? null, clause, title: row.title, sortOrder: 1000 + k },
              select: { id: true, normId: true, clause: true },
            });
            reqs.push(req);
            newReqs++;
          }
          if (!ids.includes(req.id)) ids.push(req.id);
          const note = [row.note, clause !== row.clause ? `${row.edition}: ${row.clause}` : null, !targets.length ? `nieuw in ${row.edition}` : null]
            .filter(Boolean)
            .join(" · ");
          if (note) notes[req.id] = notes[req.id] && !notes[req.id].includes(note) ? `${notes[req.id]} · ${note}` : note;
          for (const c of row.items) {
            const itemId = idOf.get(c);
            if (itemId) (itemReqs.get(itemId) ?? itemReqs.set(itemId, new Set()).get(itemId)!).add(req.id);
          }
          for (const code of row.audits) (auditReqs.get(code) ?? auditReqs.set(code, new Set()).get(code)!).add(req.id);
        }
      }
      if (translated) warnings.push(`${translated} paragrafen omgezet naar de editie van de norm in de app (bijv. ISO 14001:2026 6.1.5 → 2015 6.1.4).`);
      paragraphs = ids.length;
      // De paragrafen per audit van het programma volgen het bestand (alleen voor de audits met kolom in de normdekking).
      const covCodes = new Set(d.coverage.flatMap((r) => r.items));
      for (const it of d.items) {
        if (!covCodes.has(it.code)) continue;
        const itemId = idOf.get(it.code)!;
        await prisma.auditProgramItem.update({
          where: { id: itemId },
          data: { requirements: { set: [...(itemReqs.get(itemId) ?? [])].map((id) => ({ id })) } },
        });
      }
      for (const [code, set] of auditReqs) {
        const auditId = await ensureAudit(code);
        // De audit hoort ook bij de normen van de getoetste paragrafen (zichtbaar bij de audit en in 'Audits in deze cyclus').
        const auditNormIds = [...new Set([...set].map((id) => reqs.find((r) => r.id === id)?.normId).filter((x): x is string => !!x))];
        // Voor de paragrafen in dit bestand is het bestand leidend: wat niet (meer) is aangekruist wordt losgekoppeld.
        const drop = [...ids, ...stale].filter((id) => !set.has(id));
        await prisma.audit.update({
          where: { id: auditId },
          data: {
            coveredRequirements: { disconnect: drop.map((id) => ({ id })), connect: [...set].map((id) => ({ id })) },
            norms: { connect: auditNormIds.map((id) => ({ id })) },
          },
        });
      }
      settings.coverage = { requirementIds: ids, notes };
    }
    if (d.rationale) settings.rationale = d.rationale;
    await saveProgramSettings(settings, user.id);

    summary =
      `${d.items.length} audits in het programma (${created} nieuw${removed ? `, ${removed} oude onderdelen uit het programma gehaald` : ""}), ` +
      `${d.units.length} onderdelen/locaties, ${newAudits} audits aangemaakt${redated ? `, van ${redated} eerder ingelezen audits de datum bijgewerkt` : ""}, ${linked} koppelingen, ${marked} geplande kwartalen (P)` +
      (paragraphs ? `, normdekking ${paragraphs} paragrafen${newReqs ? ` (${newReqs} nieuw bij de norm)` : ""}` : "") +
      "." +
      (warnings.length ? ` Let op: ${warnings.join(" ")}` : "");
    await logAudit({
      user,
      action: "CREATE",
      entityType: "AuditProgram",
      entityId: "import",
      summary: `Auditprogramma (nieuw) ingelezen uit Excel: ${summary}`,
    });
    revalidate();
  });
  return { error: res?.error, summary };
}

/** Alle paragrafen van een norm (zonder onderliggende eisen) aan de normdekking toevoegen. */
export async function addCoverageNorm(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("audits.edit");
    const normId = String(formData.get("normId") ?? "");
    const all = await prisma.normRequirement.findMany({
      where: { normId },
      select: { id: true, clause: true, parentId: true, notApplicable: true, _count: { select: { children: true } } },
    });
    const na = notApplicableSet(all);
    const reqs = all.filter((r) => r._count.children === 0 && !na.has(r.id));
    if (!reqs.length) throw new UserError("Deze norm heeft nog geen eisen (die van toepassing zijn).");
    const settings = await getProgramSettings();
    const list = settings.coverage.requirementIds;
    let n = 0;
    for (const r of reqs)
      if (!list.includes(r.id)) {
        list.push(r.id);
        n++;
      }
    await saveProgramSettings(settings, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AuditProgram",
      entityId: "normdekking",
      summary: `Normdekking: ${n} paragrafen van een norm toegevoegd`,
    });
    revalidate();
  });
}
