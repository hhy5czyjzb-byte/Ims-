import Link from "next/link";
import type { ProcessStepType, RaciType } from "@prisma/client";
import { RACI_CLASS, RACI_LABEL } from "@/lib/labels";
import { STEP_KIND_LABEL } from "@/lib/process-flow";
import { Disclosure, Field, Select } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { CheckboxPicker } from "@/components/checkbox-picker";
import {
  addRaci,
  addTransition,
  createStep,
  deleteProcess,
  deleteStep,
  moveStep,
  removeRaci,
  removeTransition,
  saveStepRaci,
  setProcessLinks,
  setStepLinks,
  updateProcess,
  updateStep,
} from "../actions";

const KIND_OPTIONS = (Object.keys(STEP_KIND_LABEL) as ProcessStepType[]).map((k) => ({ value: k, label: STEP_KIND_LABEL[k] }));

const RACI_ORDER: RaciType[] = ["R", "A", "C", "I"];

type Option = { value: string; label: string };
type Group = { label: string; options: Option[] };

type EditProcess = {
  id: string;
  name: string;
  code: string | null;
  sortOrder: number;
  disciplineId: string | null;
  ownerId: string | null;
  purpose: string | null;
  description: string | null;
  input: string | null;
  output: string | null;
  updatedAt: Date;
  documents: { id: string }[];
  requirements: { id: string }[];
  steps: {
    id: string;
    name: string;
    description: string | null;
    term: string | null;
    imsLink: string | null;
    type: ProcessStepType;
    updatedAt: Date;
    documents: { id: string }[];
    requirements: { id: string }[];
    transitionsOut: { id: string; toStepId: string; label: string | null }[];
    raci: {
      id: string;
      type: RaciType;
      note: string | null;
      jobFunctionId: string | null;
      jobFunction: { name: string } | null;
      user: { name: string } | null;
    }[];
  }[];
};

/**
 * Bewerkmodus van een proces (`?bewerken=1`): alle gegevens, stappen (met termijn, scherm en RACI) en koppelingen op één
 * scherm, elk blok met een eigen knop Opslaan. Koppelingen per stap alleen voor de gekozen stap (`&stap=`), om de pagina klein
 * te houden.
 */
