import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { getRequirementOptions } from "@/lib/lookups";
import { evidenceHref, isExternalHref, moduleLabel, sortLinkedRequirements } from "@/lib/evidence-sources";
import { Badge, Disclosure } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { Form } from "@/components/form";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { RichText } from "@/components/rich-text";
import { EvidenceSourceFields } from "@/components/evidence-source-fields";
import { deleteEvidenceSource, saveEvidenceRequirements, updateEvidenceSource } from "../actions";

export default async function EvidenceSourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const source = await prisma.evidenceSource.findUnique({
    where: { id },
    include: { requirements: { select: { id: true, clause: true, title: true, normId: true, norm: { select: { code: true } } } } },
  });
  if (!source) notFound();
  await logAudit({ user, action: "VIEW", entityType: "EvidenceSource", entityId: id });
  const canEdit = can(user, "norms.edit");
  const requirementGroups = canEdit ? await getRequirementOptions() : [];
  const reqs = sortLinkedRequirements(source.requirements);
  const href = evidenceHref(source);

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/normen", label: "Normenbeheer" },
          { href: "/normen/bewijsbronnen", label: "Bewijsbronnen" },
        ]}
        title={source.name}
        description={
          <>
            {moduleLabel(source.moduleKey) ? `Onderdeel van het IMS: ${moduleLabel(source.moduleKey)}` : "Bewijs buiten het IMS"}
            {!source.active && <Badge className="ml-2">Niet actief — telt niet mee in de normdekking</Badge>}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card text-sm">
          <h2 className="mb-2">Wat is het bewijs?</h2>
          <RichText as="div" text={source.description} empty={<span className="text-neutral-500">Geen omschrijving.</span>} />
          {href && (
            <p className="mt-3">
              {isExternalHref(href) ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                  Openen ↗
                </a>
              ) : (
                <Link href={href} className="btn-secondary">
                  Naar {moduleLabel(source.moduleKey) ?? href}
                </Link>
              )}
            </p>
          )}
        </div>

        <div className="card text-sm">
          <h2 className="mb-2">Normeisen die deze bron afdekt ({reqs.length})</h2>
          {reqs.length ? (
            <ul className="flex flex-wrap gap-2">
              {reqs.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/normen/${r.normId}/eisen/${r.id}`}
                    className="inline-block rounded border border-neutral-200 px-2 py-0.5 text-xs no-underline hover:border-brand-red"
                  >
                    {r.norm.code} {r.clause} {r.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-neutral-500">Nog niet gekoppeld. Deze bron telt pas mee in de normdekking als er normeisen aan hangen.</p>
          )}
          {canEdit && (
            <div className="mt-3 print:hidden">
              <Disclosure compact summary={reqs.length ? "Normeisen wijzigen" : "Normeisen koppelen"} open={!reqs.length}>
                <Form key={source.updatedAt.toISOString()} action={saveEvidenceRequirements.bind(null, source.id)} className="mt-2 space-y-2">
                  <CheckboxPicker
                    name="requirementIds"
                    groups={requirementGroups.map((g) => ({ label: g.norm, options: g.options }))}
                    selected={reqs.map((r) => r.id)}
                    height="16rem"
                  />
                  <p className="text-xs text-neutral-500">
                    Kies je een hoofdstuk (bijv. 8.4), dan worden de onderliggende paragrafen meegekoppeld: de dekking telt per laagste paragraaf.
                  </p>
                  <SubmitButton variant="secondary">Opslaan</SubmitButton>
                </Form>
              </Disclosure>
            </div>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="mt-6 print:hidden">
          <Disclosure summary="Gegevens wijzigen">
            <Form key={source.updatedAt.toISOString()} action={updateEvidenceSource.bind(null, source.id)} className="grid gap-4 md:grid-cols-2">
              <EvidenceSourceFields source={source} />
              <div className="md:col-span-2">
                <SubmitButton>Opslaan</SubmitButton>
              </div>
            </Form>
            <Form action={deleteEvidenceSource.bind(null, source.id)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton variant="link" confirm="Deze bewijsbron verwijderen? De koppelingen met normeisen vervallen.">
                Bewijsbron verwijderen
              </SubmitButton>
            </Form>
          </Disclosure>
        </div>
      )}
    </>
  );
}
