/**
 * Vertaaltabel tussen de edities 2015 en 2026 van ISO 9001 en ISO 14001 (geharmoniseerde structuur). De meeste
 * paragraafnummers zijn gelijk gebleven; deze tabel bevat alleen de verschillen. Gebruikt bij het inlezen (een bestand met
 * 2026-nummers bij een norm die in de app nog als 2015 staat, en andersom) en om bij een 2015-eis het 2026-nummer te tonen.
 * Puur, getest in norm-versions.test.ts.
 *
 * - ISO 9001: 6.1 is in 2026 gesplitst in 6.1.1–6.1.3 (in 2015 6.1.1/6.1.2); 10.1 heet in 2026 'Continu verbeteren'
 *   (2015: 10.1 Algemeen + 10.3 Continu verbeteren), 10.2 blijft afwijkingen en corrigerende maatregelen.
 * - ISO 14001: 6.1.4 is in 2026 'Risico's en kansen' (2015: deel van 6.1.1), 6.1.5 is 'Planning van acties' (2015: 6.1.4),
 *   6.3 'Planning van wijzigingen' is nieuw; 10.1/10.2 als bij ISO 9001.
 */

export type Edition = "2015" | "2026";

type Table = Record<string, string[]>;

/** 2026-nummer → 2015-nummer(s); leeg = nieuw in 2026 (geen 2015-tegenhanger). Niet genoemd = gelijk nummer. */
const TO_2015: Record<string, Table> = {
  "ISO 9001": {
    "6.1.3": ["6.1"],
    "10.1": ["10.3"],
  },
  "ISO 14001": {
    "6.1.4": ["6.1.1"],
    "6.1.5": ["6.1.4"],
    "6.3": [],
    "10.1": ["10.3"],
  },
};

/** 2015-nummer → 2026-nummer(s). Niet genoemd = gelijk nummer. */
const TO_2026: Record<string, Table> = {
  "ISO 9001": {
    "10.1": ["10.1"],
    "10.3": ["10.1"],
  },
  "ISO 14001": {
    "6.1.1": ["6.1.1", "6.1.4"],
    "6.1.4": ["6.1.5"],
    "10.1": ["10.1"],
    "10.3": ["10.1"],
  },
};

/** Norm herkennen aan de code ("ISO 9001", "ISO-9001:2015", "iso 14001") → sleutel van de tabel, of null. */
export function mappedNorm(code: string): "ISO 9001" | "ISO 14001" | null {
  if (/14001/.test(code)) return "ISO 14001";
  if (/9001/.test(code)) return "ISO 9001";
  return null;
}

/** Editie uit een tekst als "ISO 9001:2026" of "ISO 14001:2015 (…)", anders null. */
export function editionIn(text: string): Edition | null {
  const m = /(?:9001|14001)\s*[:/-]\s*(2015|2026)/.exec(text);
  return m ? (m[1] as Edition) : null;
}

/** Editie van een norm in de app (veld `version`), standaard 2015. */
export function normEdition(version: string | null | undefined): Edition {
  return /2026/.test(version ?? "") ? "2026" : "2015";
}

/**
 * Paragraafnummer omzetten van de ene editie naar de andere. Geeft de nummers in de doeleditie (meestal één; leeg als de
 * paragraaf in de doeleditie niet bestaat). Normen buiten de tabel en gelijke edities: ongewijzigd.
 */
export function translateClause(normCode: string, clause: string, from: Edition, to: Edition): string[] {
  const norm = mappedNorm(normCode);
  if (!norm || from === to) return [clause];
  const table = (to === "2015" ? TO_2015 : TO_2026)[norm];
  return table[clause] ?? [clause];
}

/** Het 2026-nummer om naast een 2015-eis te tonen, alleen als het anders is (bijv. ISO 9001 10.3 → "10.1"). */
export function clause2026Hint(normCode: string, clause: string, version: string | null | undefined): string | null {
  if (normEdition(version) !== "2015" || !mappedNorm(normCode)) return null;
  const to = translateClause(normCode, clause, "2015", "2026");
  return to.length === 1 && to[0] === clause ? null : to.join(" + ");
}
