"use server";

import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { ImportResult, ImportRow } from "@/lib/spreadsheet-import";
import { z } from "zod";
import { diffFields } from "@/lib/audit-diff";
import { prisma } from "@/lib/db";
import type { Role } from "@prisma/client";
import { ROLE_LABEL } from "@/lib/labels";
import { baseRoleFor } from "@/lib/rbac-config";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { localMode } from "@/lib/env";
import { createBackup } from "@/lib/backup";
import { optionalId, optionalText, parseForm, requiredText } from "@/lib/forms";
import { redirect } from "next/navigation";
import { splitList } from "@/lib/masterdata";

type Kind = "location" | "discipline" | "jobFunction";

const locationSchema = z.object({
  name: requiredText(100),
  kind: optionalText,
  address: optionalText,
  postalCode: optionalText,
  city: optionalText,
  managerText: optionalText,
  activities: optionalText,
  permitInfo: optionalText,
  energySavingObligation: optionalText,
  notes: optionalText,
  sortOrder: z.coerce.number().int().min(0).max(10000).default(0),
});
const disciplineSchema = z.object({
  name: requiredText(100),
  description: optionalText,
  managerText: optionalText,
  aliases: optionalText,
  sortOrder: z.coerce.number().int().min(0).max(10000).default(0),
});
const schemas = {
  location: locationSchema,
  discipline: disciplineSchema,
  jobFunction: z.object({ name: requiredText(100), description: optionalText }),
};

const ENTITY: Record<Kind, string> = { location: "Location", discipline: "Discipline", jobFunction: "JobFunction" };

export async function createMasterData(kind: Kind, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const data = parseForm(schemas[kind], formData);
    let id: string;
    try {
      if (kind === "location") id = (await prisma.location.create({ data: data as z.infer<typeof schemas.location> })).id;
      else if (kind === "discipline") {
        const d = data as z.infer<typeof schemas.discipline>;
        id = (await prisma.discipline.create({ data: { ...d, aliases: splitList(d.aliases) } })).id;
      } else id = (await prisma.jobFunction.create({ data: data as z.infer<typeof schemas.jobFunction> })).id;
    } catch {
      throw new UserError(`"${data.name}" bestaat al.`);
    }
    await logAudit({ user, action: "CREATE", entityType: ENTITY[kind], entityId: id, summary: `"${data.name}" toegevoegd` });
    revalidatePath("/beheer", "layout");
  });
}

export async function toggleActive(kind: "location" | "discipline", id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const row = kind === "location" ? await prisma.location.findUnique({ where: { id } }) : await prisma.discipline.findUnique({ where: { id } });
    if (!row) throw new UserError("Niet gevonden.");
    if (kind === "location") await prisma.location.update({ where: { id }, data: { active: !row.active } });
    else await prisma.discipline.update({ where: { id }, data: { active: !row.active } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: ENTITY[kind],
      entityId: id,
      summary: `"${row.name}" ${row.active ? "gedeactiveerd" : "geactiveerd"}`,
    });
    revalidatePath("/beheer");
  });
}

export async function deleteJobFunction(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const f = await prisma.jobFunction.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "JobFunction", entityId: id, summary: `Functie "${f.name}" verwijderd` });
    revalidatePath("/beheer", "layout");
    redirect("/beheer/functies");
  });
}

/** Back-up met hersteltest maken vanuit de app (alleen lokale modus; in fase 2 regelt Azure de back-ups). */
export async function createBackupNow(): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("backup.manage");
    if (!localMode) throw new UserError("Back-ups maken vanuit de app kan alleen in de lokale modus.");
    let info;
    try {
      info = await createBackup({ verify: true });
    } catch (err) {
      throw new UserError(`Back-up mislukt: ${(err as Error).message}`);
    }
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Backup",
      entityId: info.name,
      summary: `Back-up ${info.name} gemaakt — ${info.verify?.ok ? "hersteltest geslaagd" : `hersteltest NIET geslaagd: ${info.verify?.message ?? "niet uitgevoerd"}`}`,
    });
    revalidatePath("/beheer");
    revalidatePath("/");
    if (!info.verify?.ok) throw new UserError(`Back-up gemaakt, maar de hersteltest is niet geslaagd: ${info.verify?.message}`);
  });
}

