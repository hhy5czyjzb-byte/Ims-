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
  getReportFigures,
  getReportImages,
  getReportTexts,
  inputToDate,
  isPhotoSlot,
  reportTextSchema,
  textsFromFile,
  type ReportImages,
} from "@/lib/co2-report";
import { sniffImage } from "@/lib/image-sniff";
import { cleanEditorHtml, isHtml, isRichField, richToHtml, sanitizeReportHtml } from "@/lib/report-html";
import {
  FIGURE_ALIGNS,
  FIGURE_SIZES,
  REPORT_FIGURES_KEY,
  isFigureKey,
  reportImageUrl,
  type FigureAlign,
  type FigureSetting,
  type FigureSize,
} from "@/lib/co2-report-photos";
import { migrateReportPhotos } from "@/lib/co2-report-migrate";
import { loadReportData, toSnapshot } from "@/lib/co2-report-snapshot";
import { UserError } from "@/lib/action-result";

/** Vaste teksten van het CO2-jaarverslag opslaan. */
export async function saveReportTexts(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    const raw = Object.fromEntries(
      Object.keys(reportTextSchema.shape).map((k) => {
        const v = String(formData.get(k) ?? "").trim();
        if (k === "statementDate") return [k, inputToDate(v)];
        return [k, isRichField(k) && isHtml(v) ? cleanEditorHtml(v) : v];
      }),
    );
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
    for (const [k, v] of Object.entries(incoming)) if (typeof v === "string" && isHtml(v)) incoming[k as keyof typeof incoming] = sanitizeReportHtml(v);
    const data = reportTextSchema.parse({ ...(await getReportTexts()), ...incoming });
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await migrateReportPhotos(); // oudere bestanden: foto-plekken naar de tekst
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

/** Eén tekst van het jaarverslag opslaan vanuit de teksteditor op de verslagpagina (zoals een paragraaf van de contextanalyse). */
export async function saveReportField(field: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    if (!isRichField(field)) throw new UserError("Onbekend onderdeel van het jaarverslag.");
    const html = cleanEditorHtml(String(formData.get("html") ?? ""));
    const current = await getReportTexts();
    const data = reportTextSchema.parse({ ...current, [field]: html });
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: CO2_REPORT_KEY, summary: `Tekst jaarverslag gewijzigd: ${field}` });
    revalidatePath("/co2/rapportage", "layout");
  });
}

/** Afbeelding invoegen in een tekst van het jaarverslag (knop "Afbeelding" in de teksteditor). */
export async function uploadReportInlineImage(formData: FormData): Promise<{ error?: string; src?: string }> {
  try {
    await requirePermission("co2.manage");
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) return { error: "Lege afbeelding." };
    if (file.size > MAX_IMAGE) return { error: "Afbeelding groter dan 4 MB." };
    const data = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImage(data);
    if (!mime) return { error: "Geen PNG-, JPEG-, GIF- of WebP-afbeelding." };
    const hash = createHash("sha256").update(data).digest("hex");
    const img = await prisma.reviewImage.upsert({
      where: { hash },
      create: { hash, role: "report", mime, data, name: file.name.slice(0, 200) },
      update: {},
      select: { id: true },
    });
    return { src: reportImageUrl(img.id) };
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    console.error("[co2-rapportage] afbeelding opslaan mislukt", err);
    return { error: "Afbeelding opslaan mislukt." };
  }
}

/** Datum en naam bij de handtekening van het management statement (vanuit het verslag zelf). */
export async function saveReportSignature(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    const date = inputToDate(String(formData.get("statementDate") ?? ""));
    const name = String(formData.get("statementName") ?? "").trim();
    if (date && !/^\d{2}-\d{2}-\d{4}$/.test(date)) throw new UserError("Ongeldige datum.");
    if (name.length > 200) throw new UserError("De naam is te lang.");
    const data = reportTextSchema.parse({ ...(await getReportTexts()), statementDate: date, statementName: name });
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: CO2_REPORT_KEY, summary: "Datum/naam ondertekening jaarverslag gewijzigd" });
    revalidatePath("/co2/rapportage", "layout");
  });
}

/**
 * Grootte, plaats of zichtbaarheid van een figuur in het jaarverslag (PDCA-cirkel, grafieken) aanpassen.
 * `null` zet een waarde terug naar de standaard.
 */
