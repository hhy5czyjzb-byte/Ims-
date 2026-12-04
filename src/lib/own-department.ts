import { FILTER_SEPARATOR, filterValues } from "./filter-values";

/**
 * Eigen afdeling (Stamgegevens → Gebruikers → persoon): lijsten met een filter op bedrijfsonderdeel (acties, risico's,
 * wet- en regelgeving, doelstellingen, meldingen) tonen standaard alleen de eigen bedrijfsonderdelen plus wat
 * bedrijfsbreed is (geen bedrijfsonderdeel). "Alles tonen" = `?discipline=alle`. Puur, getest in own-department.test.ts.
 */

/** Filterwaarde voor "bedrijfsbreed / geen bedrijfsonderdeel". */
export const NO_DISCIPLINE = "groep";
/** Filterwaarde om de standaard van de eigen afdeling uit te zetten. */
export const ALL_DISCIPLINES = "alle";

export const NO_DISCIPLINE_OPTION = { value: NO_DISCIPLINE, label: "Bedrijfsbreed (geen onderdeel)" };

export type OwnDepartment = { applied: boolean; ids: string[] };

/**
 * Zoekparameters met de eigen afdeling als standaard: alleen als de parameter `discipline` helemaal ontbreekt en de
 * persoon bedrijfsonderdelen heeft. Een lege keuze (`?discipline=`) of `alle` = alles.
 */
export function withOwnDepartment<T extends { discipline?: string }>(sp: T, ownIds: string[]): { sp: T; own: OwnDepartment } {
  if (sp.discipline === undefined && ownIds.length) {
    return { sp: { ...sp, discipline: [...ownIds, NO_DISCIPLINE].join(FILTER_SEPARATOR) }, own: { applied: true, ids: ownIds } };
  }
  if (sp.discipline === ALL_DISCIPLINES) return { sp: { ...sp, discipline: "" }, own: { applied: false, ids: ownIds } };
  return { sp, own: { applied: false, ids: ownIds } };
}

/** Voorwaarde voor een veld `disciplineId`: gekozen onderdelen, en/of zonder onderdeel bij "groep". Null = geen filter. */
export function disciplineIdWhere(value: string | undefined): { disciplineId: { in: string[] } | null } | { OR: object[] } | null {
  const values = filterValues(value).filter((v) => v !== ALL_DISCIPLINES);
  if (!values.length) return null;
  const ids = values.filter((v) => v !== NO_DISCIPLINE);
  const none = values.includes(NO_DISCIPLINE);
  if (none && ids.length) return { OR: [{ disciplineId: { in: ids } }, { disciplineId: null }] };
  if (none) return { disciplineId: null };
  return { disciplineId: { in: ids } };
}

/** Idem voor een veel-op-veel-relatie (risico's: `disciplines`, leeg = groep). */
export function disciplinesRelationWhere(value: string | undefined): object | null {
  const values = filterValues(value).filter((v) => v !== ALL_DISCIPLINES);
  if (!values.length) return null;
  const ids = values.filter((v) => v !== NO_DISCIPLINE);
  const none = values.includes(NO_DISCIPLINE);
  const some = { disciplines: { some: { id: { in: ids } } } };
  const empty = { disciplines: { none: {} } };
  if (none && ids.length) return { OR: [some, empty] };
  return none ? empty : some;
}
