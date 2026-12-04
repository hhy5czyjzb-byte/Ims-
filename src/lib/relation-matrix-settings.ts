import { cache } from "react";
import { prisma } from "./db";
import { parseRelationMatrixSettings, RELATION_MATRIX_SETTINGS_KEY, type RelationMatrixSettings } from "./relation-matrix";

/** Instellingen van de relatiematrix (weergave hoofdstukkolommen), één keer per verzoek. */
export const getRelationMatrixSettings = cache(async (): Promise<RelationMatrixSettings> => {
  const row = await prisma.appSetting.findUnique({ where: { key: RELATION_MATRIX_SETTINGS_KEY } }).catch(() => null);
  return parseRelationMatrixSettings(row?.value);
});
