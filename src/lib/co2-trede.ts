/**
 * Treden van de CO2-Prestatieladder (handboek 4.0). Deel 1 (het energie- en CO2-managementsysteem) geldt voor elke trede;
 * deel 2 heeft per trede eigen eisen, genummerd trede.invalshoek.nummer (1.A.1, 2.B.3-1, …). Rouwmaat certificeert op
 * trede 1: eisen van een hogere trede tellen niet mee (n.v.t.), zodat ze de normdekking en de audits niet vertroebelen.
 */
export const CERTIFIED_CO2_TREDE = 1;

/** Trede van een eis uit deel 2 ("2.A.1-1" → 2), of null voor deel 1, kopjes en andere nummers. */
export function co2Trede(clause: string): number | null {
  const m = /^([1-5])\.[A-D]\.\d+/i.exec(clause.trim());
  return m ? Number(m[1]) : null;
}

/** Reden voor n.v.t. als de eis bij een hogere trede hoort dan waarop gecertificeerd wordt, anders null. */
export function co2TredeReason(clause: string, certified = CERTIFIED_CO2_TREDE): string | null {
  const t = co2Trede(clause);
  return t !== null && t > certified ? `Eis van trede ${t}: Rouwmaat certificeert op trede ${certified}.` : null;
}

export const CO2_NORM_CODE = "CO2-prestatieladder";

/**
 * Eisen over CO2-Prestatieladderprojecten (projecten met gunningvoordeel): de deel-eisen "Project" (nummer eindigt op -P)
 * en de eisen waarvan de titel over zulke projecten gaat (deel 1 4.3 en 7.3c, 1.C.2-1b, 1.D.1-1b). Zolang er geen
 * projecten zijn, staan ze op n.v.t. met deze reden; QHSE zet ze terug op CO2 → Instellingen.
 */
export const CO2_PROJECT_REASON = "Geen CO2-Prestatieladderprojecten (projecten met gunningvoordeel).";

export function isCo2ProjectRequirement(r: { clause: string; title: string }): boolean {
  return /-P$/i.test(r.clause.trim()) || /prestatieladderproject|project(en)? met gunningvoordeel/i.test(r.title);
}
