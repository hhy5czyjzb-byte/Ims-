import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { getReportImages, getReportTexts, REPORT_FILE_TYPE } from "@/lib/co2-report";
import { migrateReportPhotos } from "@/lib/co2-report-migrate";
import { inlineImageIds } from "@/lib/report-html";

/** Grens voor de foto's in het bestand (een antwoord op Vercel mag max. 4,5 MB zijn; base64 is 4/3 zo groot). */
const MAX_IMAGE_BYTES = 3_000_000;

/**
 * Teksten (en foto's) van het CO2-jaarverslag als bestand: om over te zetten naar een andere omgeving, of als kopie.
 * Foto's (vaste plekken in `images`, foto's in de tekst in `inlineImages` op id) gaan mee zolang ze samen niet te groot zijn;
 * anders alleen de teksten (`imagesOmitted`).
 */
export async function GET() {
  const user = await requireUser();
  if (!can(user.role, "co2.manage")) return new Response("Geen toegang", { status: 403 });
  await migrateReportPhotos();
  const [texts, map] = await Promise.all([getReportTexts(), getReportImages()]);
  const inline = inlineImageIds(texts);
  const ids = [...new Set([...Object.values(map), ...inline])];
  const rows = ids.length ? await prisma.reviewImage.findMany({ where: { id: { in: ids } }, select: { id: true, mime: true, data: true } }) : [];
  const total = rows.reduce((n, r) => n + r.data.length, 0);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const enc = (id: string) => {
    const r = byId.get(id);
    return r ? { mime: r.mime, data: Buffer.from(r.data).toString("base64") } : null;
  };
  const images: Record<string, { mime: string; data: string }> = {};
  const inlineImages: Record<string, { mime: string; data: string }> = {};
  if (total <= MAX_IMAGE_BYTES) {
    for (const [slot, id] of Object.entries(map)) {
      const e = enc(id);
      if (e) images[slot] = e;
    }
    for (const id of inline) {
      const e = enc(id);
      if (e) inlineImages[id] = e;
    }
  }
  await logAudit({ user, action: "VIEW", entityType: "AppSetting", entityId: "co2.report", summary: "Teksten CO2-jaarverslag gedownload" });
  const date = new Date().toISOString().slice(0, 10);
  const body = { type: REPORT_FILE_TYPE, version: 3, texts, images, inlineImages, ...(total > MAX_IMAGE_BYTES ? { imagesOmitted: true } : {}) };
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="teksten-co2-jaarverslag-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