/** Vestigingen importeren of bijwerken (op naam). Lege cellen wissen niets. */
export async function importLocations(rowsInput: ImportRow[], options: { updateExisting: boolean }): Promise<ImportResult> {
  try {
    const user = await requirePermission("masterdata.edit");
    if (!Array.isArray(rowsInput) || rowsInput.length === 0) return { error: "Geen regels om te importeren." };
    const schema = z.object({
      rowNumber: z.number().int(),
      name: z.string().trim().min(1),
      address: z.string().trim().max(300).optional(),
      city: z.string().trim().max(200).optional(),
      activities: z.string().trim().max(2000).optional(),
      energySavingObligation: z.string().trim().max(50).optional(),
      postalCode: z.string().trim().max(20).optional(),
      kind: z.string().trim().max(100).optional(),
      managerText: z.string().trim().max(200).optional(),
      permitInfo: z.string().trim().max(2000).optional(),
      notes: z.string().trim().max(2000).optional(),
    });
    const warnings: string[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (const input of rowsInput.slice(0, 500)) {
      const p = schema.safeParse(input);
      if (!p.success) {
        skipped++;
        continue;
      }
      const r = p.data;
      // Toelichtingsregels onder een tabel (lange zinnen) zijn geen vestiging.
      if (r.name.length > 80) {
        skipped++;
        warnings.push(`Rij ${r.rowNumber}: "${r.name.slice(0, 40)}…" lijkt geen vestigingsnaam — overgeslagen`);
        continue;
      }
      const data = Object.fromEntries(
        Object.entries({
          address: r.address,
          city: r.city,
          activities: r.activities,
          energySavingObligation: r.energySavingObligation,
          postalCode: r.postalCode,
          kind: r.kind,
          managerText: r.managerText,
          permitInfo: r.permitInfo,
          notes: r.notes,
        }).filter(([, v]) => v !== undefined && v !== ""),
      );
      const existing = await prisma.location.findUnique({ where: { name: r.name } });
      if (existing) {
        if (options.updateExisting) {
          await prisma.location.update({ where: { id: existing.id }, data });
          updated++;
        } else skipped++;
      } else {
        await prisma.location.create({ data: { name: r.name, ...data } });
        created++;
      }
    }
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Location",
      summary: `Import vestigingen: ${created} nieuw, ${updated} bijgewerkt, ${skipped} overgeslagen`,
    });
    revalidatePath("/beheer");
    return { created, updated, skipped, warnings };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof UserError) return { error: err.message };
    console.error("[import] vestigingen mislukt", err);
    return { error: "Import mislukt. Probeer het opnieuw." };
  }
}

// ── Wijzigen en verwijderen ───────────────────────────────────

function revalidateMasterData() {
  revalidatePath("/beheer", "layout");
  revalidatePath("/", "layout");
}

export async function updateLocation(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const { active, ...data } = parseForm(locationSchema.extend({ active: z.literal("on").optional() }), formData);
    const old = await prisma.location.findUnique({ where: { id } });
    if (!old) throw new UserError("Vestiging niet gevonden.");
    if (data.name !== old.name && (await prisma.location.findUnique({ where: { name: data.name } })))
      throw new UserError(`Er is al een vestiging "${data.name}".`);
    await prisma.location.update({ where: { id }, data: { ...data, active: active === "on" } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Location",
      entityId: id,
      summary: old.name !== data.name ? `Vestiging "${old.name}" hernoemd naar "${data.name}"` : `Vestiging "${data.name}" gewijzigd`,
    });
    revalidateMasterData();
    redirect("/beheer/vestigingen");
  });
}

