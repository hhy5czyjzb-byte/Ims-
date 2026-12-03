import type { DocRef } from "@/lib/checklist-doc-import";

/**
 * Getoetste paragrafen uit een auditrapport (referentiekolommen 9 / 14 / VCA) koppelen aan de normeisen in de app. Een
 * hoofdstuk ("10", uit "H10") of een paragraaf met onderliggende eisen ("7.1") telt voor de paragraaf zelf én alle
 * onderliggende eisen. Bestaat een nummer niet, dan wordt de dichtstbijzijnde bovenliggende eis gebruikt (8.5.2 → 8.5).
 * Puur, getest in doc-coverage.test.ts.
 */

export type NormLite = { id: string; code: string; active?: boolean };
export type ReqLite = { id: string; normId: string; clause: string; parentId: string | null };

/** De norm in de app bij een referentiekolom. */
export function normForRef(ref: DocRef["norm"], norms: NormLite[]): NormLite | undefined {
  if (ref === "VCA") return norms.find((n) => /vca/i.test(n.code) && n.active !== false) ?? norms.find((n) => /vca/i.test(n.code));
  const digits = ref === "ISO 9001" ? "9001" : "14001";
  const key = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
  return (
    norms.find((n) => key(n.code) === key(ref)) ??
    norms.find((n) => new RegExp(`(^|\\D)${digits}(\\D|$)`).test(n.code) && n.active !== false) ??
    norms.find((n) => new RegExp(`(^|\\D)${digits}(\\D|$)`).test(n.code))
  );
}

export function matchRefs(
  refs: DocRef[],
  norms: NormLite[],
  reqs: ReqLite[],
): { matched: { ref: DocRef; ids: string[] }[]; missing: DocRef[]; normIds: string[] } {
  const children = new Map<string, string[]>();
  for (const r of reqs) if (r.parentId) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r.id]);
  const withDescendants = (id: string) => {
    const out: string[] = [];
    const walk = (x: string) => {
      if (out.includes(x)) return;
      out.push(x);
      for (const c of children.get(x) ?? []) walk(c);
    };
    walk(id);
    return out;
  };
  const matched: { ref: DocRef; ids: string[] }[] = [];
  const missing: DocRef[] = [];
  const normIds = new Set<string>();
  for (const ref of refs) {
    const norm = normForRef(ref.norm, norms);
    if (!norm) {
      missing.push(ref);
      continue;
    }
    const own = reqs.filter((r) => r.normId === norm.id);
    const parts = ref.clause.split(".");
    let req: ReqLite | undefined;
    for (let n = parts.length; n > 0 && !req; n--) req = own.find((r) => r.clause === parts.slice(0, n).join("."));
    if (!req) {
      missing.push(ref);
      continue;
    }
    normIds.add(norm.id);
    matched.push({ ref, ids: withDescendants(req.id) });
  }
  return { matched, missing, normIds: [...normIds] };
}
