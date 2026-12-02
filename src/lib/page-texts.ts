/**
 * Eigen teksten per pagina (de toelichting onder de paginatitel), in te stellen door QHSE. Opgeslagen in AppSetting
 * `page.texts` als { paginapatroon: tekst }. Het patroon is het pad met ids vervangen door "[id]", zodat één tekst geldt
 * voor alle detailpagina's van hetzelfde soort (bijv. /audits/[id]).
 */

export const PAGE_TEXTS_KEY = "page.texts";

const ID_SEGMENT = /^(c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

/** "/audits/cmx3u3flq003a7dny9exefada/bevindingen/cmx…" → "/audits/[id]/bevindingen/[id]". */
export function pagePattern(path: string): string {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return clean
    .split("/")
    .map((seg) => (ID_SEGMENT.test(seg) ? "[id]" : seg))
    .join("/");
}

export function parsePageTexts(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== ""));
  } catch {
    return {};
  }
}
