import type { Role } from "@prisma/client";
import { PERMISSIONS, type Permission } from "./rbac";

/**
 * Rollen en rechten instellen (Stamgegevens → Rollen en rechten). Puur deel, getest.
 *
 * - Per onderdeel (module) en rol: tonen of niet. Niet tonen = niet in het menu, pagina's van dat onderdeel geven
 *   "Geen toegang", en Mijn werk/het dashboard laten het weg.
 * - Per recht en rol: aan of uit. De standaard staat in `PERMISSIONS` (`rbac.ts`); hier staan alleen de afwijkingen.
 * - Vast: QHSE mag altijd alles en ziet alles (zo kan niemand zichzelf buitensluiten); de auditor kan alleen
 *   leesrechten krijgen (`viewOnly`); `locked` rechten zijn niet in te stellen.
 */

export const RBAC_SETTINGS_KEY = "rbac.settings";

/** Rollen in de volgorde van de kolommen. */
export const RBAC_ROLES: readonly Role[] = ["QHSE", "DIRECTIE", "MIDDENKADER", "AUDITOR"];

export type PermissionInfo = {
  label: string;
  /** Korte uitleg onder het recht. */
  help?: string;
  /** Alleen lezen: mag ook aan de auditor worden gegeven. */
  viewOnly?: boolean;
  /** Niet in te stellen (altijd de standaard). */
  locked?: boolean;
};

export const PERMISSION_INFO: Record<Permission, PermissionInfo> = {
  "norms.edit": { label: "Normen en normeisen beheren", help: "Toevoegen, wijzigen, eistekst aanpassen, n.v.t. zetten." },
  "context.edit": { label: "Context en stakeholders bewerken", help: "Analyse inlezen en bewerken, contextfactoren, stakeholders, verplichtingen." },
  "context.approve": { label: "Contextanalyse vaststellen" },
  "processes.edit": { label: "Processen bewerken", help: "Stappen, RACI, vervolg, koppelingen." },
  "processes.release": { label: "Processen vrijgeven (nieuwe versie)" },
  "documents.edit": { label: "Documenten beheren", help: "Registreren, koppelen en synchroniseren met SharePoint." },
  "risks.create": { label: "Risico's en kansen aanmaken en eigen risico's wijzigen", help: "Eigen = waar je eigenaar of aanmaker bent." },
  "risks.editAny": { label: "Alle risico's en kansen wijzigen en importeren" },
  "objectives.edit": { label: "Doelstellingen beheren", help: "De eigenaar van een doelstelling mag die altijd beoordelen." },
  "audits.edit": { label: "Audits en bevindingen beheren", help: "Auditprogramma, audits, checklists, bevindingen afhandelen." },
  "legal.edit": { label: "Wet- en regelgeving beheren", help: "Eisen toevoegen, wijzigen en importeren, alle eisen toetsen, compliance-audits." },
  "legal.assessOwn": { label: "Eigen wettelijke eisen toetsen", help: "Alleen eisen waar je eigenaar van bent." },
  "aspects.edit": { label: "Milieuaspecten beheren" },
  "co2.manage": { label: "CO2 beheren", help: "Energiedragers, emissiefactoren, materieel, doelstellingen, instellingen, import, logboek." },
  "co2.enter": { label: "Energieverbruik invoeren", help: "Eigen invoer wijzigen; met 'CO2 beheren' alles." },
  "co2report.approve": { label: "CO2-jaarverslag vaststellen" },
  "reports.create": {
    label: "Melden",
    help: "Ongevallen, incidenten, klachten, afwijkingen en verbetervoorstellen melden. Melder en behandelaar wijzigen hun melding zolang die open is.",
  },
  "reports.manage": { label: "Meldingen behandelen en afsluiten", help: "Status, behandelaar, afsluiten en afwijzen; alle meldingen wijzigen." },
  "suppliers.manage": {
    label: "Leveranciersbeoordeling beheren",
    help: "Leveranciers, criteria, rondes, beoordelaars, vrijgeven. De aangewezen beoordelaar vult altijd zijn eigen beoordeling in.",
  },
  "actions.create": { label: "Acties aanmaken", help: "Eigen acties (eigenaar of aanmaker) mag je altijd wijzigen." },
  "actions.editAny": { label: "Alle acties wijzigen" },
  "review.edit": { label: "Directiebeoordeling bewerken" },
  "review.approve": { label: "Directiebeoordeling vaststellen" },
  "mywork.others": { label: "Mijn werk van anderen bekijken", viewOnly: true },
  "masterdata.edit": { label: "Stamgegevens beheren", help: "Vestigingen, bedrijfsonderdelen, functies, gebruikers, keuzelijsten." },
  "auditlog.view": { label: "Logboek bekijken", help: "Wie deed wat en wanneer (ook het CO2-logboek).", viewOnly: true },
  "reminders.manage": { label: "Herinneringsmail instellen en versturen" },
  "backup.manage": { label: "Back-ups maken (lokale versie)" },
  "rbac.manage": { label: "Rollen en rechten instellen", help: "Altijd alleen QHSE.", locked: true },
  "pagetexts.edit": { label: "Tekst onder de paginatitels wijzigen" },
  "manual.edit": { label: "Handleiding bewerken" },
};

