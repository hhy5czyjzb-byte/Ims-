import type { Prisma, RiskCategory, RiskStatus, RiskType, TreatmentStatus } from "@prisma/client";
import { disciplinesRelationWhere } from "./own-department";
import { RISK_CATEGORY_LABEL, RISK_STATUS_LABEL, TREATMENT_STATUS_LABEL } from "@/lib/labels";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

/** Zoekparameters van het risicoregister (gedeeld door overzicht en export). */
export type RiskSearch = {
  q?: string;
  soort?: string;
  categorie?: string;
  status?: string;
  discipline?: string;
  locatie?: string;
  proces?: string;
  norm?: string;
  klasse?: string;
  prioriteit?: string;
  aanpak?: string;
  herkomst?: string;
  context?: string; // contextfactor (naam)
  cel?: string;
  basis?: string;
};

/** Filters die in de database kunnen; meerdere keuzes per filter ("|") = een van de keuzes. */
export function riskWhere(sp: RiskSearch): Prisma.RiskWhereInput {
  const ids = (v?: string) => filterValues(v);
  const types = enumValues<RiskType>(sp.soort, ["RISK", "OPPORTUNITY"]);
  const categories = enumValues<RiskCategory>(sp.categorie, RISK_CATEGORY_LABEL);
  const status = anyOf<Prisma.RiskWhereInput>(
    filterValues(sp.status ?? "actief").map((s) =>
      s === "actief" ? { status: { not: "CLOSED" } } : s in RISK_STATUS_LABEL ? { status: s as RiskStatus } : null,
    ),
  );
  const treatment = enumValues<TreatmentStatus>(sp.aanpak, TREATMENT_STATUS_LABEL);
  // Prioriteit 1 = strategisch; 2 en 3 worden in code verfijnd (berekend uit het niveau).
  const prios = filterValues(sp.prioriteit).filter((p) => ["1", "2", "3"].includes(p));
  const strategic = prios.length && !(prios.includes("1") && prios.some((p) => p !== "1")) ? { strategic: prios.includes("1") } : {};
  const and: Prisma.RiskWhereInput[] = [];
  if (status) and.push(status);
  const discipline = disciplinesRelationWhere(sp.discipline);
  if (discipline) and.push(discipline as Prisma.RiskWhereInput);
  return {
    ...(and.length ? { AND: and } : {}),
    ...(sp.q
      ? {
          OR: [
            { title: { contains: sp.q, mode: "insensitive" } },
            { description: { contains: sp.q, mode: "insensitive" } },
            { externalRef: { equals: sp.q.trim(), mode: "insensitive" } },
            { theme: { contains: sp.q, mode: "insensitive" } },
            { ownerText: { contains: sp.q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(types.length ? { type: { in: types } } : {}),
    ...(categories.length ? { category: { in: categories } } : {}),
    ...(treatment.length ? { treatmentStatus: { in: treatment } } : {}),
    ...(ids(sp.herkomst).length ? { origin: { in: ids(sp.herkomst) } } : {}),
    ...(ids(sp.context).length ? { contextFactor: { in: ids(sp.context) } } : {}),
    ...strategic,
    ...(ids(sp.locatie).length ? { locationId: { in: ids(sp.locatie) } } : {}),
    ...(ids(sp.proces).length ? { processes: { some: { id: { in: ids(sp.proces) } } } } : {}),
    ...(ids(sp.norm).length ? { requirements: { some: { normId: { in: ids(sp.norm) } } } } : {}),
  };
}

export { csvField } from "@/lib/csv";
