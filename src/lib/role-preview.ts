import type { Role } from "@prisma/client";
import { baseRoleFor, type RoleDef } from "./rbac-config";

/**
 * "Bekijk als rol" (Stamgegevens → Rollen en rechten): QHSE ziet het IMS met de rechten en onderdelen van een andere rol,
 * ook online. Zolang het voorbeeld loopt, is alles alleen lezen (`requireUser` weigert server-acties met een melding). Puur, getest.
 */
export const ROLE_PREVIEW_COOKIE = "ims_bekijk_rol";
/** Na 8 uur vervalt het voorbeeld vanzelf. */
export const ROLE_PREVIEW_MAX_AGE = 60 * 60 * 8;
export const ROLE_PREVIEW_PATH = "/bekijk-als-rol";

export type RolePreview = { role: Role; customRoleId: string | null; label: string };

/**
 * De rol waarmee QHSE meekijkt, of null. Alleen voor wie echt QHSE is, alleen bestaande rollen en nooit QHSE zelf.
 * Een eigen rol krijgt zijn basisrol (middenkader, of auditor bij alleen lezen), net als bij een gebruiker.
 */
export function previewRole(realRole: Role, value: string | undefined | null, roles: RoleDef[]): RolePreview | null {
  if (realRole !== "QHSE" || !value) return null;
  const def = roles.find((r) => r.key === value);
  if (!def || def.key === "QHSE") return null;
  if (def.builtIn) return { role: def.key as Role, customRoleId: null, label: def.label };
  return { role: baseRoleFor(def.readOnly), customRoleId: def.id ?? null, label: def.label };
}

export const PREVIEW_BLOCKED_MESSAGE =
  "Je bekijkt het IMS als een andere rol (voorbeeld, alleen lezen). Klik bovenaan op Voorbeeld stoppen om iets te wijzigen.";