export type ModuleInfo = {
  key: string;
  label: string;
  /** Paden die bij dit onderdeel horen (begint met). Leeg = geen eigen pagina's (bijv. Algemeen). */
  paths: readonly string[];
  /** Kan per rol worden uitgezet. */
  hideable: boolean;
  permissions: readonly Permission[];
};

/** Onderdelen in de volgorde van het menu. Elk recht hoort bij precies één onderdeel (getest). */
export const MODULES: readonly ModuleInfo[] = [
  { key: "dashboard", label: "Dashboard", paths: [], hideable: false, permissions: [] },
  { key: "mijn-werk", label: "Mijn werk", paths: ["/mijn-werk"], hideable: true, permissions: ["mywork.others"] },
  { key: "normen", label: "Normenbeheer", paths: ["/normen"], hideable: true, permissions: ["norms.edit"] },
  { key: "context", label: "Context en stakeholders", paths: ["/context"], hideable: true, permissions: ["context.edit", "context.approve"] },
  { key: "processen", label: "Processen", paths: ["/processen"], hideable: true, permissions: ["processes.edit", "processes.release"] },
  { key: "documenten", label: "Documentbeheer", paths: ["/documenten"], hideable: true, permissions: ["documents.edit"] },
  { key: "risicos", label: "Risico's en kansen", paths: ["/risicos"], hideable: true, permissions: ["risks.create", "risks.editAny"] },
  { key: "doelstellingen", label: "Doelstellingen", paths: ["/doelstellingen"], hideable: true, permissions: ["objectives.edit"] },
  { key: "audits", label: "Audits", paths: ["/audits"], hideable: true, permissions: ["audits.edit"] },
  { key: "wetgeving", label: "Wet- en regelgeving", paths: ["/wetgeving"], hideable: true, permissions: ["legal.edit", "legal.assessOwn"] },
  { key: "milieuaspecten", label: "Milieuaspecten", paths: ["/milieuaspecten"], hideable: true, permissions: ["aspects.edit"] },
  { key: "co2", label: "CO2-prestatieladder", paths: ["/co2"], hideable: true, permissions: ["co2.manage", "co2.enter", "co2report.approve"] },
  { key: "meldingen", label: "Meldingen", paths: ["/meldingen"], hideable: true, permissions: ["reports.create", "reports.manage"] },
  { key: "leveranciers", label: "Leveranciers", paths: ["/leveranciers"], hideable: true, permissions: ["suppliers.manage"] },
  { key: "acties", label: "Actielijst", paths: ["/acties"], hideable: true, permissions: ["actions.create", "actions.editAny"] },
  { key: "directiebeoordeling", label: "Directiebeoordeling", paths: ["/directiebeoordeling"], hideable: true, permissions: ["review.edit", "review.approve"] },
  {
    key: "beheer",
    label: "Stamgegevens",
    paths: ["/beheer"],
    hideable: true,
    permissions: ["masterdata.edit", "auditlog.view", "reminders.manage", "backup.manage", "rbac.manage"],
  },
  { key: "handleiding", label: "Handleiding", paths: ["/handleiding"], hideable: true, permissions: ["manual.edit"] },
  { key: "algemeen", label: "Algemeen (alle pagina's)", paths: [], hideable: false, permissions: ["pagetexts.edit"] },
];

export type RbacSettings = {
  /** Afwijkende rechten: per recht de rollen die het hebben (QHSE wordt altijd toegevoegd). */
  grants: Partial<Record<Permission, Role[]>>;
  /** Per rol de onderdelen die hij niet ziet. */
  hidden: Partial<Record<Role, string[]>>;
};

const ROLE_SET = new Set<string>(RBAC_ROLES);
const isRole = (r: unknown): r is Role => typeof r === "string" && ROLE_SET.has(r);
const isPermission = (p: string): p is Permission => Object.prototype.hasOwnProperty.call(PERMISSIONS, p);
const hideableKeys = new Set(MODULES.filter((m) => m.hideable).map((m) => m.key));

/** Lees de opgeslagen instelling; onbekende rechten, rollen en onderdelen vallen weg. */
export function parseRbacSettings(raw: string | null | undefined): RbacSettings {
  const out: RbacSettings = { grants: {}, hidden: {} };
  if (!raw) return out;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!v || typeof v !== "object") return out;
  const o = v as { grants?: unknown; hidden?: unknown };
  if (o.grants && typeof o.grants === "object") {
    for (const [p, roles] of Object.entries(o.grants as Record<string, unknown>)) {
      if (!isPermission(p) || !Array.isArray(roles) || PERMISSION_INFO[p].locked) continue;
      out.grants[p] = [...new Set(roles.filter(isRole))];
    }
  }
  if (o.hidden && typeof o.hidden === "object") {
    for (const [r, keys] of Object.entries(o.hidden as Record<string, unknown>)) {
      if (!isRole(r) || r === "QHSE" || !Array.isArray(keys)) continue;
      const list = [...new Set(keys.filter((k): k is string => typeof k === "string" && hideableKeys.has(k)))];
      if (list.length) out.hidden[r] = list;
    }
  }
  return out;
}

