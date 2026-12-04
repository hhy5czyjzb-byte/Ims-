import type { Prisma, ReportOrigin, ReportStatus, ReportType } from "@prisma/client";
import { disciplineIdWhere } from "./own-department";
import { REPORT_ORIGIN_LABEL, REPORT_STATUS_LABEL, REPORT_TYPE_LABEL } from "@/lib/labels";
import { REPORT_GROUPS } from "@/lib/reports";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

export type ReportSearch = {
  q?: string;
  soort?: string;
  status?: string;
  herkomst?: string;
  discipline?: string;
  locatie?: string;
  jaar?: string;
  audit?: string;
  groep?: string; // incidenten / klachten / afwijkingen / verbetering (zie REPORT_GROUPS)
  verzuim?: string; // kort (1–15 dagen) / lang (> 15 dagen) / ja (beide)
  categorie?: string; // categorie ongeval
  meldplichtig?: string; // "ja"
  fataal?: string; // "ja"
  leverancier?: string; // supplierId (leveranciersbeoordeling)
};

/** Filters van de meldingen (gedeeld door overzicht en export). soort "AUDIT" = alleen auditbevindingen (geen meldingen). */
export function reportWhere(sp: ReportSearch): Prisma.ReportWhereInput {
  const and: Prisma.ReportWhereInput[] = [];
  // Meerdere keuzes per filter ("|") = een van de keuzes.
  const statuses = filterValues(sp.status ?? "lopend").flatMap((s): ReportStatus[] =>
    s === "lopend" ? ["NEW", "IN_PROGRESS"] : s in REPORT_STATUS_LABEL ? [s as ReportStatus] : [],
  );
  if (statuses.length) and.push({ status: { in: statuses } });
  const suppliers = filterValues(sp.leverancier);
  if (suppliers.length) and.push({ supplierId: { in: suppliers } });
  const kinds = filterValues(sp.soort);
  const types = kinds.flatMap((s): ReportType[] =>
    s === "veiligheid" ? ["ACCIDENT", "NEAR_MISS", "UNSAFE_SITUATION"] : s in REPORT_TYPE_LABEL ? [s as ReportType] : [],
  );
  if (types.length) and.push({ type: { in: types } });
  else if (kinds.includes("AUDIT")) and.push({ id: "__geen__" });
  const group = REPORT_GROUPS.find((g) => g.key === sp.groep && g.types.length);
  if (group) and.push({ type: { in: group.types } });
  const absence = anyOf<Prisma.ReportWhereInput>(
    filterValues(sp.verzuim).map((v) =>
      v === "kort" ? { absence: "SHORT" } : v === "lang" ? { absence: "LONG" } : v === "ja" ? { absence: { not: null } } : null,
    ),
  );
  if (absence) and.push(absence);
  if (sp.meldplichtig === "ja") and.push({ reportable: true });
  if (sp.fataal === "ja") and.push({ fatal: true });
  const categories = filterValues(sp.categorie);
  if (categories.length) and.push({ accidentCategory: { in: categories } });
  const origins = enumValues<ReportOrigin>(sp.herkomst, REPORT_ORIGIN_LABEL);
  if (origins.length) and.push({ origin: { in: origins } });
  const discipline = disciplineIdWhere(sp.discipline);
  if (discipline) and.push(discipline as Prisma.ReportWhereInput);
  const locations = filterValues(sp.locatie);
  if (locations.length) and.push({ locationId: { in: locations } });
  const years = anyOf<Prisma.ReportWhereInput>(
    filterValues(sp.jaar)
      .map(Number)
      .filter((y) => Number.isInteger(y) && y > 2000 && y < 2100)
      .map((y) => ({ occurredAt: { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) } })),
  );
  if (years) and.push(years);
  if (sp.q) {
    const q = { contains: sp.q, mode: "insensitive" as const };
    and.push({ OR: [{ title: q }, { description: q }, { locationText: q }, { externalRef: { equals: sp.q.trim(), mode: "insensitive" } }] });
  }
  return and.length ? { AND: and } : {};
}
