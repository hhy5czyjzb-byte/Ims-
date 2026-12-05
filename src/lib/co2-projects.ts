/**
 * Heeft Rouwmaat CO2-Prestatieladderprojecten (projecten met gunningvoordeel)? Zo niet, dan staan de projecteisen van de
 * norm CO2-prestatieladder op n.v.t. (reden `CO2_PROJECT_REASON`) en tellen ze niet mee. AppSetting `co2.projects`;
 * standaard: geen projecten. Een eis die QHSE zelf (met een andere reden) op n.v.t. zette, blijft ongemoeid.
 */
import type { PrismaClient } from "@prisma/client";
import { CO2_NORM_CODE, CO2_PROJECT_REASON, isCo2ProjectRequirement } from "./co2-trede";

export const CO2_PROJECTS_KEY = "co2.projects";

export function parseCo2Projects(value: string | null | undefined): { hasProjects: boolean } {
  try {
    const v = value ? JSON.parse(value) : {};
    return { hasProjects: v?.hasProjects === true };
  } catch {
    return { hasProjects: false };
  }
}

type Db = Pick<PrismaClient, "normRequirement" | "appSetting">;

export async function getCo2Projects(db: Db): Promise<{ hasProjects: boolean }> {
  return parseCo2Projects((await db.appSetting.findUnique({ where: { key: CO2_PROJECTS_KEY } }))?.value);
}

/** Zet de projecteisen op n.v.t. (geen projecten) of weer van toepassing; geeft de gewijzigde paragrafen terug. */
export async function applyCo2Projects(db: Db, hasProjects: boolean): Promise<string[]> {
  const reqs = await db.normRequirement.findMany({
    where: { norm: { code: CO2_NORM_CODE } },
    select: { id: true, clause: true, title: true, notApplicable: true, notApplicableReason: true },
  });
  const changed: string[] = [];
  for (const r of reqs.filter(isCo2ProjectRequirement)) {
    if (!hasProjects && !r.notApplicable) {
      await db.normRequirement.update({ where: { id: r.id }, data: { notApplicable: true, notApplicableReason: CO2_PROJECT_REASON } });
      changed.push(r.clause);
    } else if (hasProjects && r.notApplicable && r.notApplicableReason === CO2_PROJECT_REASON) {
      await db.normRequirement.update({ where: { id: r.id }, data: { notApplicable: false, notApplicableReason: null } });
      changed.push(r.clause);
    }
  }
  const value = JSON.stringify({ hasProjects });
  await db.appSetting.upsert({ where: { key: CO2_PROJECTS_KEY }, create: { key: CO2_PROJECTS_KEY, value }, update: { value } });
  return changed;
}