export async function deleteLocation(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const l = await prisma.location.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            actions: true,
            risks: true,
            legalRequirements: true,
            environmentalAspects: true,
            equipment: true,
            energyConsumptions: true,
            audits: true,
            locationAudits: true,
            reports: true,
          },
        },
      },
    });
    if (!l) throw new UserError("Vestiging niet gevonden.");
    const used = Object.values(l._count).reduce((n, v) => n + v, 0);
    if (used) throw new UserError(`"${l.name}" wordt nog gebruikt (${used} koppeling(en)). Zet de vestiging op 'niet actief' in plaats van verwijderen.`);
    await prisma.location.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Location", entityId: id, summary: `Vestiging "${l.name}" verwijderd` });
    revalidateMasterData();
    redirect("/beheer/vestigingen");
  });
}

export async function updateDiscipline(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const { active, aliases, ...data } = parseForm(disciplineSchema.extend({ active: z.literal("on").optional() }), formData);
    const old = await prisma.discipline.findUnique({ where: { id } });
    if (!old) throw new UserError("Bedrijfsonderdeel niet gevonden.");
    if (data.name !== old.name && (await prisma.discipline.findUnique({ where: { name: data.name } })))
      throw new UserError(`Er is al een bedrijfsonderdeel "${data.name}".`);
    // De oude naam blijft herkenbaar bij import (bijv. "Afvalrecycling" na hernoemen).
    const aliasList = splitList(aliases);
    if (old.name !== data.name && !aliasList.some((a) => a.toLowerCase() === old.name.toLowerCase())) aliasList.push(old.name);
    await prisma.discipline.update({ where: { id }, data: { ...data, aliases: aliasList, active: active === "on" } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "Discipline",
      entityId: id,
      summary: old.name !== data.name ? `Bedrijfsonderdeel "${old.name}" hernoemd naar "${data.name}"` : `Bedrijfsonderdeel "${data.name}" gewijzigd`,
    });
    revalidateMasterData();
    redirect("/beheer/bedrijfsonderdelen");
  });
}

export async function deleteDiscipline(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const d = await prisma.discipline.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            actions: true,
            risks: true,
            legalRequirements: true,
            environmentalAspects: true,
            processes: true,
            energyConsumptions: true,
            reports: true,
            equipment: true,
            reductionTargets: true,
            audits: true,
            suppliers: true,
          },
        },
      },
    });
    if (!d) throw new UserError("Bedrijfsonderdeel niet gevonden.");
    const used = Object.values(d._count).reduce((n, v) => n + v, 0);
    if (used) throw new UserError(`"${d.name}" wordt nog gebruikt (${used} koppeling(en)). Zet het op 'niet actief' in plaats van verwijderen.`);
    await prisma.discipline.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "Discipline", entityId: id, summary: `Bedrijfsonderdeel "${d.name}" verwijderd` });
    revalidateMasterData();
    redirect("/beheer/bedrijfsonderdelen");
  });
}

export async function updateJobFunction(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const data = parseForm(schemas.jobFunction, formData);
    const old = await prisma.jobFunction.findUnique({ where: { id } });
    if (!old) throw new UserError("Functie niet gevonden.");
    if (data.name !== old.name && (await prisma.jobFunction.findUnique({ where: { name: data.name } })))
      throw new UserError(`Er is al een functie "${data.name}".`);
    await prisma.jobFunction.update({ where: { id }, data });
    await logAudit({ user, action: "UPDATE", entityType: "JobFunction", entityId: id, summary: `Functie "${data.name}" gewijzigd` });
    revalidateMasterData();
    redirect("/beheer/functies");
  });
}

const ROLES = ["QHSE", "DIRECTIE", "MIDDENKADER", "AUDITOR"] as const;