/** Mag deze rol dit recht krijgen? QHSE heeft alles, de auditor alleen leesrechten, `locked` = standaard. */
export function permissionEditable(permission: Permission, role: Role): boolean {
  const info = PERMISSION_INFO[permission];
  if (info.locked || role === "QHSE") return false;
  if (role === "AUDITOR") return !!info.viewOnly;
  return true;
}

/** De rollen die een recht nu hebben, met de vaste regels toegepast. */
export function rolesFor(settings: RbacSettings, permission: Permission): Role[] {
  const base: readonly Role[] = settings.grants[permission] ?? PERMISSIONS[permission];
  const defaults: readonly Role[] = PERMISSIONS[permission];
  return RBAC_ROLES.filter((r) => {
    if (r === "QHSE") return true;
    if (!permissionEditable(permission, r)) return defaults.includes(r) && (r !== "AUDITOR" || !!PERMISSION_INFO[permission].viewOnly);
    return base.includes(r);
  });
}

/** De hele rechtentabel zoals hij nu geldt. */
export function effectiveTable(settings: RbacSettings): Record<Permission, readonly Role[]> {
  const out = {} as Record<Permission, readonly Role[]>;
  for (const p of Object.keys(PERMISSIONS) as Permission[]) out[p] = rolesFor(settings, p);
  return out;
}

/** Het onderdeel waar een pad bij hoort (langste overeenkomst), of undefined. */
export function moduleForPath(path: string): ModuleInfo | undefined {
  const clean = path.split(/[?#]/)[0] || "/";
  let best: ModuleInfo | undefined;
  let bestLen = 0;
  for (const m of MODULES)
    for (const p of m.paths)
      if ((clean === p || clean.startsWith(p + "/")) && p.length > bestLen) {
        best = m;
        bestLen = p.length;
      }
  return best;
}

/** Ziet deze rol het onderdeel van dit pad? (QHSE altijd; paden buiten een onderdeel altijd.) */
export function pathVisible(hidden: readonly string[], path: string): boolean {
  if (!hidden.length) return true;
  const m = moduleForPath(path);
  return !m || !m.hideable || !hidden.includes(m.key);
}

/** Wijkt dit vakje af van de standaard? (voor de markering in de tabel) */
export function differsFromDefault(settings: RbacSettings, permission: Permission, role: Role): boolean {
  return rolesFor(settings, permission).includes(role) !== rolesFor({ grants: {}, hidden: {} }, permission).includes(role);
}

/**
 * Nieuwe instelling uit het formulier: vinkjes `perm:<recht>:<rol>` en `mod:<onderdeel>:<rol>`. Alleen afwijkingen van
 * de standaard worden bewaard, zodat een latere wijziging van de standaard gewoon doorwerkt.
 */
export function settingsFromForm(checked: ReadonlySet<string>): RbacSettings {
  const out: RbacSettings = { grants: {}, hidden: {} };
  for (const p of Object.keys(PERMISSIONS) as Permission[]) {
    if (PERMISSION_INFO[p].locked) continue;
    const defaults = rolesFor({ grants: {}, hidden: {} }, p);
    const roles = RBAC_ROLES.filter((r) => (permissionEditable(p, r) ? checked.has(`perm:${p}:${r}`) : defaults.includes(r)));
    const same = roles.length === defaults.length && roles.every((r) => defaults.includes(r));
    if (!same) out.grants[p] = roles;
  }
  for (const r of RBAC_ROLES) {
    if (r === "QHSE") continue;
    const hidden = MODULES.filter((m) => m.hideable && !checked.has(`mod:${m.key}:${r}`)).map((m) => m.key);
    if (hidden.length) out.hidden[r] = hidden;
  }
  return out;
}

/** Leesbare lijst van wat er verandert (voor het logboek). */
export function describeChanges(before: RbacSettings, after: RbacSettings, roleLabel: (r: Role) => string): string[] {
  const lines: string[] = [];
  for (const m of MODULES) {
    for (const r of RBAC_ROLES) {
      if (!m.hideable || r === "QHSE") continue;
      const was = !(before.hidden[r] ?? []).includes(m.key);
      const now = !(after.hidden[r] ?? []).includes(m.key);
      if (was !== now) lines.push(`${m.label} — ${roleLabel(r)}: ${now ? "tonen" : "niet tonen"}`);
    }
    for (const p of m.permissions) {
      const a = rolesFor(before, p);
      const b = rolesFor(after, p);
      for (const r of RBAC_ROLES)
        if (a.includes(r) !== b.includes(r)) lines.push(`${m.label} — ${PERMISSION_INFO[p].label} — ${roleLabel(r)}: ${b.includes(r) ? "aan" : "uit"}`);
    }
  }
  return lines;
}
