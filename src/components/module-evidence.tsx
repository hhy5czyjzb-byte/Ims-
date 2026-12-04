import Link from "next/link";
import { prisma } from "@/lib/db";
import { can, type RbacUser } from "@/lib/rbac";
import { getRequirementOptions } from "@/lib/lookups";
import { defaultSourceName, sortLinkedRequirements } from "@/lib/evidence-sources";
import { Disclosure } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { saveModuleEvidence } from "@/app/(app)/normen/bewijsbronnen/actions";

/**
 * Blok "Normeisen" op de pagina van een onderdeel (bijv. Context en stakeholders): de bewijsbronnen van dat onderdeel uit
 * Normenbeheer → Bewijsbronnen, met de normeisen die ze afdekken. Zelfde gegevens en werkwijze als op de pagina van de bron.
 */
export async function ModuleEvidenceCard({ moduleKey, user, intro }: { moduleKey: string; user: RbacUser; intro?: string }) {
  const canEdit = can(user, "norms.edit");
  const [sources, groups] = await Promise.all([
    prisma.evidenceSource.findMany({
      where: { moduleKey },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        active: true,
        updatedAt: true,
        requirements: { select: { id: true, clause: true, title: true, normId: true, norm: { select: { code: true } } } },
      },
    }),
    canEdit ? getRequirementOptions() : Promise.resolve([]),
  ]);
  const primary = sources[0];
  return (
    <section className="card mb-6 text-sm">
      <h2 className="mb-1">Normeisen</h2>
      <p className="mb-2 text-neutral-600">
        {intro ?? "Dit onderdeel is het bewijs voor de volgende normeisen; in Normenbeheer tellen ze als afgedekt."} De koppeling is een{" "}
        <Link href="/normen/bewijsbronnen">bewijsbron</Link> en werkt hetzelfde als bij de andere onderdelen.
      </p>
      {sources.length === 0 && <p className="text-neutral-500">Nog niet gekoppeld.</p>}
      {sources.map((s) => {
        const reqs = sortLinkedRequirements(s.requirements);
        return (
          <div key={s.id} className={`mb-2 ${s.active ? "" : "opacity-50"}`}>
            {sources.length > 1 || !s.active ? (
              <div className="mb-1 text-xs font-medium text-neutral-600">
                <Link href={`/normen/bewijsbronnen/${s.id}`}>{s.name}</Link>
                {!s.active && " · niet actief (telt niet mee)"}
              </div>
            ) : null}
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
              <p className="text-neutral-500">Nog geen normeisen gekoppeld.</p>
            )}
          </div>
        );
      })}
      {canEdit && (
        <div className="mt-3 print:hidden">
          <Disclosure compact summary={primary?.requirements.length ? "Normeisen wijzigen" : "Normeisen koppelen"}>
            <Form key={primary?.updatedAt.toISOString() ?? "nieuw"} action={saveModuleEvidence.bind(null, moduleKey)} className="mt-2 space-y-2">
              {sources.length > 1 && <p className="text-xs text-neutral-500">Je wijzigt hier de bron &ldquo;{primary.name}&rdquo;.</p>}
              {!primary && <p className="text-xs text-neutral-500">Bij opslaan wordt de bewijsbron &ldquo;{defaultSourceName(moduleKey)}&rdquo; aangemaakt.</p>}
              <CheckboxPicker
                name="requirementIds"
                groups={groups.map((g) => ({ label: g.norm, options: g.options }))}
                selected={primary?.requirements.map((r) => r.id) ?? []}
                height="14rem"
              />
              <p className="text-xs text-neutral-500">Kies je een hoofdstuk, dan worden de onderliggende paragrafen meegekoppeld.</p>
              <SubmitButton variant="secondary">Opslaan</SubmitButton>
            </Form>
          </Disclosure>
          {primary && (
            <Link href={`/normen/bewijsbronnen/${primary.id}`} className="ml-1 text-xs">
              Bewijsbron bekijken
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
