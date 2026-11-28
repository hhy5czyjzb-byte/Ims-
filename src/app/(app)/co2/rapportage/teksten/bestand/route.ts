import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { getReportImages, getReportTexts, REPORT_FILE_TYPE } from "@/lib/co2-report";

/** Grens voor de foto's in het bestand (een antwoord op Vercel mag max. 4,5 MB zijn; base64 is 4/3 zo groot). */
const MAX_IMAGE_BYTES = 3_000_000;

/**
 * Teksten (en foto's) van het CO2-jaarverslag als bestand: om over te zetten naar een andere omgeving, of als kopie.
 * Foto's gaan mee zolang ze samen niet te groot zijn; anders alleen de teksten (`imagesOmitted`).
 */
export async function GET() {
  const user = await requireUser();
  if (!can(user.role, "co2.manage")) return new Response("Geen toegang", { status: 403 });
  const [texts, map] = await Promise.all([getReportTexts(), getReportImages()]);
  const ids = [...new Set(Object.values(map))];
  const rows = ids.length ? await prisma.reviewImage.findMany({ where: { id: { in: ids } }, select: { id: true, mime: true, data: true } }) : [];
  const total = rows.reduce((n, r) => n + r.data.length, 0);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const images: Record<string, { mime: string; data: string }> = {};
  if (total <= MAX_IMAGE_BYTES)
    for (const [slot, id] of Object.entries(map)) {
      const r = byId.get(id);
      if (r) images[slot] = { mime: r.mime, data: Buffer.from(r.data).toString("base64") };
    }
  await logAudit({ user, action: "VIEW", entityType: "AppSetting", entityId: "co2.report", summary: "Teksten CO2-jaarverslag gedownload" });
  const date = new Date().toISOString().slice(0, 10);
  const body = { type: REPORT_FILE_TYPE, version: 2, texts, images, ...(total > MAX_IMAGE_BYTES ? { imagesOmitted: true } : {}) };
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="teksten-co2-jaarverslag-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
