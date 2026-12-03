/**
 * Filters met meerdere keuzes (keuzelijst met vinkjes, `MultiSelect`): de gekozen waarden staan in één parameter,
 * gescheiden door "|" (bijv. `?status=COMPLIANT|PARTIAL`). Eén waarde (oude links, `?toetsing=verlopen`) werkt gewoon.
 * Binnen één filter geldt OF (een van de keuzes), tussen filters EN.
 */
export const FILTER_SEPARATOR = "|";

/** Gekozen waarden van een filter (leeg = geen filter). Ook herhaalde parameters (`?a=x&a=y`) worden gelezen. */
export function filterValues(v: string | string[] | null | undefined): string[] {
  const raw = Array.isArray(v) ? v : v ? [v] : [];
  return [
    ...new Set(
      raw
        .flatMap((x) => x.split(FILTER_SEPARATOR))
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}

/** Alleen de waarden die in de lijst voorkomen (bijv. de sleutels van een labeltabel). */
export function enumValues<T extends string>(v: string | string[] | null | undefined, allowed: Record<T, unknown> | readonly T[]): T[] {
  const ok = (x: string): x is T => (Array.isArray(allowed) ? (allowed as readonly string[]).includes(x) : x in (allowed as object));
  return filterValues(v).filter(ok);
}

/** Keuzes samenvoegen tot één filter: niets = null, één = die voorwaarde, meer = OR. */
export function anyOf<W extends object>(parts: (W | null | undefined | false)[]): W | null {
  const list = parts.filter((p): p is W => !!p);
  if (!list.length) return null;
  return list.length === 1 ? list[0] : ({ OR: list } as unknown as W);
}

/** Is deze waarde gekozen? (voor filters die in code worden toegepast) */
export function hasValue(v: string | null | undefined, value: string): boolean {
  return filterValues(v).includes(value);
}

/** Past een waarde bij het filter? Geen keuze = alles past. */
export function matchesAny(v: string | null | undefined, value: string | null | undefined): boolean {
  const list = filterValues(v);
  return !list.length || (!!value && list.includes(value));
}

/** Waarden weer als parameter (voor links). */
export function joinFilter(values: string[]): string {
  return values.join(FILTER_SEPARATOR);
}
