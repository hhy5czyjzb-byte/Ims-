/**
 * Normparagrafen 'niet van toepassing' (bijv. ISO 9001 8.3 als er geen ontwerp en ontwikkeling is): een eis is niet van
 * toepassing als hij zelf of een bovenliggende eis zo is gemarkeerd. Zulke eisen tellen niet mee in de dekking, de
 * auditplanning, de gaten en bij het vullen van checklists. Puur, getest in applicability.test.ts.
 */
export function notApplicableSet(reqs: { id: string; parentId: string | null; notApplicable: boolean }[]): Set<string> {
  const byId = new Map(reqs.map((r) => [r.id, r]));
  const out = new Set<string>();
  for (const r of reqs) {
    let cur: typeof r | undefined = r;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      if (cur.notApplicable) {
        out.add(r.id);
        break;
      }
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  return out;
}

/** De reden van de eis zelf of, bij een onderliggende eis, van de bovenliggende eis die niet van toepassing is. */
export function notApplicableReason(
  reqs: { id: string; parentId: string | null; notApplicable: boolean; notApplicableReason: string | null; clause: string }[],
  id: string,
): string | null {
  const byId = new Map(reqs.map((r) => [r.id, r]));
  let cur = byId.get(id);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    if (cur.notApplicable)
      return cur.id === id ? (cur.notApplicableReason ?? "Niet van toepassing") : `Via ${cur.clause}: ${cur.notApplicableReason ?? "niet van toepassing"}`;
    seen.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return null;
}
