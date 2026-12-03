import type { AspectPriority, AspectSiteType, Prisma } from "@prisma/client";
import { aspectRisk, aspectRiskLevel, prioritySignal, type AspectRiskLevel } from "@/lib/aspects";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

export type AspectSearch = {
  q?: string;
  bu?: string;
  locatie?: string;
  type?: string; // vestiging / project / groep
  werking?: string; // ja / nee
  activiteit?: string;
  thema?: string;
  context?: string;
  prio?: string; // HIGH / MEDIUM / LOW / geen
  significant?: string;
  niveau?: string; // risiconiveau (in code)
  soort?: string; // kans / bedreiging
  signaal?: string; // ja / lower / higher (in code)
  levenscyclus?: string; // concept
  herkomst?: string;
  eigenaar?: string;
  proces?: string;
  wet?: string; // gekoppelde wettelijke eis (id)
  risico?: string; // gekoppeld risico / kans (id)
  co2?: string;
  actief?: string;
  pagina?: string; // paginering van de lijst (geen filter)
};

const PRIOS = ["HIGH", "MEDIUM", "LOW"];
const SITE_TYPES = ["SITE", "PROJECT", "GROUP"];

/** Filters van het milieuaspectenregister die in de database kunnen (gedeeld met de export); voorwaarden in AND. */
export function aspectWhere(sp: AspectSearch, userId: string): Prisma.EnvironmentalAspectWhereInput {
  const and: Prisma.EnvironmentalAspectWhereInput[] = [];
  if (sp.actief === "nee") and.push({ active: false });
  else if (sp.actief !== "alle") and.push({ active: true });
  if (sp.q) {
    const q = { contains: sp.q, mode: "insensitive" as const };
    and.push({
      OR: [
        { activity: q },
        { aspect: q },
        { impact: q },
        { controls: q },
        { measure: q },
        { mba: q },
        { legalText: q },
        { externalRef: { equals: sp.q.trim(), mode: "insensitive" } },
      ],
    });
  }
  // Meerdere keuzes per filter ("|") = een van de keuzes.
  const list = (v?: string) => filterValues(v);
  if (list(sp.bu).length) and.push({ businessUnit: { in: list(sp.bu) } });
  if (list(sp.locatie).length) and.push({ locationText: { in: list(sp.locatie) } });
  const siteTypes = enumValues<AspectSiteType>(sp.type, SITE_TYPES as AspectSiteType[]);
  if (siteTypes.length) and.push({ siteType: { in: siteTypes } });
  if (sp.werking === "ja") and.push({ inOperation: true });
  else if (sp.werking === "nee") and.push({ inOperation: false });
  if (list(sp.activiteit).length) and.push({ activity: { in: list(sp.activiteit) } });
  if (list(sp.thema).length) and.push({ theme: { in: list(sp.thema) } });
  if (list(sp.context).length) and.push({ contextFactor: { in: list(sp.context) } });
  const prios = enumValues<AspectPriority>(sp.prio, PRIOS as AspectPriority[]);
  const prio = anyOf<Prisma.EnvironmentalAspectWhereInput>([
    prios.length ? { priority: { in: prios } } : null,
    list(sp.prio).includes("geen") ? { priority: null } : null,
  ]);
  if (prio) and.push(prio);
  if (sp.significant === "ja") and.push({ significant: true });
  else if (sp.significant === "nee") and.push({ significant: false });
  if (sp.soort === "kans") and.push({ opportunity: true });
  else if (sp.soort === "bedreiging") and.push({ opportunity: false });
  if (sp.levenscyclus === "concept") and.push({ lifecycleSource: { contains: "concept", mode: "insensitive" } });
  if (list(sp.herkomst).length) and.push({ origin: { in: list(sp.herkomst) } });
  const owners = list(sp.eigenaar);
  const owner = anyOf<Prisma.EnvironmentalAspectWhereInput>([
    owners.includes("mij") ? { ownerId: userId } : null,
    owners.some((o) => o !== "mij") ? { ownerText: { in: owners.filter((o) => o !== "mij") } } : null,
  ]);
  if (owner) and.push(owner);
  if (list(sp.proces).length) and.push({ processes: { some: { id: { in: list(sp.proces) } } } });
  if (list(sp.wet).length) and.push({ legalRequirements: { some: { id: { in: list(sp.wet) } } } });
  if (list(sp.risico).length) and.push({ risks: { some: { id: { in: list(sp.risico) } } } });
  if (sp.co2 === "ja") and.push({ co2Relevant: true });
  return and.length ? { AND: and } : {};
}

type Scored = {
  effectScore: unknown;
  exposure: unknown;
  probability: unknown;
  priority: AspectPriority | null;
  opportunity: boolean;
};

/** Filters op berekende waarden (risiconiveau en signaal), toegepast in code. */
export function aspectMatches(sp: AspectSearch, a: Scored): boolean {
  if (!sp.niveau && !sp.signaal) return true;
  const risk = aspectRisk(a.effectScore as never, a.exposure as never, a.probability as never);
  const levels = filterValues(sp.niveau);
  if (levels.length) {
    const level = aspectRiskLevel(risk);
    const ok = levels.some((n) =>
      n === "geen" ? level === null : n === "hoog+" ? level === "high" || level === "veryHigh" : level === (n as AspectRiskLevel),
    );
    if (!ok) return false;
  }
  const signals = filterValues(sp.signaal);
  if (signals.length) {
    const s = prioritySignal({ priority: a.priority, risk, opportunity: a.opportunity });
    if (!signals.some((x) => (x === "ja" ? s !== null : s === x))) return false;
  }
  return true;
}