export function ProcessEditMode({
  process,
  problems,
  stepProblems,
  linkStepId,
  lookups,
  documentGroups,
  requirementGroups,
}: {
  process: EditProcess;
  problems: string[];
  stepProblems: Record<string, string[]>;
  linkStepId: string | null;
  lookups: { disciplines: Option[]; users: Option[]; jobFunctions: Option[] };
  documentGroups: Group[];
  requirementGroups: Group[];
}) {
  const id = process.id;
  return (
    <div className="space-y-6">
      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Je bewerkt dit proces. Elk blok heeft een eigen knop <b>Opslaan</b>. Klaar? Klik bovenaan op <b>Klaar met bewerken</b>.
      </p>
      {problems.length > 0 ? (
        <div role="status" className="rounded-md border border-amber-300 bg-white px-3 py-2 text-sm">
          <div className="font-semibold text-amber-900">Het processchema is nog niet compleet ({problems.length}):</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-900">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        process.steps.length > 0 && (
          <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            ✓ Het processchema is compleet: elke stap heeft één A en een R, en elke stap een vervolg.
          </p>
        )
      )}

      {/* 1. Procesgegevens */}
      <section className="card">
        <h2 className="mb-3">Procesgegevens</h2>
        <Form key={process.updatedAt.toISOString()} action={updateProcess.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
          <Field label="Naam" className="sm:col-span-2">
            <input name="name" required maxLength={200} defaultValue={process.name} className="input" />
          </Field>
          <Field label="Code">
            <input name="code" maxLength={30} defaultValue={process.code ?? ""} className="input" placeholder="Bijv. P-QHSE-01" />
          </Field>
          <Field label="Volgorde" hint="Lager = eerder in de proceskaart.">
            <input name="sortOrder" type="number" defaultValue={process.sortOrder} className="input" />
          </Field>
          <Field label="Bedrijfsonderdeel" className="sm:col-span-2">
            <Select name="disciplineId" options={lookups.disciplines} defaultValue={process.disciplineId} placeholder="Bedrijfsbreed" />
          </Field>
          <Field label="Proceseigenaar" className="sm:col-span-2">
            <Select name="ownerId" options={lookups.users} defaultValue={process.ownerId} placeholder="— Kies —" />
          </Field>
          <Field label="Doel" className="sm:col-span-4">
            <textarea name="purpose" rows={2} defaultValue={process.purpose ?? ""} className="input" />
          </Field>
          <Field label="Omschrijving (toepassingsgebied, werkwijze, classificatie …)" className="sm:col-span-4">
            <textarea name="description" rows={4} defaultValue={process.description ?? ""} className="input" />
          </Field>
          <Field label="Input" className="sm:col-span-2">
            <textarea name="input" rows={2} defaultValue={process.input ?? ""} className="input" />
          </Field>
          <Field label="Output" className="sm:col-span-2">
            <textarea name="output" rows={2} defaultValue={process.output ?? ""} className="input" />
          </Field>
          <div className="sm:col-span-4">
            <SubmitButton>Procesgegevens opslaan</SubmitButton>
          </div>
        </Form>
      </section>

      {/* 2. Processtappen */}
      <section>
        <h2 className="mb-3">Processtappen ({process.steps.length})</h2>
        <div className="space-y-4">
          {process.steps.map((s, i) => (
            <div key={s.id} id={`stap-${s.id}`} className="card scroll-mt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-brand-red uppercase">
                  Stap {i + 1}: <span className="text-neutral-900 normal-case">{s.name}</span>
                  {s.type !== "ACTIVITY" && (
                    <span className={`badge ml-2 normal-case ${s.type === "DECISION" ? "bg-amber-100 text-amber-900" : "bg-neutral-200 text-neutral-700"}`}>
                      {STEP_KIND_LABEL[s.type]}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {i > 0 && (
                    <Form action={moveStep.bind(null, id, s.id, "up")}>
                      <SubmitButton variant="secondary">↑ Eerder</SubmitButton>
                    </Form>
                  )}
                  {i < process.steps.length - 1 && (
                    <Form action={moveStep.bind(null, id, s.id, "down")}>
                      <SubmitButton variant="secondary">↓ Later</SubmitButton>
                    </Form>
                  )}
                  <Form action={deleteStep.bind(null, id, s.id)}>
                    <SubmitButton variant="link" confirm={`Stap "${s.name}" verwijderen, inclusief RACI en koppelingen?`}>
                      Stap verwijderen
                    </SubmitButton>
                  </Form>
                </div>
              </div>

              {(stepProblems[s.id] ?? []).length > 0 && (
                <ul className="mb-3 list-disc rounded-md bg-amber-50 py-1.5 pr-3 pl-7 text-sm text-amber-900">
                  {stepProblems[s.id].map((p) => (
                    <li key={p}>Deze stap {p}.</li>
                  ))}
                </ul>
              )}
              <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
                <Form key={`${s.id}-${s.updatedAt.toISOString()}`} action={updateStep.bind(null, id, s.id)} className="grid gap-3 sm:grid-cols-3">
                  <Field label="Naam stap (bij een beslissing: de vraag, bijv. 'Terecht?')" className="sm:col-span-2">
                    <input name="name" required maxLength={200} defaultValue={s.name} className="input" />
                  </Field>
                  <Field label="Soort stap">
                    <Select name="type" options={KIND_OPTIONS} defaultValue={s.type} />
                  </Field>
                  <Field label="Wat gebeurt er (omschrijving)" className="sm:col-span-3">
                    <textarea name="description" rows={4} defaultValue={s.description ?? ""} className="input" />
                  </Field>
                  <Field label="Termijn" hint="Eerste regel = kerntermijn in het schema; één regel per klasse mag." className="sm:col-span-2">
                    <textarea name="term" rows={3} defaultValue={s.term ?? ""} className="input" />
                  </Field>
                  <Field label="Scherm in het IMS" hint="Bijv. /meldingen (leeg = geen).">
                    <input name="imsLink" defaultValue={s.imsLink ?? ""} className="input" placeholder="/meldingen" />
                  </Field>
                  <div className="sm:col-span-3">
                    <SubmitButton>Stap opslaan</SubmitButton>
                  </div>
                </Form>

                <div>
                  <div className="label">Wie doet wat (RACI)</div>
                  {s.raci.length === 0 ? (
                    <p className="mb-2 text-sm text-neutral-500">Nog niemand toegewezen.</p>
                  ) : (
                    <ul className="mb-2 space-y-1 text-sm">
                      {[...s.raci]
                        .sort((a, b) => RACI_ORDER.indexOf(a.type) - RACI_ORDER.indexOf(b.type))
                        .map((r) => (
                          <li key={r.id} className="flex items-center gap-2">
                            <span className={`badge w-6 justify-center font-bold ${RACI_CLASS[r.type]}`} title={RACI_LABEL[r.type]}>
                              {r.type}
                            </span>
                            <span className="min-w-0 flex-1">
                              {r.jobFunction?.name ?? r.user?.name}
                              {r.note && <span className="text-xs text-neutral-500"> — {r.note}</span>}
                            </span>
                            <Form action={removeRaci.bind(null, id, r.id)}>
                              <SubmitButton variant="link" className="text-xs">
                                weghalen
                              </SubmitButton>
                            </Form>
                          </li>
                        ))}
                    </ul>
                  )}
                  <Disclosure compact summary="Rollen kiezen (R, A, C, I)" open={!s.raci.length}>
                    <Form key={`raci-${s.id}-${s.raci.map((r) => r.id).join(",")}`} action={saveStepRaci.bind(null, id, s.id)} className="space-y-2">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-xs text-neutral-500">
                            <th className="py-1 text-left font-medium">Rol</th>
                            {RACI_ORDER.map((t) => (
                              <th key={t} className="w-9 text-center font-semibold" title={RACI_LABEL[t]}>
                                {t}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {lookups.jobFunctions.map((f) => {
                            const on = (t: RaciType) => s.raci.some((r) => r.type === t && r.jobFunctionId === f.value);
                            return (
                              <tr key={f.value} className="border-t border-neutral-100">
                                <td className="py-1 pr-2">{f.label}</td>
                                {RACI_ORDER.map((t) => (
                                  <td key={t} className="text-center">
                                    <input
                                      type={t === "A" ? "radio" : "checkbox"}
                                      name={t}
                                      value={f.value}
                                      defaultChecked={on(t)}
                                      aria-label={`${t} – ${f.label}`}
                                      className="h-4 w-4 accent-brand-red"
                                    />
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <SubmitButton variant="secondary">RACI opslaan</SubmitButton>
                    </Form>
                  </Disclosure>
                  <div className="mt-2">
                    <Disclosure compact summary="Persoon toewijzen of toelichting toevoegen">
                      <Form resetOnSuccess action={addRaci.bind(null, id, s.id)} className="grid gap-2 sm:grid-cols-[4.5rem_1fr]">
                        <Select name="type" options={RACI_ORDER.map((t) => ({ value: t, label: t }))} />
                        <select name="assignee" required className="input" defaultValue="">
                          <option value="" disabled>
                            Functie of persoon…
                          </option>
                          <optgroup label="Functies">
                            {lookups.jobFunctions.map((f) => (
                              <option key={f.value} value={`f:${f.value}`}>
                                {f.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Personen">
                            {lookups.users.map((u) => (
                              <option key={u.value} value={`u:${u.value}`}>
                                {u.label}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        <input name="note" maxLength={200} className="input sm:col-span-2" placeholder="Toelichting (optioneel), bijv. 'alleen bij major'" />
                        <div className="sm:col-span-2">
                          <SubmitButton variant="secondary">Toewijzing toevoegen</SubmitButton>
                        </div>
                      </Form>
                    </Disclosure>
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    R = voert uit (één of meer), A = eindverantwoordelijk (precies één), C = geraadpleegd, I = geïnformeerd. Rol ontbreekt? Voeg hem toe in{" "}
                    <Link href="/beheer/functies">Stamgegevens → Functies</Link>.
                  </p>
                </div>
              </div>

              {/* Overgangen */}
              <div className="mt-3 border-t border-neutral-100 pt-3 text-sm">
                <div className="label">Daarna (overgangen in het schema)</div>
                {s.transitionsOut.length === 0 ? (
                  <p className="mb-2 text-neutral-500">{s.type === "END" ? "Einde: geen vervolg." : "Nog geen vervolgstap."}</p>
                ) : (
                  <ul className="mb-2 space-y-1">
                    {s.transitionsOut.map((t) => {
                      const n = process.steps.findIndex((x) => x.id === t.toStepId);
                      return (
                        <li key={t.id} className="flex flex-wrap items-center gap-2">
                          {t.label && <span className="badge bg-neutral-100 font-semibold text-neutral-800">{t.label}</span>}
                          <span>
                            → stap {n + 1}: {process.steps[n]?.name}
                          </span>
                          <Form action={removeTransition.bind(null, id, t.id)}>
                            <SubmitButton variant="link" className="text-xs">
                              weghalen
                            </SubmitButton>
                          </Form>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {s.type !== "END" && (
                  <Form resetOnSuccess action={addTransition.bind(null, id, s.id)} className="flex flex-wrap items-end gap-2">
                    <Field label="Naar stap…">
                      <select name="toStepId" required className="input" defaultValue="">
                        <option value="" disabled>
                          Kies een stap
                        </option>
                        {process.steps.map((x, j) =>
                          x.id === s.id ? null : (
                            <option key={x.id} value={x.id}>
                              {j + 1}. {x.name}
                            </option>
                          ),
                        )}
                      </select>
                    </Field>
                    <Field label={s.type === "DECISION" ? "Label (verplicht)" : "Label (optioneel)"}>
                      <input
                        name="label"
                        maxLength={60}
                        required={s.type === "DECISION"}
                        className="input w-40"
                        placeholder={s.type === "DECISION" ? "Ja / Nee" : "bijv. Meldplicht"}
                      />
                    </Field>
                    <SubmitButton variant="secondary">Overgang toevoegen</SubmitButton>
                  </Form>
                )}
              </div>

              <div className="mt-3 border-t border-neutral-100 pt-3 text-sm">
                {linkStepId === s.id ? (
                  <Form action={setStepLinks.bind(null, id, s.id)} className="space-y-3">
                    <Field label="Documenten bij deze stap" group>
                      <CheckboxPicker name="documentIds" groups={documentGroups} selected={s.documents.map((d) => d.id)} height="10rem" />
                    </Field>
                    <Field label="Normeisen bij deze stap" group>
                      <CheckboxPicker name="requirementIds" groups={requirementGroups} selected={s.requirements.map((r) => r.id)} />
                    </Field>
                    <div className="flex gap-3">
                      <SubmitButton>Koppelingen opslaan</SubmitButton>
                      <Link href={`/processen/${id}?bewerken=1#stap-${s.id}`} className="btn-link self-center" scroll={false}>
                        Sluiten
                      </Link>
                    </div>
                  </Form>
                ) : (
                  <Link href={`/processen/${id}?bewerken=1&stap=${s.id}#stap-${s.id}`} scroll={false}>
                    Documenten en normeisen bij deze stap koppelen ({s.documents.length} documenten, {s.requirements.length} eisen) →
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="card mt-4 border-dashed">
          <h3 className="mb-3 font-semibold">Stap toevoegen</h3>
          <Form resetOnSuccess action={createStep.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Naam stap">
              <input name="name" required maxLength={200} className="input" placeholder="Bijv. Oorzaakanalyse" />
            </Field>
            <Field label="Soort stap">
              <Select name="type" options={KIND_OPTIONS} defaultValue="ACTIVITY" />
            </Field>
            <Field label="Wat gebeurt er (omschrijving)" className="sm:col-span-2">
              <textarea name="description" rows={3} className="input" />
            </Field>
            <Field label="Termijn">
              <textarea name="term" rows={2} className="input" placeholder="Bijv. binnen 2 werkdagen" />
            </Field>
            <Field label="Scherm in het IMS">
              <input name="imsLink" className="input" placeholder="/meldingen" />
            </Field>
            <div className="sm:col-span-2">
              <SubmitButton>Stap toevoegen (komt achteraan)</SubmitButton>
              <p className="mt-1 text-xs text-neutral-500">
                Een vorige laatste activiteit zonder vervolg wordt automatisch met de nieuwe stap verbonden; pas de overgangen daarna aan.
              </p>
            </div>
          </Form>
        </div>
      </section>

      {/* 3. Koppelingen van het proces */}
      <section className="card">
        <h2 className="mb-3">Documenten en normeisen bij dit proces</h2>
        <Form action={setProcessLinks.bind(null, id)} className="space-y-3">
          <Field label="Documenten (bijv. de procedure uit SharePoint)" group>
            <CheckboxPicker name="documentIds" groups={documentGroups} selected={process.documents.map((d) => d.id)} height="10rem" />
          </Field>
          <Field label="Normeisen" group>
            <CheckboxPicker name="requirementIds" groups={requirementGroups} selected={process.requirements.map((r) => r.id)} />
          </Field>
          <SubmitButton>Koppelingen opslaan</SubmitButton>
        </Form>
        <p className="mt-2 text-xs text-neutral-500">
          Staat het document er nog niet tussen? Registreer het eerst in <Link href="/documenten">Documentbeheer</Link>. Risico&apos;s, wettelijke eisen en
          milieuaspecten koppel je vanuit die registers aan dit proces.
        </p>
      </section>

      {/* 4. Verwijderen */}
      <section className="card">
        <h2 className="mb-2">Proces verwijderen</h2>
        <Form action={deleteProcess.bind(null, id)}>
          <SubmitButton
            variant="secondary"
            confirm={`Proces "${process.name}" met alle stappen, RACI en koppelingen verwijderen? Dit kan niet ongedaan worden.`}
          >
            Proces verwijderen
          </SubmitButton>
        </Form>
      </section>
    </div>
  );
}
