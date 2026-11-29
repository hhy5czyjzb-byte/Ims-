import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";

/** Bijlage van een certificaat (alleen ingelogd); inline tonen (pdf/afbeelding), soort gecontroleerd bij uploaden. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const c = await prisma.supplierCertificate.findUnique({
    where: { id },
    select: { fileData: true, fileType: true, fileName: true, kind: true, supplierId: true },
  });
  if (!c?.fileData || !c.fileType) return new Response("Niet gevonden", { status: 404 });
  await logAudit({ user, action: "VIEW", entityType: "SupplierCertificate", entityId: id, summary: `Certificaat ${c.kind} (bijlage) bekeken` });
  const name = (c.fileName ?? "certificaat").replace(/[^\w.\- ]+/g, "_");
  return new Response(new Uint8Array(c.fileData), {
    headers: {
      "Content-Type": c.fileType,
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
