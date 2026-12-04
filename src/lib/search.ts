/**
 * Zoeken door de hele app (`/zoeken`): pure hulpfuncties (getest in search.test.ts).
 * Elk woord moet voorkomen (in een van de velden); een code als "#12", "R-003", "W-001", "M-004", "AU-002/1",
 * "MA-010" of "D-002" zoekt daarnaast op het nummer van dat soort.
 */

export type SearchKind =
  | "action"
  | "risk"
  | "legal"
  | "report"
  | "audit"
  | "finding"
  | "aspect"
  | "objective"
  | "document"
  | "supplier"
  | "requirement"
  | "evidence"
  | "matrix"
  | "process";

export const MIN_QUERY = 2;
export const MAX_PER_KIND = 25;

/** Woorden uit de zoekvraag (zonder lege, max. 8, aanhalingstekens houden een zinsdeel bij elkaar). */
export function searchTerms(q: string): string[] {
  const out: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q.trim()))) {
    const t = (m[1] ?? m[2]).trim();
    if (t.length) out.push(t);
  }
  return [...new Set(out)].slice(0, 8);
}

export type CodeQuery = { kind: SearchKind; number: number; sub?: number; riskType?: "RISK" | "OPPORTUNITY" };

/** Herkent een code van de app in (een woord van) de zoekvraag. */
export function parseCode(term: string): CodeQuery | null {
  const t = term.trim().toUpperCase();
  let m = /^#(\d{1,6})$/.exec(t);
  if (m) return { kind: "action", number: Number(m[1]) };
  m = /^AU-?(\d{1,5})\/(\d{1,4})$/.exec(t);
  if (m) return { kind: "finding", number: Number(m[1]), sub: Number(m[2]) };
  m = /^(AU|MA|R|K|W|M|D)-(\d{1,5})$/.exec(t);
  if (!m) return null;
  const number = Number(m[2]);
  switch (m[1]) {
    case "AU":
      return { kind: "audit", number };
    case "MA":
      return { kind: "aspect", number };
    case "R":
      return { kind: "risk", number, riskType: "RISK" };
    case "K":
      return { kind: "risk", number, riskType: "OPPORTUNITY" };
    case "W":
      return { kind: "legal", number };
    case "M":
      return { kind: "report", number };
    case "D":
      return { kind: "objective", number };
  }
  return null;
}

/** Waar `where` voor Prisma: elk woord in een van de velden (hoofdletterongevoelig). */
export function termsWhere(terms: string[], fields: string[]): { AND: { OR: Record<string, unknown>[] }[] } {
  return {
    AND: terms.map((t) => ({ OR: fields.map((f) => nested(f, { contains: t, mode: "insensitive" })) })),
  };
}

/** "audit.title" → { audit: { title: … } } */
function nested(path: string, value: unknown): Record<string, unknown> {
  const parts = path.split(".");
  let out: unknown = value;
  for (let i = parts.length - 1; i >= 0; i--) out = { [parts[i]]: out };
  return out as Record<string, unknown>;
}

/** Stukje tekst rond het eerste gevonden woord, voor onder het resultaat. */
export function snippet(text: string | null | undefined, terms: string[], width = 160): string {
  if (!text) return "";
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\*\*|__|\[([^\]]*)\]\([^)]*\)/g, (_m, link) => link ?? "")
    .replace(/^#+\s|^[-•]\s/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= width) return plain;
  const lower = plain.toLowerCase();
  const hits = terms.map((t) => lower.indexOf(t.toLowerCase())).filter((i) => i >= 0);
  const at = hits.length ? Math.min(...hits) : 0;
  const start = Math.max(0, Math.min(at - Math.floor(width / 3), plain.length - width));
  return `${start > 0 ? "…" : ""}${plain.slice(start, start + width).trim()}${start + width < plain.length ? "…" : ""}`;
}

/** Delen van een tekst met de gevonden woorden gemarkeerd (voor <mark>). */
export function highlightParts(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const words = terms.filter((t) => t.length > 0).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length || !text) return [{ text, hit: false }];
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return text
    .split(re)
    .filter((p) => p.length)
    .map((p) => ({ text: p, hit: words.some((w) => new RegExp(`^${w}$`, "i").test(p)) }));
}
