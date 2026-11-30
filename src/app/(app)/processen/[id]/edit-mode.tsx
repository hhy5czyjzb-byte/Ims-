import Link from "next/link";
import type { ProcessStepType, RaciType } from "@prisma/client";
import { RACI_CLASS, RACI_LABEL } from "@/lib/labels";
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
  saveStepSimple,
  setProcessLinks,
  setStepLinks,
  updateProcess,
} from "../actions";

const RACI_ORDER: RaciType[] = ["R", "A", "C", "I"];
const KIND_CHOICES: { value: ProcessStepType; label: string; hint: string }[] = [
  { value: "ACTIVITY", label: "Activiteit", hint: "iets doen" },
  { value: "DECISION", label: "Vraag", hint: "ja of nee" },
  { value: "END", label: "Einde", hint: "hier stopt het" },
];
const KIND_SHORT: Record<ProcessStepType, string> = { ACTIVITY: "Activiteit", DECISION: "Vraag (ja/nee)", END: "Einde" };

type Option = { value: string; label: string };
type Group = { label: string; options: Option[] };
type Transition = { id: string; toStepId: string; label: string | null };
type EditStep = {
  id: string;
  name: string;
  description: string | null;
  term: string | null;
  imsLink: string | null;
  type: ProcessStepType;
  updatedAt: Date;
  documents: { id: string }[];
  requirements: { id: string }[];
  transitionsOut: Transition[];
  raci: {
    id: string;
    type: RaciType;
    note: string | null;
    jobFunctionId: string | null;
    jobFunction: { name: string } | null;
    user: { name: string } | null;
  }[];
};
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
  steps: EditStep[];
};

const isYes = (l: string | null) => /^ja$/i.test(l?.trim() ?? "");
const isNo = (l: string | null) => /^nee$/i.test(l?.trim() ?? "");

/** Kan het eenvoudige formulier de vertakkingen van deze stap tonen (en dus veilig vervangen)? Plus de voorinvulling. */
function simpleTransitions(step: { type: ProcessStepType; transitionsOut: Transition[] }) {
  const t = step.transitionsOut;
  const plain = t.filter((x) => !x.label?.trim());
  const labeled = t.filter((x) => x.label?.trim());
  const yes = t.find((x) => isYes(x.label));
  const no = t.find((x) => isNo(x.label));
  let ok: boolean;
  if (step.type === "DECISION")
    ok = t.every((x) => isYes(x.label) || isNo(x.label)) && t.filter((x) => isYes(x.label)).length <= 1 && t.filter((x) => isNo(x.label)).length <= 1;
  else if (step.type === "ACTIVITY") ok = plain.length <= 1 && labeled.length <= 1;
  else ok = t.length === 0;
  return {
    ok,
    next: plain[0]?.toStepId ?? yes?.toStepId ?? "",
    extra: step.type === "ACTIVITY" ? labeled[0] : undefined,
    yes: yes?.toStepId ?? plain[0]?.toStepId ?? "",
    no: no?.toStepId ?? labeled[0]?.toStepId ?? "",
  };
}

/**
 * Bewerkmodus van een proces (`?bewerken=1`), eenvoudig: een lijst met één regel per stap en een knop Wijzigen. Wijzigen
 * (`&wijzig=<stap>`) opent alleen die stap, met vragen in gewone taal en één knop Opslaan. Procesgegevens, koppelingen,
 * verwijderen en extra vertakkingen staan ingeklapt.
 */
