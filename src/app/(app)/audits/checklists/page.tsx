import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { Badge, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { copyTemplate, createTemplate, deleteTemplate } from "./actions";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Checklists" };

export default async function ChecklistsPage() {
  const user = await requireUser();
  const canEdit = can(user.role, "audits.edit");
  const [templates, norms] = await Promise.all([
    prisma.checklistTemplate.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: { norm: { select: { code: true } }, _count: { select: { questions: true } } },
    }),
    prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } }),
  ]);

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/audits", label: "Audits" }]}
        title="Checklists"
        description="Eigen vragenlijsten voor audits, bijvoorbeeld per norm. Bij een audit kies je een checklist; de vragen worden dan overgenomen en kun je per audit nog aanpassen."
        actions={
          canEdit && (
            <Link href="/audits/checklists/import" className="btn-secondary no-underline">
              Auditverslag (Word) inlezen
            </Link>
          )
        }
      />

      {templates.length === 0 ? (
        <EmptyState>Nog geen checklists. {canEdit && "Maak hieronder je eerste checklist, of lees een auditverslag in."}</EmptyState>
      ) : (
        <div className="card mb-6 overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Checklist</th>
                <th>Norm</th>
                <th className="text-right">Vragen</th>
                <th>Status</th>
                {canEdit && <th className="print:hidden" />}
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id} className={t.active ? undefined : "text-neutral-400"}>
                  <td>
                    <Link href={`/audits/checklists/${t.id}`} className="font-medium">
                      {t.name}
                    </Link>
                    <RichText className="text-xs text-neutral-500" text={t.description} />
                  </td>
                  <td>{t.norm?.code ?? "—"}</td>
                  <td className="text-right tabular-nums">{t._count.questions}</td>
                  <td>{t.active ? <Badge className="bg-green-100 text-green-800">In gebruik</Badge> : <Badge>Niet actief</Badge>}</td>
                  {canEdit && (
                    <td className="text-right whitespace-nowrap print:hidden">
                      <span className="inline-flex gap-1">
                        <Link href={`/audits/checklists/${t.id}`} className="btn-secondary px-2 py-1 text-xs no-underline">
                          ✎ Bewerken
                        </Link>
                        <ActionButton action={copyTemplate.bind(null, t.id)} label="Kopie" title="Kopie maken" />
                        <ActionButton
                          action={deleteTemplate.bind(null, t.id)}
                          label="Verwijderen"
                          title="Checklist verwijderen"
                          confirm={`Checklist "${t.name}" verwijderen? Audits waarin hij al is gebruikt, houden hun vragen.`}
                        />
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canEdit && (
        <section className="card">
          <h2 className="mb-3">Nieuwe checklist</h2>
          <Form action={createTemplate} className="grid gap-3 md:grid-cols-3">
            <Field label="Naam" className="md:col-span-2">
              <input name="name" required maxLength={200} className="input" placeholder="Bijv. BRL SVMS-007 interne audit" />
            </Field>
            <Field label="Hoort bij norm (optioneel)">
              <Select name="normId" options={norms.map((n) => ({ value: n.id, label: n.code }))} placeholder="— Geen —" />
            </Field>
            <Field label="Omschrijving (optioneel)" className="md:col-span-3">
              <RichTextarea name="description" rows={1} />
            </Field>
            <Field
              label="Vragen (optioneel, je kunt ze ook later toevoegen)"
              hint={
                'Eén vraag per regel. Een nummer vooraan wordt het artikel ("2.1.3 Is er …"). Een regel die met # begint of op : eindigt is een kopje. Plakken uit Excel kan ook (kolommen: nr, vraag, wat bekijken).'
              }
              className="md:col-span-3"
            >
              <textarea
                name="questions"
                rows={6}
                className="input font-mono text-sm"
                placeholder={
                  "# Hoofdstuk 2 – Eisen aan de sloopaannemer\n2.1.1 Is er een gedocumenteerd managementsysteem?\n2.1.2 Bevat het systeemhandboek minimaal …?"
                }
              />
            </Field>
            <div className="md:col-span-3">
              <SubmitButton>Checklist aanmaken</SubmitButton>
            </div>
          </Form>
        </section>
      )}
    </>
  );
}
