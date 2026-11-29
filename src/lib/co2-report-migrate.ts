import { prisma } from "@/lib/db";
import { CO2_REPORT_KEY, REPORT_IMAGES_KEY, getReportImages, getReportTexts, reportTextSchema } from "@/lib/co2-report";
import { isFixedPhoto } from "@/lib/co2-report-photos";
import { isHtml, mergeSlotPhotos, RICH_FIELDS } from "@/lib/report-html";

/**
 * Eenmalige omzetting van de oudere opzet (foto's als aparte plek, [foto:…] in de tekst) naar foto's ín de tekst,
 * zoals bij de contextanalyse. Doet niets als er niets om te zetten is. Draait bij het openen van het jaarverslag of
 * de tekstenpagina, na het inlezen van een tekstenbestand en in de seed.
 */
export async function migrateReportPhotos(): Promise<boolean> {
  const [texts, images] = await Promise.all([getReportTexts(), getReportImages()]);
  const legacySlots = Object.keys(images).some((k) => !isFixedPhoto(k));
  const legacyMarkers = RICH_FIELDS.some((f) => !isHtml(texts[f]) && /^\s*\[foto:/m.test(texts[f]));
  if (!legacySlots && !legacyMarkers) return false;
  const r = mergeSlotPhotos(texts, images);
  if (!r.changed) return false;
  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value: JSON.stringify(reportTextSchema.parse(r.texts)) },
      update: { value: JSON.stringify(reportTextSchema.parse(r.texts)) },
    }),
    prisma.appSetting.upsert({
      where: { key: REPORT_IMAGES_KEY },
      create: { key: REPORT_IMAGES_KEY, value: JSON.stringify(r.images) },
      update: { value: JSON.stringify(r.images) },
    }),
  ]);
  return true;
}