export function ProcessEditMode({
  process,
  problems,
  stepProblems,
  editStepId,
  lookups,
  documentGroups,
  requirementGroups,
}: {
  process: EditProcess;
  problems: string[];
  stepProblems: Record<string, string[]>;
  editStepId: string | null;
  lookups: { disciplines: Option[]; users: Option[]; jobFunctions: Option[] };
  documentGroups: Group[];
  requirementGroups: Group[];
}) {
  const id = process.id;
  const number = new Map(process.steps.map((s, i) => [s.id, i + 1]));

  return (
    <div className="space-y-6">
      {problems.length > 0 ? (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <div className="font-semibold">Nog niet compleet ({problems.length}):</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        process.steps.length > 0 && (
          <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            ✓ Het proces is compleet. Klik bovenaan op Klaar met bewerken.
          </p>
        )
      )}

      {/* Stappen: één regel per stap */}
      <section className="card p-0">
        <div className="px-4 pt-3 pb-2">
          <h2>Stappen</h2>
          <p className="text-sm text-neutral-600">Klik op Wijzigen om een stap aan te passen. Het schema op de procespagina tekent zichzelf.</p>
        </div>
        <table className="table text-sm">
          <thead>
            <tr>
              <th className="w-10">Nr.</th>
              <th>Stap</th>
              <th>Soort</th>
              <th>Eindverantwoordelijk</th>
              <th>Daarna</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {process.steps.flatMap((s, i) => {
              const a = s.raci.find((r) => r.type === "A");
              const open = s.id === editStepId;
              const warn = stepProblems[s.id] ?? [];
              const row = (
                <tr key={s.id} id={`rij-${s.id}`} className={`scroll-mt-4 ${open ? "bg-amber-50" : ""}`}>
                  <td className="font-semibold text-brand-red">{i + 1}</td>
                  <td className="font-medium">
                    {s.name}
                    {warn.length > 0 && (
                      <span className="ml-1 text-amber-700" title={warn.join("; ")}>
                        ⚠
                      </span>
                    )}
                  </td>
                  <td>{KIND_SHORT[s.type]}</td>
                  <td>{a ? (a.jobFunction?.name ?? a.user?.name) : <span className="text-amber-700">nog kiezen</span>}</td>
                  <td className="text-xs">
                    {s.type === "END" ? (
                      "— (einde)"
                    ) : s.transitionsOut.length ? (
                      s.transitionsOut.map((t) => `${t.label ? `${t.label} → ` : "→ "}stap ${number.get(t.toStepId)}`).join(" · ")
                    ) : (
                      <span className="text-amber-700">nog kiezen</span>
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {open ? (
                      <Link href={`/processen/${id}?bewerken=1#rij-${s.id}`} scroll={false} className="btn-secondary">
                        Sluiten
                      </Link>
                    ) : (
                      <Link href={`/processen/${id}?bewerken=1&wijzig=${s.id}#stap-${s.id}`} scroll={false} className="btn">
                        Wijzigen
                      </Link>
                    )}
                  </td>
                </tr>
              );
              if (!open) return [row];
              return [
                row,
                <tr key={`${s.id}-edit`}>
                  <td colSpan={6} className="bg-neutral-50 p-3 sm:p-4">
                    <StepEditor
                      processId={id}
                      step={s}
                      index={i}
                      steps={process.steps}
                      problems={warn}
                      jobFunctions={lookups.jobFunctions}
                      users={lookups.users}
                      documentGroups={documentGroups}
                      requirementGroups={requirementGroups}
                    />
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
        <div className="border-t border-neutral-100 px-4 py-3">
          <Form resetOnSuccess action={createStep.bind(null, id)} className="flex flex-wrap items-end gap-2">
            <Field label="Nieuwe stap">
              <input name="name" required maxLength={200} className="input w-72" placeholder="Bijv. Oorzaakanalyse" />
            </Field>
            <Field label="Soort">
              <Select name="type" options={KIND_CHOICES.map((k) => ({ value: k.value, label: k.label }))} defaultValue="ACTIVITY" />
            </Field>
            <SubmitButton variant="secondary">Stap toevoegen</SubmitButton>
          </Form>
          <p className="mt-1 text-xs text-neutral-500">De nieuwe stap komt achteraan en gaat direct open, zodat je hem verder kunt invullen.</p>
        </div>
      </section>

      {/* Procesgegevens en de rest: ingeklapt */}
      <Disclosure summary="Procesgegevens (naam, eigenaar, doel, input en output)" open={process.steps.length === 0}>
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
          <Field label="Omschrijving" className="sm:col-span-4">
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
      </Disclosure>

      <Disclosure summary="Documenten en normeisen bij dit proces">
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
          Staat het document er nog niet tussen? Registreer het eerst in <Link href="/documenten">Documentbeheer</Link>.
        </p>
      </Disclosure>

      <Disclosure summary="Proces verwijderen">
        <Form action={deleteProcess.bind(null, id)}>
          <SubmitButton variant="secondary" confirm={`Proces "${process.name}" met alle stappen verwijderen? Dit kan niet ongedaan worden.`}>
            Proces verwijderen
          </SubmitButton>
        </Form>
      </Disclosure>
    </div>
  );
}

/** Eén stap wijzigen: vragen in gewone taal, één knop Opslaan. */
function StepEditor({
  processId,
  step: s,
  index,
  steps,
  problems,
  jobFunctions,
  users,
  documentGroups,
  requirementGroups,
}: {
  processId: string;
  step: EditStep;
  index: number;
  steps: EditStep[];
  problems: string[];
  jobFunctions: Option[];
  users: Option[];
  documentGroups: Group[];
  requirementGroups: Group[];
}) {
  const t = simpleTransitions(s);
  const others = steps.map((x, j) => ({ value: x.id, label: `${j + 1}. ${x.name}` })).filter((o) => o.value !== s.id);
  const fnHas = (type: RaciType, fn: string) => s.raci.some((r) => r.type === type && r.jobFunctionId === fn);
  const a = s.raci.find((r) => r.type === "A" && r.jobFunctionId)?.jobFunctionId ?? "";
  const extras = s.raci.filter((r) => !r.jobFunctionId || r.note);
  const roleBoxes = (type: RaciType) => (
    <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
      {jobFunctions.map((f) => (
        <label key={f.value} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={type} value={f.value} defaultChecked={fnHas(type, f.value)} className="h-4 w-4 accent-brand-red" />
          {f.label}
        </label>
      ))}
    </div>
  );

  return (
    <div id={`stap-${s.id}`} className="scroll-mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">
          Stap {index + 1} wijzigen: {s.name}
        </h3>
        <div className="flex flex-wrap gap-2">
          {index > 0 && (
            <Form action={moveStep.bind(null, processId, s.id, "up")}>
              <SubmitButton variant="secondary">↑ Eerder</SubmitButton>
            </Form>
          )}
          {index < steps.length - 1 && (
            <Form action={moveStep.bind(null, processId, s.id, "down")}>
              <SubmitButton variant="secondary">↓ Later</SubmitButton>
            </Form>
          )}
        </div>
      </div>
      {problems.length > 0 && (
        <ul className="list-disc rounded-md bg-amber-100/60 py-1.5 pr-3 pl-7 text-sm text-amber-900">
          {problems.map((p) => (
            <li key={p}>Deze stap {p}.</li>
          ))}
        </ul>
      )}

      <Form
        key={`${s.id}-${s.updatedAt.toISOString()}-${s.transitionsOut.length}-${s.raci.length}`}
        action={saveStepSimple.bind(null, processId, s.id)}
        className="step-editor space-y-5"
      >
        <input type="hidden" name="manageTransitions" value={t.ok ? "1" : ""} />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Naam van de stap (bij een vraag: de vraag zelf, bijv. 'Terecht?')">
            <input name="name" required maxLength={200} defaultValue={s.name} className="input" />
          </Field>
          <fieldset>
            <legend className="label">Wat voor stap is dit?</legend>
            <div className="flex flex-wrap gap-2">
              {KIND_CHOICES.map((k) => (
                <label
                  key={k.value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm has-[:checked]:border-brand-red has-[:checked]:bg-red-50"
                >
                  <input type="radio" name="type" value={k.value} defaultChecked={s.type === k.value} className="accent-brand-red" />
                  <span>
                    <b>{k.label}</b> <span className="text-neutral-500">({k.hint})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {/* Vervolg, afhankelijk van het soort stap (CSS toont het juiste blok, zie .step-editor in globals.css) */}
        <div className="rounded-md border border-neutral-200 bg-white p-3">
          <div className="label">Waar gaat het daarna heen?</div>
          {t.ok ? (
            <>
              <div className="only-activity gap-3 sm:grid-cols-3">
                <Field label="Daarna naar">
                  <Select name="next" options={others} defaultValue={t.next} placeholder="— (nog niet gekozen)" />
                </Field>
                <Field label="Soms ook naar (optioneel)" hint="Een zijtak, bijv. bij meldplicht.">
                  <Select name="extraTo" options={others} defaultValue={t.extra?.toStepId ?? ""} placeholder="— geen" />
                </Field>
                <Field label="Wanneer? (naam van de zijtak)">
                  <input name="extraLabel" maxLength={60} defaultValue={t.extra?.label ?? ""} className="input" placeholder="bijv. Meldplicht" />
                </Field>
              </div>
              <div className="only-decision gap-3 sm:grid-cols-2">
                <Field label="Bij Ja naar">
                  <Select name="yesTo" options={others} defaultValue={t.yes} placeholder="— kies een stap" />
                </Field>
                <Field label="Bij Nee naar">
                  <Select name="noTo" options={others} defaultValue={t.no} placeholder="— kies een stap" />
                </Field>
              </div>
              <p className="only-end text-sm text-neutral-600">Dit is een einde: hier stopt het proces.</p>
            </>
          ) : (
            <p className="text-sm text-neutral-600">
              Deze stap heeft meer vertakkingen dan dit formulier kan tonen. Pas ze aan onder <b>Uitgebreid</b> hieronder.
            </p>
          )}
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-3">
          <div className="label">Wie?</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Wie is eindverantwoordelijk? (A — één rol)">
              <Select name="A" options={jobFunctions} defaultValue={a} placeholder="— kies een rol" />
            </Field>
          </div>
          <div className="mt-3">
            <div className="mb-1 text-sm font-medium">Wie voert het uit? (R — één of meer)</div>
            {roleBoxes("R")}
          </div>
          <div className="mt-3">
            <Disclosure compact summary="Wie denkt mee (C) en wie moet het weten (I)" open={s.raci.some((r) => r.type === "C" || r.type === "I")}>
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-sm font-medium">Wie denkt mee? (C)</div>
                  {roleBoxes("C")}
                </div>
                <div>
                  <div className="mb-1 text-sm font-medium">Wie moet het weten? (I)</div>
                  {roleBoxes("I")}
                </div>
              </div>
            </Disclosure>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            Rol ontbreekt? Voeg hem toe in <Link href="/beheer/functies">Stamgegevens → Functies</Link>.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Wat gebeurt er? (omschrijving)">
            <textarea name="description" rows={4} defaultValue={s.description ?? ""} className="input" />
          </Field>
          <Field label="Termijn" hint="De eerste regel staat in het schema.">
            <textarea name="term" rows={4} defaultValue={s.term ?? ""} className="input" placeholder="Bijv. binnen 2 werkdagen" />
          </Field>
        </div>
        <Disclosure compact summary="Scherm in het IMS (optioneel)">
          <Field label="Pad in het IMS, bijv. /meldingen">
            <input name="imsLink" defaultValue={s.imsLink ?? ""} className="input max-w-sm" placeholder="/meldingen" />
          </Field>
        </Disclosure>

        <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 pt-3">
          <SubmitButton>Stap opslaan</SubmitButton>
          <Link href={`/processen/${processId}?bewerken=1#rij-${s.id}`} scroll={false} className="btn-link">
            Annuleren
          </Link>
        </div>
      </Form>

      {/* Uitgebreid: personen, toelichtingen, meer vertakkingen, koppelingen, verwijderen */}
      <Disclosure compact summary="Uitgebreid: personen en toelichtingen, meer vertakkingen, documenten en normeisen, stap verwijderen">
        <div className="space-y-5">
          <div>
            <div className="label">Toewijzingen met toelichting of aan een persoon</div>
            {extras.length > 0 && (
              <ul className="mb-2 space-y-1 text-sm">
                {extras.map((r) => (
                  <li key={r.id} className="flex items-center gap-2">
                    <span className={`badge w-6 justify-center font-bold ${RACI_CLASS[r.type]}`} title={RACI_LABEL[r.type]}>
                      {r.type}
                    </span>
                    <span className="min-w-0 flex-1">
                      {r.jobFunction?.name ?? r.user?.name}
                      {r.note && <span className="text-xs text-neutral-500"> — {r.note}</span>}
                    </span>
                    <Form action={removeRaci.bind(null, processId, r.id)}>
                      <SubmitButton variant="link" className="text-xs">
                        weghalen
                      </SubmitButton>
                    </Form>
                  </li>
                ))}
              </ul>
            )}
            <Form resetOnSuccess action={addRaci.bind(null, processId, s.id)} className="flex flex-wrap items-end gap-2">
              <Select name="type" options={RACI_ORDER.map((x) => ({ value: x, label: x }))} />
              <select name="assignee" required className="input w-56" defaultValue="">
                <option value="" disabled>
                  Rol of persoon…
                </option>
                <optgroup label="Rollen">
                  {jobFunctions.map((f) => (
                    <option key={f.value} value={`f:${f.value}`}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Personen">
                  {users.map((u) => (
                    <option key={u.value} value={`u:${u.value}`}>
                      {u.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <input name="note" maxLength={200} className="input w-64" placeholder="Toelichting, bijv. 'alleen bij major'" />
              <SubmitButton variant="secondary">Toevoegen</SubmitButton>
            </Form>
          </div>

          <div>
            <div className="label">Alle vertakkingen van deze stap</div>
            <ul className="mb-2 space-y-1 text-sm">
              {s.transitionsOut.map((x) => (
                <li key={x.id} className="flex items-center gap-2">
                  {x.label && <span className="badge bg-neutral-100 font-semibold">{x.label}</span>}→ {others.find((o) => o.value === x.toStepId)?.label}
                  <Form action={removeTransition.bind(null, processId, x.id)}>
                    <SubmitButton variant="link" className="text-xs">
                      weghalen
                    </SubmitButton>
                  </Form>
                </li>
              ))}
              {!s.transitionsOut.length && <li className="text-neutral-500">Geen.</li>}
            </ul>
            {s.type !== "END" && (
              <Form resetOnSuccess action={addTransition.bind(null, processId, s.id)} className="flex flex-wrap items-end gap-2">
                <Select name="toStepId" options={others} placeholder="Naar stap…" />
                <input name="label" maxLength={60} className="input w-40" placeholder="Label, bijv. Major" />
                <SubmitButton variant="secondary">Vertakking toevoegen</SubmitButton>
              </Form>
            )}
          </div>

          <div>
            <div className="label">Documenten en normeisen bij deze stap</div>
            <Form action={setStepLinks.bind(null, processId, s.id)} className="space-y-3">
              <CheckboxPicker name="documentIds" groups={documentGroups} selected={s.documents.map((d) => d.id)} height="8rem" />
              <CheckboxPicker name="requirementIds" groups={requirementGroups} selected={s.requirements.map((r) => r.id)} height="10rem" />
              <SubmitButton variant="secondary">Koppelingen opslaan</SubmitButton>
            </Form>
          </div>

          <Form action={deleteStep.bind(null, processId, s.id)}>
            <SubmitButton variant="secondary" confirm={`Stap "${s.name}" verwijderen, inclusief rollen en vertakkingen?`}>
              Stap verwijderen
            </SubmitButton>
          </Form>
        </div>
      </Disclosure>
    </div>
  );
}
