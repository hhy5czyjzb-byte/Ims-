import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { CHOICE_LISTS, choiceListDef } from "@/lib/choice-lists";
import { ensureChoiceDefaults, loadChoiceOptions, usedValues } from "@/lib/choices";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { BeheerNav } from "../beheer-nav";
import { addChoiceOption, adoptUsedChoices, deleteChoiceOption, moveChoiceOption, updateChoiceOption } from "../actions";
import { ActionButton } from "@/components/action-button";

export const metadata = { title: "Keuzelijsten" };

/**
 * Keuzelijsten in Stamgegevens: QHSE beheert de keuzes in formulieren (categorie ongeval, letsel, oorzaakcategorie,
 * thema's, soort vestiging, …). Hernoemen werkt door in de bestaande records; verwijderen kan alleen als een optie
 * nergens wordt gebruikt, anders verbergen.
 */
export default async function ChoiceListsPage({ searchParams }: { searchParams: Promise<{ lijst?: string }> }) {
  const user = await requireUser();
  const canEdit = can(user.role, "masterdata.edit");
  const { lijst } = await searchParams;
  const def = choiceListDef(lijst ?? "") ?? CHOICE_LISTS[0];
  if (canEdit) await ensureChoiceDefaults(); // standaardwaarden eenmalig in de database, zodat ze te wijzigen zijn
  const [byList, used] = await Promise.all([loadChoiceOptions(), usedValues(def.key)]);
  const options = byList.get(def.key) ?? [];
  const labels = new Set(options.map((o) => o.label.toLowerCase()));
  const notInList = [...used.entries()].filter(([v]) => !labels.has(v.toLowerCase())).sort((a, b) => a[0].localeCompare(b[0], "nl"));
  const groups = [...new Set(CHOICE_LISTS.map((l) => l.group))];

  return (
    <>
      <PageHeader
        title="Stamgegevens"
        description="Keuzelijsten: de keuzes in de formulieren. Voeg opties toe, wijzig de naam of volgorde, of verberg een optie die niet meer gebruikt wordt."
      />
      <BeheerNav active="/beheer/keuzelijsten" />
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Keuzelijsten" className="space-y-4 text-sm">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-1 text-xs font-semibold tracking-wide text-neutral-500 uppercase">{g}</div>
              <ul className="space-y-0.5">
                {CHOICE_LISTS.filter((l) => l.group === g).map((l) => {
                  const n = (byList.get(l.key) ?? []).filter((o) => o.active).length || l.defaults.length;
                  return (
                    <li key={l.key}>
                      <Link
                        href={`/beheer/keuzelijsten?lijst=${l.key}`}
                        className={`flex justify-between rounded px-2 py-1.5 no-underline ${l.key === def.key ? "bg-brand-red text-white" : "text-neutral-800 hover:bg-neutral-100"}`}
                      >
                        <span>{l.title}</span>
                        <span className="tabular-nums opacity-70">{n}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <section className="card min-w-0">
          <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{def.group}</div>
          <h2 className="text-xl">{def.title}</h2>
          <p className="mt-1 text-sm text-neutral-600">
            {def.usedIn}.{" "}
            {def.mode === "select" ? "In het formulier kies je uit deze lijst." : "In het formulier kies je uit deze lijst of typ je zelf iets anders."}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="table" data-export-name={def.title}>
              <thead>
                <tr>
                  <th>Optie</th>
                  <th className="text-right">In gebruik</th>
                  {canEdit && <th className="print:hidden">Volgorde</th>}
                  {canEdit && <th className="print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {options.map((o, i) => (
                  <tr key={o.id} className={o.active ? "" : "text-neutral-400"}>
                    <td className="sm:min-w-[26rem]">
                      {canEdit ? (
                        <Form key={o.updatedAt.toISOString()} action={updateChoiceOption.bind(null, o.id)} className="flex flex-wrap items-center gap-2">
                          <input name="label" defaultValue={o.label} required maxLength={200} aria-label="Naam" className="input w-64 py-1" />
                          <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                            <input type="checkbox" name="active" defaultChecked={o.active} /> Actief
                          </label>
                          <SubmitButton className="py-1 text-xs">Opslaan</SubmitButton>
                        </Form>
                      ) : (
                        o.label
                      )}
                      {!o.active && <span className="ml-1 text-xs">verborgen: niet meer te kiezen, bestaande records houden de waarde</span>}
                    </td>
                    <td className="text-right tabular-nums">{used.get(o.label) ?? 0}</td>
                    {canEdit && (
                      <td className="whitespace-nowrap print:hidden">
                        <ActionButton action={moveChoiceOption.bind(null, o.id, "up")} label="↑" title="Omhoog" disabled={i === 0} />{" "}
                        <ActionButton action={moveChoiceOption.bind(null, o.id, "down")} label="↓" title="Omlaag" disabled={i === options.length - 1} />
                      </td>
                    )}
                    {canEdit && (
                      <td className="print:hidden">
                        {(used.get(o.label) ?? 0) === 0 ? (
                          <ActionButton action={deleteChoiceOption.bind(null, o.id)} label="Verwijderen" confirm={`"${o.label}" verwijderen?`} />
                        ) : (
                          <span className="text-xs text-neutral-400" title="In gebruik: zet 'Actief' uit om te verbergen">
                            in gebruik
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {!options.length && (
                  <tr>
                    <td colSpan={canEdit ? 4 : 2} className="text-neutral-500">
                      Nog geen opties.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <Form action={addChoiceOption.bind(null, def.key)} resetOnSuccess className="mt-4 flex flex-wrap items-end gap-2 print:hidden">
              <label className="block">
                <span className="label">Nieuwe optie</span>
                <input name="label" required maxLength={200} className="input w-72" placeholder={`Bijv. ${def.defaults[0] ?? "naam"}`} />
              </label>
              <SubmitButton>Toevoegen</SubmitButton>
            </Form>
          )}

          {notInList.length > 0 && (
            <div className="mt-6 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <div className="font-semibold">In gebruik, maar niet in de lijst</div>
              <p className="mt-1">
                {notInList.map(([v, n], i) => (
                  <span key={v}>
                    {i > 0 && ", "}
                    {v} <span className="text-amber-700">({n})</span>
                  </span>
                ))}
              </p>
              {canEdit && (
                <div className="mt-2">
                  <ActionButton action={adoptUsedChoices.bind(null, def.key)} label="Allemaal overnemen in de lijst" />
                </div>
              )}
              <p className="mt-1 text-xs">Bijvoorbeeld uit een import of van vóór de keuzelijst. Of hernoem een optie naar deze naam.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
