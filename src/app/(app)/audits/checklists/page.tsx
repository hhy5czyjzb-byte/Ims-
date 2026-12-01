import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { Badge, EmptyState, Field, PageHeader, Select } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { createTemplate } from "./actions";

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
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id} className={t.active ? undefined : "text-neutral-400"}>
                  <td>
                    <Link href={`/audits/checklists/${t.id}`} className="font-medium">
                      {t.name}
                    </Link>
                    {t.description && <div className="text-xs text-neutral-500">{t.description}</div>}
                  </td>
                  <td>{t.norm?.code ?? "—"}</td>
                  <td className="text-right tabular-nums">{t._count.questions}</td>
                  <td>{t.active ? <Badge className="bg-green-100 text-green-800">In gebruik</Badge> : <Badge>Niet actief</Badge>}</td>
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
              <textarea name="description" rows={1} className="input" />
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
