import { cache } from "react";
import { prisma } from "./db";
import { setEffectiveRbac } from "./rbac";
import { effectiveTable, parseRbacSettings, RBAC_SETTINGS_KEY, roleDefs, type RbacSettings, type RoleDef } from "./rbac-config";

/** Eigen rollen in volgorde (Stamgegevens → Rollen en rechten). */
export function loadCustomRoles() {
  return prisma.customRole.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, readOnly: true, description: true } });
}

/**
 * Rollen en rechten uit de database lezen en laten gelden voor `can()` en `hiddenModulesFor()`.
 * Eén keer per verzoek (React `cache`); `requireUser` roept dit aan, zodat een wijziging direct geldt.
 */
export const applyRbacSettings = cache(async (): Promise<{ settings: RbacSettings; roles: RoleDef[] }> => {
  let settings: RbacSettings = { grants: {}, hidden: {} };
  let custom: { id: string; name: string; readOnly: boolean }[] = [];
  try {
    const [row, list] = await Promise.all([prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY } }), loadCustomRoles()]);
    settings = parseRbacSettings(row?.value);
    custom = list;
  } catch {
    // Database niet bereikbaar: de standaardrechten gelden.
  }
  const roles = roleDefs(custom);
  setEffectiveRbac(
    effectiveTable(settings, roles),
    settings.hidden,
    custom.map((c) => c.id),
  );
  return { settings, roles };
});
