/**
 * Relatiematrix (Normenbeheer → Relatiematrix): per norm de normeisen (regels) tegen de documenten (kolommen) die ze
 * afdekken, zoals de relatietabellen in het handboek (bijv. "Relatiematrix SVMS-007"). De kruisjes zijn de gewone
 * koppelingen document ↔ normeis, dus ze tellen mee in de normdekking. Inlezen uit Excel: puur, getest in
 * relation-matrix.test.ts.
 */

import { bestMatch } from "./document-match";

export type MatrixCell = string | number | boolean | Date | null | undefined;

/** Kolom van de matrix: een hoofdstuk van het handboek (grijze groepskolom) of een document. */
export type MatrixColumn = { kind: "chapter" | "document"; number: string | null; title: string };

export type ParsedRelationMatrix = {
  /** Tekst linksboven (bijv. "SVMS-007 (slopen)"), om de norm voor te stellen. */
  normHint: string | null;
  requirements: { clause: string; title: string }[];
  /** Alle kolommen in de volgorde van het bestand (de handboekindeling), ook zonder kruisje. */
  columns: MatrixColumn[];
  /** [index in requirements, index in columns] — alleen documentkolommen. */
  links: [number, number][];
  /** Is er een kolom "Niet van toepassing"? */
  hasNaColumn: boolean;
  /** Paragrafen (index in requirements) met een x bij "Niet van toepassing". */
  notApplicable: number[];
  warnings: string[];
};

function text(v: MatrixCell): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, " ").trim();
}

const CLAUSE = /^(\d+(?:\.\d+)*)\.?$/;
const MARK = new Set(["x", "✓", "✔", "v", "ja", "j", "1", "•", "*"]);

/** Een kruisje in een cel ("x", "X", "✓", "ja", "1"). */
export function isMark(v: MatrixCell): boolean {
  if (v === true) return true;
  return MARK.has(text(v).toLowerCase());
}

/** Paragraafnummer uit de eerste kolom ("2.1.3", "4.", 2 als getal), of null. */
export function clauseOf(v: MatrixCell): string | null {
  const m = CLAUSE.exec(text(v));
  return m ? m[1] : null;
}

/** Titel opschonen: "Hoofdstuk 2 – Eisen …" → "Eisen …", "3.1. Productbladen" → "Productbladen". */
export function cleanTitle(raw: string): string {
  return raw
    .replace(/^hoofdstuk\s+\d+\s*[–—:-]\s*/i, "")
    .replace(/^\d+(?:\.\d+)*\.?\s+(?=\S)/, "")
    .trim();
}

/** Lijkt een cel op een documentnummer uit een handboek ("1.3.3b", "B.2.1", "PR-001", "20251124")? */
function looksLikeNumber(v: string): boolean {
  return v.length > 0 && v.length <= 20 && !/\s/.test(v) && /\d/.test(v);
}

/** Nummer van een hoofdstuk van het handboek: precies twee delen, zoals "1.2", "2.10" of "B.4". */
export function isChapterNumber(n: string | null): boolean {
  return !!n && /^[A-Za-z0-9]+\.\d+$/.test(n);
}

const NA_HEADERS = new Set(["niet van toepassing", "n.v.t.", "nvt", "n.v.t"]);
const YES_HEADERS = new Set(["ja", "van toepassing"]);

/** Het vorige nummer op hetzelfde niveau: "2.4.2" → "2.4.1"; null bij "x.1" of geen nummer. */
function previousSibling(clause: string): string | null {
  const parts = clause.split(".");
  const last = Number(parts[parts.length - 1]);
  if (!Number.isInteger(last) || last <= 1) return null;
  parts[parts.length - 1] = String(last - 1);
  return parts.join(".");
}

/**
 * Leest een relatiematrix uit de cellen van één tabblad, zoals de relatietabellen in het handboek. Opbouw: een kopregel
 * met de kolommen vanaf de derde kolom (linksboven mag de normnaam staan), eventueel direct daaronder een regel met de
 * documentnummers (de eerste twee cellen leeg), en daaronder per regel paragraaf | titel | kruisjes. Alle kolommen
 * worden overgenomen, ook zonder kruisje: samen vormen ze de indeling van het handboek. Een kolom met een nummer van twee
 * delen (1.2, B.4) zonder kruisjes is een hoofdstuk (uit te zetten met `chapters: false`: dan is elke kolom een document); "Niet van toepassing" zet de paragraaf op n.v.t.; een kolom "Ja"
 * wordt overgeslagen. Staat een paragraaf dubbel (tikfout), dan wordt het nummer uit de omliggende regels afgeleid als
 * dat kan.
 */
