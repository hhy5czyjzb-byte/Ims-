/**
 * Bestanden van een directiebeoordeling in SharePoint (presentatie, notulen, verslag, bijlagen): per beoordeling
 * meerdere links. Het bestand zelf blijft in SharePoint. Puur en getest.
 */

import { choiceListDef } from "./choice-lists";

/** Standaardsoorten (de keuzelijst "Soort bestand" in Stamgegevens → Keuzelijsten; daar aan te passen). */
export const REVIEW_DOCUMENT_KINDS: readonly string[] = choiceListDef("reviewDocumentKind")?.defaults ?? [];

type Sortable = { kind: string; sortOrder: number; createdAt: Date };

/**
 * Volgorde van de bestanden: eerst op soort volgens de keuzelijst (`kinds`; onbekende soorten daarna, op naam), dan in
 * de volgorde van toevoegen.
 */
export function reviewDocumentComparator(kinds: readonly string[] = REVIEW_DOCUMENT_KINDS) {
  const rank = (k: string) => {
    const i = kinds.findIndex((x) => x.toLowerCase() === k.trim().toLowerCase());
    return i < 0 ? kinds.length : i;
  };
  return (a: Sortable, b: Sortable): number =>
    rank(a.kind) - rank(b.kind) || a.kind.localeCompare(b.kind, "nl") || a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime();
}

export const compareReviewDocuments = reviewDocumentComparator();

/** Foutmelding bij een ongeldige link (alleen https), anders null. */
export function reviewDocumentUrlProblem(url: string): string | null {
  const v = url.trim();
  if (!v) return "Vul de link naar het bestand in SharePoint in.";
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return "Gebruik een https-link (kopieer de link uit SharePoint).";
    return null;
  } catch {
    return "Dit is geen geldige link. Kopieer de link uit SharePoint (Delen → Link kopiëren).";
  }
}

/** Titel uit de link als je geen titel invult: de bestandsnaam zonder extensie, bijv. ".../Managementreview%202025.pptx" → "Managementreview 2025". */
export function titleFromUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    const file = u.searchParams.get("file") ?? u.pathname.split("/").filter(Boolean).pop() ?? "";
    const name = decodeURIComponent(file)
      .replace(/\.(pptx?|docx?|xlsx?|pdf|msg|txt)$/i, "")
      .replace(/[_+]+/g, " ")
      .trim();
    // Deellinks van SharePoint (/:p:/s/…/EaBc…) hebben geen leesbare naam.
    if (!name || /^[A-Za-z0-9_-]{20,}$/.test(name) || /^:[a-z]:$/.test(name)) return "";
    return name.slice(0, 300);
  } catch {
    return "";
  }
}
