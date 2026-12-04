import { addMonths } from "./compliance";

/**
 * Revisie van documenten (Documentbeheer). De revisiedatum van een document is de datum waarop het voor het laatst is
 * herzien; de volgende revisie = revisiedatum + de revisietermijn uit Stamgegevens → Documenten (standaard 12 maanden).
 * Puur, getest in document-review.test.ts.
 */

export const DOCUMENT_SETTINGS_KEY = "documents.settings";
export const DEFAULT_REVIEW_MONTHS = 12;
export const MIN_REVIEW_MONTHS = 1;
export const MAX_REVIEW_MONTHS = 60;
/** "Binnenkort" = de volgende revisie valt binnen zoveel dagen. */
export const REVIEW_SOON_DAYS = 30;

export type DocumentSettings = { reviewMonths: number };

export function parseDocumentSettings(value: string | null | undefined): DocumentSettings {
  try {
    const raw = JSON.parse(value ?? "{}") as { reviewMonths?: unknown };
    const n = Number(raw.reviewMonths);
    if (Number.isInteger(n) && n >= MIN_REVIEW_MONTHS && n <= MAX_REVIEW_MONTHS) return { reviewMonths: n };
  } catch {
    // Onleesbaar: standaard.
  }
  return { reviewMonths: DEFAULT_REVIEW_MONTHS };
}

export function nextRevision(revisionDate: Date | null | undefined, reviewMonths: number): Date | null {
  return revisionDate ? addMonths(revisionDate, reviewMonths) : null;
}

export type RevisionState = "overdue" | "soon" | "ok" | "none";

export const REVISION_STATE_LABEL: Record<RevisionState, string> = {
  overdue: "Revisie verlopen",
  soon: "Revisie binnenkort",
  ok: "Actueel",
  none: "Geen revisiedatum",
};

function day(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Verlopen als de volgende revisie vóór vandaag ligt; binnenkort als hij binnen 30 dagen valt. */
export function revisionState(next: Date | null, today: Date): RevisionState {
  if (!next) return "none";
  const days = Math.round((day(next) - day(today)) / 86_400_000);
  if (days < 0) return "overdue";
  if (days <= REVIEW_SOON_DAYS) return "soon";
  return "ok";
}

/**
 * Voor een databasefilter: documenten met een revisiedatum op of vóór deze datum zijn verlopen of binnen `days` dagen
 * aan revisie toe (revisiedatum + termijn ≤ vandaag + days).
 */
export function revisionDueCutoff(today: Date, reviewMonths: number, days = REVIEW_SOON_DAYS): Date {
  const until = new Date(day(today) + days * 86_400_000);
  return addMonths(until, -reviewMonths);
}