/** Gekozen rol: een vaste rol, of een eigen rol `c:<id>` (basisrol MIDDENKADER, of AUDITOR als die alleen mag lezen). */
async function roleChoice(value: string): Promise<{ role: Role; customRoleId: string | null; label: string }> {
  if ((ROLES as readonly string[]).includes(value)) return { role: value as Role, customRoleId: null, label: ROLE_LABEL[value as Role] };
  if (value.startsWith("c:")) {
    const c = await prisma.customRole.findUnique({ where: { id: value.slice(2) } });
    if (c) return { role: baseRoleFor(c.readOnly), customRoleId: c.id, label: c.name };
  }
  throw new UserError("Kies een rol.");
}

const userSchema = z.object({
  name: requiredText(200),
  jobFunctionId: optionalId,
  active: z.literal("on").optional(),
  role: z.string().trim().max(60).optional(),
  email: z.string().trim().toLowerCase().email("Ongeldig e-mailadres.").max(200).optional(),
  disciplineIds: z.array(z.string().min(1)).max(100),
});

/**
 * Naam, functie, rol en actief-status van een gebruiker. Het e-mailadres alleen zolang de persoon nog niet via
 * Microsoft 365 heeft ingelogd. Let op: met de Microsoft 365-login komt de rol bij elke login uit Entra ID.
 */
export async function updateUserMasterData(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const { active, role: roleValue, email, disciplineIds, ...data } = parseForm(userSchema, formData, ["disciplineIds"]);
    if (id === user.id && active !== "on") throw new UserError("Je kunt jezelf niet op niet actief zetten.");
    if (id === user.id && roleValue && roleValue !== "QHSE")
      throw new UserError("Je kunt je eigen rol QHSE niet afnemen (anders kun je hier niets meer beheren).");
    const choice = roleValue ? await roleChoice(roleValue) : null;
    const current = await prisma.user.findUnique({
      where: { id },
      select: { entraObjectId: true, email: true, role: true, customRole: { select: { name: true } }, disciplines: { select: { id: true, name: true } } },
    });
    if (!current) throw new UserError("Gebruiker niet gevonden.");
    let newEmail: string | undefined;
    if (email && email !== current.email.toLowerCase()) {
      if (current.entraObjectId) throw new UserError("Het e-mailadres komt uit Microsoft 365 en kan hier niet worden gewijzigd.");
      if (await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, id: { not: id } }, select: { id: true } }))
        throw new UserError("Er bestaat al een gebruiker met dit e-mailadres.");
      newEmail = email;
    }
    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...data,
        active: active === "on",
        ...(choice ? { role: choice.role, customRoleId: choice.customRoleId } : {}),
        ...(newEmail ? { email: newEmail } : {}),
        disciplines: { set: disciplineIds.map((d) => ({ id: d })) },
      },
      select: { disciplines: { select: { name: true }, orderBy: { name: "asc" } } },
    });
    const before = current.customRole?.name ?? ROLE_LABEL[current.role];
    const deptBefore = current.disciplines
      .map((d) => d.name)
      .sort()
      .join(", ");
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "User",
      entityId: id,
      summary: `Gebruiker "${data.name}" gewijzigd${choice && choice.label !== before ? ` (rol ${before} → ${choice.label})` : ""}`,
      details: { changes: diffFields({ dept: deptBefore }, { dept: updated.disciplines.map((d) => d.name).join(", ") }, { dept: "Eigen afdeling" }) },
    });
    revalidateMasterData();
    redirect("/beheer/gebruikers");
  });
}

const newUserSchema = z.object({
  name: requiredText(200),
  email: z.string().trim().toLowerCase().email("Ongeldig e-mailadres.").max(200),
  role: z.string().trim().min(1, "Kies een rol.").max(60),
  jobFunctionId: optionalId,
});

