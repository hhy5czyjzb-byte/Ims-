import { nextRevision, revisionState } from "./document-review";

/**
 * Documentenmatrix (Documentbeheer → Documentenmatrix): welke documenten en registraties de normen vragen (verplicht of
 * aanbevolen, met de paragraaf), en waarmee Rouwmaat dat regelt (gekoppelde documenten uit Documentbeheer en/of een
 * onderdeel van het IMS). QHSE stelt de matrix zelf samen; sommige normen (bijv. SVMS-007) eisen zo'n matrix ook.
 * Puur, getest in document-matrix.test.ts.
 */

export type Need = "REQUIRED" | "RECOMMENDED";
export type Kind = "DOCUMENT" | "RECORD";

/** Vergelijkingssleutel van een normcode of kolomkop: "ISO 9001:2015" → "iso9001", "VCA**" → "vca", "SVMS-007" → "svms007". */
export function normKey(text: string): string {
  return text
    .replace(/[:(].*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** De norm bij een kolomkop (exact op sleutel), of null. */
export function matchNormColumn<N extends { code: string }>(header: string, norms: N[]): N | null {
  const key = normKey(header);
  if (!key) return null;
  return norms.find((n) => normKey(n.code) === key) ?? null;
}

const NOT = new Set(["", "-", "–", "—", "nee", "n", "nvt", "n.v.t.", "n.v.t", "0", "geen"]);
const YES = new Set(["x", "v", "✓", "✔", "ja", "j", "verplicht", "1", "•", "*", "yes"]);
const RECOMMENDED = new Set(["a", "aanbevolen", "(x)", "o", "optioneel", "advies", "wenselijk"]);

/** Paragraafnummer opschonen: "§ 7.5", "par. 7.5" → "7.5". */
function cleanClause(text: string): string | null {
  const v = text
    .replace(/^(§|par\.?|paragraaf|art\.?|artikel)\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return v || null;
}

/**
 * Inhoud van een normcel (uit een geplakte matrix of het formulier): leeg/"nee"/"n.v.t." = niet nodig; "x"/"ja" =
 * verplicht; "a"/"aanbevolen"/tekst tussen haakjes = aanbevolen; andere tekst = verplicht met die paragraaf.
 */
export function parseNeedCell(raw: string | null | undefined): { need: Need; clause: string | null } | null {
  const v = (raw ?? "").trim();
  const low = v.toLowerCase();
  if (NOT.has(low)) return null;
  if (YES.has(low)) return { need: "REQUIRED", clause: null };
  if (RECOMMENDED.has(low)) return { need: "RECOMMENDED", clause: null };
  const paren = /^\((.+)\)$/.exec(v);
  if (paren) return { need: "RECOMMENDED", clause: cleanClause(paren[1]) };
  const rec = /^(aanbevolen|a)\s*[:\-–]\s*(.+)$/i.exec(v);
  if (rec) return { need: "RECOMMENDED", clause: cleanClause(rec[2]) };
  const req = /^(verplicht|x|v|ja)\s*[:\-–]\s*(.+)$/i.exec(v);
  if (req) return { need: "REQUIRED", clause: cleanClause(req[2]) };
  return { need: "REQUIRED", clause: cleanClause(v) };
}

/** Soort uit tekst ("Registratie", "Record", "Bewaren" / "Document", "Procedure"), of null. */
export function parseKind(raw: string | null | undefined): Kind | null {
  const v = (raw ?? "").toLowerCase();
  if (/registrat|record|bewaren|bewijs|verslag|register/.test(v)) return "RECORD";
  if (/document|procedure|onderhoud|beleid|plan|instructie/.test(v)) return "DOCUMENT";
  return null;
}

export type PastedRow = {
  name: string;
  kind: Kind | null;
  groupName: string | null;
  /** Kopje komt van een kopregel in de plaklijst (niet uit een kolom Kopje): alleen voor nieuwe regels gebruikt. */
  groupFromHeading: boolean;
  retention: string | null;
  ownerText: string | null;
  description: string | null;
  note: string | null;
  /** Per herkende normkolom (normId) de cel; null = niet nodig (wist een bestaande cel). */
  cells: Record<string, { need: Need; clause: string | null } | null>;
};

export type PastedMatrix = {
  rows: PastedRow[];
  normColumns: { normId: string; code: string; header: string }[];
  unknownColumns: string[];
  error: string | null;
};

const COLUMN_PATTERNS: [keyof Omit<PastedRow, "cells" | "name">, RegExp][] = [
  ["kind", /^(soort|type|document\s*\/\s*registratie)/i],
  ["groupName", /^(kopje|groep|categorie|hoofdstuk|onderwerp)/i],
  ["retention", /bewaar/i],
  ["ownerText", /eigenaar|verantwoordelijk|beheerder/i],
  ["note", /opmerking|vindplaats|locatie|waar\b|geregeld/i],
  ["description", /toelichting|omschrijving|beschrijving/i],
];

const NAME_PATTERN = /^(document|naam|gedocumenteerde informatie|registratie|titel)/i;

function splitLine(line: string, sep: string): string[] {
  return line.split(sep).map((c) => c.replace(/^"(.*)"$/s, "$1").trim());
}

/**
 * Plakken uit Excel: de eerste regel is de kop met een kolom voor het document (Document/Naam, anders de eerste kolom),
 * kolommen per norm (kop = normcode, bijv. "ISO 9001", "VCA", "SVMS-007") en optioneel Soort, Kopje, Bewaartermijn,
 * Eigenaar, Toelichting en Opmerking/vindplaats. Een regel met alleen een naam (de rest leeg) is een kopje voor de regels
 * eronder (als er geen kolom Kopje is). Tabs (Excel) of puntkomma's.
 */
export function parsePastedMatrix(text: string, norms: { id: string; code: string }[]): PastedMatrix {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const empty: PastedMatrix = { rows: [], normColumns: [], unknownColumns: [], error: null };
  if (lines.length < 2) return { ...empty, error: "Plak de kopregel en minstens één regel uit Excel." };
  const sep = lines[0].includes("\t") ? "\t" : ";";
  const header = splitLine(lines[0], sep);
  let nameCol = header.findIndex((h) => NAME_PATTERN.test(h));
  if (nameCol < 0) nameCol = 0;
  const fieldCols: Partial<Record<keyof Omit<PastedRow, "cells" | "name">, number>> = {};
  const normColumns: (PastedMatrix["normColumns"][number] & { col: number })[] = [];
  const unknownColumns: string[] = [];
  header.forEach((h, i) => {
    if (i === nameCol || !h) return;
    const norm = matchNormColumn(h, norms);
    if (norm) {
      if (!normColumns.some((c) => c.normId === norm.id)) normColumns.push({ normId: norm.id, code: norm.code, header: h, col: i });
      return;
    }
    const field = COLUMN_PATTERNS.find(([key, re]) => re.test(h) && fieldCols[key] === undefined);
    if (field) fieldCols[field[0]] = i;
    else unknownColumns.push(h);
  });
  if (!normColumns.length)
    return { ...empty, unknownColumns, error: "Geen kolom met een normcode gevonden. Zet in de kopregel de normcodes, bijv. ISO 9001, VCA**, SVMS-007." };

  const rows: PastedRow[] = [];
  let currentGroup: string | null = null;
  for (const line of lines.slice(1)) {
    const cells = splitLine(line, sep);
    const name = (cells[nameCol] ?? "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const others = cells.filter((c, i) => i !== nameCol && c !== "");
    if (others.length === 0 && fieldCols.groupName === undefined) {
      currentGroup = name.replace(/:$/, "");
      continue;
    }
    const get = (key: keyof typeof fieldCols) => {
      const i = fieldCols[key];
      const v = i === undefined ? "" : (cells[i] ?? "").trim();
      return v || null;
    };
    const row: PastedRow = {
      name: name.slice(0, 300),
      kind: parseKind(get("kind")),
      groupName: get("groupName") ?? currentGroup,
      groupFromHeading: !get("groupName") && !!currentGroup,
      retention: get("retention"),
      ownerText: get("ownerText"),
      description: get("description"),
      note: get("note"),
      cells: {},
    };
    for (const c of normColumns) row.cells[c.normId] = parseNeedCell(cells[c.col]);
    rows.push(row);
  }
  if (!rows.length) return { ...empty, error: "Geen regels met een documentnaam gevonden." };
  return { rows, normColumns: normColumns.map((c) => ({ normId: c.normId, code: c.code, header: c.header })), unknownColumns, error: null };
}

/** Losse paragraafnummers uit een cel: "7.5, 8.2.3" / "9.2 en 9.3" / "§ 4.3" → ["7.5", "8.2.3"]. */
export function clauseTokens(clause: string | null | undefined): string[] {
  return [...new Set((clause ?? "").match(/\d+(?:\.\d+)*/g) ?? [])];
}

/**
 * De bestaande eis bij een paragraafnummer: het nummer zelf, anders het dichtstbijzijnde bovenliggende nummer dat bestaat
 * ("8.2.3.2" → "8.2" als alleen 8.2 in de app staat). Null als niets past.
 */
export function resolveClause(token: string, existing: Set<string>): string | null {
  let t = token;
  for (;;) {
    if (existing.has(t)) return t;
    const i = t.lastIndexOf(".");
    if (i < 0) return null;
    t = t.slice(0, i);
  }
}

export type RowStatus = "missing" | "overdue" | "present";

export const ROW_STATUS_LABEL: Record<RowStatus, string> = {
  missing: "Ontbreekt",
  overdue: "Revisie verlopen",
  present: "Geregeld",
};

/**
 * Stand van een regel: geregeld als er een (nog bestaand) document aan hangt of een onderdeel van het IMS; revisie
 * verlopen als een gekoppeld document over zijn revisietermijn is; anders ontbreekt.
 */
export function rowStatus(
  row: { moduleKey: string | null; documents: { revisionDate: Date | null; removedInSource: boolean }[] },
  today: Date,
  reviewMonths: number,
): RowStatus {
  const docs = row.documents.filter((d) => !d.removedInSource);
  if (!docs.length && !row.moduleKey) return "missing";
  if (docs.some((d) => revisionState(nextRevision(d.revisionDate, reviewMonths), today) === "overdue")) return "overdue";
  return "present";
}

export type NormSummary = { required: number; recommended: number; present: number; overdue: number; missing: number; pct: number };

/** Per norm: hoeveel verplichte documenten, waarvan geregeld/verlopen/ontbrekend; percentage = geregeld (incl. verlopen) / verplicht. */
export function normSummary(rows: { status: RowStatus; norms: { normId: string; need: Need }[] }[], normId: string): NormSummary {
  const s: NormSummary = { required: 0, recommended: 0, present: 0, overdue: 0, missing: 0, pct: 0 };
  for (const r of rows) {
    const cell = r.norms.find((n) => n.normId === normId);
    if (!cell) continue;
    if (cell.need === "RECOMMENDED") {
      s.recommended++;
      continue;
    }
    s.required++;
    s[r.status]++;
  }
  s.pct = s.required ? Math.round(((s.present + s.overdue) / s.required) * 100) : 0;
  return s;
}

export type SuggestedMatrixDocument = {
  name: string;
  kind: Kind;
  groupName: string;
  moduleKey?: string;
  norms: { norm: string; clause: string; need?: Need }[];
};

/**
 * Voorstel: de verplichte gedocumenteerde informatie uit ISO 9001:2015 en ISO 14001:2015 en de documenten die VCA**
 * vraagt (paragrafen zoals ze in de app staan). Met "Voorstel toevoegen" (bestaande namen overgeslagen); andere normen
 * zoals SVMS-007, BRL's en SC-530/540 vult QHSE zelf aan of plakt ze uit Excel.
 */
export const SUGGESTED_MATRIX: SuggestedMatrixDocument[] = [
  {
    name: "Toepassingsgebied van het managementsysteem",
    kind: "DOCUMENT",
    groupName: "Context en beleid",
    moduleKey: "context",
    norms: [
      { norm: "ISO 9001", clause: "4.3" },
      { norm: "ISO 14001", clause: "4.3" },
    ],
  },
  {
    name: "Informatie ter ondersteuning van de processen",
    kind: "DOCUMENT",
    groupName: "Context en beleid",
    moduleKey: "processen",
    norms: [{ norm: "ISO 9001", clause: "4.4" }],
  },
  {
    name: "Beleidsverklaring (kwaliteit, milieu, VGM)",
    kind: "DOCUMENT",
    groupName: "Context en beleid",
    norms: [
      { norm: "ISO 9001", clause: "5.2" },
      { norm: "ISO 14001", clause: "5.2" },
      { norm: "VCA**", clause: "1.1" },
    ],
  },
  {
    name: "Risico's en kansen",
    kind: "DOCUMENT",
    groupName: "Planning",
    moduleKey: "risicos",
    norms: [
      { norm: "ISO 9001", clause: "6.1", need: "RECOMMENDED" },
      { norm: "ISO 14001", clause: "6.1.1" },
    ],
  },
  {
    name: "Milieuaspecten en significante milieuaspecten",
    kind: "DOCUMENT",
    groupName: "Planning",
    moduleKey: "milieuaspecten",
    norms: [{ norm: "ISO 14001", clause: "6.1.2" }],
  },
  {
    name: "Register bindende verplichtingen (wet- en regelgeving)",
    kind: "DOCUMENT",
    groupName: "Planning",
    moduleKey: "wetgeving",
    norms: [{ norm: "ISO 14001", clause: "6.1.3" }],
  },
  {
    name: "Doelstellingen en plannen om ze te bereiken",
    kind: "DOCUMENT",
    groupName: "Planning",
    moduleKey: "doelstellingen",
    norms: [
      { norm: "ISO 9001", clause: "6.2" },
      { norm: "ISO 14001", clause: "6.2" },
    ],
  },
  {
    name: "Risico-inventarisatie en -evaluatie (RI&E)",
    kind: "DOCUMENT",
    groupName: "Planning",
    norms: [{ norm: "VCA**", clause: "2.1" }],
  },
  {
    name: "Taakrisicoanalyses (TRA)",
    kind: "DOCUMENT",
    groupName: "Planning",
    norms: [{ norm: "VCA**", clause: "2.2" }],
  },
  {
    name: "Bewijs geschiktheid en kalibratie meetmiddelen",
    kind: "RECORD",
    groupName: "Ondersteuning",
    norms: [{ norm: "ISO 9001", clause: "7.1.5" }],
  },
  {
    name: "Bewijs van competentie (opleidingen, diploma's, ervaring)",
    kind: "RECORD",
    groupName: "Ondersteuning",
    norms: [
      { norm: "ISO 9001", clause: "7.2" },
      { norm: "ISO 14001", clause: "7.2" },
      { norm: "VCA**", clause: "3.1, 3.2, 3.3" },
    ],
  },
  {
    name: "Verslagen VGM-overleg en toolboxmeetings",
    kind: "RECORD",
    groupName: "Ondersteuning",
    norms: [{ norm: "VCA**", clause: "4.1" }],
  },
  {
    name: "Communicatie (intern en extern)",
    kind: "RECORD",
    groupName: "Ondersteuning",
    norms: [{ norm: "ISO 14001", clause: "7.4" }],
  },
  {
    name: "Beoordeling van de eisen voor producten en diensten",
    kind: "RECORD",
    groupName: "Uitvoering",
    norms: [{ norm: "ISO 9001", clause: "8.2" }],
  },
  {
    name: "Beoordeling externe aanbieders en onderaannemers",
    kind: "RECORD",
    groupName: "Uitvoering",
    moduleKey: "leveranciers",
    norms: [
      { norm: "ISO 9001", clause: "8.4" },
      { norm: "VCA**", clause: "10.2" },
    ],
  },
  {
    name: "Operationele beheersing (werkwijzen en instructies)",
    kind: "DOCUMENT",
    groupName: "Uitvoering",
    norms: [
      { norm: "ISO 9001", clause: "8.1", need: "RECOMMENDED" },
      { norm: "ISO 14001", clause: "8.1" },
    ],
  },
  {
    name: "VGM-projectplannen",
    kind: "DOCUMENT",
    groupName: "Uitvoering",
    norms: [{ norm: "VCA**", clause: "5.1" }],
  },
  {
    name: "Traceerbaarheid, wijzigingen en vrijgave van producten en diensten",
    kind: "RECORD",
    groupName: "Uitvoering",
    norms: [{ norm: "ISO 9001", clause: "8.5, 8.6" }],
  },
  {
    name: "Registratie afwijkende output",
    kind: "RECORD",
    groupName: "Uitvoering",
    moduleKey: "meldingen",
    norms: [{ norm: "ISO 9001", clause: "8.7" }],
  },
  {
    name: "Noodplan en voorbereiding op noodsituaties",
    kind: "DOCUMENT",
    groupName: "Uitvoering",
    norms: [
      { norm: "ISO 14001", clause: "8.2" },
      { norm: "VCA**", clause: "6.1" },
    ],
  },
  {
    name: "Werkplekinspecties",
    kind: "RECORD",
    groupName: "Uitvoering",
    norms: [{ norm: "VCA**", clause: "7.1" }],
  },
  {
    name: "Keuringsregister arbeidsmiddelen en PBM",
    kind: "RECORD",
    groupName: "Uitvoering",
    norms: [{ norm: "VCA**", clause: "9.2" }],
  },
  {
    name: "Resultaten van monitoring en meting",
    kind: "RECORD",
    groupName: "Evaluatie",
    norms: [
      { norm: "ISO 9001", clause: "9.1.1" },
      { norm: "ISO 14001", clause: "9.1.1" },
    ],
  },
  {
    name: "Evaluatie van de naleving",
    kind: "RECORD",
    groupName: "Evaluatie",
    moduleKey: "wetgeving",
    norms: [{ norm: "ISO 14001", clause: "9.1.2" }],
  },
  {
    name: "Auditprogramma en auditresultaten",
    kind: "RECORD",
    groupName: "Evaluatie",
    moduleKey: "audits",
    norms: [
      { norm: "ISO 9001", clause: "9.2" },
      { norm: "ISO 14001", clause: "9.2" },
      { norm: "VCA**", clause: "1.5" },
    ],
  },
  {
    name: "Directiebeoordeling",
    kind: "RECORD",
    groupName: "Evaluatie",
    moduleKey: "directiebeoordeling",
    norms: [
      { norm: "ISO 9001", clause: "9.3" },
      { norm: "ISO 14001", clause: "9.3" },
      { norm: "VCA**", clause: "1.6" },
    ],
  },
  {
    name: "Afwijkingen, incidenten en corrigerende maatregelen",
    kind: "RECORD",
    groupName: "Verbetering",
    moduleKey: "meldingen",
    norms: [
      { norm: "ISO 9001", clause: "10.2" },
      { norm: "ISO 14001", clause: "10.2" },
      { norm: "VCA**", clause: "11.1, 11.2" },
    ],
  },
];
