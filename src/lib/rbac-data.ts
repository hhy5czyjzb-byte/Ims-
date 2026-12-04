import { cache } from "react";
import { prisma } from "./db";
import { setEffectiveRbac } from "./rbac";
import { effectiveTable, parseRbacSettings, RBAC_SETTINGS_KEY, type RbacSettings } from "./rbac-config";

/**
 * Rollen en rechten uit de database lezen en laten gelden voor `can()` en `hiddenModulesFor()`.
 * Eén keer per verzoek (React `cache`); `requireUser` roept dit aan, zodat een wijziging direct geldt.
 */
export const applyRbacSettings = cache(async (): Promise<RbacSettings> => {
  let settings: RbacSettings = { grants: {}, hidden: {} };
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY } });
    settings = parseRbacSettings(row?.value);
  } catch {
    // Database niet bereikbaar: de standaardrechten gelden.
  }
  setEffectiveRbac(effectiveTable(settings), settings.hidden);
  return settings;
});
