import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { groupBySection } from "@/lib/checklists";
import { Disclosure, EmptyState, Field, PageHeader, Select } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { QuestionFields } from "@/components/question-fields";
import {
  addTemplateQuestion,
  copyTemplate,
  deleteTemplate,
  deleteTemplateQuestion,
  moveTemplateQuestion,
  pasteTemplateQuestions,
  updateTemplate,
  updateTemplateQuestion,
} from "../actions";

export const metadata = { title: "Checklist" };

export default async function ChecklistPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ wijzig?: string }> }) {
  const { id } = await params;
  const { wijzig } = await searchParams;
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
            {t.description && <span className="mt-1 block">{t.description}</span>}
          </>
        }
        actions={canEdit && <ActionButton action={copyTemplate.bind(null, id)} label="Kopie maken" title="Een kopie om aan te passen voor een andere audit" />}
      />

      <section className="card mb-4">
        <h2 className="mb-3">Vragen</h2>
        {t.questions.length === 0 ? (
          <EmptyState>Nog geen vragen. {canEdit && "Voeg hieronder een vraag toe of plak een lijst."}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table" data-export-name="Vragen">
              <thead>
                <tr>
                  <th className="w-20">Nr.</th>
                  <th>Vraag</th>
                  <th className="w-[28%]">Wat bekijken / bewijs</th>
                  {canEdit && <th className="w-56 print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <GroupRows key={gi} section={g.section} colSpan={canEdit ? 4 : 3}>
                    {g.items.map((q) => {
                      const index = t.questions.findIndex((x) => x.id === q.id);
                      if (canEdit && wijzig === q.id)
                        return (
                          <tr key={q.id} id={`vraag-${q.id}`} className="bg-red-50/40">
                            <td colSpan={4}>
                              <Form key={q.updatedAt.toISOString()} action={updateTemplateQuestion.bind(null, id, q.id)} className="grid gap-3 md:grid-cols-4">
                                <QuestionFields sections={sections} q={q} />
                                <div className="flex items-center gap-3 md:col-span-4">
                                  <SubmitButton>Opslaan</SubmitButton>
                                  <Link href={`/audits/checklists/${id}#vraag-${q.id}`} className="text-sm">
                                    Annuleren
                                  </Link>
                                </div>
                              </Form>
                            </td>
                          </tr>
                        );
                      return (
                        <tr key={q.id} id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
                          <td className="tabular-nums">{q.clause ?? ""}</td>
                          <td className="whitespace-pre-line">{q.question}</td>
                          <td className="text-sm whitespace-pre-line text-neutral-600">{q.guidance ?? ""}</td>
                          {canEdit && (
                            <td className="text-right whitespace-nowrap print:hidden">
                              <span className="inline-flex flex-wrap justify-end gap-1">
                                <ActionButton action={moveTemplateQuestion.bind(null, id, q.id, "up")} label="▲" title="Omhoog" disabled={index === 0} />
                                <ActionButton
                                  action={moveTemplateQuestion.bind(null, id, q.id, "down")}
                                  label="▼"
                                  title="Omlaag"
                                  disabled={index === t.questions.length - 1}
                                />
                                <Link href={`/audits/checklists/${id}?wijzig=${q.id}#vraag-${q.id}`} className="btn-secondary px-2 py-1 text-xs no-underline">
                                  Wijzigen
                                </Link>
                                <ActionButton
                                  action={deleteTemplateQuestion.bind(null, id, q.id)}
                                  label="✕"
                                  title="Verwijderen"
                                  confirm="Deze vraag verwijderen?"
                                />
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </GroupRows>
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
                <textarea name="description" rows={1} defaultValue={t.description ?? ""} className="input" />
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

function GroupRows({ section, colSpan, children }: { section: string | null; colSpan: number; children: React.ReactNode }) {
  return (
    <>
      {section && (
        <tr>
          <td colSpan={colSpan} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
            {section}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
