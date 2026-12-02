import Link from "next/link";
import type { AuditQuestion, FindingClass } from "@prisma/client";
import { groupBySection, questionStats } from "@/lib/checklists";
import { findingCode } from "@/lib/audit-plan";
import { FINDING_CLASS_CLASS, FINDING_CLASS_SHORT, QUESTION_ANSWER_CLASS, QUESTION_ANSWER_LABEL, options } from "@/lib/labels";
import { Badge, Disclosure, Field } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { AutoField } from "@/components/auto-field";
import { QuestionEditor, SectionEditor } from "@/components/question-editor";
import { QuestionFields } from "@/components/question-fields";
import {
  addAuditQuestion,
  addTemplateToAudit,
  deleteAuditQuestion,
  pasteAuditQuestions,
  renameAuditSection,
  saveAuditQuestionField,
  saveAuditQuestionsAsTemplate,
  updateAuditQuestion,
} from "../checklists/actions";

type Q = AuditQuestion & { findings: { id: string; number: number; classification: FindingClass }[] };

/**
 * Vragenlijst van een audit. De vragen, nummers en kopjes staan vast (wijzigen met de knop "Bewerken"); alleen de
 * conclusie, het auditbewijs/de bevinding en het advies zijn invulvelden, en die worden direct opgeslagen.
 */