/**
 * Persoon toevoegen (bijv. middenkader of directie) zodat die eigenaar kan zijn van acties, risico's, enz. Met de
 * Microsoft 365-login wordt deze persoon bij de eerste login op e-mailadres gekoppeld (zie `auth.ts`).
 */
export async function createUser(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const data = parseForm(newUserSchema, formData);
    if (await prisma.user.findFirst({ where: { email: { equals: data.email, mode: "insensitive" } }, select: { id: true } }))
      throw new UserError("Er bestaat al een gebruiker met dit e-mailadres.");
    const choice = await roleChoice(data.role);
    const created = await prisma.user.create({
      data: { name: data.name, email: data.email, role: choice.role, customRoleId: choice.customRoleId, jobFunctionId: data.jobFunctionId ?? null },
    });
    await logAudit({ user, action: "CREATE", entityType: "User", entityId: created.id, summary: `Gebruiker "${data.name}" toegevoegd (${choice.label})` });
    revalidateMasterData();
  });
}

// ── Inloggen met e-mail en wachtwoord (wachtwoordmodus) ────────────────────────────────────────────

export type PasswordLinkResult = {
  error?: string;
  url?: string;
  expiresAt?: string;
  mailed?: boolean;
  mailError?: string | null;
  mailto?: string;
};

/**
 * Uitnodiging of nieuwe wachtwoordlink versturen (ook "opnieuw versturen" als iemand zijn wachtwoord vergeten is).
 * Met een ingestelde mailserver gaat de mail direct; anders krijgt QHSE de link en een knop om de mail in het eigen
 * mailprogramma te openen. Een nieuwe link maakt eerdere links ongeldig.
 */
export async function sendUserPasswordLink(id: string): Promise<PasswordLinkResult> {
  try {
    const user = await requirePermission("masterdata.edit");
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true, active: true, passwordHash: true } });
    if (!target) throw new UserError("Gebruiker niet gevonden.");
    if (!target.active) throw new UserError("Deze gebruiker staat op niet actief. Zet hem eerst op actief.");
    const purpose = target.passwordHash ? "RESET" : "INVITE";
    const { sendPasswordLink } = await import("@/lib/password-links");
    const r = await sendPasswordLink(target, purpose, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "User",
      entityId: id,
      summary: `${purpose === "INVITE" ? "Uitnodiging" : "Nieuwe wachtwoordlink"} voor "${target.name}" ${r.mailed ? "gemaild" : "aangemaakt"} (geldig tot ${r.expiresAt.toISOString().slice(0, 10)})`,
    });
    revalidatePath(`/beheer/gebruikers/${id}`);
    const mailto = `mailto:${encodeURIComponent(target.email)}?subject=${encodeURIComponent(r.mail.subject)}&body=${encodeURIComponent(r.mail.text)}`;
    return { url: r.url, expiresAt: r.expiresAt.toISOString(), mailed: r.mailed, mailError: r.mailError, mailto };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof UserError) return { error: err.message };
    console.error("[action] wachtwoordlink", err);
    return { error: "Er ging iets mis bij het maken van de link." };
  }
}

const setPasswordSchema = z.object({ password: z.string().max(200), password2: z.string().max(200) });

/** Vast wachtwoord instellen door QHSE (bijv. voor de auditor). Geef het wachtwoord via een ander kanaal door dan het e-mailadres. */
export async function setUserPassword(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const { password, password2 } = parseForm(setPasswordSchema, formData);
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true } });
    if (!target) throw new UserError("Gebruiker niet gevonden.");
    const { hashPassword, passwordProblem } = await import("@/lib/passwords");
    const problem = passwordProblem(password, password2, target.email);
    if (problem) throw new UserError(problem);
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(password), passwordSetAt: new Date() } }),
      prisma.passwordToken.deleteMany({ where: { userId: id, usedAt: null } }),
    ]);
    await logAudit({ user, action: "UPDATE", entityType: "User", entityId: id, summary: `Wachtwoord van "${target.name}" ingesteld door QHSE` });
    revalidatePath(`/beheer/gebruikers/${id}`);
  });
}

