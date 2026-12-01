import Link from "next/link";
import type { AuditQuestion, FindingClass } from "@prisma/client";
import { groupBySection, questionStats } from "@/lib/checklists";
import { findingCode } from "@/lib/audit-plan";
import { FINDING_CLASS_CLASS, FINDING_CLASS_SHORT, QUESTION_ANSWER_CLASS, QUESTION_ANSWER_LABEL, options } from "@/lib/labels";
import { Badge, Disclosure, Field } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { QuestionFields } from "@/components/question-fields";
import {
  addTemplateToAudit,
  deleteAuditQuestion,
  pasteAuditQuestions,
  saveAuditAnswers,
  saveAuditQuestionsAsTemplate,
  updateAuditQuestion,
} from "../checklists/actions";

type Q = AuditQuestion & { findings: { id: string; number: number; classification: FindingClass }[] };

/**
 * Vragenlijst van een audit (uit een eigen checklist of los toegevoegd): per vraag een antwoord (voldoet / deels / niet / n.v.t.),
 * auditbewijs of bevinding en advies. Bij "deels" of "niet" een knop om er een bevinding van te maken.
 */
export function QuestionList({
  auditId,
  auditNumber,
  auditTitle,
  questions,
  templates,
  canEdit,
  editId,
}: {
  auditId: string;
  auditNumber: number;
  auditTitle: string;
  questions: Q[];
  templates: { id: string; name: string; count: number }[];
  canEdit: boolean;
  editId?: string;
}) {
  if (!canEdit && questions.length === 0) return null;
  const stats = questionStats(questions.map((q) => q.answer));
  const sections = [...new Set(questions.map((q) => q.section).filter((s): s is string => !!s))];
  const groups = groupBySection(questions);
  const editing = canEdit && editId ? questions.find((q) => q.id === editId) : undefined;
  const version = questions.map((q) => `${q.id}:${q.updatedAt.getTime()}`).join("|");

  const table = (editable: boolean) => (
    <div className="overflow-x-auto">
      <table className="table" data-export-name="Vragenlijst">
        <thead>
          <tr>
            <th className="w-16">Nr.</th>
            <th className="w-[30%]">Vraag</th>
            <th className="w-44">Conclusie</th>
            <th>Auditbewijs / bevinding</th>
            <th className="w-[20%]">Advies / maatregel</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g, gi) => (
            <Rows key={gi} section={g.section} ids={editable ? g.items.map((q) => q.id) : undefined}>
              {g.items.map((q) => (
                <tr key={q.id} id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
                  <td className="tabular-nums">
                    {editable ? (
                      <input
                        name={`clause_${q.id}`}
                        defaultValue={q.clause ?? ""}
                        maxLength={40}
                        className="input w-full px-2 py-1.5 text-sm"
                        aria-label="Nr."
                      />
                    ) : (
                      (q.clause ?? "")
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <textarea
                        name={`question_${q.id}`}
                        defaultValue={q.question}
                        rows={2}
                        required
                        className="input min-w-[14rem] py-1.5 text-sm"
                        aria-label="Vraag"
                      />
                    ) : (
                      <span className="whitespace-pre-line">{q.question}</span>
                    )}
                    {q.guidance && (
                      <details className="mt-0.5 text-xs text-neutral-600">
                        <summary className="cursor-pointer text-neutral-500 select-none">Wat bekijken</summary>
                        <p className="mt-1 whitespace-pre-line">{q.guidance}</p>
                      </details>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {q.findings.map((f) => (
                        <Link key={f.id} href={`/audits/${auditId}/bevindingen/${f.id}`} className="no-underline">
                          <Badge className={FINDING_CLASS_CLASS[f.classification]}>
                            {findingCode(auditNumber, f.number)} {FINDING_CLASS_SHORT[f.classification]}
                          </Badge>
                        </Link>
                      ))}
                      {editable && (q.answer === "PARTLY" || q.answer === "NO") && q.findings.length === 0 && (
                        <Link href={`/audits/${auditId}?bevinding=${q.id}#bevindingen`} className="text-xs font-medium print:hidden">
                          Bevinding vastleggen →
                        </Link>
                      )}
                      {editable && (
                        <span className="inline-flex items-center gap-1.5 print:hidden">
                          <Link href={`/audits/${auditId}?vraag=${q.id}#vragenlijst`} className="text-xs">
                            Wat bekijken
                          </Link>
                          <ActionButton
                            action={deleteAuditQuestion.bind(null, auditId, q.id)}
                            label="✕"
                            title="Vraag verwijderen uit deze audit"
                            confirm="Deze vraag uit de audit verwijderen?"
                          />
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    {editable ? (
                      <select name={`answer_${q.id}`} defaultValue={q.answer} className="input w-full py-1.5" aria-label={`Conclusie ${q.clause ?? ""}`}>
                        {options(QUESTION_ANSWER_LABEL).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge className={QUESTION_ANSWER_CLASS[q.answer]}>{QUESTION_ANSWER_LABEL[q.answer]}</Badge>
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <textarea
                        name={`notes_${q.id}`}
                        defaultValue={q.notes ?? ""}
                        rows={2}
                        className="input min-w-[16rem] py-1.5 text-sm"
                        aria-label="Auditbewijs / bevinding"
                      />
                    ) : (
                      <span className="text-sm whitespace-pre-line">{q.notes ?? "—"}</span>
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <textarea
                        name={`advice_${q.id}`}
                        defaultValue={q.advice ?? ""}
                        rows={2}
                        className="input min-w-[12rem] py-1.5 text-sm"
                        aria-label="Advies / maatregel"
                      />
                    ) : (
                      <span className="text-sm whitespace-pre-line">{q.advice ?? ""}</span>
                    )}
                  </td>
                </tr>
              ))}
            </Rows>
          ))}
          {editable && <NewRows lastSection={sections[sections.length - 1] ?? null} hasRows={questions.length > 0} />}
        </tbody>
      </table>
    </div>
  );

  return (
    <section id="vragenlijst" className="card mt-4 scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2>Vragenlijst</h2>
        {questions.length > 0 && (
          <span className="text-xs text-neutral-500">
            {stats.assessed} van {stats.total} beoordeeld · {stats.yes} voldoet · {stats.partly} deels · {stats.no} niet · {stats.na} n.v.t.
          </span>
        )}
      </div>

      {questions.length === 0 && (
        <p className="mb-3 text-sm text-neutral-600">
          Nog geen vragen. Typ ze hieronder in de lege regels, of kies onderaan een checklist. Je kunt ook de normeisen afvinken in de checklist per norm.
        </p>
      )}
      {canEdit ? (
        <>
          {editing && (
            <div className="mb-4 rounded-md border border-brand-red/40 bg-red-50/40 p-3">
              <h3 className="mb-2 text-sm font-semibold">Vraag, kopje en wat bekijken (alleen in deze audit)</h3>
              <Form key={editing.updatedAt.toISOString()} action={updateAuditQuestion.bind(null, auditId, editing.id)} className="grid gap-3 md:grid-cols-4">
                <QuestionFields sections={sections} q={editing} />
                <div className="flex items-center gap-3 md:col-span-4">
                  <SubmitButton>Opslaan</SubmitButton>
                  <Link href={`/audits/${auditId}#vraag-${editing.id}`} className="text-sm">
                    Annuleren
                  </Link>
                </div>
              </Form>
            </div>
          )}
          <Form key={version} action={saveAuditAnswers.bind(null, auditId)}>
            {table(true)}
            <div className="mt-3">
              <SubmitButton>Vragenlijst opslaan</SubmitButton>
              <span className="ml-3 text-xs text-neutral-500">Na opslaan komen er weer lege regels bij voor meer vragen.</span>
            </div>
          </Form>
        </>
      ) : questions.length > 0 ? (
        table(false)
      ) : null}

      {canEdit && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2 print:hidden">
          <div className="card">
            <h3 className="mb-2 text-sm font-semibold">Checklist gebruiken</h3>
            {templates.length === 0 ? (
              <p className="text-sm text-neutral-600">
                Nog geen checklists. <Link href="/audits/checklists">Maak er een</Link> of lees een auditverslag in.
              </p>
            ) : (
              <Form action={addTemplateToAudit.bind(null, auditId)} className="flex flex-wrap items-end gap-2">
                <Field label="Checklist" className="min-w-56 flex-1">
                  <select name="templateId" required className="input" defaultValue="">
                    <option value="" disabled>
                      — Kies een checklist —
                    </option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.count} vragen)
                      </option>
                    ))}
                  </select>
                </Field>
                <SubmitButton variant="secondary">Vragen toevoegen</SubmitButton>
              </Form>
            )}
            <p className="mt-2 text-xs text-neutral-500">
              De vragen worden overgenomen in deze audit. <Link href="/audits/checklists">Checklists beheren</Link>
            </p>
          </div>
          <div className="space-y-3">
            <Disclosure summary="Meerdere vragen plakken">
              <Form resetOnSuccess action={pasteAuditQuestions.bind(null, auditId)} className="space-y-3">
                <Field label="Vragen" hint='Eén vraag per regel; "2.1.3 Is er …" = met nummer; een regel met # vooraan of : aan het eind = kopje.'>
                  <textarea name="questions" rows={6} required className="input font-mono text-sm" />
                </Field>
                <SubmitButton>Vragen toevoegen</SubmitButton>
              </Form>
            </Disclosure>
            {questions.length > 0 && (
              <Disclosure summary="Deze vragen bewaren als checklist">
                <Form action={saveAuditQuestionsAsTemplate.bind(null, auditId)} className="flex flex-wrap items-end gap-2">
                  <Field label="Naam van de checklist" className="min-w-56 flex-1">
                    <input name="name" required maxLength={200} defaultValue={`${auditTitle} – vragen`} className="input" />
                  </Field>
                  <SubmitButton variant="secondary">Bewaren</SubmitButton>
                </Form>
                <p className="mt-2 text-xs text-neutral-500">Alleen de vragen, zonder antwoorden; te gebruiken bij een volgende audit.</p>
              </Disclosure>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Rows({ section, ids, children }: { section: string | null; ids?: string[]; children: React.ReactNode }) {
  return (
    <>
      {ids ? (
        <tr>
          <td colSpan={5} className="bg-brand-grey-light/60">
            <input
              name={`section__${ids.join(",")}`}
              defaultValue={section ?? ""}
              placeholder="Kopje (optioneel)"
              aria-label="Kopje"
              className="input w-full border-transparent bg-transparent px-2 py-1 text-sm font-semibold focus:bg-white"
            />
          </td>
        </tr>
      ) : (
        section && (
          <tr>
            <td colSpan={5} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
              {section}
            </td>
          </tr>
        )
      )}
      {children}
    </>
  );
}

/** Lege regels onderaan om zelf vragen te typen (zoals in Excel). */
function NewRows({ lastSection, hasRows }: { lastSection: string | null; hasRows: boolean }) {
  return (
    <>
      <tr>
        <td colSpan={5} className="bg-green-50 text-xs text-neutral-600">
          <span className="font-semibold">{hasRows ? "Nieuwe vragen" : "Typ hier je vragen"}</span> — kopje voor deze regels:{" "}
          <input name="new_section" defaultValue={lastSection ?? ""} placeholder="(optioneel)" className="input ml-1 inline-block w-72 px-2 py-1 text-sm" />
        </td>
      </tr>
      {[1, 2, 3, 4, 5].map((n) => (
        <tr key={n} className="align-top">
          <td>
            <input name={`new_clause_${n}`} maxLength={40} className="input w-full px-2 py-1.5 text-sm" aria-label={`Nr. nieuwe vraag ${n}`} />
          </td>
          <td colSpan={4}>
            <textarea
              name={`new_question_${n}`}
              rows={1}
              className="input w-full py-1.5 text-sm"
              placeholder="Nieuwe vraag…"
              aria-label={`Nieuwe vraag ${n}`}
            />
          </td>
        </tr>
      ))}
    </>
  );
}
