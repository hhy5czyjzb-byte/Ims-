"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { parseForm } from "@/lib/forms";
import { customRoleKey, PERMISSIONS, type Permission } from "@/lib/rbac";
import { applyRbacSettings } from "@/lib/rbac-data";
import {
  baseRoleFor,
  copyRoleSettings,
  describeChanges,
  parseRbacSettings,
  RBAC_SETTINGS_KEY,
  removeRoleSettings,
  settingsFromForm,
  type RbacSettings,
  type RoleDef,
} from "@/lib/rbac-config";

/** Rollen en rechten instellen en eigen rollen beheren (alleen QHSE; QHSE zelf houdt altijd alle rechten). */

async function currentSettings() {
  const row = await prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY } });
  return parseRbacSettings(row?.value);
}

async function writeSettings(userId: string, settings: RbacSettings) {
  const value = JSON.stringify(settings);
  await prisma.appSetting.upsert({
    where: { key: RBAC_SETTINGS_KEY },
    create: { key: RBAC_SETTINGS_KEY, value, updatedById: userId },
    update: { value, updatedById: userId },
  });
  // Menu en alle pagina's opnieuw opbouwen: de rechten gelden direct.
  revalidatePath("/", "layout");
}

async function store(after: RbacSettings, summary: string, allowEmpty = false) {
  const user = await requirePermission("rbac.manage");
  const { roles } = await applyRbacSettings();
  const before = await currentSettings();
  const changes = describeChanges(before, after, roles);
  if (!changes.length && !allowEmpty) throw new UserError("Er is niets gewijzigd.");
  await writeSettings(user.id, after);
  await logAudit({
    user,
    action: "UPDATE",
    entityType: "Rbac",
    entityId: RBAC_SETTINGS_KEY,
    summary: changes.length ? `${summary}: ${changes.length} wijziging(en)` : summary,
    details: { changes },
  });
}

export async function saveRbacSettings(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("rbac.manage");
    const { roles } = await applyRbacSettings();
    const checked = new Set<string>();
    for (const [k, v] of formData.entries()) if (v === "on" && (k.startsWith("perm:") || k.startsWith("mod:"))) checked.add(k);
    await store(settingsFromForm(checked, roles), "Rollen en rechten gewijzigd");
  });
}

/** Alle vaste rollen terug naar de standaard; eigen rollen houden hun rechten. */
export async function resetRbacSettings(): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("rbac.manage");
    const { roles } = await applyRbacSettings();
    const before = await currentSettings();
    const custom = roles.filter((r) => !r.builtIn);
    const after: RbacSettings = { grants: {}, hidden: {} };
    for (const [p, keys] of Object.entries(before.grants) as [Permission, string[]][]) {
      const own = keys.filter((k) => custom.some((c) => c.key === k));
      if (own.length) after.grants[p] = [...rolesDefault(p), ...own];
    }
    for (const c of custom) if (before.hidden[c.key]) after.hidden[c.key] = before.hidden[c.key];
    await store(after, "Vaste rollen teruggezet naar de standaard", true);
  });
}

const rolesDefault = (p: Permission): string[] => [...PERMISSIONS[p]];

const roleSchema = z.object({
  name: z.string().trim().min(2, "Vul een naam in.").max(60),
  description: z.string().trim().max(500).optional(),
  readOnly: z.literal("on").optional(),
  from: z.string().trim().max(60).optional(),
});

async function uniqueName(name: string, exceptId?: string) {
  const builtIn = ["qhse", "directie", "middenkader", "auditor", "auditor (alleen lezen)"];
  if (builtIn.includes(name.toLowerCase())) throw new UserError("Deze naam is al een vaste rol.");
  const other = await prisma.customRole.findFirst({ where: { name: { equals: name, mode: "insensitive" }, id: exceptId ? { not: exceptId } : undefined } });
  if (other) throw new UserError("Er is al een rol met deze naam.");
}

export async function createCustomRole(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("rbac.manage");
    const data = parseForm(roleSchema, formData);
    await uniqueName(data.name);
    const { roles } = await applyRbacSettings();
    const from = roles.find((r) => r.key === data.from);
    const max = await prisma.customRole.aggregate({ _max: { sortOrder: true } });
    const created = await prisma.customRole.create({
      data: { name: data.name, description: data.description || null, readOnly: data.readOnly === "on", sortOrder: (max._max.sortOrder ?? 0) + 1 },
    });
    const def: RoleDef = { key: customRoleKey(created.id), label: created.name, readOnly: created.readOnly, builtIn: false, id: created.id };
    await writeSettings(user.id, copyRoleSettings(await currentSettings(), from, def, roles));
    await logAudit({
      user,
      action: "CREATE",
      entityType: "CustomRole",
      entityId: created.id,
      summary: `Rol "${created.name}" toegevoegd${created.readOnly ? " (alleen lezen)" : ""}${from ? `, met de rechten van ${from.label}` : ""}`,
    });
    redirect(`/beheer/rechten#rol-${created.id}`);
  });
}

export async function updateCustomRole(id: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("rbac.manage");
    const data = parseForm(roleSchema, formData);
    const old = await prisma.customRole.findUnique({ where: { id } });
    if (!old) throw new UserError("Deze rol bestaat niet (meer).");
    await uniqueName(data.name, id);
    const readOnly = data.readOnly === "on";
    await prisma.$transaction([
      prisma.customRole.update({ where: { id }, data: { name: data.name, description: data.description || null, readOnly } }),
      // De basisrol volgt 'alleen lezen' (de middleware weigert dan elke wijziging).
      prisma.user.updateMany({ where: { customRoleId: id }, data: { role: baseRoleFor(readOnly) } }),
    ]);
    const changes: string[] = [];
    if (old.name !== data.name) changes.push(`naam ${old.name} → ${data.name}`);
    if (old.readOnly !== readOnly) changes.push(readOnly ? "nu alleen lezen" : "mag nu ook wijzigen");
    if ((old.description ?? "") !== (data.description ?? "")) changes.push("omschrijving gewijzigd");
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "CustomRole",
      entityId: id,
      summary: `Rol "${data.name}" gewijzigd${changes.length ? `: ${changes.join(", ")}` : ""}`,
    });
    revalidatePath("/", "layout");
    redirect(`/beheer/rechten#rol-${id}`);
  });
}

/** Alleen als niemand de rol meer heeft (anders eerst die personen een andere rol geven). */
export async function deleteCustomRole(id: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("rbac.manage");
    const role = await prisma.customRole.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw new UserError("Deze rol bestaat niet (meer).");
    if (role._count.users) throw new UserError(`${role._count.users} persoon/personen hebben deze rol. Geef ze eerst een andere rol (Gebruikers).`);
    await prisma.customRole.delete({ where: { id } });
    await writeSettings(user.id, removeRoleSettings(await currentSettings(), customRoleKey(id)));
    await logAudit({ user, action: "DELETE", entityType: "CustomRole", entityId: id, summary: `Rol "${role.name}" verwijderd` });
  });
}

/** Volgorde van de kolommen. */
export async function moveCustomRole(id: string, dir: -1 | 1): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermission("rbac.manage");
    const list = await prisma.customRole.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true } });
    const i = list.findIndex((r) => r.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await prisma.$transaction(list.map((r, n) => prisma.customRole.update({ where: { id: r.id }, data: { sortOrder: n + 1 } })));
    revalidatePath("/beheer/rechten");
  });
}
