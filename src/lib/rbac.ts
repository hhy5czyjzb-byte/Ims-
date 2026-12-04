import type { Role } from "@prisma/client";

/**
 * Rolgebaseerde rechten. De ROL komt uit Entra ID-groepen (zie roleFromGroups);
 * de app beheert zelf geen rechten. Deze tabel bepaalt wat een rol mag.
 */
export const PERMISSIONS = {
  "norms.edit": ["QHSE"],
  "processes.edit": ["QHSE"],
  "processes.release": ["QHSE"],
  "documents.edit": ["QHSE"],
  "masterdata.edit": ["QHSE"],
  "actions.create": ["QHSE", "MIDDENKADER", "DIRECTIE"],
  "actions.editAny": ["QHSE"],
  "risks.create": ["QHSE", "MIDDENKADER"],
  "risks.editAny": ["QHSE"],
  "audits.edit": ["QHSE"],
  "pagetexts.edit": ["QHSE"],
  "manual.edit": ["QHSE"],
  "legal.edit": ["QHSE"],
  /** Wettelijke eisen toetsen waarvan je eigenaar bent. */
  "legal.assessOwn": ["QHSE", "MIDDENKADER"],
  "aspects.edit": ["QHSE"],
  "co2.manage": ["QHSE"],
  "co2.enter": ["QHSE", "MIDDENKADER"],
  "co2report.approve": ["QHSE", "DIRECTIE"],
  "context.edit": ["QHSE"],
  "reports.create": ["QHSE", "MIDDENKADER", "DIRECTIE"],
  "reports.manage": ["QHSE"],
  "context.approve": ["QHSE", "DIRECTIE"],
  "objectives.edit": ["QHSE"],
  "review.edit": ["QHSE"],
  "review.approve": ["QHSE", "DIRECTIE"],
  "backup.manage": ["QHSE"],
  "auditlog.view": ["QHSE", "AUDITOR"],
  /** Leveranciersbeoordeling: leveranciers, criteria en drempels beheren, rondes openen/sluiten, vrijgeven. */
  "suppliers.manage": ["QHSE"],
  /** Mijn werk van een ander bekijken. */
  "mywork.others": ["QHSE", "DIRECTIE"],
  /** Wekelijkse herinneringsmail aan/uit zetten (voor iedereen of per persoon) en versturen. */
  "reminders.manage": ["QHSE"],
  /** Rollen en rechten instellen (Stamgegevens → Rollen en rechten). Vast: alleen QHSE. */
  "rbac.manage": ["QHSE"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

/** Auditor: mag alles bekijken (ook het logboek), niets wijzigen. De middleware weigert ook elke server-actie van een auditor. */
export const isReadOnlyRole = (role: Role | undefined | null) => role === "AUDITOR";

/** Wie: een rol, of een gebruiker met rol en eventueel een eigen rol (Stamgegevens → Rollen en rechten). */
export type RoleSubject = Role | { role: Role; customRoleId?: string | null } | null | undefined;
/** Gebruiker voor de functies hieronder. */
export type RbacUser = { id: string; role: Role; customRoleId?: string | null };

/** Sleutel van een eigen rol in de rechtentabel. */
export const customRoleKey = (id: string) => `c:${id}`;

/**
 * De rechten die nu gelden: de standaard (`PERMISSIONS`) met de aanpassingen uit Stamgegevens → Rollen en rechten,
 * per rolsleutel (vaste rol of `c:<id>`). `requireUser` zet ze aan het begin van elk verzoek (`applyRbacSettings` in
 * `rbac-data.ts`); zonder aanpassingen of in tests geldt de standaard.
 */
let effective: Record<Permission, readonly string[]> = PERMISSIONS;
let hiddenModules: Record<string, readonly string[]> = {};
let activeCustomRoles: ReadonlySet<string> = new Set();

export function setEffectiveRbac(
  table: Record<Permission, readonly string[]>,
  hidden: Record<string, readonly string[]>,
  customRoleIds: Iterable<string> = [],
) {
  effective = table;
  hiddenModules = hidden;
  activeCustomRoles = new Set(customRoleIds);
}

/** De rolsleutel waarmee de rechten worden opgezocht. QHSE blijft QHSE; een (nog bestaande) eigen rol gaat voor. */
export function roleKeyOf(subject: RoleSubject): string | null {
  if (!subject) return null;
  if (typeof subject === "string") return subject;
  if (subject.role === "QHSE") return "QHSE";
  if (subject.customRoleId && activeCustomRoles.has(subject.customRoleId)) return customRoleKey(subject.customRoleId);
  return subject.role;
}

/** Onderdelen (sleutels uit `MODULES`) die deze rol niet ziet. QHSE ziet altijd alles. */
export function hiddenModulesFor(subject: RoleSubject): readonly string[] {
  const key = roleKeyOf(subject);
  if (!key || key === "QHSE") return [];
  return hiddenModules[key] ?? [];
}

export function can(subject: RoleSubject, permission: Permission): boolean {
  const key = roleKeyOf(subject);
  if (!key) return false;
  return (effective[permission] ?? (PERMISSIONS[permission] as readonly string[])).includes(key);
}

/** Mag deze gebruiker deze actie wijzigen? QHSE altijd; anderen alleen als eigenaar of aanmaker. */
export function canEditAction(user: RbacUser, action: { ownerId: string | null; createdById: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "actions.editAny")) return true;
  return action.ownerId === user.id || action.createdById === user.id;
}

/** Mag deze gebruiker dit risico wijzigen? QHSE altijd; middenkader alleen als eigenaar of aanmaker. */
export function canEditRisk(user: RbacUser, risk: { ownerId: string | null; createdById: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "risks.editAny")) return true;
  if (!can(user, "risks.create")) return false;
  return risk.ownerId === user.id || risk.createdById === user.id;
}

