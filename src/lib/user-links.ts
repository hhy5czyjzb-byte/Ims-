import { prisma } from "@/lib/db";

/** Waar een persoon aan gekoppeld kan zijn (bewijs): zolang er iets is, kan hij niet worden verwijderd, alleen op niet actief. */
export const USER_LINKS = {
  ownedActions: "acties (eigenaar)",
  createdActions: "acties (aangemaakt)",
  ownedProcesses: "processen",
  ownedDocuments: "documenten",
  ownedRisks: "risico's (eigenaar)",
  createdRisks: "risico's (aangemaakt)",
  ownedLegalRequirements: "wettelijke eisen (eigenaar)",
  createdLegalRequirements: "wettelijke eisen (aangemaakt)",
  complianceAssessments: "toetsingen",
  ownedAspects: "milieuaspecten (eigenaar)",
  createdAspects: "milieuaspecten (aangemaakt)",
  createdConsumptions: "CO2-verbruik",
  ownedObjectives: "doelstellingen",
  objectiveReviews: "beoordelingen van doelstellingen",
  approvedReviews: "directiebeoordelingen (vastgesteld)",
  createdReviews: "directiebeoordelingen (aangemaakt)",
  ownedStakeholders: "stakeholders",
  raciAssignments: "RACI",
  supplierEvaluations: "leveranciersbeoordelingen (beoordelaar)",
  releasedSupplierEvals: "leveranciersbeoordelingen (vrijgegeven)",
  locationAuditsAsAuditor: "compliance-audits (auditor)",
  createdLocationAudits: "compliance-audits (aangemaakt)",
  approvedContextAnalyses: "contextanalyses (vastgesteld)",
  uploadedContextAnalyses: "contextanalyses (ingelezen)",
  reportedReports: "meldingen (melder)",
  ownedReports: "meldingen (behandelaar)",
} as const;

/** Wat er aan een persoon gekoppeld is (omschrijving + aantal). */
export async function userLinks(id: string): Promise<{ label: string; count: number }[]> {
  const select = Object.fromEntries(Object.keys(USER_LINKS).map((k) => [k, true])) as Record<keyof typeof USER_LINKS, true>;
  const u = await prisma.user.findUnique({ where: { id }, select: { _count: { select } } });
  if (!u) return [];
  return (Object.entries(USER_LINKS) as [keyof typeof USER_LINKS, string][]).map(([k, label]) => ({ label, count: u._count[k] })).filter((x) => x.count > 0);
}
