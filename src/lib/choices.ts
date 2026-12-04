import { cache } from "react";
import { prisma } from "@/lib/db";
import { CHOICE_LISTS, choiceListDef, type ChoiceListKey } from "@/lib/choice-lists";

/**
 * Keuzelijsten uit de database (Stamgegevens → Keuzelijsten). Zonder opties gelden de standaardwaarden.
 * Per lijst ook waar de waarde staat (`CHOICE_FIELDS`), voor "in gebruik" en hernoemen.
 */

/** Waar de waarde van een lijst wordt opgeslagen (model + veld). */
export const CHOICE_FIELDS: Record<
  ChoiceListKey,
  { model: "report" | "risk" | "legalRequirement" | "location" | "reviewDocument"; field: string; required?: true }
> = {
  accidentCategory: { model: "report", field: "accidentCategory" },
  injury: { model: "report", field: "injury" },
  rootCauseMethod: { model: "report", field: "rootCauseMethod" },
  causeCategory: { model: "report", field: "causeCategory" },
  riskOrigin: { model: "risk", field: "origin" },
  riskTheme: { model: "risk", field: "theme" },
  legalTheme: { model: "legalRequirement", field: "theme" },
  regulationType: { model: "legalRequirement", field: "regulationType" },
  locationKind: { model: "location", field: "kind" },
  reviewDocumentKind: { model: "reviewDocument", field: "kind", required: true },
};

/** Alle opties (ook verborgen) per lijst, op volgorde. Eén keer per verzoek. */
export const loadChoiceOptions = cache(async () => {
  const rows = await prisma.choiceOption.findMany({ orderBy: [{ list: "asc" }, { sortOrder: "asc" }, { label: "asc" }] });
  const byList = new Map<string, typeof rows>();
  for (const r of rows) byList.set(r.list, [...(byList.get(r.list) ?? []), r]);
  return byList;
});

/** Actieve keuzes van een lijst (labels), of de standaardwaarden als de lijst nog leeg is. */
export async function getChoices(key: ChoiceListKey): Promise<string[]> {
  const rows = (await loadChoiceOptions()).get(key);
  if (!rows?.length) return [...(choiceListDef(key)?.defaults ?? [])];
  return rows.filter((r) => r.active).map((r) => r.label);
}

/** Meerdere lijsten tegelijk (voor een formulier). */
export async function getChoiceMap<K extends ChoiceListKey>(keys: readonly K[]): Promise<Record<K, string[]>> {
  const out = {} as Record<K, string[]>;
  for (const k of keys) out[k] = await getChoices(k);
  return out;
}

/** Aantal records per waarde (voor "in gebruik", verwijderen en "overnemen in de lijst"). */
export async function usedValues(key: ChoiceListKey): Promise<Map<string, number>> {
  const { model, field, required } = CHOICE_FIELDS[key];
  // groupBy per model; het veld is een vaste naam uit CHOICE_FIELDS (geen invoer van buiten).
  const delegate = prisma[model] as unknown as {
    groupBy: (args: { by: string[]; _count: { _all: true }; where: Record<string, unknown> }) => Promise<Record<string, unknown>[]>;
  };
  const rows = await delegate.groupBy({ by: [field], _count: { _all: true }, where: required ? {} : { [field]: { not: null } } });
  const out = new Map<string, number>();
  for (const r of rows) {
    const v = String(r[field] ?? "").trim();
    if (v) out.set(v, (out.get(v) ?? 0) + ((r._count as { _all: number })._all ?? 0));
  }
  return out;
}

/** Waarde in alle records hernoemen (bij hernoemen van een optie). Geeft het aantal gewijzigde records. */
export async function renameUsedValue(key: ChoiceListKey, from: string, to: string): Promise<number> {
  const { model, field } = CHOICE_FIELDS[key];
  const delegate = prisma[model] as unknown as {
    updateMany: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
  };
  const r = await delegate.updateMany({ where: { [field]: from }, data: { [field]: to } });
  return r.count;
}

/** Standaardwaarden één keer in de database zetten voor lijsten die nog leeg zijn (seed, of bij de eerste wijziging). */
export async function ensureChoiceDefaults(key?: ChoiceListKey): Promise<void> {
  for (const def of CHOICE_LISTS) {
    if (key && def.key !== key) continue;
    if (await prisma.choiceOption.count({ where: { list: def.key } })) continue;
    if (!def.defaults.length) continue;
    await prisma.choiceOption.createMany({
      data: def.defaults.map((label, i) => ({ list: def.key, label, sortOrder: (i + 1) * 10 })),
      skipDuplicates: true,
    });
  }
}
