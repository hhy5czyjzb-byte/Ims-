import { NormenNav } from "@/app/(app)/normen/normen-nav";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getRequirementOptions } from "@/lib/lookups";
import { evidenceHref, isExternalHref, moduleLabel, sortLinkedRequirements, SUGGESTED_SOURCES } from "@/lib/evidence-sources";
import { Badge, Disclosure, EmptyState } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { Form } from "@/components/form";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { ActionButton } from "@/components/action-button";
import { RichText } from "@/components/rich-text";
import { shortText } from "@/lib/rich-text";
import { EvidenceSourceFields } from "@/components/evidence-source-fields";
import { addSuggestedSources, createEvidenceSource } from "./actions";

export const metadata = { title: "Bewijsbronnen" };

export default async function EvidenceSourcesPage() {
  const user = await requireUser();
  const canEdit = can(user, "norms.edit");
  const [sources, requirementGroups] = await Promise.all([
    prisma.evidenceSource.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { requirements: { select: { id: true, clause: true, normId: true, norm: { select: { code: true } } } } },
    }),
    canEdit ? getRequirementOptions() : Promise.resolve([]),
  ]);
  const names = new Set(sources.map((s) => s.name.toLowerCase()));
  const missing = SUGGESTED_SOURCES.filter((s) => !names.has(s.name.toLowerCase()));

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/normen", label: "Normenbeheer" }]}
        title="Bewijsbronnen"
        description="Onderdelen van het IMS (zoals de leveranciersbeoordeling, audits of de directiebeoordeling) of registraties daarbuiten (SharePoint, Appy, keuringsregister) die normeisen afdekken. Een actieve bron telt als bewijs in de normdekking en de normmatrix. Je maakt ze zelf aan; er hoeft niets voor geprogrammeerd te worden."
      />
      <NormenNav active="bewijsbronnen" />

      {canEdit && (
        <div className="mb-6 space-y-3">
          <Disclosure summary="Bewijsbron toevoegen">
            <Form action={createEvidenceSource} className="grid gap-4 md:grid-cols-2">
              <EvidenceSourceFields />
              <div className="md:col-span-2">
                <div className="mb-1 text-sm font-medium">Normeisen die deze bron afdekt</div>
                <CheckboxPicker
                  name="requirementIds"
                  groups={requirementGroups.map((g) => ({ label: g.norm, options: g.options }))}
                  selected={[]}
                  height="14rem"
                />
                <p className="mt-1 text-xs text-neutral-500">Kies je een hoofdstuk, dan worden de onderliggende paragrafen meegekoppeld.</p>
              </div>
              <div className="md:col-span-2">
                <SubmitButton>Bewijsbron opslaan</SubmitButton>
              </div>
            </Form>
          </Disclosure>
          {missing.length > 0 && (
            <div className="card text-sm">
              <h2 className="mb-1">Voorstel</h2>
              <p className="mb-2 text-neutral-600">
                Deze onderdelen van het IMS zijn zelf bewijs, maar hangen niet vanzelf aan normeisen. Met de knop worden ze toegevoegd en gekoppeld aan de
                paragrafen die erbij horen; daarna kun je ze aanpassen of weer verwijderen.
              </p>
              <ul className="mb-3 list-disc space-y-0.5 pl-5">
                {missing.map((s) => (
                  <li key={s.name}>
                    <span className="font-medium">{s.name}</span>{" "}
                    <span className="text-neutral-500">— {s.clauses.map((c) => `${c.norm} ${c.clause}`).join(", ")}</span>
                  </li>
                ))}
              </ul>
              <ActionButton action={addSuggestedSources} label={`Voorstel toevoegen (${missing.length})`} />
            </div>
          )}
        </div>
      )}

      {sources.length === 0 ? (
        <EmptyState>Nog geen bewijsbronnen. {canEdit ? "Voeg er hierboven een toe of neem het voorstel over." : ""}</EmptyState>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Bewijsbron</th>
                <th>Onderdeel</th>
                <th>Link</th>
                <th>Normeisen</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => {
                const href = evidenceHref(s);
                const reqs = sortLinkedRequirements(s.requirements);
                return (
                  <tr key={s.id} className={s.active ? "" : "opacity-50"}>
                    <td>
                      <Link href={`/normen/bewijsbronnen/${s.id}`} className="font-medium">
                        {s.name}
                      </Link>
                      {s.description && <RichText as="div" className="text-xs text-neutral-500" text={shortText(s.description, 140)} />}
                    </td>
                    <td>{moduleLabel(s.moduleKey) ?? <span className="text-neutral-400">Buiten het IMS</span>}</td>
                    <td className="max-w-56 truncate">
                      {href ? (
                        isExternalHref(href) ? (
                          <a href={href} target="_blank" rel="noopener noreferrer">
                            Openen ↗
                          </a>
                        ) : (
                          <Link href={href}>{href}</Link>
                        )
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </td>
                    <td>
                      {reqs.length ? (
                        <span title={reqs.map((r) => `${r.norm.code} ${r.clause}`).join(", ")}>
                          {reqs.length} ·{" "}
                          {reqs
                            .slice(0, 4)
                            .map((r) => `${r.norm.code} ${r.clause}`)
                            .join(", ")}
                          {reqs.length > 4 ? " …" : ""}
                        </span>
                      ) : (
                        <span className="text-brand-red-dark">Nog geen</span>
                      )}
                    </td>
                    <td>{s.active ? <Badge className="bg-green-100 text-green-800">Actief</Badge> : <Badge>Niet actief</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