/** Wachtwoord intrekken: kan niet meer inloggen met e-mail en wachtwoord; een open sessie eindigt bij het volgende verzoek. */
export async function revokeUserPassword(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    if (id === user.id) throw new UserError("Je kunt je eigen wachtwoord hier niet intrekken.");
    const target = await prisma.user.findUnique({ where: { id }, select: { name: true } });
    if (!target) throw new UserError("Gebruiker niet gevonden.");
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash: null, passwordSetAt: new Date() } }),
      prisma.passwordToken.deleteMany({ where: { userId: id } }),
    ]);
    await logAudit({ user, action: "UPDATE", entityType: "User", entityId: id, summary: `Wachtwoord van "${target.name}" ingetrokken` });
    revalidatePath(`/beheer/gebruikers/${id}`);
  });
}

/** Voorstel voor een sterk wachtwoord (alleen voor QHSE; niets wordt opgeslagen). */
export async function suggestPassword(): Promise<string> {
  await requirePermission("masterdata.edit");
  const { generatePassword } = await import("@/lib/passwords");
  return generatePassword();
}

// ── Keuzelijsten ───────────────────────────────────────────────────────────────────────────────

const choiceLabel = z.object({ label: z.string().trim().min(1, "Vul een naam in.").max(200) });

async function choiceListOrThrow(list: string) {
  const { isChoiceListKey } = await import("@/lib/choice-lists");
  if (!isChoiceListKey(list)) throw new UserError("Onbekende keuzelijst.");
  return list;
}

function revalidateChoices() {
  revalidatePath("/beheer/keuzelijsten");
  revalidatePath("/", "layout");
}

/** Optie toevoegen aan een keuzelijst (achteraan). */
export async function addChoiceOption(list: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const key = await choiceListOrThrow(list);
    const { label } = parseForm(choiceLabel, formData);
    const { ensureChoiceDefaults } = await import("@/lib/choices");
    await ensureChoiceDefaults(key);
    if (await prisma.choiceOption.findFirst({ where: { list: key, label: { equals: label, mode: "insensitive" } } }))
      throw new UserError(`"${label}" staat al in deze lijst.`);
    const last = await prisma.choiceOption.aggregate({ where: { list: key }, _max: { sortOrder: true } });
    const created = await prisma.choiceOption.create({ data: { list: key, label, sortOrder: (last._max.sortOrder ?? 0) + 10 } });
    await logAudit({ user, action: "CREATE", entityType: "ChoiceOption", entityId: created.id, summary: `Keuzelijst ${key}: "${label}" toegevoegd` });
    revalidateChoices();
  });
}

const choiceUpdate = choiceLabel.extend({ active: z.literal("on").optional() });

/** Optie hernoemen en/of (de)activeren. Hernoemen werkt door in de bestaande records. */
export async function updateChoiceOption(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const { label, active } = parseForm(choiceUpdate, formData);
    const opt = await prisma.choiceOption.findUnique({ where: { id } });
    if (!opt) throw new UserError("Deze optie bestaat niet (meer). Ververs de pagina.");
    const key = await choiceListOrThrow(opt.list);
    let renamed = 0;
    if (label !== opt.label) {
      if (await prisma.choiceOption.findFirst({ where: { list: key, label: { equals: label, mode: "insensitive" }, id: { not: id } } }))
        throw new UserError(`"${label}" staat al in deze lijst.`);
      const { renameUsedValue } = await import("@/lib/choices");
      renamed = await renameUsedValue(key, opt.label, label);
    }
    await prisma.choiceOption.update({ where: { id }, data: { label, active: active === "on" } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ChoiceOption",
      entityId: id,
      summary: `Keuzelijst ${key}: "${opt.label}"${label !== opt.label ? ` → "${label}" (${renamed} records bijgewerkt)` : ""}${active === "on" ? "" : " (verborgen)"}`,
    });
    revalidateChoices();
  });
}

