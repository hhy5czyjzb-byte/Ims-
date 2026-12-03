import type { FindingClass, Prisma } from "@prisma/client";
import { enumValues, filterValues } from "@/lib/filter-values";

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
  const statuses = filterValues(sp.status ?? "lopend");
  if (!statuses.includes("alle") && statuses.length) {
    const s = [...new Set(statuses.map((x) => (x === "CLOSED" ? "CLOSED" : "OPEN")))] as ("OPEN" | "CLOSED")[];
    and.push(s.length === 1 ? { status: s[0] } : { status: { in: s } });
  }
  const classes = enumValues<FindingClass>(sp.klasse, CLASSES);
  if (classes.length) and.push(classes.length === 1 ? { classification: classes[0] } : { classification: { in: classes } });
  const norms = filterValues(sp.norm);
  if (norms.length) and.push(norms.length === 1 ? { requirement: { normId: norms[0] } } : { requirement: { normId: { in: norms } } });
  const reqs = filterValues(sp.eis);
  if (reqs.length) and.push(reqs.length === 1 ? { requirementId: reqs[0] } : { requirementId: { in: reqs } });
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
  const statuses = filterValues(sp.status ?? "alle");
  const classes = filterValues(sp.klasse);
  const reqs = filterValues(sp.eis);
  const q = sp.q?.trim().toLowerCase();
  return list.filter(
    (f) =>
      (!statuses.length || statuses.includes("alle") || statuses.some((s) => (s === "CLOSED" ? f.status === "CLOSED" : f.status === "OPEN"))) &&
      (!classes.length || classes.includes(f.classification)) &&
      (!reqs.length || (!!f.requirementId && reqs.includes(f.requirementId))) &&
      (!q || f.description.toLowerCase().includes(q) || f.requirement?.clause.toLowerCase().startsWith(q) || f.requirement?.title.toLowerCase().includes(q)),
  );
}

/** Aantal actieve filters (voor de knop "Filters (n actief)"). */
export function activeFindingFilters(sp: FindingSearch, defaultStatus: string): number {
  return [sp.status && sp.status !== defaultStatus, sp.klasse, sp.norm, sp.eis, sp.q?.trim()].filter(Boolean).length;
}
