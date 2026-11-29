import { prisma } from "@/lib/db";
import { describeSource, factorAt, factorDate, overlapFraction, type FactorRow } from "@/lib/co2";
import { loadFactors, loadFootprint, loadInventory } from "@/lib/co2-data";

/**
 * Verantwoording van de CO2-berekening voor de auditor: per verbruiksregel elke stap van de som, met de bron van
 * elk getal (verbruik, organisatiegrens, emissiefactor) en een controle dat de regels optellen tot de totalen
 * van de emissie-inventaris. Dezelfde gegevens voor de pagina /co2/berekening en het rekenbestand (CSV).
 */

export type CalcRecord = {
  id: string;
  periodStart: Date;
  periodEnd: Date;
  /** Hoeveelheid zoals ingevoerd/ingelezen (eenheid van de energiedrager). */
  quantity: number;
  organisation: string | null;
  /** Aandeel binnen de organisatiegrens (%). */
  boundaryPct: number;
  /** Deel van de verbruiksperiode dat in het verslagjaar valt (0–1). */
  fraction: number;
  /** Toegerekende hoeveelheid = hoeveelheid × grens × deel in periode. */
  allocated: number;
  /** Datum waarop de factor is bepaald (begin verbruik, of 1 januari). */
  factorDate: Date;
  factorKg: number | null;
  factorId: string | null;
  kg: number | null;
  source: string;
  description: string | null;
  location: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CalcStream = {
  key: string;
  carrierId: string;
  name: string;
  unit: string;
  scope: 1 | 2 | 3;
  quantity: number;
  allocated: number;
  kg: number;
  missing: number;
  records: CalcRecord[];
};

export async function loadCalculation(year: number) {
  const factors: FactorRow[] = await loadFactors();
  const [inv, fp] = await Promise.all([loadInventory(year), loadFootprint(year, "jaar", {}, factors)]);
  const ids = fp.rows.map((r) => r.id);
  const [extra, factorRecords, orgs, imports] = await Promise.all([
    prisma.energyConsumption.findMany({
      where: { id: { in: ids } },
      select: { id: true, externalRef: true, sourceRef: true, description: true, createdAt: true, updatedAt: true, createdBy: { select: { name: true } } },
    }),
    prisma.emissionFactor.findMany({ include: { carrier: { select: { name: true, unit: true } } } }),
    prisma.co2Organisation.findMany({ orderBy: { name: "asc" } }),
    prisma.auditLog.findMany({
      where: { summary: { startsWith: "CO2-dashboard ingelezen" } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { createdAt: true, summary: true, user: { select: { name: true } } },
    }),
  ]);
  const extraById = new Map(extra.map((e) => [e.id, e]));
  const factorByKey = new Map(factorRecords.map((f) => [`${f.carrierId}|${f.validFrom.getTime()}`, f]));

  const streams = new Map<string, CalcStream>();
  const usedFactorIds = new Set<string>();
  for (const r of fp.rows) {
    const c = r.c;
    const e = extraById.get(r.id);
    const fd = factorDate(c.periodStart, fp.range.start);
    const f = factorAt(factors, r.carrierId, fd);
    const rec = f ? factorByKey.get(`${r.carrierId}|${f.validFrom.getTime()}`) : undefined;
    if (rec) usedFactorIds.add(rec.id);
    const record: CalcRecord = {
      id: r.id,
      periodStart: c.periodStart,
      periodEnd: c.periodEnd,
      quantity: Number(c.quantity),
      organisation: c.organisation?.name ?? null,
      boundaryPct: c.organisation ? Number(c.organisation.boundaryPct) : 100,
      fraction: overlapFraction(c.periodStart, c.periodEnd, fp.range.start, fp.range.end),
      allocated: r.quantity,
      factorDate: fd,
      factorKg: r.factor,
      factorId: rec?.id ?? null,
      kg: r.kg,
      source: describeSource(e?.externalRef ?? null, e?.sourceRef ?? null),
      description: e?.description ?? null,
      location: c.location?.name ?? c.locationText ?? null,
      createdBy: e?.createdBy?.name ?? null,
      createdAt: e?.createdAt ?? c.createdAt,
      updatedAt: e?.updatedAt ?? c.updatedAt,
    };
    const key = `${r.carrierId}|${r.scope}`;
    const s =
      streams.get(key) ??
      ({
        key,
        carrierId: r.carrierId,
        name: c.carrier.name,
        unit: c.carrier.unit,
        scope: r.scope,
        quantity: 0,
        allocated: 0,
        kg: 0,
        missing: 0,
        records: [],
      } satisfies CalcStream);
    s.quantity += record.quantity;
    s.allocated += record.allocated;
    s.kg += record.kg ?? 0;
    if (record.kg === null) s.missing++;
    s.records.push(record);
    streams.set(key, s);
  }
  const list = [...streams.values()].sort((a, b) => a.scope - b.scope || a.name.localeCompare(b.name, "nl"));
  for (const s of list) s.records.sort((a, b) => a.periodStart.getTime() - b.periodStart.getTime());

  // Controle: de regels tellen op tot de totalen van de emissie-inventaris (per scope en in totaal).
  const sumScope = { 1: 0, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>;
  for (const s of list) sumScope[s.scope] += s.kg;
  const reconciliation = ([1, 2, 3] as const).map((sc) => ({
    scope: sc,
    records: sumScope[sc],
    inventory: inv.byScope[sc],
    ok: Math.abs(sumScope[sc] - inv.byScope[sc]) < 0.01,
  }));

  // Gebruikte emissiefactoren met bron en laatste wijziging (logboek).
  const used = factorRecords.filter((f) => usedFactorIds.has(f.id));
  const changes = used.length
    ? await prisma.auditLog.findMany({
        where: { entityType: "EmissionFactor", entityId: { in: used.map((f) => f.id) }, action: { in: ["CREATE", "UPDATE"] } },
        orderBy: { createdAt: "desc" },
        select: { entityId: true, createdAt: true, action: true, user: { select: { name: true } } },
      })
    : [];
  const lastChange = new Map<string, (typeof changes)[number]>();
  for (const ch of changes) if (ch.entityId && !lastChange.has(ch.entityId)) lastChange.set(ch.entityId, ch);
  const usedFactors = used
    .map((f) => ({
      id: f.id,
      carrierId: f.carrierId,
      carrier: f.carrier.name,
      unit: f.carrier.unit,
      wtw: Number(f.factor),
      ttw: f.ttw === null ? null : Number(f.ttw),
      validFrom: f.validFrom,
      source: f.source,
      notes: f.notes,
      createdAt: f.createdAt,
      lastChange: lastChange.get(f.id) ?? null,
    }))
    .sort((a, b) => a.carrier.localeCompare(b.carrier, "nl"));

  return {
    year,
    inv,
    range: fp.range,
    streams: list,
    reconciliation,
    reconciled: reconciliation.every((r) => r.ok),
    usedFactors,
    organisations: orgs.map((o) => ({ name: o.name, boundaryPct: Number(o.boundaryPct), active: o.active })),
    imports,
    recordCount: fp.rows.length,
    missingFactor: fp.missingFactor,
  };
}
