import Link from "next/link";
import type { AuditQuestion, FindingClass } from "@prisma/client";
import { collapsibleSections, questionStats } from "@/lib/checklists";
import { findingCode } from "@/lib/audit-plan";
import { FINDING_CLASS_CLASS, FINDING_CLASS_SHORT, QUESTION_ANSWER_CLASS, QUESTION_ANSWER_LABEL, options } from "@/lib/labels";
import { Badge, Disclosure, Field, ProgressBar } from "@/components/ui";
import { ToggleDetails } from "@/components/toggle-details";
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
import { RichText } from "@/components/rich-text";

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
  const allGroups = collapsibleSections(questions);
  // Vragen zonder kopje vóór het eerste kopje staan los boven de kopjes.
  const loose = allGroups[0] && !allGroups[0].section ? allGroups[0].items : [];
  const groups = allGroups.filter((g) => g.section);
  const answerOptions = options(QUESTION_ANSWER_LABEL);
  const hasSections = groups.length > 0;
  // Per kopje inklapbaar; bij een lange lijst standaard ingeklapt. Vaste voorwaarde, zodat direct opslaan niets dichtklapt.
  const collapse = groups.length > 1 && questions.length > 15;
  const rowProps: RowProps = { auditId, auditNumber, canEdit, sections, answerOptions };

  return (
    <section id="vragenlijst" className="card mt-4 scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2>Vragenlijst</h2>
        {hasSections && <ToggleDetails targetId="vragenlijst" />}
        {questions.length > 0 && (
          <span className="text-xs text-neutral-500">
            {stats.assessed} van {stats.total} beoordeeld · {stats.yes} voldoet · {stats.partly} deels · {stats.no} niet · {stats.na} n.v.t.
            {canEdit && " · alles wordt direct opgeslagen"}
          </span>
        )}
      </div>

      {questions.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-600">Nog geen vragen. Kies hieronder een checklist, of voeg zelf vragen toe.</p>
      ) : !hasSections ? (
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Vragenlijst">
            <QuestionHead />
            <tbody>
              {questions.map((q) => (
                <QuestionRow key={q.id} q={q} {...rowProps} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {loose.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table" data-export-name="Vragenlijst">
                <QuestionHead />
                <tbody>
                  {loose.map((q) => (
                    <QuestionRow key={q.id} q={q} {...rowProps} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {groups.map((g, gi) => {
            const st = questionStats(g.items.map((q) => q.answer));
            return (
              <details key={gi} data-toggle-group open={!collapse} className="print-keep group rounded-lg border border-neutral-200">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm select-none">
                  <span className="font-semibold">
                    <span className="mr-1 inline-block text-neutral-400 transition-transform group-open:rotate-90 print:hidden">▸</span>
                    {g.section}
                  </span>
                  <span className="text-neutral-600">
                    {st.assessed} van {st.total} beoordeeld
                  </span>
                  <span className="w-28 print:hidden">
                    <ProgressBar value={(st.assessed / st.total) * 100} />
                  </span>
                  <span className="text-xs text-neutral-500">
                    {[st.yes && `${st.yes} voldoet`, st.partly && `${st.partly} deels`, st.no && `${st.no} niet`, st.na && `${st.na} n.v.t.`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </summary>
                {canEdit && g.section && (
                  <div className="border-t border-neutral-200 px-3 py-1.5 text-xs print:hidden">
                    <SectionEditor
                      action={renameAuditSection.bind(
                        null,
                        auditId,
                        g.items.filter((q) => q.section === g.section).map((q) => q.id),
                      )}
                      section={g.section}
                      label="✎ Kopje wijzigen"
                    />
                  </div>
                )}
                <div className="overflow-x-auto border-t border-neutral-200">
                  <table className="table" data-export-name="Vragenlijst" data-export-caption={g.section}>
                    <QuestionHead />
                    <tbody>
                      {g.items.map((q) => (
                        <QuestionRow key={q.id} q={q} {...rowProps} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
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

function QuestionHead() {
  return (
    <thead>
      <tr>
        <th className="w-16">Nr.</th>
        <th className="w-[32%]">Vraag en bewijslast</th>
        <th className="w-48 min-w-48">Conclusie</th>
        <th>Auditbewijs / bevinding</th>
        <th className="w-[20%]">Advies / maatregel</th>
      </tr>
    </thead>
  );
}

type RowProps = {
  auditId: string;
  auditNumber: number;
  canEdit: boolean;
  sections: string[];
  answerOptions: { value: string; label: string }[];
};

function QuestionRow({ q, auditId, auditNumber, canEdit, sections, answerOptions }: RowProps & { q: Q }) {
  return (
    <tr id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
      <td className="font-medium tabular-nums">{q.clause ?? ""}</td>
      <td>
        <RichText text={q.question} />
        {q.guidance && (
          <div className="mt-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-950">
            <span className="font-semibold">Bewijslast:</span> <RichText as="span" text={q.guidance} />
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
          <RichText as="span" className="text-sm" text={q.notes} empty="—" />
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
          <RichText as="span" className="text-sm" text={q.advice} />
        )}
      </td>
    </tr>
  );
}
