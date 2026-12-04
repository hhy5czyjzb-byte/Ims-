"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { safeAction, type ActionResult } from "@/lib/action-result";
import { parseForm } from "@/lib/forms";
import { DOCUMENT_SETTINGS_KEY, MAX_REVIEW_MONTHS, MIN_REVIEW_MONTHS, parseDocumentSettings } from "@/lib/document-review";

const schema = z.object({
  reviewMonths: z.coerce
    .number({ message: "Vul een aantal maanden in." })
    .int("Vul een heel aantal maanden in.")
    .min(MIN_REVIEW_MONTHS, `Minimaal ${MIN_REVIEW_MONTHS} maand.`)
    .max(MAX_REVIEW_MONTHS, `Maximaal ${MAX_REVIEW_MONTHS} maanden.`),
});

/** Revisietermijn van documenten opslaan (Stamgegevens → Documenten). */
export async function saveDocumentSettings(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("documents.edit");
    const { reviewMonths } = parseForm(schema, formData);
    const row = await prisma.appSetting.findUnique({ where: { key: DOCUMENT_SETTINGS_KEY } });
    const before = parseDocumentSettings(row?.value);
    const value = JSON.stringify({ reviewMonths });
    await prisma.appSetting.upsert({
      where: { key: DOCUMENT_SETTINGS_KEY },
      update: { value, updatedById: user.id },
      create: { key: DOCUMENT_SETTINGS_KEY, value, updatedById: user.id },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "DocumentSettings",
      entityId: DOCUMENT_SETTINGS_KEY,
      summary: `Revisietermijn documenten: ${before.reviewMonths} → ${reviewMonths} maanden`,
      details: { changes: [{ field: "reviewMonths", label: "Revisietermijn (maanden)", from: String(before.reviewMonths), to: String(reviewMonths) }] },
    });
    revalidatePath("/beheer/documenten");
    revalidatePath("/documenten", "layout");
    revalidatePath("/");
  });
}
