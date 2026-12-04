import type { ObjectiveCategory, ObjectiveStatus, Prisma } from "@prisma/client";
import { disciplineIdWhere } from "./own-department";
import { OBJECTIVE_CATEGORY_LABEL, OBJECTIVE_STATUS_LABEL } from "@/lib/labels";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

export type ObjectiveSearch = {
  q?: string;
  categorie?: string;
  status?: string;
  eigenaar?: string;
  discipline?: string;
  jaar?: string;
  norm?: string;
  toetsing?: string;
  smart?: string; // "nee" = nog niet SMART (in code gefilterd)
  weergave?: string; // "smart" = SMART-overzicht in plaats van de lijst (geen filter)
};

/** Filters van de doelstellingen (gedeeld met de export); voorwaarden in AND. */
export function objectiveWhere(sp: ObjectiveSearch, userId?: string, now = new Date()): Prisma.ObjectiveWhereInput {
  const and: Prisma.ObjectiveWhereInput[] = [];
  // Meerdere keuzes per filter ("|") = een van de keuzes.
  const status = anyOf<Prisma.ObjectiveWhereInput>(
    filterValues(sp.status ?? "lopend").map((s) =>
      s === "lopend"
        ? { active: true, status: { notIn: ["ACHIEVED", "NOT_ACHIEVED", "PARTIAL", "CANCELLED"] } }
        : s === "afgerond"
          ? { status: { in: ["ACHIEVED", "NOT_ACHIEVED", "PARTIAL"] } }
          : s === "aandacht"
            ? { active: true, status: { in: ["AT_RISK", "OFF_TRACK"] } }
            : s in OBJECTIVE_STATUS_LABEL
              ? { status: s as ObjectiveStatus }
              : null,
    ),
  );
  if (status) and.push(status);
  const categories = enumValues<ObjectiveCategory>(sp.categorie, OBJECTIVE_CATEGORY_LABEL);
  if (categories.length) and.push({ category: { in: categories } });
  const owners = filterValues(sp.eigenaar)
    .map((o) => (o === "mij" ? userId : o))
    .filter((o): o is string => !!o);
  if (owners.length) and.push({ ownerId: { in: owners } });
  const discipline = disciplineIdWhere(sp.discipline);
  if (discipline) and.push(discipline as Prisma.ObjectiveWhereInput);
  const norms = filterValues(sp.norm);
  if (norms.length) and.push({ norms: { some: { id: { in: norms } } } });
  const years = anyOf<Prisma.ObjectiveWhereInput>(
    filterValues(sp.jaar)
      .map(Number)
      .filter((y) => Number.isInteger(y) && y > 2000 && y < 2100)
      .map((y) => ({ deadline: { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) } })),
  );
  if (years) and.push(years);
  if (sp.toetsing === "verlopen")
    and.push({ active: true, nextReviewDate: { lt: now }, status: { notIn: ["ACHIEVED", "NOT_ACHIEVED", "PARTIAL", "CANCELLED"] } });
  if (sp.q) {
    const q = { contains: sp.q, mode: "insensitive" as const };
    and.push({ OR: [{ title: q }, { description: q }, { indicator: q }, { targetText: q }, { externalRef: { equals: sp.q.trim(), mode: "insensitive" } }] });
  }
  return and.length ? { AND: and } : {};
}
