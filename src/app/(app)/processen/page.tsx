import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { ROLE_LABEL } from "@/lib/labels";
import { getLookups } from "@/lib/lookups";
import { Disclosure, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { createProcess } from "./actions";
import { Form } from "@/components/form";
import { RichTextarea } from "@/components/rich-textarea";

export const metadata = { title: "Processen" };

export default async function ProcessesPage() {
  const user = await requireUser();
  const [processes, disciplines, lookups] = await Promise.all([
    prisma.process.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { owner: { select: { name: true } }, _count: { select: { steps: true, documents: true, requirements: true } } },
    }),
    prisma.discipline.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getLookups(),
  ]);
  const canEdit = can(user.role, "processes.edit");

  // Proceskaart: kolom per discipline, plus bedrijfsbrede processen.
  const columns = [{ id: null as string | null, name: "Bedrijfsbreed" }, ...disciplines.map((d) => ({ id: d.id as string | null, name: d.name }))].map(
    (col) => ({ ...col, processes: processes.filter((p) => p.disciplineId === col.id) }),
  );

  return (
    <>
      <PageHeader
        title="Processen"
        description="Proceskaart per bedrijfsonderdeel. Klik op een proces voor de processtappen, termijnen, documenten en eigenaarschap (RACI); met Bewerken pas je alles aan."
      />

      {!canEdit && (
        <p className="mb-4 rounded-md bg-neutral-100 px-3 py-2 text-xs text-neutral-600 print:hidden">
          Alleen QHSE kan processen aanmaken en wijzigen. Je bent nu ingelogd als <b>{ROLE_LABEL[user.role]}</b>.
        </p>
      )}
      {canEdit && (
        <div className="mb-6">
          <Disclosure summary="Nieuw proces aanmaken" open={processes.length === 0}>
            <Form action={createProcess} className="grid gap-4 md:grid-cols-3">
              <Field label="Naam" className="md:col-span-2">
                <input name="name" required maxLength={200} className="input" placeholder="Bijv. Productie prefab elementen" />
              </Field>
              <Field label="Code (optioneel)">
                <input name="code" maxLength={30} className="input" placeholder="P-PRE-01" />
              </Field>
              <Field label="Discipline">
                <Select name="disciplineId" options={lookups.disciplines} placeholder="Bedrijfsbreed" />
              </Field>
              <Field label="Proceseigenaar">
                <Select name="ownerId" options={lookups.users} placeholder="— Kies —" />
              </Field>
              <Field label="Doel van het proces" className="md:col-span-3">
                <RichTextarea name="purpose" rows={2} />
              </Field>
              <input type="hidden" name="sortOrder" value="0" />
              <div className="md:col-span-3">
                <SubmitButton>Proces aanmaken en stappen toevoegen</SubmitButton>
              </div>
            </Form>
          </Disclosure>
        </div>
      )}

      {processes.length === 0 ? (
        <EmptyState>Nog geen processen vastgelegd.</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {columns.map((col) => (
            <section key={col.id ?? "algemeen"} className="rounded-lg bg-neutral-100 p-3">
              <h2 className="mb-3 border-b-2 border-brand-red pb-1 text-sm tracking-wide uppercase">{col.name}</h2>
              {col.processes.length === 0 ? (
                <p className="text-xs text-neutral-400">Geen processen</p>
              ) : (
                <ul className="space-y-2">
                  {col.processes.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/processen/${p.id}`}
                        className="block rounded-md border border-neutral-200 bg-white p-3 text-inherit no-underline shadow-sm transition hover:border-brand-red hover:no-underline"
                      >
                        <div className="font-medium text-neutral-900">{p.name}</div>
                        {p.code && <div className="text-xs text-neutral-500">{p.code}</div>}
                        <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-neutral-500">
                          <span>{p._count.steps} stappen</span>
                          <span>{p._count.documents} docs</span>
                          <span>{p._count.requirements} eisen</span>
                        </div>
                        {p.owner && <div className="mt-1 text-xs text-neutral-500">Eigenaar: {p.owner.name}</div>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
