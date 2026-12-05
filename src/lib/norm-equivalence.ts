/**
 * Gelijke paragrafen in verschillende normen. Deel 1 van de CO2-Prestatieladder (handboek 4.0) volgt de hoofdstukindeling
 * van ISO 14001; bewijs dat bij de ISO 14001-paragraaf hangt, telt ook voor de CO2-eis (één richting: van bron naar
 * doel), zodat hetzelfde bewijs niet twee keer gekoppeld hoeft te worden. Alleen paragrafen die echt hetzelfde vragen;
 * CO2-eigen eisen (omvang, projecten, SKAO-pagina, datakwaliteit, emissiefactoren, basisjaar, sleutelpersonen) niet.
 */
import { CO2_NORM_CODE } from "./co2-trede";

export type Equivalence = { norm: string; clause: string; source: string; sourceClause: string };

const CO2_FROM_ISO14001: [co2: string, iso: string][] = [
  ["4.1", "4.3"], // organisatorische grenzen ↔ toepassingsgebied
  ["4.4", "6.1.3"], // wettelijke verplichtingen ↔ bindende verplichtingen
  ["4.5", "4.4"], // managementsysteem
  ["5.1", "5.1"], // leiderschap
  ["5.2", "5.2"], // beleid
  ["5.2b", "5.2"], // beleid gecommuniceerd en beschikbaar
  ["6.1", "6.1.4"], // planning van maatregelen
  ["6.1b", "6.1.1"], // risico's en kansen
  ["6.2", "6.2"], // doelstellingen en planning
  ["7.1", "7.1"], // middelen
  ["7.3", "7.5"], // gedocumenteerde informatie
  ["9.1.1", "9.1.1"], // monitoring en meting
  ["9.2", "9.2"], // interne audit
  ["9.3", "9.3"], // directiebeoordeling
  ["10.1", "10.3"], // continue verbetering
  ["10.2", "10.2"], // afwijkingen en corrigerende maatregelen
];

export const NORM_EQUIVALENCES: Equivalence[] = CO2_FROM_ISO14001.map(([clause, sourceClause]) => ({
  norm: CO2_NORM_CODE,
  clause,
  source: "ISO 14001",
  sourceClause,
}));

export type EquivalentRef = { id: string; norm: string; clause: string; covered: boolean };

/**
 * Per eis (id) de gelijke paragrafen in andere normen die in `norms` voorkomen, met of die bewijs hebben. Een gelijke
 * paragraaf die niet van toepassing is, telt niet.
 */
export function equivalentRefs(
  norms: { code: string; requirements: { id: string; clause: string; covered: boolean; notApplicable?: boolean }[] }[],
  equivalences: Equivalence[] = NORM_EQUIVALENCES,
): Map<string, EquivalentRef[]> {
  const byKey = new Map<string, { id: string; covered: boolean; notApplicable?: boolean }>();
  for (const n of norms) for (const r of n.requirements) byKey.set(`${n.code}|${r.clause}`, r);
  const out = new Map<string, EquivalentRef[]>();
  for (const e of equivalences) {
    const target = byKey.get(`${e.norm}|${e.clause}`);
    const source = byKey.get(`${e.source}|${e.sourceClause}`);
    if (!target || !source || source.notApplicable) continue;
    out.set(target.id, [...(out.get(target.id) ?? []), { id: source.id, norm: e.source, clause: e.sourceClause, covered: source.covered }]);
  }
  return out;
}

/** Aantal gelijke paragrafen met bewijs (telt als bewijs in de normdekking). */
export const coveredEquivalents = (refs: EquivalentRef[] | undefined) => (refs ?? []).filter((r) => r.covered).length;