export function QuestionList({
  auditId,
  auditNumber,
  auditTitle,
  questions,
  templates,
  canEdit,
}: {
  auditId: string;
  auditNumber: number;
  auditTitle: string;
  questions: Q[];
  templates: { id: string; name: string; count: number }[];
  canEdit: boolean;
}) {
  if (!canEdit && questions.length === 0) return null;
  const stats = questionStats(questions.map((q) => q.answer));
  const sections = [...new Set(questions.map((q) => q.section).filter((s): s is string => !!s))];
  const groups = groupBySection(questions);
  const answerOptions = options(QUESTION_ANSWER_LABEL);

  return (
    <section id="vragenlijst" className="card mt-4 scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2>Vragenlijst</h2>
        {questions.length > 0 && (
          <span className="text-xs text-neutral-500">
            {stats.assessed} van {stats.total} beoordeeld · {stats.yes} voldoet · {stats.partly} deels · {stats.no} niet · {stats.na} n.v.t.
            {canEdit && " · alles wordt direct opgeslagen"}
          </span>
        )}
      </div>

      {questions.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-600">Nog geen vragen. Kies hieronder een checklist, of voeg zelf vragen toe.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Vragenlijst">
            <thead>
              <tr>
                <th className="w-16">Nr.</th>
                <th className="w-[32%]">Vraag en bewijslast</th>
                <th className="w-48 min-w-48">Conclusie</th>
                <th>Auditbewijs / bevinding</th>
                <th className="w-[20%]">Advies / maatregel</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g, gi) => (
                <GroupRows
                  key={gi}
                  section={g.section}
                  editor={
                    canEdit && g.section ? (
                      <SectionEditor
                        action={renameAuditSection.bind(
                          null,
                          auditId,
                          g.items.map((q) => q.id),
                        )}
                        section={g.section}
                      />
                    ) : null
                  }
                >
                  {g.items.map((q) => (
                    <tr key={q.id} id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
                      <td className="font-medium tabular-nums">{q.clause ?? ""}</td>
                      <td>
                        <div className="whitespace-pre-line">{q.question}</div>
                        {q.guidance && (
                          <div className="mt-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-950">
                            <span className="font-semibold">Bewijslast:</span> <span className="whitespace-pre-line">{q.guidance}</span>
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {q.findings.map((f) => (
                            <Link key={f.id} href={`/audits/${auditId}/bevindingen/${f.id}`} className="no-underline">
                              <Badge className={FINDING_CLASS_CLASS[f.classification]}>
                                {findingCode(auditNumber, f.number)} {FINDING_CLASS_SHORT[f.classification]}
                              </Badge>
                            </Link>
                          ))}
                          {canEdit && (q.answer === "PARTLY" || q.answer === "NO") && q.findings.length === 0 && (
                            <Link href={`/audits/${auditId}?bevinding=${q.id}#bevindingen`} className="text-xs font-medium print:hidden">
                              Bevinding vastleggen →
                            </Link>
                          )}
                        </div>
                        {canEdit && (
                          <div className="mt-1.5 flex flex-wrap items-start gap-1.5 print:hidden">
                            <QuestionEditor
                              action={updateAuditQuestion.bind(null, auditId, q.id)}
                              sections={sections}
                              q={{ section: q.section, clause: q.clause, question: q.question, guidance: q.guidance, updatedAt: q.updatedAt.toISOString() }}
                            />
                            <ActionButton
                              action={deleteAuditQuestion.bind(null, auditId, q.id)}
                              label="✕"
                              title="Vraag verwijderen uit deze audit"
                              confirm="Deze vraag uit de audit verwijderen?"
                            />
                          </div>
                        )}
                      </td>
                      <td>
                        {canEdit ? (
                          <AutoField
                            kind="select"
                            defaultValue={q.answer}
                            options={answerOptions}
                            save={saveAuditQuestionField.bind(null, auditId, q.id, "answer")}
                            className="w-full min-w-44 py-1.5"
                            ariaLabel={`Conclusie ${q.clause ?? ""}`}
                          />
                        ) : (
                          <Badge className={QUESTION_ANSWER_CLASS[q.answer]}>{QUESTION_ANSWER_LABEL[q.answer]}</Badge>
                        )}
                      </td>
                      <td>
                        {canEdit ? (
                          <AutoField
                            kind="textarea"
                            defaultValue={q.notes ?? ""}
                            save={saveAuditQuestionField.bind(null, auditId, q.id, "notes")}
                            className="min-w-[16rem] py-1.5 text-sm"
                            ariaLabel={`Auditbewijs / bevinding ${q.clause ?? ""}`}
                          />
                        ) : (
                          <span className="text-sm whitespace-pre-line">{q.notes ?? "—"}</span>
                        )}
                      </td>
                      <td>
                        {canEdit ? (
                          <AutoField
                            kind="textarea"
                            defaultValue={q.advice ?? ""}
                            save={saveAuditQuestionField.bind(null, auditId, q.id, "advice")}
                            className="min-w-[12rem] py-1.5 text-sm"
                            ariaLabel={`Advies / maatregel ${q.clause ?? ""}`}
                          />
                        ) : (
                          <span className="text-sm whitespace-pre-line">{q.advice ?? ""}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </GroupRows>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canEdit && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2 print:hidden">
          <div className="space-y-3">
            <Disclosure summary="Vraag toevoegen">
              <Form resetOnSuccess action={addAuditQuestion.bind(null, auditId)} className="grid gap-3 md:grid-cols-4">
                <QuestionFields sections={sections} q={{ section: sections[sections.length - 1] ?? null }} />
                <div className="md:col-span-4">
                  <SubmitButton>Vraag toevoegen</SubmitButton>
                </div>
              </Form>
            </Disclosure>
            <Disclosure summary="Meerdere vragen plakken">
              <Form resetOnSuccess action={pasteAuditQuestions.bind(null, auditId)} className="space-y-3">
                <Field label="Vragen" hint='Eén vraag per regel; "2.1.3 Is er …" = met nummer; een regel met # vooraan of : aan het eind = kopje.'>
                  <textarea name="questions" rows={6} required className="input font-mono text-sm" />
                </Field>
                <SubmitButton>Vragen toevoegen</SubmitButton>
              </Form>
            </Disclosure>
          </div>
          <div className="space-y-3">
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

/** Kopje boven een groep vragen; zonder kopje geen regel. */
function GroupRows({ section, editor, children }: { section: string | null; editor: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {section && (
        <tr>
          <td colSpan={5} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
            {section}
            {editor}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