/** Mag deze gebruiker een toetsing vastleggen? Met `legal.edit` altijd; met `legal.assessOwn` als eigenaar van de eis. */
export function canAssessLegal(user: RbacUser, req: { ownerId: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "legal.edit")) return true;
  return can(user, "legal.assessOwn") && req.ownerId === user.id;
}

/** Mag deze gebruiker de voortgang van een doelstelling beoordelen? QHSE altijd; anderen als eigenaar. */
export function canReviewObjective(user: RbacUser, o: { ownerId: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "objectives.edit")) return true;
  return o.ownerId === user.id;
}

/** Mag deze gebruiker een beoordeling van een doelstelling wijzigen of verwijderen? QHSE altijd; anders wie hem vastlegde (en nog mag beoordelen). */
export function canEditObjectiveReview(user: RbacUser, o: { ownerId: string | null }, review: { userId: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "objectives.edit")) return true;
  return review.userId === user.id && canReviewObjective(user, o);
}

/** Mag deze gebruiker een melding wijzigen? QHSE altijd; anderen alleen als melder of behandelaar, zolang die niet is afgesloten. */
export function canEditReport(user: RbacUser, report: { reportedById: string | null; ownerId: string | null; status: string }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "reports.manage")) return true;
  if (report.status === "CLOSED" || report.status === "REJECTED") return false;
  return report.reportedById === user.id || report.ownerId === user.id;
}

/** Mag deze gebruiker een verbruiksregel wijzigen? QHSE altijd; middenkader alleen eigen invoer. */
export function canEditConsumption(user: RbacUser, c: { createdById: string | null }): boolean {
  if (isReadOnlyRole(user.role)) return false;
  if (can(user, "co2.manage")) return true;
  return can(user, "co2.enter") && c.createdById === user.id;
}

/**
 * Mag deze gebruiker een leveranciersbeoordeling invullen? QHSE altijd (tot vrijgeven); anders alleen de aangewezen
 * beoordelaar zolang de beoordeling een concept is. Vrijgegeven = alleen-lezen.
 */
export function canFillSupplierEvaluation(user: RbacUser, e: { evaluatorId: string | null; status: string; roundStatus: string }): boolean {
  if (isReadOnlyRole(user.role) || e.status === "RELEASED" || e.roundStatus !== "OPEN") return false;
  if (can(user, "suppliers.manage")) return true;
  return e.status === "DRAFT" && e.evaluatorId === user.id;
}

/**
 * Leid de rol af uit de Entra ID-groep-ID's in het token.
 * Hoogste rol wint (QHSE > DIRECTIE > MIDDENKADER > AUDITOR). Geen passende groep = geen toegang.
 */
export function roleFromGroups(
  groups: readonly string[] | undefined,
  config: { qhse?: string; directie?: string; middenkader?: string; auditor?: string },
): Role | null {
  if (!groups?.length) return null;
  const has = (id?: string) => !!id && groups.includes(id);
  if (has(config.qhse)) return "QHSE";
  if (has(config.directie)) return "DIRECTIE";
  if (has(config.middenkader)) return "MIDDENKADER";
  if (has(config.auditor)) return "AUDITOR";
  return null;
}