/** Optie een plek omhoog of omlaag. */
export async function moveChoiceOption(id: string, direction: "up" | "down"): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("masterdata.edit");
    const opt = await prisma.choiceOption.findUnique({ where: { id } });
    if (!opt) throw new UserError("Deze optie bestaat niet (meer). Ververs de pagina.");
    const all = await prisma.choiceOption.findMany({ where: { list: opt.list }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });
    const i = all.findIndex((o) => o.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    await prisma.$transaction(all.map((o, k) => prisma.choiceOption.update({ where: { id: o.id }, data: { sortOrder: (k + 1) * 10 } })));
    revalidateChoices();
  });
}

/** Optie verwijderen: alleen als hij nergens wordt gebruikt (anders verbergen). */
export async function deleteChoiceOption(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const opt = await prisma.choiceOption.findUnique({ where: { id } });
    if (!opt) throw new UserError("Deze optie bestaat niet (meer). Ververs de pagina.");
    const key = await choiceListOrThrow(opt.list);
    const { usedValues } = await import("@/lib/choices");
    const n = (await usedValues(key)).get(opt.label) ?? 0;
    if (n) throw new UserError(`"${opt.label}" wordt gebruikt in ${n} record(s). Verberg de optie (vinkje 'Actief' uit) in plaats van verwijderen.`);
    await prisma.choiceOption.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "ChoiceOption", entityId: id, summary: `Keuzelijst ${key}: "${opt.label}" verwijderd` });
    revalidateChoices();
  });
}

/** Waarden die in de records staan maar niet in de lijst, in één keer overnemen. */
export async function adoptUsedChoices(list: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    const key = await choiceListOrThrow(list);
    const { ensureChoiceDefaults, usedValues } = await import("@/lib/choices");
    await ensureChoiceDefaults(key);
    const existing = await prisma.choiceOption.findMany({ where: { list: key } });
    const have = new Set(existing.map((o) => o.label.toLowerCase()));
    const missing = [...(await usedValues(key)).keys()].filter((v) => !have.has(v.toLowerCase())).sort((a, b) => a.localeCompare(b, "nl"));
    if (!missing.length) return;
    let order = Math.max(0, ...existing.map((o) => o.sortOrder));
    await prisma.choiceOption.createMany({ data: missing.map((label) => ({ list: key, label, sortOrder: (order += 10) })), skipDuplicates: true });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "ChoiceOption",
      summary: `Keuzelijst ${key}: ${missing.length} waarde(n) uit de records overgenomen`,
    });
    revalidateChoices();
  });
}

/**
 * Persoon verwijderen: alleen als hij nergens aan gekoppeld is (anders op niet actief zetten, zodat het bewijs klopt).
 * Het logboek blijft bewaard (met het e-mailadres).
 */
export async function deleteUser(id: string): Promise<ActionResult> {
  const r = await safeAction(async () => {
    const user = await requirePermission("masterdata.edit");
    if (id === user.id) throw new UserError("Je kunt jezelf niet verwijderen.");
    const target = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true } });
    if (!target) throw new UserError("Gebruiker niet gevonden.");
    const { userLinks } = await import("@/lib/user-links");
    const links = await userLinks(id);
    if (links.length)
      throw new UserError(
        `${target.name} is gekoppeld aan ${links.map((l) => `${l.count} ${l.label}`).join(", ")}. Zet de persoon op niet actief in plaats van verwijderen (of draag die eerst over).`,
      );
    await prisma.user.delete({ where: { id } });
    await logAudit({ user, action: "DELETE", entityType: "User", entityId: id, summary: `Gebruiker "${target.name}" (${target.email}) verwijderd` });
    revalidateMasterData();
  });
  if (r?.error) return r;
  redirect("/beheer/gebruikers");
}
