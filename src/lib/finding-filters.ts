import type { FindingClass, Prisma } from "@prisma/client";

/** Filters voor auditbevindingen (overzicht in de actielijst en de bevindingen bij een audit). */
export type FindingSearch = {
  status?: string; // lopend (standaard) / CLOSED / alle
  klasse?: string; // MAJOR / MINOR / OBSERVATION
  norm?: string; // normId
  eis?: string; // requirementId
  q?: string; // tekst in bevinding, paragraaf of titel van de eis
};

const CLASSES: FindingClass[] = ["MAJOR", "MINOR", "OBSERVATION"];

/** Prisma-voorwaarden (voorwaarden in AND). Standaard alleen open bevindingen. */
export function findingWhere(sp: FindingSearch): Prisma.AuditFindingWhereInput {
  const and: Prisma.AuditFindingWhereInput[] = [];
  const status = sp.status ?? "lopend";
  if (status === "CLOSED") and.push({ status: "CLOSED" });
  else if (status !== "alle") and.push({ status: "OPEN" });
  if (sp.klasse && CLASSES.includes(sp.klasse as FindingClass)) and.push({ classification: sp.klasse as FindingClass });
  if (sp.norm) and.push({ requirement: { normId: sp.norm } });
  if (sp.eis) and.push({ requirementId: sp.eis });
  const q = sp.q?.trim();
  if (q) {
    const has = { contains: q, mode: "insensitive" as const };
    and.push({ OR: [{ description: has }, { requirement: { clause: { startsWith: q, mode: "insensitive" } } }, { requirement: { title: has } }] });
  }
  return and.length ? { AND: and } : {};
}

type FindingLike = {
  status: string;
  classification: string;
  requirementId: string | null;
  description: string;
  requirement?: { clause: string; title: string } | null;
};

/** Hetzelfde filter op een lijst die al is geladen (bijv. de bevindingen van één audit). */
export function filterFindings<T extends FindingLike>(list: T[], sp: FindingSearch): T[] {
  const status = sp.status ?? "alle";
  const q = sp.q?.trim().toLowerCase();
  return list.filter(
    (f) =>
      (status === "alle" || (status === "CLOSED" ? f.status === "CLOSED" : f.status === "OPEN")) &&
      (!sp.klasse || f.classification === sp.klasse) &&
      (!sp.eis || f.requirementId === sp.eis) &&
      (!q || f.description.toLowerCase().includes(q) || f.requirement?.clause.toLowerCase().startsWith(q) || f.requirement?.title.toLowerCase().includes(q)),
  );
}

/** Aantal actieve filters (voor de knop "Filters (n actief)"). */
export function activeFindingFilters(sp: FindingSearch, defaultStatus: string): number {
  return [sp.status && sp.status !== defaultStatus, sp.klasse, sp.norm, sp.eis, sp.q?.trim()].filter(Boolean).length;
}
