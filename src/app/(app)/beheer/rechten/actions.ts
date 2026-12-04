"use server";

import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { ROLE_LABEL } from "@/lib/labels";
import { describeChanges, parseRbacSettings, RBAC_SETTINGS_KEY, settingsFromForm, type RbacSettings } from "@/lib/rbac-config";

/** Rollen en rechten opslaan (alleen QHSE; QHSE zelf houdt altijd alle rechten). */

async function store(after: RbacSettings, summary: string, allowEmpty = false) {
  const user = await requirePermission("rbac.manage");
  const row = await prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY } });
  const before = parseRbacSettings(row?.value);
  const changes = describeChanges(before, after, (r: Role) => ROLE_LABEL[r]);
  if (!changes.length && !allowEmpty) throw new UserError("Er is niets gewijzigd.");
  const value = JSON.stringify(after);
  await prisma.appSetting.upsert({
    where: { key: RBAC_SETTINGS_KEY },
    create: { key: RBAC_SETTINGS_KEY, value, updatedById: user.id },
    update: { value, updatedById: user.id },
  });
  await logAudit({
    user,
    action: "UPDATE",
    entityType: "Rbac",
    entityId: RBAC_SETTINGS_KEY,
    summary: changes.length ? `${summary}: ${changes.length} wijziging(en)` : summary,
    details: { changes },
  });
  // Menu en alle pagina's opnieuw opbouwen: de rechten gelden direct.
  revalidatePath("/", "layout");
}

export async function saveRbacSettings(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const checked = new Set<string>();
    for (const [k, v] of formData.entries()) if (v === "on" && (k.startsWith("perm:") || k.startsWith("mod:"))) checked.add(k);
    await store(settingsFromForm(checked), "Rollen en rechten gewijzigd");
  });
}

export async function resetRbacSettings(): Promise<ActionResult> {
  return safeAction(async () => {
    await store({ grants: {}, hidden: {} }, "Rollen en rechten teruggezet naar de standaard", true);
  });
}
