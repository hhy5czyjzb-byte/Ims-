/**
 * Documenten met elkaar vergelijken: voor het koppelen van een kolom uit de relatiematrix (een document zonder link,
 * aangemaakt bij het inlezen) aan een document dat al in Documentbeheer staat, en voor het herkennen van bestaande
 * documenten bij het inlezen. Puur en getest.
 */

export type MatchableDoc = { id: string; documentNumber: string | null; title: string };

const STOPWORDS = new Set(["de", "het", "een", "en", "van", "voor", "in", "op", "met", "te", "the", "of", "and"]);
const EXTENSION = /\.(docx?|xlsx?|xlsm|pptx?|pdf|txt|vsdx?|msg)$/i;
/** Documentnummer vooraan in een titel, bijv. "1.3.3b Relatiematrix" of "PR-09 Inkoop". */
const LEADING_NUMBER = /^((?:[A-Za-z]{1,4}[-_ ]?)?\d+(?:[._-]\d+)*[a-z]?)[\s_–-]+(?=\S)/;

export function normalizeNumber(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/[\s_]+/g, "")
    .replace(/[.-]+$/, "")
    .trim();
}

/** Titel en nummer uit elkaar halen: een nummer vooraan in de titel telt als documentnummer als dat ontbreekt. */
export function splitDoc(d: { documentNumber: string | null; title: string }): { number: string; title: string } {
  let title = d.title.trim().replace(EXTENSION, "");
  let number = normalizeNumber(d.documentNumber);
  const m = title.match(LEADING_NUMBER);
  if (m && /\d/.test(m[1])) {
    if (!number) number = normalizeNumber(m[1]);
    if (normalizeNumber(m[1]) === number) title = title.slice(m[0].length);
  }
  return { number, title: normalizeTitle(title) };
}

export function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(EXTENSION, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9&+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(s: string): Set<string> {
  return new Set(s.split(" ").filter((w) => w.length >= 2 && !STOPWORDS.has(w)));
}

/** Overeenkomst van twee (genormaliseerde) titels, 0 … 1. */
export function titleSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 4 && (` ${long} `.includes(` ${short} `) || long.startsWith(short))) return 0.8;
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common++;
  return (2 * common) / (wa.size + wb.size);
}

/**
 * Score 0 … 100: titel telt voor 60, een gelijk documentnummer voor 40; een ánder nummer kost 30 punten.
 * Zelfde titel en nummer = 100, zelfde titel zonder nummer = 60, alleen hetzelfde nummer = 40.
 */
export function documentScore(a: { documentNumber: string | null; title: string }, b: { documentNumber: string | null; title: string }): number {
  const x = splitDoc(a);
  const y = splitDoc(b);
  const t = titleSimilarity(x.title, y.title);
  const num = x.number && y.number ? (x.number === y.number ? 40 : -30) : 0;
  return Math.max(0, Math.min(100, Math.round(t * 60 + num)));
}

/** Voorstellen voor een document: de best passende andere documenten (score ≥ `min`), hoogste eerst. */
export function suggestDocuments<D extends MatchableDoc>(source: MatchableDoc, docs: D[], limit = 8, min = 25): (D & { score: number })[] {
  return docs
    .filter((d) => d.id !== source.id)
    .map((d) => ({ ...d, score: documentScore(source, d) }))
    .filter((d) => d.score >= min)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "nl"))
    .slice(0, limit);
}

/**
 * Hetzelfde document (voor het inlezen): de beste met score ≥ 60, maar alleen als die duidelijk de beste is
 * (anders liever een nieuw document dat je daarna koppelt dan een verkeerde koppeling).
 */
export function bestMatch<D extends MatchableDoc>(col: { number: string | null; title: string }, docs: D[]): D | null {
  const source = { id: "", documentNumber: col.number, title: col.title };
  const scored = docs.map((d) => ({ d, s: documentScore(source, d) })).sort((a, b) => b.s - a.s);
  const [first, second] = scored;
  if (!first || first.s < 60) return null;
  if (second && second.s === first.s) return null;
  return first.d;
}
