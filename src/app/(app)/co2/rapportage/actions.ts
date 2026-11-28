"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, type ActionResult } from "@/lib/action-result";
import { createHash } from "node:crypto";
import {
  CO2_REPORT_KEY,
  REPORT_IMAGES_KEY,
  getReportImages,
  getReportTexts,
  isPhotoSlot,
  reportTextSchema,
  textsFromFile,
  type ReportImages,
} from "@/lib/co2-report";
import { sniffImage } from "@/lib/image-sniff";
import { UserError } from "@/lib/action-result";

/** Vaste teksten van het CO2-jaarverslag opslaan. */
export async function saveReportTexts(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    const raw = Object.fromEntries(Object.keys(reportTextSchema.shape).map((k) => [k, String(formData.get(k) ?? "").trim()]));
    const data = reportTextSchema.parse(raw);
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: CO2_REPORT_KEY, summary: "Teksten van het CO2-jaarverslag gewijzigd" });
    revalidatePath("/co2/rapportage", "layout");
  });
}

/** Teksten inlezen uit een eerder gedownload tekstenbestand: gevulde velden uit het bestand vervangen de huidige. */
export async function importReportTexts(json: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    if (json.length > 2_000_000) throw new UserError("Het bestand is te groot.");
    let incoming;
    try {
      incoming = textsFromFile(json);
    } catch (e) {
      throw new UserError(e instanceof Error ? e.message : "Het bestand kon niet worden gelezen.");
    }
    const data = reportTextSchema.parse({ ...(await getReportTexts()), ...incoming });
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "AppSetting",
      entityId: CO2_REPORT_KEY,
      summary: `Teksten van het CO2-jaarverslag ingelezen uit bestand (${Object.keys(incoming).length} onderdelen)`,
    });
    revalidatePath("/co2/rapportage", "layout");
  });
}

const MAX_IMAGE = 4 * 1024 * 1024;

async function saveImages(images: ReportImages, userId: string) {
  const value = JSON.stringify(images);
  await prisma.appSetting.upsert({
    where: { key: REPORT_IMAGES_KEY },
    create: { key: REPORT_IMAGES_KEY, value, updatedById: userId },
    update: { value, updatedById: userId },
  });
}

/** Foto voor een plek in het jaarverslag opslaan (verkleind in de browser; inhoud gecontroleerd, ontdubbeld op sha-256). */
export async function uploadReportImage(formData: FormData): Promise<{ error?: string; id?: string }> {
  try {
    const user = await requirePermission("co2.manage");
    const slot = String(formData.get("slot") ?? "");
    if (!isPhotoSlot(slot)) return { error: "Onbekende plek voor de foto." };
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) return { error: "Lege afbeelding." };
    if (file.size > MAX_IMAGE) return { error: "Afbeelding groter dan 4 MB." };
    const data = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImage(data);
    if (!mime) return { error: "Geen PNG-, JPEG-, GIF- of WebP-afbeelding." };
    const hash = createHash("sha256").update(data).digest("hex");
    const width = Number(formData.get("width")) || null;
    const height = Number(formData.get("height")) || null;
    const img = await prisma.reviewImage.upsert({
      where: { hash },
      create: { hash, role: "report", mime, data, width, height, name: slot },
      update: {},
      select: { id: true },
    });
    await saveImages({ ...(await getReportImages()), [slot]: img.id }, user.id);
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: REPORT_IMAGES_KEY, summary: `Foto jaarverslag gewijzigd: ${slot}` });
    revalidatePath("/co2/rapportage", "layout");
    return { id: img.id };
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    console.error("[co2-rapportage] foto opslaan mislukt", err);
    return { error: "Foto opslaan mislukt." };
  }
}

/** Foto van een plek in het jaarverslag weghalen (de afbeelding zelf blijft bewaard). */
export async function removeReportImage(slot: string): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    if (!isPhotoSlot(slot)) throw new UserError("Onbekende plek voor de foto.");
    const images = await getReportImages();
    delete images[slot];
    await saveImages(images, user.id);
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: REPORT_IMAGES_KEY, summary: `Foto jaarverslag weggehaald: ${slot}` });
    revalidatePath("/co2/rapportage", "layout");
  });
}
