import type { AuditStatus, AuditType } from "@prisma/client";
import { openMarks, type Quarter } from "@/lib/audit-program";

/**
 * "Aantal audits per jaar" per blok van het auditprogramma (puur, getest). Een audit telt mee bij het blok van:
 * 1. de audit(s) van het programma waaraan hij gekoppeld is;
 * 2. anders de audit van het programma met dat auditnummer bij een onderdeel (laatst geaudit) of bij "laatst uitgevoerd";
 * 3. anders het blok met dezelfde soort (intern/extern) waarvan de normen overeenkomen met de normen van de audit.
 * Zo tellen uitgevoerde audits die (bewust) niet aan een regel hangen, zoals de proces-/locatieaudits van 2025, toch mee.
 * Een audit vervangt de dichtstbijzijnde P in hetzelfde jaar (zoals in de weergave).
 */

export type YcItem = { id: string; group: string; kind: AuditType; norms: string | null; marks: Quarter[]; codes: string[] };
export type YcAudit = { id: string; code: string | null; type: AuditType; status: AuditStatus; quarter: Quarter; normCodes: string[]; itemIds: string[] };

/** Herkenbare delen van een normnaam: nummers (9001, 2000, 007) en woorden als VCA, CO2, SVMS, asbest. */
export function normKeys(text: string): string[] {
  const t = text.toLowerCase();
  const keys = new Set(t.match(/\d{3,5}/g) ?? []);
  for (const w of ["vca", "co2", "svms", "asbest", "scl"]) if (t.includes(w)) keys.add(w);
  return [...keys];
}

const external = (k: AuditType) => k !== "INTERNAL";

export function yearCounts(items: YcItem[], audits: YcAudit[], years: number[]) {
  const groups = [...new Set(items.map((i) => i.group))];
  type Hit = { audit: YcAudit; itemIds: string[] };
  const byGroup = new Map<string, Hit[]>(groups.map((g) => [g, []]));
  const loose = new Map<string, YcAudit[]>(groups.map((g) => [g, []])); // via de normen (regel 3)
  for (const a of audits) {
    if (a.status === "CANCELLED") continue;
    let its = items.filter((i) => a.itemIds.includes(i.id));
    if (!its.length && a.code) its = items.filter((i) => i.codes.includes(a.code!));
    if (its.length) {
      for (const g of new Set(its.map((i) => i.group))) byGroup.get(g)!.push({ audit: a, itemIds: its.filter((i) => i.group === g).map((i) => i.id) });
      continue;
    }
    const keys = new Set(a.normCodes.flatMap(normKeys));
    const g = groups.find((g) => items.some((i) => i.group === g && external(i.kind) === external(a.type) && normKeys(i.norms ?? "").some((k) => keys.has(k))));
    if (g) {
      byGroup.get(g)!.push({ audit: a, itemIds: [] });
      loose.get(g)!.push(a);
    }
  }
  return groups.map((g) => {
    const hits = byGroup.get(g)!;
    const open = items
      .filter((i) => i.group === g)
      .flatMap((i) =>
        openMarks(
          i.marks,
          hits.filter((h) => h.itemIds.includes(i.id)).map((h) => h.audit.quarter),
        ),
      );
    return {
      group: g,
      counts: years.map((y) => {
        const inYear = hits.filter((h) => h.audit.quarter.year === y);
        const ids = new Set(inYear.map((h) => h.audit.id));
        const done = new Set(inYear.filter((h) => h.audit.status === "COMPLETED").map((h) => h.audit.id)).size;
        const looseN = loose.get(g)!.filter((a) => a.quarter.year === y).length;
        const marks = Math.max(0, open.filter((m) => m.year === y).length - looseN);
        return { total: ids.size + marks, done };
      }),
    };
  });
}
