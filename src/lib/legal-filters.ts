import type { Applicability, ComplianceStatus, ImpactLevel, ImplementationStatus, LegalCategory, Prisma } from "@prisma/client";
import { disciplineIdWhere } from "./own-department";
import { APPLICABILITY_LABEL, COMPLIANCE_STATUS_LABEL, IMPACT_LEVEL_LABEL, IMPLEMENTATION_STATUS_LABEL, LEGAL_CATEGORY_LABEL } from "@/lib/labels";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

export type LegalSearch = {
  q?: string;
  status?: string;
  categorie?: string;
  discipline?: string;
  locatie?: string;
  eigenaar?: string;
  toetsing?: string;
  actief?: string;
  thema?: string;
  toepassing?: string;
  geldtvoor?: string;
  impact?: string;
  uitvoering?: string;
};

/**
 * Filters van het register wet- en regelgeving (gedeeld door overzicht en export).
 * Elke filter is een aparte voorwaarde in AND, zodat filters op hetzelfde veld elkaar niet overschrijven. Een filter mag
 * meerdere keuzes hebben ("|", zie filter-values.ts): dan geldt een van de keuzes.
 */
export function legalWhere(sp: LegalSearch, userId: string, now = new Date()): Prisma.LegalRequirementWhereInput {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const in30 = new Date(today.getTime() + 30 * 86_400_000);
  const and: Prisma.LegalRequirementWhereInput[] = [];

  if (sp.actief === "nee") and.push({ active: false });
  else if (sp.actief !== "alle") and.push({ active: true });

  if (sp.q) {
    and.push({
      OR: [
        { title: { contains: sp.q, mode: "insensitive" } },
        { article: { contains: sp.q, mode: "insensitive" } },
        { subject: { contains: sp.q, mode: "insensitive" } },
        { description: { contains: sp.q, mode: "insensitive" } },
        { externalRef: { contains: sp.q, mode: "insensitive" } },
        { theme: { contains: sp.q, mode: "insensitive" } },
      ],
    });
  }
  const statuses = filterValues(sp.status).flatMap((s): ComplianceStatus[] =>
    s === "actie" ? ["NON_COMPLIANT", "PARTIAL"] : s in COMPLIANCE_STATUS_LABEL ? [s as ComplianceStatus] : [],
  );
  if (statuses.length) and.push({ status: { in: statuses } });
  const categories = enumValues<LegalCategory>(sp.categorie, LEGAL_CATEGORY_LABEL);
  if (categories.length) and.push({ category: { in: categories } });
  const themes = filterValues(sp.thema);
  if (themes.length) and.push({ theme: { in: themes } });
  const applicability = enumValues<Applicability>(sp.toepassing, APPLICABILITY_LABEL);
  if (applicability.length) and.push({ applicability: { in: applicability } });
  const norms = filterValues(sp.geldtvoor);
  if (norms.length) and.push({ norms: { some: { id: { in: norms } } } });
  const impacts = enumValues<ImpactLevel>(sp.impact, IMPACT_LEVEL_LABEL);
  if (impacts.length) and.push({ impact: { in: impacts } });
  const implementation = enumValues<ImplementationStatus>(sp.uitvoering, IMPLEMENTATION_STATUS_LABEL);
  if (implementation.length) and.push({ implementationStatus: { in: implementation } });
  const discipline = disciplineIdWhere(sp.discipline);
  if (discipline) and.push(discipline as Prisma.LegalRequirementWhereInput);
  const locations = filterValues(sp.locatie);
  if (locations.length) and.push({ locationId: { in: locations } });
  const owners = filterValues(sp.eigenaar).map((o) => (o === "mij" ? userId : o));
  if (owners.length) and.push({ ownerId: { in: owners } });
  const review = anyOf<Prisma.LegalRequirementWhereInput>(
    filterValues(sp.toetsing).map((t) =>
      t === "verlopen"
        ? { nextReviewDate: { lt: today }, status: { not: "NOT_APPLICABLE" } }
        : t === "30dagen"
          ? { nextReviewDate: { gte: today, lte: in30 }, status: { not: "NOT_APPLICABLE" } }
          : t === "nooit"
            ? { lastReviewDate: null }
            : null,
    ),
  );
  if (review) and.push(review);

  return and.length ? { AND: and } : {};
}
