/**
 * Normdekking van het auditprogramma: per paragraaf wat de uitgevoerde audits hebben getoetst en waar hij in het
 * programma terugkomt. Een paragraaf telt als getoetst als hij zelf of een onderliggende eis is getoetst. Puur, getest
 * in program-coverage.test.ts.
 */

/** Per eis de eis zelf en alle onderliggende eisen. */
export function descendantMap(reqs: { id: string; parentId: string | null }[]): Map<string, Set<string>> {
  const children = new Map<string, string[]>();
  for (const r of reqs) if (r.parentId) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r.id]);
  const out = new Map<string, Set<string>>();
  const walk = (id: string, set: Set<string>, seen: Set<string>) => {
    if (seen.has(id)) return;
    seen.add(id);
    set.add(id);
    for (const c of children.get(id) ?? []) walk(c, set, seen);
  };
  for (const r of reqs) {
    const set = new Set<string>();
    walk(r.id, set, new Set());
    out.set(r.id, set);
  }
  return out;
}

export type CoverageRowState = { executed: number; planned: number; yearly: boolean };

/** Totalen zoals bovenaan het tabblad Normdekking. */
export function coverageTotals(rows: CoverageRowState[]) {
  const total = rows.length;
  const executed = rows.filter((r) => r.executed > 0).length;
  const planned = rows.filter((r) => r.planned > 0).length;
  return {
    total,
    executed,
    notExecuted: total - executed,
    planned,
    gaps: total - planned,
    yearly: rows.filter((r) => r.yearly).length,
    pctExecuted: total ? Math.round((executed / total) * 100) : 0,
    pctPlanned: total ? Math.round((planned / total) * 100) : 0,
  };
}

/** Sorteren op paragraafnummer (4.1 < 4.10 < 5.1), los van het niveau. */
export function compareClause(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (d) return d;
  }
  return 0;
}