export function parseRelationMatrix(rows: MatrixCell[][], opts: { chapters?: boolean } = {}): ParsedRelationMatrix | { error: string } {
  const chapters = opts.chapters ?? true;
  const nonEmptyFrom = (r: MatrixCell[], from: number) => r.slice(from).filter((c) => text(c) !== "").length;
  const headerIdx = rows.findIndex((r) => nonEmptyFrom(r, 2) >= 2);
  if (headerIdx < 0) return { error: "Geen kopregel met documenten gevonden (documentnamen vanaf de derde kolom)." };
  const header = rows[headerIdx];
  let numberRow: MatrixCell[] | null = null;
  const next = rows[headerIdx + 1];
  if (next && !text(next[0]) && !text(next[1])) {
    const vals = next.slice(2).map(text).filter(Boolean);
    if (vals.length && vals.filter(looksLikeNumber).length >= vals.length * 0.8) numberRow = next;
  }
  const dataStart = headerIdx + (numberRow ? 2 : 1);

  const warnings: string[] = [];
  const requirements: ParsedRelationMatrix["requirements"] = [];
  const dataRows: MatrixCell[][] = [];
  const seen = new Set<string>();
  const candidates = rows.slice(dataStart).filter((r) => clauseOf(r[0]));
  candidates.forEach((r, i) => {
    let clause = clauseOf(r[0])!;
    const title = cleanTitle(text(r[1])) || clause;
    if (seen.has(clause)) {
      const following = candidates.slice(i + 1).map((n) => clauseOf(n[0])!);
      const guess = following.length ? previousSibling(following[0]) : null;
      if (guess && !seen.has(guess)) {
        warnings.push(`Paragraaf ${clause} (${title}) staat dubbel; ingelezen als ${guess}.`);
        clause = guess;
      } else {
        warnings.push(`Paragraaf ${clause} (${title}) staat dubbel en is overgeslagen.`);
        return;
      }
    }
    seen.add(clause);
    requirements.push({ clause, title: title.slice(0, 500) });
    dataRows.push(r);
  });
  if (!requirements.length) return { error: "Geen regels met een paragraafnummer in de eerste kolom gevonden." };

  const columns: MatrixColumn[] = [];
  const links: [number, number][] = [];
  const notApplicable: number[] = [];
  let hasNaColumn = false;
  for (let c = 2; c < header.length; c++) {
    const title = text(header[c]).slice(0, 300);
    if (!title) continue;
    const marked = dataRows.map((r, ri) => (isMark(r[c]) ? ri : -1)).filter((ri) => ri >= 0);
    const key = title.toLowerCase();
    if (NA_HEADERS.has(key)) {
      hasNaColumn = true;
      notApplicable.push(...marked);
      continue;
    }
    if (YES_HEADERS.has(key)) {
      if (marked.length) warnings.push(`De kolom "${title}" is niet ingelezen (${marked.length} kruisjes).`);
      continue;
    }
    const number = numberRow ? text(numberRow[c]) || null : null;
    const kind = chapters && isChapterNumber(number) && !marked.length ? "chapter" : "document";
    const ci = columns.length;
    columns.push({ kind, number, title });
    for (const ri of marked) links.push([ri, ci]);
  }
  if (!columns.some((c) => c.kind === "document")) return { error: "Geen documentkolommen gevonden." };

  return { normHint: text(header[0]) || text(rows[0]?.[0]) || null, requirements, columns, links, hasNaColumn, notApplicable, warnings };
}

/** Geplakte tekst uit Excel (tabs) als cellen, zodat plakken en een bestand dezelfde parser gebruiken. */
export function pastedRows(textValue: string): MatrixCell[][] {
  return textValue
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => l.split("\t").map((c) => c.replace(/^"(.*)"$/s, "$1")));
}

/** De bovenliggende paragraaf: het langste bestaande nummer dat een voorvoegsel is ("2.1.3" → "2.1" → "2"). */
export function parentClause(clause: string, existing: Set<string>): string | null {
  const parts = clause.split(".");
  for (let n = parts.length - 1; n > 0; n--) {
    const p = parts.slice(0, n).join(".");
    if (existing.has(p)) return p;
  }
  return null;
}

/** Hoe een document in de matrix heet: nummer + titel. */
export function documentLabel(d: { documentNumber: string | null; title: string }): string {
  return d.documentNumber ? `${d.documentNumber} ${d.title}` : d.title;
}

/**
 * Bestaand document bij een kolom: zelfde nummer en (ongeveer) dezelfde titel, of dezelfde titel als een van beide geen
 * nummer heeft. Hoofdletters, spaties, leestekens, een bestandsextensie en een nummer vooraan in de titel tellen niet
 * (zie `bestMatch` in document-match.ts). Twijfel = nieuw document, dat je daarna in de matrix aan een bestaand document koppelt.
 */
export function matchDocument<D extends { id: string; documentNumber: string | null; title: string }>(
  col: { number: string | null; title: string },
  docs: D[],
): D | null {
  return bestMatch(col, docs);
}

export type LayoutSection = { id: string; number: string; title: string; sortOrder: number };
export type LayoutDoc = { id: string; documentNumber: string | null; title: string; handbookSectionId: string | null; matrixOrder: number | null };
export type LayoutColumn<D extends LayoutDoc> =
  { kind: "chapter"; section: LayoutSection | null; title: string; number: string | null } | { kind: "document"; doc: D; sectionId: string | null };

