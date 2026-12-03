import { fromIndex, quarterLabel, type Quarter } from "@/lib/audit-program";

/**
 * Voorstel voor de planning van een cyclus van 3 jaar (puur, getest). Per audit van het programma:
 * - uiterlijk laatste audit + frequentie (de basis van een audit met onderdelen is het onderdeel dat het langst geleden is geaudit);
 * - jaarlijkse en externe audits houden hun ritme (zelfde kwartaal als vorige keer);
 * - audits met een ruimere frequentie (eens per cyclus) worden verdeeld over de rustigste kwartalen, de oudste eerst;
 * - nooit geaudit of te laat = zo snel mogelijk; al geplande of uitgevoerde audits in de cyclus tellen mee.
 * Niets wordt opgeslagen: QHSE accepteert het voorstel (dan worden de P's van de cyclus vervangen).
 */

export type ProposalItem = {
  id: string;
  label: string;
  external: boolean;
  frequencyMonths: number | null;
  /** Kwartaal-index (jaar×4 + kw−1) van de laatste uitgevoerde audit of van het zwakste onderdeel; null = nooit. */
  lastDone: number | null;
  /** Toelichting bij de basis, bijv. "onderdeel Betoncentrale Hengelo". */
  lastDoneNote?: string | null;
  /** Geplande of uitgevoerde audits (kwartaal-index) die al in de cyclus vallen. */
  fixed: number[];
  /** Kwartaal (1–4) waarin deze audit gewoonlijk valt, bijv. uit de huidige P's. */
  preferredQuarter?: number | null;
};

export type ProposalRow = { id: string; label: string; quarters: Quarter[]; kept: Quarter[]; reasons: string[] };
export type Proposal = { startYear: number; rows: ProposalRow[]; load: number[] /* per kwartaal van de cyclus, alleen intern */ };

export const CYCLE_QUARTERS = 12;

export function proposePlan(items: ProposalItem[], startYear: number, nowIndex: number): Proposal {
  const first = startYear * 4;
  const end = first + CYCLE_QUARTERS; // exclusief
  const earliest = Math.max(first, nowIndex);
  const load = Array.from({ length: CYCLE_QUARTERS }, () => 0);
  const addLoad = (q: number, external: boolean) => {
    if (!external && q >= first && q < end) load[q - first]++;
  };
  const step = (it: ProposalItem) => Math.max(1, Math.ceil((it.frequencyMonths ?? 0) / 3));

  // Al vastgelegde audits tellen mee in de werklast.
  for (const it of items) for (const q of it.fixed) addLoad(q, it.external);

  // Eerst het vaste ritme (jaarlijks/extern), daarna de ruime frequenties op volgorde van de oudste basis.
  const deadline = (it: ProposalItem) => (it.lastDone === null ? earliest + 3 : it.lastDone + step(it));
  const order = [...items].sort((a, b) => {
    const fa = a.external || step(a) <= 4 ? 0 : 1;
    const fb = b.external || step(b) <= 4 ? 0 : 1;
    return fa - fb || deadline(a) - deadline(b);
  });
  // Drukte van een kwartaal, met de drukte van dat jaar als tweede maat (zo worden audits ook over de jaren verdeeld).
  const busy = (x: number) => {
    const y = Math.floor((x - first) / 4);
    return load[x - first] * 100 + load.slice(y * 4, y * 4 + 4).reduce((a, b) => a + b, 0);
  };

  const rows = new Map<string, ProposalRow>();
  for (const it of order) {
    const row: ProposalRow = { id: it.id, label: it.label, quarters: [], kept: [], reasons: [] };
    rows.set(it.id, row);
    if (!it.frequencyMonths) {
      row.reasons.push("Periodiek (geen vaste frequentie): niet automatisch ingepland.");
      row.kept = it.fixed.map(fromIndex);
      continue;
    }
    const s = step(it);
    const rhythm = it.external || s <= 4;
    const fixed = [...it.fixed].sort((a, b) => a - b);
    const prefQ = it.preferredQuarter ?? (it.lastDone !== null ? (it.lastDone % 4) + 1 : null);
    let prev = it.lastDone;
    row.reasons.push(
      prev === null
        ? "Nog nooit geaudit."
        : `Laatst ${quarterLabel(fromIndex(prev))}${it.lastDoneNote ? ` (${it.lastDoneNote})` : ""}; frequentie ${it.frequencyMonths} maanden.`,
    );
    let guard = 0;
    while (guard++ < 40) {
      const due = prev === null ? earliest : prev + s;
      if (due >= end && fixed.every((f) => f <= (prev ?? -Infinity))) break;
      // Een al geplande/uitgevoerde audit vóór of op 'uiterlijk' telt als deze keer.
      const limit = prev === null ? end : due >= earliest ? due : earliest + s - 1;
      const done = fixed.find((f) => f > (prev ?? -Infinity) && f <= limit);
      if (done !== undefined) {
        row.kept.push(fromIndex(done));
        prev = done;
        continue;
      }
      if (due >= end) break;
      let q: number;
      if (due < earliest) {
        // Te laat of nooit: zo snel mogelijk, rustigste van de eerste twee kwartalen.
        const options = [earliest, earliest + 1].filter((x) => x < end);
        q = rhythm ? earliest : options.reduce((b, x) => (load[x - first] < load[b - first] ? x : b));
        row.reasons.push(
          prev === null
            ? `Zo snel mogelijk: ${quarterLabel(fromIndex(q))}.`
            : `Te laat (uiterlijk was ${quarterLabel(fromIndex(due))}): ${quarterLabel(fromIndex(q))}.`,
        );
      } else if (rhythm) {
        // Ritme: het kwartaal waarin hij uiterlijk moet; in het gewone kwartaal van deze audit als dat binnen het venster valt.
        q = due;
        if (prefQ) {
          const year = Math.floor(due / 4);
          const alt = year * 4 + (prefQ - 1);
          if (alt <= due && alt > (prev ?? -Infinity) && alt >= earliest) q = alt;
        }
        row.reasons.push(`${quarterLabel(fromIndex(q))}: ${it.external ? "extern, vast ritme" : "jaarlijks, zelfde kwartaal als gewoonlijk"}.`);
      } else {
        // Ruime frequentie: rustigste kwartaal (en jaar) tussen nu en uiterlijk; nooit geaudit = in het eerste jaar.
        const hi = prev === null ? earliest + 3 : due;
        const lo = Math.max(earliest, prev === null ? earliest : Math.max(due - s + 1, prev + 1));
        let best = lo;
        for (let x = lo; x <= hi && x < end; x++) if (busy(x) < busy(best)) best = x;
        q = best;
        row.reasons.push(
          prev === null
            ? `${quarterLabel(fromIndex(q))}: in het eerste jaar, rustigste kwartaal.`
            : `${quarterLabel(fromIndex(q))}: rustigste kwartaal vóór uiterlijk ${quarterLabel(fromIndex(due))}.`,
        );
      }
      row.quarters.push(fromIndex(q));
      addLoad(q, it.external);
      prev = q;
    }
    for (const f of fixed) if (!row.kept.some((k) => k.year * 4 + k.quarter - 1 === f) && f >= first && f < end) row.kept.push(fromIndex(f));
    if (row.kept.length) row.reasons.push(`Al vastgelegd: ${row.kept.map(quarterLabel).join(", ")}.`);
  }
  return { startYear, rows: items.map((it) => rows.get(it.id)!), load };
}
