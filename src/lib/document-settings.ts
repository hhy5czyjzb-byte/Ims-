import { cache } from "react";
import { prisma } from "./db";
import { DOCUMENT_SETTINGS_KEY, parseDocumentSettings, type DocumentSettings } from "./document-review";

/** Instellingen van Documentbeheer (revisietermijn), één keer per verzoek. */
export const getDocumentSettings = cache(async (): Promise<DocumentSettings> => {
  const row = await prisma.appSetting.findUnique({ where: { key: DOCUMENT_SETTINGS_KEY } }).catch(() => null);
  return parseDocumentSettings(row?.value);
});
