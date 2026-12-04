import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { applyRbacSettings } from "@/lib/rbac-data";
import { logAudit } from "@/lib/audit";
import { previewRole, ROLE_PREVIEW_COOKIE, ROLE_PREVIEW_MAX_AGE } from "@/lib/role-preview";

/**
 * "Bekijk als rol" starten (`?rol=DIRECTIE` of `?rol=c:<id>`) of stoppen (zonder `rol`). Een gewone link (GET) en geen
 * server-actie, omdat de middleware server-acties tijdens een voorbeeld weigert. Alleen QHSE kan een voorbeeld starten;
 * stoppen kan iedereen (de cookie weghalen geeft nooit meer rechten).
 */
/** Doorsturen met een relatief adres: dezelfde host als het verzoek (de cookie hoort bij die host). */
function goTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function GET(req: NextRequest) {
  const rol = req.nextUrl.searchParams.get("rol") ?? "";
  if (!rol) {
    const res = goTo("/beheer/rechten#bekijk-als-rol");
    res.cookies.delete(ROLE_PREVIEW_COOKIE);
    return res;
  }
  const user = await requireUser();
  // Tijdens een voorbeeld is `user.role` die van de rol; de echte rol is dan altijd QHSE.
  const realQhse = user.previewing || user.role === "QHSE";
  const { roles } = await applyRbacSettings();
  const preview = realQhse ? previewRole("QHSE", rol, roles) : null;
  if (!preview) return new NextResponse("Alleen QHSE kan het IMS bekijken als een bestaande andere rol.", { status: 403 });
  await logAudit({ user, action: "VIEW", entityType: "RolePreview", entityId: rol, summary: `Bekijkt het IMS als ${preview.label} (voorbeeld)` });
  const res = goTo("/");
  res.cookies.set(ROLE_PREVIEW_COOKIE, rol, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: ROLE_PREVIEW_MAX_AGE,
    secure: req.nextUrl.protocol === "https:",
  });
  return res;
}