function compareNumber(a: string | null, b: string | null): number {
  const pa = (a ?? "").split(/[.]/);
  const pb = (b ?? "").split(/[.]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    const nx = Number(x);
    const ny = Number(y);
    const c = Number.isFinite(nx) && Number.isFinite(ny) && x !== "" && y !== "" ? nx - ny : x.localeCompare(y, "nl", { numeric: true });
    if (c) return c;
  }
  return 0;
}

/**
 * Kolommen van de relatiematrix in de volgorde van het handboek: eerst de documenten zonder hoofdstuk (met een
 * volgnummer), dan per hoofdstuk de grijze hoofdstukkolom met de documenten eronder (volgnummer, anders nummer en
 * titel). Documenten die gekoppeld zijn maar nergens in de indeling staan, komen achteraan onder "Niet in de
 * handboekindeling", zodat er nooit een kruisje verborgen blijft.
 */
export function matrixLayout<D extends LayoutDoc>(sections: LayoutSection[], docs: D[]): LayoutColumn<D>[] {
  const byOrder = (a: D, b: D) =>
    (a.matrixOrder ?? Number.MAX_SAFE_INTEGER) - (b.matrixOrder ?? Number.MAX_SAFE_INTEGER) ||
    compareNumber(a.documentNumber, b.documentNumber) ||
    a.title.localeCompare(b.title, "nl");
  const known = new Set(sections.map((s) => s.id));
  const out: LayoutColumn<D>[] = [];
  for (const d of docs.filter((d) => !d.handbookSectionId && d.matrixOrder !== null).sort(byOrder)) out.push({ kind: "document", doc: d, sectionId: null });
  for (const s of [...sections].sort((a, b) => a.sortOrder - b.sortOrder || compareNumber(a.number, b.number))) {
    out.push({ kind: "chapter", section: s, title: s.title, number: s.number });
    for (const d of docs.filter((d) => d.handbookSectionId === s.id).sort(byOrder)) out.push({ kind: "document", doc: d, sectionId: s.id });
  }
  const rest = docs.filter((d) => (!d.handbookSectionId && d.matrixOrder === null) || (d.handbookSectionId && !known.has(d.handbookSectionId))).sort(byOrder);
  if (rest.length) {
    out.push({ kind: "chapter", section: null, title: "Niet in de handboekindeling", number: null });
    for (const d of rest) out.push({ kind: "document", doc: d, sectionId: null });
  }
  return out;
}

/** Reden bij een regel die in de relatiematrix als kopregel is gemarkeerd (telt niet mee, zoals n.v.t.). */
export const HEADING_REASON = "Kopregel in de relatiematrix: telt niet mee";

/**
 * Soort regel in de matrix: "chapter" = hoofdstuk van de norm (rood), "heading" = kopregel (grijs, telt niet mee: een
 * paragraaf met onderliggende eisen, die zijn de invulling, of een regel die QHSE als kopregel heeft gemarkeerd),
 * anders een gewone normeis.
 */
export function matrixRowKind(r: {
  clause: string;
  childCount: number;
  notApplicable: boolean;
  notApplicableReason: string | null;
}): "chapter" | "heading" | "requirement" {
  if (!r.clause.includes(".")) return "chapter";
  if (r.childCount > 0 || (r.notApplicable && r.notApplicableReason === HEADING_REASON)) return "heading";
  return "requirement";
}

/**
 * Weergave van de hoofdstukken van de handboekindeling als kolom in de matrix (instelling van QHSE, voor iedereen):
 * "grey" = grijze hoofdstukkolom, "plain" = gewone kolom zoals in Excel, "hidden" = geen kolom (alleen de documenten).
 */
export type ChapterColumnMode = "grey" | "plain" | "hidden";
export const CHAPTER_COLUMN_MODES: { value: ChapterColumnMode; label: string }[] = [
  { value: "grey", label: "Grijze kolom" },
  { value: "plain", label: "Gewone kolom (zoals in Excel)" },
  { value: "hidden", label: "Niet tonen" },
];
export type RelationMatrixSettings = { chapterColumns: ChapterColumnMode };
export const RELATION_MATRIX_SETTINGS_KEY = "relationmatrix.settings";
export const DEFAULT_RELATION_MATRIX_SETTINGS: RelationMatrixSettings = { chapterColumns: "grey" };

export function parseRelationMatrixSettings(raw: string | null | undefined): RelationMatrixSettings {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<RelationMatrixSettings>) : {};
    const mode = CHAPTER_COLUMN_MODES.some((m) => m.value === v.chapterColumns) ? (v.chapterColumns as ChapterColumnMode) : "grey";
    return { chapterColumns: mode };
  } catch {
    return { ...DEFAULT_RELATION_MATRIX_SETTINGS };
  }
}
