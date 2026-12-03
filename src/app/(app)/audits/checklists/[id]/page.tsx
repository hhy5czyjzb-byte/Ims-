import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { groupBySection } from "@/lib/checklists";
import { Disclosure, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { AutoField } from "@/components/auto-field";
import { SectionEditor } from "@/components/question-editor";
import { QuestionFields } from "@/components/question-fields";
import {
  addTemplateQuestion,
  copyTemplate,
  deleteTemplate,
  deleteTemplateQuestion,
  moveTemplateQuestion,
  pasteTemplateQuestions,
  renameTemplateSection,
  saveTemplateQuestionField,
  updateTemplate,
} from "../actions";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Checklist" };

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const t = await prisma.checklistTemplate.findUnique({
    where: { id },
    include: { norm: { select: { id: true, code: true } }, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
  });
  if (!t) notFound();
  await logAudit({ user, action: "VIEW", entityType: "ChecklistTemplate", entityId: id });
  const canEdit = can(user.role, "audits.edit");
  const norms = canEdit
    ? await prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } })
    : [];
  const sections = [...new Set(t.questions.map((q) => q.section).filter((s): s is string => !!s))];
  const groups = groupBySection(t.questions);

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: "/audits/checklists", label: "Checklists" },
        ]}
        title={t.name}
        description={
          <>
            {t.questions.length} vragen{t.norm ? ` · hoort bij ${t.norm.code}` : ""}
            {!t.active && " · niet actief"}
            <RichText as="span" className="mt-1 block" text={t.description} />
          </>
        }
        actions={
          canEdit && (
            <>
              <ActionButton action={copyTemplate.bind(null, id)} label="Kopie maken" title="Een kopie om aan te passen voor een andere audit" />
              <ActionButton
                action={deleteTemplate.bind(null, id)}
                label="Verwijderen"
                title="Checklist verwijderen"
                confirm={`Checklist "${t.name}" verwijderen? Audits waarin hij al is gebruikt, houden hun vragen.`}
              />
            </>
          )
        }
      />

      <section className="card mb-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2>Vragen</h2>
          {canEdit && <span className="text-xs text-neutral-500">Typ in de vakken; alles wordt direct opgeslagen.</span>}
        </div>
        {t.questions.length === 0 ? (
          <EmptyState>Nog geen vragen. {canEdit && "Voeg hieronder een vraag toe of plak een lijst."}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table" data-export-name="Vragen">
              <thead>
                <tr>
                  <th className="w-24">Nr.</th>
                  <th>Vraag</th>
                  <th className="w-[32%]">Bewijslast (wat bekijken)</th>
                  {canEdit && <th className="w-32 print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <SectionRow
                    key={gi}
                    section={g.section}
                    colSpan={canEdit ? 4 : 3}
                    editor={
                      canEdit && g.section ? (
                        <SectionEditor
                          action={renameTemplateSection.bind(
                            null,
                            id,
                            g.items.map((q) => q.id),
                          )}
                          section={g.section}
                        />
                      ) : null
                    }
                  >
                    {g.items.map((q) => {
                      const index = t.questions.findIndex((x) => x.id === q.id);
                      return canEdit ? (
                        <tr key={q.id} id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
                          <td>
                            <AutoField
                              kind="input"
                              defaultValue={q.clause ?? ""}
                              maxLength={40}
                              save={saveTemplateQuestionField.bind(null, id, q.id, "clause")}
                              className="w-full px-2 py-1.5 text-sm"
                              ariaLabel="Nr."
                            />
                          </td>
                          <td>
                            <AutoField
                              kind="textarea"
                              rows={1}
                              defaultValue={q.question}
                              save={saveTemplateQuestionField.bind(null, id, q.id, "question")}
                              className="w-full py-1.5 text-sm"
                              ariaLabel="Vraag"
                            />
                          </td>
                          <td>
                            <AutoField
                              kind="textarea"
                              rows={1}
                              defaultValue={q.guidance ?? ""}
                              save={saveTemplateQuestionField.bind(null, id, q.id, "guidance")}
                              className="w-full py-1.5 text-sm"
                              ariaLabel="Bewijslast"
                            />
                          </td>
                          <td className="text-right whitespace-nowrap print:hidden">
                            <span className="inline-flex gap-1">
                              <ActionButton action={moveTemplateQuestion.bind(null, id, q.id, "up")} label="▲" title="Omhoog" disabled={index === 0} />
                              <ActionButton
                                action={moveTemplateQuestion.bind(null, id, q.id, "down")}
                                label="▼"
                                title="Omlaag"
                                disabled={index === t.questions.length - 1}
                              />
                              <ActionButton
                                action={deleteTemplateQuestion.bind(null, id, q.id)}
                                label="✕"
                                title="Verwijderen"
                                confirm="Deze vraag verwijderen?"
                              />
                            </span>
                          </td>
                        </tr>
                      ) : (
                        <tr key={q.id} className="align-top">
                          <td className="tabular-nums">{q.clause ?? ""}</td>
                          <RichText as="td" text={q.question} />
                          <RichText as="td" className="text-sm text-neutral-700" text={q.guidance} />
                        </tr>
                      );
                    })}
                  </SectionRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canEdit && (
        <>
          <section className="card mb-4">
            <h2 className="mb-3">Vraag toevoegen</h2>
            <Form resetOnSuccess action={addTemplateQuestion.bind(null, id)} className="grid gap-3 md:grid-cols-4">
              <QuestionFields sections={sections} q={{ section: sections[sections.length - 1] ?? null }} />
              <div className="md:col-span-4">
                <SubmitButton>Vraag toevoegen</SubmitButton>
              </div>
            </Form>
          </section>

          <div className="mb-4">
            <Disclosure summary="Meerdere vragen tegelijk plakken">
              <Form resetOnSuccess action={pasteTemplateQuestions.bind(null, id)} className="space-y-3">
                <Field
                  label="Vragen"
                  hint={
                    'Eén vraag per regel. Een nummer vooraan wordt het artikel ("2.1.3 Is er …"). Een regel die met # begint of op : eindigt is een kopje. Plakken uit Excel kan ook (kolommen: nr, vraag, wat bekijken).'
                  }
                >
                  <textarea name="questions" rows={8} required className="input font-mono text-sm" />
                </Field>
                <SubmitButton>Vragen toevoegen</SubmitButton>
              </Form>
            </Disclosure>
          </div>

          <Disclosure summary="Naam, norm en omschrijving van de checklist">
            <Form key={t.updatedAt.toISOString()} action={updateTemplate.bind(null, id)} className="grid gap-3 md:grid-cols-3">
              <Field label="Naam" className="md:col-span-2">
                <input name="name" required maxLength={200} defaultValue={t.name} className="input" />
              </Field>
              <Field label="Hoort bij norm">
                <Select name="normId" options={norms.map((n) => ({ value: n.id, label: n.code }))} defaultValue={t.normId} placeholder="— Geen —" />
              </Field>
              <Field label="Omschrijving" className="md:col-span-3">
                <RichTextarea name="description" rows={1} defaultValue={t.description ?? ""} />
              </Field>
              <label className="flex items-center gap-2 text-sm md:col-span-3">
                <input type="checkbox" name="active" defaultChecked={t.active} /> In gebruik (te kiezen bij een audit)
              </label>
              <div className="md:col-span-3">
                <SubmitButton>Opslaan</SubmitButton>
              </div>
            </Form>
            <Form action={deleteTemplate.bind(null, id)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton variant="link" confirm={`Checklist "${t.name}" verwijderen? Audits waarin hij al is gebruikt, houden hun vragen.`}>
                Checklist verwijderen
              </SubmitButton>
            </Form>
          </Disclosure>
        </>
      )}
    </>
  );
}

/** Kopje boven een groep vragen (met "Bewerken" voor QHSE); zonder kopje geen regel. */
function SectionRow({ section, colSpan, editor, children }: { section: string | null; colSpan: number; editor: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {section && (
        <tr>
          <td colSpan={colSpan} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
            {section}
            {editor}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
