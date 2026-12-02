"use server";

import { revalidatePath } from "next/cache";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { PAGE_TEXTS_KEY, pagePattern, parsePageTexts } from "@/lib/page-texts";

/** Eigen tekst onder de paginatitel opslaan (leeg = standaardtekst terug). Alleen QHSE. */
export async function savePageText(pattern: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await requirePermission("pagetexts.edit");
    if (!pattern.startsWith("/") || pattern.length > 300 || pagePattern(pattern) !== pattern) throw new UserError("Onbekende pagina.");
    const text = String(formData.get("text") ?? "")
      .trim()
      .slice(0, 4000);
    const row = await prisma.appSetting.findUnique({ where: { key: PAGE_TEXTS_KEY } });
    const texts = parsePageTexts(row?.value);
    const before = texts[pattern] ?? null;
    if (text) texts[pattern] = text;
    else delete texts[pattern];
    const value = JSON.stringify(texts);
    await prisma.appSetting.upsert({
      where: { key: PAGE_TEXTS_KEY },
      create: { key: PAGE_TEXTS_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "PageText",
      entityId: pattern,
      summary: text ? `Paginatekst gewijzigd: ${pattern}` : `Paginatekst teruggezet naar standaard: ${pattern}`,
      details: { before, after: text || null },
    });
    revalidatePath("/", "layout");
  });
}
