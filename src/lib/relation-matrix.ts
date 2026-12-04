/**
 * Relatiematrix (Documentbeheer → Relatiematrix): per norm de normeisen (regels) tegen de documenten (kolommen) die ze
 * afdekken, zoals de relatietabellen in het handboek (bijv. "Relatiematrix SVMS-007"). De kruisjes zijn de gewone
 * koppelingen document ↔ normeis, dus ze tellen mee in de normdekking. Inlezen uit Excel: puur, getest in
 * relation-matrix.test.ts.
 */

export type MatrixCell = string | number | boolean | Date | null | undefined;

export type ParsedRelationMatrix = {
  /** Tekst linksboven (bijv. "SVMS-007 (slopen)"), om de norm voor te stellen. */
  normHint: string | null;
  requirements: { clause: string; title: string }[];
  documents: { number: string | null; title: string }[];
  /** [index in requirements, index in documents] */
  links: [number, number][];
  /** Kolommen met een kop maar zonder kruisje (niet ingelezen). */
  skippedColumns: string[];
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

/** Het vorige nummer op hetzelfde niveau: "2.4.2" → "2.4.1"; null bij "x.1" of geen nummer. */
function previousSibling(clause: string): string | null {
  const parts = clause.split(".");
  const last = Number(parts[parts.length - 1]);
  if (!Number.isInteger(last) || last <= 1) return null;
  parts[parts.length - 1] = String(last - 1);
  return parts.join(".");
}

/**
 * Leest een relatiematrix uit de cellen van één tabblad. Opbouw: een kopregel met de documentnamen vanaf de derde kolom
 * (linksboven mag de normnaam staan), eventueel direct daaronder een regel met de documentnummers (de eerste twee
 * cellen leeg), en daaronder per regel paragraaf | titel | kruisjes. Kolommen zonder kruisje worden overgeslagen. Staat
 * een paragraaf dubbel (tikfout), dan wordt het nummer uit de omliggende regels afgeleid als dat kan.
 */
export function parseRelationMatrix(rows: MatrixCell[][]): ParsedRelationMatrix | { error: string } {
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

  const columns: { col: number; title: string; number: string | null }[] = [];
  for (let c = 2; c < header.length; c++) {
    const title = text(header[c]);
    if (title) columns.push({ col: c, title: title.slice(0, 300), number: numberRow ? text(numberRow[c]) || null : null });
  }

  const warnings: string[] = [];
  const requirements: ParsedRelationMatrix["requirements"] = [];
  const marks: number[][] = [];
  const seen = new Set<string>();
  const dataRows = rows.slice(dataStart).filter((r) => clauseOf(r[0]));
  dataRows.forEach((r, i) => {
    let clause = clauseOf(r[0])!;
    const title = cleanTitle(text(r[1])) || clause;
    if (seen.has(clause)) {
      const following = dataRows.slice(i + 1).map((n) => clauseOf(n[0])!);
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
    marks.push(columns.map((c) => (isMark(r[c.col]) ? 1 : 0)));
  });
  if (!requirements.length) return { error: "Geen regels met een paragraafnummer in de eerste kolom gevonden." };

  const used = columns.map((_, ci) => marks.some((m) => m[ci]));
  const documents = columns.filter((_, ci) => used[ci]).map((c) => ({ number: c.number, title: c.title }));
  const docIndex = new Map<number, number>();
  columns.forEach((_, ci) => {
    if (used[ci]) docIndex.set(ci, docIndex.size);
  });
  const links: [number, number][] = [];
  marks.forEach((m, ri) => m.forEach((v, ci) => v && links.push([ri, docIndex.get(ci)!])));
  if (!links.length) return { error: "Geen kruisjes gevonden. Zet een x in de cel waar een document een paragraaf afdekt." };

  return {
    normHint: text(header[0]) || text(rows[0]?.[0]) || null,
    requirements,
    documents,
    links,
    skippedColumns: columns.filter((_, ci) => !used[ci]).map((c) => c.title),
    warnings,
  };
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
 * Bestaand document bij een kolom: zelfde nummer én titel, anders zelfde titel als de kolom of het document geen nummer
 * heeft. Hoofdletters en spaties tellen niet. Geen match = nieuw document.
 */
export function matchDocument<D extends { id: string; documentNumber: string | null; title: string }>(
  col: { number: string | null; title: string },
  docs: D[],
): D | null {
  const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const t = norm(col.title);
  const n = norm(col.number);
  return (
    (n && docs.find((d) => norm(d.documentNumber) === n && norm(d.title) === t)) ||
    docs.find((d) => norm(d.title) === t && (!n || !norm(d.documentNumber))) ||
    null
  );
}