export async function saveReportFigure(
  key: string,
  patch: { size?: string | null; align?: string | null; hidden?: boolean; image?: string | null },
): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    if (!isFigureKey(key)) throw new UserError("Onbekende figuur.");
    const figs = await getReportFigures();
    const cur: FigureSetting = { ...(figs[key] ?? {}) };
    if (patch.size !== undefined) {
      if (patch.size === null) delete cur.size;
      else if (FIGURE_SIZES.includes(patch.size as FigureSize)) cur.size = patch.size as FigureSize;
      else throw new UserError("Onbekende grootte.");
    }
    if (patch.align !== undefined) {
      if (patch.align === null) delete cur.align;
      else if (FIGURE_ALIGNS.includes(patch.align as FigureAlign)) cur.align = patch.align as FigureAlign;
      else throw new UserError("Onbekende plaats.");
    }
    if (patch.hidden !== undefined) {
      if (patch.hidden) cur.hidden = true;
      else delete cur.hidden;
    }
    if (patch.image !== undefined) {
      if (patch.image === null) delete cur.image;
      else if (/^[0-9a-f-]{36}$/.test(patch.image) && (await prisma.reviewImage.count({ where: { id: patch.image } }))) cur.image = patch.image;
      else throw new UserError("Onbekende afbeelding.");
    }
    const next = { ...figs, [key]: cur };
    const value = JSON.stringify(next);
    await prisma.appSetting.upsert({
      where: { key: REPORT_FIGURES_KEY },
      create: { key: REPORT_FIGURES_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: REPORT_FIGURES_KEY, summary: `Figuur jaarverslag aangepast: ${key}` });
    revalidatePath("/co2/rapportage", "layout");
  });
}

/** De korte teksten in de PDCA-cirkel (Plan, Do, Check, Act), vanuit het verslag zelf. */
export async function saveReportPdca(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2.manage");
    const patch = Object.fromEntries(
      (["pdcaPlan", "pdcaDo", "pdcaCheck", "pdcaAct"] as const).map((k) => [
        k,
        String(formData.get(k) ?? "")
          .trim()
          .slice(0, 1000),
      ]),
    );
    const data = reportTextSchema.parse({ ...(await getReportTexts()), ...patch });
    const value = JSON.stringify(data);
    await prisma.appSetting.upsert({
      where: { key: CO2_REPORT_KEY },
      create: { key: CO2_REPORT_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({ user, action: "UPDATE", entityType: "AppSetting", entityId: CO2_REPORT_KEY, summary: "PDCA-teksten jaarverslag gewijzigd" });
    revalidatePath("/co2/rapportage", "layout");
  });
}

/** Tekst van één onderdeel als HTML voor de teksteditor (pas geladen als de editor wordt geopend). */
export async function loadReportField(field: string): Promise<{ error?: string; html?: string }> {
  try {
    await requirePermission("co2.manage");
    if (!isRichField(field)) return { error: "Onbekend onderdeel van het jaarverslag." };
    const [texts, images] = await Promise.all([getReportTexts(), getReportImages()]);
    return { html: richToHtml(texts[field], images) };
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    console.error("[co2-rapportage] tekst laden mislukt", err);
    return { error: "De tekst kon niet worden geladen." };
  }
}

/**
 * Het CO2-jaarverslag van een jaar vaststellen: een momentopname van alle cijfers, grafieken, teksten, foto's en
 * figuurinstellingen wordt bewaard en verandert daarna niet meer (bewijs). Een eerdere vaststelling van hetzelfde jaar
 * krijgt de status "vervangen" en blijft te bekijken.
 */
export async function approveReport(year: number, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("co2report.approve");
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new UserError("Ongeldig verslagjaar.");
    const dateText = String(formData.get("approvedAt") ?? "");
    const approvedAt = /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? new Date(`${dateText}T12:00:00Z`) : null;
    if (!approvedAt || Number.isNaN(approvedAt.getTime())) throw new UserError("Vul de datum van vaststelling in.");
    if (approvedAt.getTime() > Date.now() + 86_400_000) throw new UserError("De datum van vaststelling kan niet in de toekomst liggen.");
    const approvedByText = String(formData.get("approvedByText") ?? "")
      .trim()
      .slice(0, 200);
    if (!approvedByText) throw new UserError("Vul in door wie het verslag is vastgesteld.");
    const note =
      String(formData.get("note") ?? "")
        .trim()
        .slice(0, 2000) || null;
    await migrateReportPhotos();
    const snapshot = toSnapshot(await loadReportData(year));
    if (snapshot.length > 8_000_000) throw new UserError("Het verslag is te groot om vast te leggen.");
    const created = await prisma.$transaction(async (tx) => {
      await tx.co2ReportVersion.updateMany({ where: { year, status: "APPROVED" }, data: { status: "SUPERSEDED" } });
      return tx.co2ReportVersion.create({
        data: { year, status: "APPROVED", approvedAt, approvedByText, approvedById: user.id, note, snapshot: JSON.parse(snapshot) },
        select: { id: true },
      });
    });
    await logAudit({
      user,
      action: "CREATE",
      entityType: "Co2ReportVersion",
      entityId: created.id,
      summary: `CO2-jaarverslag ${year} vastgesteld (${approvedByText})`,
    });
    revalidatePath("/co2/rapportage", "layout");
  });
}
