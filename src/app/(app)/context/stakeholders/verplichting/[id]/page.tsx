import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { legalDisplayCode } from "@/lib/compliance";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ContextNav } from "@/components/context-nav";
import { ObligationFields } from "@/components/stakeholder-forms";
import { deleteObligation, updateObligation } from "../../../actions";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Verplichting wijzigen" };

export default async function EditObligationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePagePermission("context.edit");
  const { id } = await params;
  const [o, stakeholders, legal] = await Promise.all([
    prisma.stakeholderObligation.findUnique({
      where: { id },
      include: { stakeholders: { select: { id: true } }, legalRequirements: { select: { id: true } } },
    }),
    prisma.stakeholder.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.legalRequirement.findMany({
      where: { active: true },
      orderBy: [{ externalRef: "asc" }, { title: "asc" }],
      select: { id: true, number: true, externalRef: true, title: true },
    }),
  ]);
  if (!o) notFound();
  await logAudit({ user, action: "VIEW", entityType: "StakeholderObligation", entityId: o.id, summary: `Verplichting bekeken` });
  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/context", label: "Context en stakeholders" },
          { href: "/context/stakeholders#verplichtingen", label: "Verplichtingen" },
        ]}
        title={o.stakeholderText}
        description={<RichText text={o.obligation} />}
      />
      <ContextNav />
      <section className="card max-w-5xl">
        <ObligationFields
          key={o.updatedAt.toISOString()}
          obligation={o}
          selectedStakeholders={o.stakeholders.map((s) => s.id)}
          selectedLegal={o.legalRequirements.map((l) => l.id)}
          stakeholderOptions={stakeholders.map((s) => ({ value: s.id, label: s.name }))}
          legalOptions={legal.map((l) => ({ value: l.id, label: `${legalDisplayCode(l)} ${l.title}` }))}
          formAction={updateObligation.bind(null, id)}
          submitLabel="Opslaan"
        />
        <Form action={deleteObligation.bind(null, id)} className="mt-4 border-t border-neutral-200 pt-3">
          <SubmitButton variant="link" confirm="Deze verplichting verwijderen?">
            Verwijderen
          </SubmitButton>
        </Form>
      </section>
    </>
  );
}
