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
import {
  copyTemplate,
  deleteTemplate,
  deleteTemplateQuestion,
  moveTemplateQuestion,
  pasteTemplateQuestions,
  saveTemplateGrid,
  updateTemplate,
} from "../actions";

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
            {t.description && <span className="mt-1 block">{t.description}</span>}
          </>
        }
        actions={canEdit && <ActionButton action={copyTemplate.bind(null, id)} label="Kopie maken" title="Een kopie om aan te passen voor een andere audit" />}
      />

      <section className="card mb-4">
        <h2 className="mb-3">Vragen</h2>
        {canEdit ? (
          <Form key={t.questions.map((q) => q.updatedAt.getTime()).join("|")} action={saveTemplateGrid.bind(null, id)}>
            <div className="overflow-x-auto">
              <table className="table" data-export-name="Vragen">
                <thead>
                  <tr>
                    <th className="w-24">Nr.</th>
                    <th>Vraag</th>
                    <th className="w-[30%]">Wat bekijken / bewijs</th>
                    <th className="w-36 print:hidden" />
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g, gi) => (
                    <SectionRow key={gi} section={g.section} ids={g.items.map((q) => q.id)}>
                      {g.items.map((q) => {
                        const index = t.questions.findIndex((x) => x.id === q.id);
                        return (
                          <tr key={q.id} id={`vraag-${q.id}`} className="scroll-mt-4 align-top">
                            <td>
                              <input
                                name={`clause_${q.id}`}
                                defaultValue={q.clause ?? ""}
                                maxLength={40}
                                className="input w-full px-2 py-1.5 text-sm"
                                aria-label="Nr."
                              />
                            </td>
                            <td>
                              <textarea
                                name={`question_${q.id}`}
                                defaultValue={q.question}
                                rows={1}
                                required
                                className="input w-full py-1.5 text-sm"
                                aria-label="Vraag"
                              />
                            </td>
                            <td>
                              <textarea
                                name={`guidance_${q.id}`}
                                defaultValue={q.guidance ?? ""}
                                rows={1}
                                className="input w-full py-1.5 text-sm"
                                aria-label="Wat bekijken"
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
                        );
                      })}
                    </SectionRow>
                  ))}
                  <tr>
                    <td colSpan={4} className="bg-green-50 text-xs text-neutral-600">
                      <span className="font-semibold">{t.questions.length ? "Nieuwe vragen" : "Typ hier je vragen"}</span> — kopje voor deze regels:{" "}
                      <input
                        name="new_section"
                        defaultValue={sections[sections.length - 1] ?? ""}
                        placeholder="(optioneel)"
                        className="input ml-1 inline-block w-72 px-2 py-1 text-sm"
                      />
                    </td>
                  </tr>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <tr key={n} className="align-top">
                      <td>
                        <input name={`new_clause_${n}`} maxLength={40} className="input w-full px-2 py-1.5 text-sm" aria-label={`Nr. nieuwe vraag ${n}`} />
                      </td>
                      <td>
                        <textarea
                          name={`new_question_${n}`}
                          rows={1}
                          className="input w-full py-1.5 text-sm"
                          placeholder="Nieuwe vraag…"
                          aria-label={`Nieuwe vraag ${n}`}
                        />
                      </td>
                      <td>
                        <textarea
                          name={`new_guidance_${n}`}
                          rows={1}
                          className="input w-full py-1.5 text-sm"
                          aria-label={`Wat bekijken bij nieuwe vraag ${n}`}
                        />
                      </td>
                      <td className="print:hidden" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              <SubmitButton>Opslaan</SubmitButton>
              <span className="ml-3 text-xs text-neutral-500">Na opslaan komen er weer lege regels bij voor meer vragen.</span>
            </div>
          </Form>
        ) : t.questions.length === 0 ? (
          <EmptyState>Nog geen vragen.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table" data-export-name="Vragen">
              <thead>
                <tr>
                  <th className="w-20">Nr.</th>
                  <th>Vraag</th>
                  <th className="w-[30%]">Wat bekijken / bewijs</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <SectionRow key={gi} section={g.section}>
                    {g.items.map((q) => (
                      <tr key={q.id} className="align-top">
                        <td className="tabular-nums">{q.clause ?? ""}</td>
                        <td className="whitespace-pre-line">{q.question}</td>
                        <td className="text-sm whitespace-pre-line text-neutral-600">{q.guidance ?? ""}</td>
                      </tr>
                    ))}
                  </SectionRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canEdit && (
        <>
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

function SectionRow({ section, ids, children }: { section: string | null; ids?: string[]; children: React.ReactNode }) {
  return (
    <>
      {ids ? (
        <tr>
          <td colSpan={4} className="bg-brand-grey-light/60">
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
            <td colSpan={3} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
              {section}
            </td>
          </tr>
        )
      )}
      {children}
    </>
  );
}
