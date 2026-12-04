import { MODULES } from "./rbac-config";

/**
 * Eigen bewijsbronnen (Normenbeheer → Bewijsbronnen): QHSE legt zelf vast welk onderdeel van het IMS (of welke registratie
 * daarbuiten) een normeis afdekt, zonder dat daarvoor geprogrammeerd hoeft te worden. Een actieve bron met gekoppelde eisen
 * telt als bewijs in de normdekking (`isCovered`) en de normmatrix. Puur, getest in evidence-sources.test.ts.
 */

/** Onderdelen van het IMS die als bewijsbron gekozen kunnen worden (alles met eigen pagina's, behalve Normenbeheer zelf). */
export const EVIDENCE_MODULES = MODULES.filter((m) => m.paths.length && m.key !== "normen").map((m) => ({ value: m.key, label: m.label, href: m.paths[0] }));

export function moduleLabel(key: string | null | undefined): string | null {
  return EVIDENCE_MODULES.find((m) => m.value === key)?.label ?? null;
}

/**
 * Controleert de link van een bron: leeg, een pad binnen het IMS ("/leveranciers", geen "//") of een http(s)-adres
 * (SharePoint, Appy). Geeft de opgeschoonde link of een Nederlandse foutmelding.
 */
export function checkEvidenceLink(raw: string | null | undefined): { link: string | null } | { error: string } {
  const v = (raw ?? "").trim();
  if (!v) return { link: null };
  if (v.length > 1000) return { error: "De link is te lang (max. 1000 tekens)." };
  if (v.startsWith("/") && !v.startsWith("//") && !/\s/.test(v)) return { link: v };
  try {
    const u = new URL(v);
    if (u.protocol === "https:" || u.protocol === "http:") return { link: u.toString() };
  } catch {
    // geen geldig adres
  }
  return { error: "Vul als link een pad in het IMS in (begint met /) of een webadres (begint met https://)." };
}

/** Waar de bron naartoe verwijst: de eigen link, anders de eerste pagina van het gekozen onderdeel. */
export function evidenceHref(source: { link: string | null; moduleKey: string | null }): string | null {
  return source.link ?? EVIDENCE_MODULES.find((m) => m.value === source.moduleKey)?.href ?? null;
}

export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

type Req = { id: string; clause: string; normCode: string; isLeaf: boolean };

/**
 * De blad-eisen die bij de genoemde paragrafen horen: de paragraaf zelf als die geen onderliggende eisen heeft, anders alle
 * blad-eisen eronder (dekking telt alleen blad-eisen).
 */
export function leavesForClauses(reqs: Req[], clauses: { norm: string; clause: string }[]): string[] {
  const ids = new Set<string>();
  for (const c of clauses)
    for (const r of reqs) if (r.isLeaf && r.normCode === c.norm && (r.clause === c.clause || r.clause.startsWith(`${c.clause}.`))) ids.add(r.id);
  return [...ids];
}

export type SuggestedSource = { name: string; moduleKey: string; link?: string; description: string; clauses: { norm: string; clause: string }[] };

/**
 * Voorstel voor onderdelen van het IMS die zelf bewijs zijn maar niet vanzelf aan normeisen hangen. QHSE voegt ze toe met
 * "Voorstel toevoegen" (bestaande namen worden overgeslagen) en past ze daarna aan.
 */
export const SUGGESTED_SOURCES: SuggestedSource[] = [
  {
    name: "Context- en stakeholderanalyse",
    moduleKey: "context",
    description: "De vastgestelde context- en stakeholderanalyse met contextfactoren, stakeholders en verplichtingen.",
    clauses: [
      { norm: "ISO 9001", clause: "4.1" },
      { norm: "ISO 9001", clause: "4.2" },
      { norm: "ISO 14001", clause: "4.1" },
      { norm: "ISO 14001", clause: "4.2" },
    ],
  },
  {
    name: "Leveranciersbeoordeling",
    moduleKey: "leveranciers",
    description: "Jaarlijkse beoordeling van kritische leveranciers en onderaannemers, met certificaten en verbeteracties.",
    clauses: [
      { norm: "ISO 9001", clause: "8.4" },
      { norm: "VCA**", clause: "10.1" },
      { norm: "VCA**", clause: "10.2" },
    ],
  },
  {
    name: "Interne audits en auditprogramma",
    moduleKey: "audits",
    description: "Auditprogramma, auditverslagen, bevindingen en de opvolging daarvan.",
    clauses: [
      { norm: "ISO 9001", clause: "9.2" },
      { norm: "ISO 14001", clause: "9.2" },
      { norm: "VCA**", clause: "1.5" },
    ],
  },
  {
    name: "Directiebeoordeling",
    moduleKey: "directiebeoordeling",
    description: "Jaarlijkse directiebeoordeling met de input uit het IMS, het oordeel en de besluiten.",
    clauses: [
      { norm: "ISO 9001", clause: "9.3" },
      { norm: "ISO 14001", clause: "9.3" },
      { norm: "VCA**", clause: "1.6" },
    ],
  },
  {
    name: "Meldingen en corrigerende maatregelen",
    moduleKey: "meldingen",
    description: "Registratie van afwijkingen, klachten, ongevallen en incidenten met oorzaakanalyse, maatregelen en controle op effectiviteit.",
    clauses: [
      { norm: "ISO 9001", clause: "10.2" },
      { norm: "ISO 14001", clause: "10.2" },
      { norm: "VCA**", clause: "11.1" },
      { norm: "VCA**", clause: "11.2" },
    ],
  },
  {
    name: "Compliance-audit per vestiging",
    moduleKey: "wetgeving",
    link: "/wetgeving/vestigingen",
    description: "Periodieke controle per vestiging of aan de wettelijke eisen wordt voldaan.",
    clauses: [{ norm: "ISO 14001", clause: "9.1.2" }],
  },
];

/** Naam voor een nieuwe bron van een onderdeel (bijv. vanaf de pagina van het onderdeel): uit het voorstel, anders het label. */
export function defaultSourceName(moduleKey: string): string {
  return SUGGESTED_SOURCES.find((s) => s.moduleKey === moduleKey)?.name ?? moduleLabel(moduleKey) ?? moduleKey;
}

/** Gekoppelde eisen netjes gesorteerd: per norm, dan paragraaf. */
export function sortLinkedRequirements<T extends { clause: string; norm: { code: string } }>(reqs: T[]): T[] {
  return [...reqs].sort((a, b) => a.norm.code.localeCompare(b.norm.code, "nl") || a.clause.localeCompare(b.clause, "nl", { numeric: true }));
}
