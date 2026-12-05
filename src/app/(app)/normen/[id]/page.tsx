import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { isCovered } from "@/lib/coverage";
import { notApplicableSet } from "@/lib/applicability";
import { coveredEquivalents } from "@/lib/norm-equivalence";
import { loadEquivalents } from "@/lib/norm-equivalence-data";
import { can } from "@/lib/rbac";
import { flattenTree } from "@/lib/tree";
import { NORM_CATEGORY_LABEL, options } from "@/lib/labels";
import { Badge, Disclosure, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { createRequirement, deleteNorm, updateNorm } from "../actions";
import { Form } from "@/components/form";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

export default async function NormDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ weergave?: string }> }) {
  const { id } = await params;
  const showAll = (await searchParams).weergave === "alles";
  const user = await requireUser();
  const norm = await prisma.norm.findUnique({
    where: { id },
    include: {
      requirements: {
        include: {
          _count: {
            select: {
              documents: true,
              processes: true,
              processSteps: true,
              risks: true,
              legalRequirements: true,
              environmentalAspects: true,
              objectives: true,
              evidenceSources: { where: { active: true } },
              actions: true,
              children: true,
            },
          },
        },
      },
    },
  });
  if (!norm) notFound();
  await logAudit({ user, action: "VIEW", entityType: "Norm", entityId: id });

  const canEdit = can(user, "norms.edit");
  const allRows = flattenTree(norm.requirements);
  const na = notApplicableSet(norm.requirements);
  const equivalents = await loadEquivalents(norm.code, norm.requirements);
  // Standaard alleen de eisen die meetellen in de dekking: geen hoofdstukken/kopjes en geen eisen die niet van toepassing zijn.
  const counting = allRows.filter((r) => r._count.children === 0 && !na.has(r.id));
  const rows = showAll ? allRows : counting;
  const byId = new Map(norm.requirements.map((r) => [r.id, r]));
  const parentTitle = (r: (typeof allRows)[number]) => {
    const p = r.parentId ? byId.get(r.parentId) : undefined;
    return p ? (p.title.startsWith(p.clause) ? p.title : `${p.clause} ${p.title}`) : null;
  };
  const parentOptions = allRows.map((r) => ({ value: r.id, label: `${"  ".repeat(r.depth)}${r.clause} ${r.title}` }));

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/normen", label: "Normenbeheer" }]}
        title={`${norm.code}${norm.version ? `:${norm.version}` : ""}`}
        description={
          <>
            {norm.name} · <Badge>{NORM_CATEGORY_LABEL[norm.category]}</Badge>
            <RichText as="span" className="mt-1 block" text={norm.description} />
          </>
        }
      />

      {canEdit && (
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Disclosure summary="Eis of hoofdstuk toevoegen" open={allRows.length === 0}>
            <Form resetOnSuccess action={createRequirement.bind(null, norm.id)} className="grid gap-3 sm:grid-cols-4">
              <Field label="Paragraaf">
                <input name="clause" required maxLength={30} className="input" placeholder="7.5.3" />
              </Field>
              <Field label="Titel" className="sm:col-span-3">
                <input name="title" required maxLength={300} className="input" />
              </Field>
              <Field label="Onder (optioneel)" className="sm:col-span-4">
                <Select name="parentId" options={parentOptions} placeholder="— Hoofdniveau —" />
              </Field>
              <Field label="Toelichting / eistekst" className="sm:col-span-4">
                <RichTextarea name="description" rows={2} />
              </Field>
              <input type="hidden" name="sortOrder" value="0" />
              <div className="sm:col-span-4">
                <SubmitButton>Eis toevoegen</SubmitButton>
              </div>
            </Form>
          </Disclosure>
          <Disclosure summary="Norm wijzigen">
            <Form key={norm.updatedAt.toISOString()} action={updateNorm.bind(null, norm.id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Code">
                <input name="code" required defaultValue={norm.code} className="input" />
              </Field>
              <Field label="Naam">
                <input name="name" required defaultValue={norm.name} className="input" />
              </Field>
              <Field label="Versie / jaar">
                <input name="version" defaultValue={norm.version ?? ""} className="input" />
              </Field>
              <Field label="Categorie">
                <Select name="category" options={options(NORM_CATEGORY_LABEL)} defaultValue={norm.category} />
              </Field>
              <Field label="Omschrijving" className="sm:col-span-2">
                <RichTextarea name="description" rows={2} defaultValue={norm.description ?? ""} />
              </Field>
              <Field label="Volgorde">
                <input name="sortOrder" type="number" defaultValue={norm.sortOrder} className="input" />
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={norm.active} /> Actief
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <SubmitButton>Opslaan</SubmitButton>
              </div>
            </Form>
            <Form action={deleteNorm.bind(null, norm.id)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton variant="link" confirm={`Norm ${norm.code} en al haar eisen verwijderen? Koppelingen gaan verloren.`}>
                Norm verwijderen
              </SubmitButton>
            </Form>
          </Disclosure>
        </div>
      )}

      {allRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm print:hidden">
          <span className="text-neutral-600">
            {showAll
              ? `Alle ${allRows.length} regels, met hoofdstukken, kopjes en eisen die niet van toepassing zijn.`
              : `${counting.length} eisen die meetellen in de dekking${allRows.length > counting.length ? ` (${allRows.length - counting.length} hoofdstukken, kopjes en n.v.t. verborgen)` : ""}.`}
          </span>
          {allRows.length > counting.length && (
            <Link href={showAll ? `/normen/${norm.id}` : `/normen/${norm.id}?weergave=alles`}>{showAll ? "Alleen eisen die meetellen" : "Alles tonen"}</Link>
          )}
        </div>
      )}

      {allRows.length === 0 ? (
        <EmptyState>Deze norm heeft nog geen eisen.</EmptyState>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th className="w-24">Par.</th>
                <th>Eis</th>
                <th className="text-center">Documenten</th>
                <th className="text-center">Processen</th>
                <th className="text-center">Stappen</th>
                <th className="text-center">Risico&apos;s</th>
                <th className="text-center">Acties</th>
                <th className="text-center" title="Wettelijke eisen, milieuaspecten, doelstellingen en bewijsbronnen (o.a. context en stakeholders)">
                  Overig
                </th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isChapter = r._count.children > 0;
                const refs = equivalents.get(r.id) ?? [];
                const ownEvidence = isCovered(r._count);
                const covered = isCovered({ ...r._count, equivalents: coveredEquivalents(refs) });
                const parent = showAll ? null : parentTitle(r);
                return (
                  <tr key={r.id} className={isChapter ? "bg-neutral-50" : ""}>
                    <td className="tabular-nums" style={{ paddingLeft: `${0.75 + (showAll ? r.depth : 0) * 1}rem` }}>
                      {r.clause}
                    </td>
                    <td>
                      <Link href={`/normen/${norm.id}/eisen/${r.id}`} className={isChapter ? "font-semibold" : ""}>
                        {r.title}
                      </Link>
                      {parent && <div className="text-xs text-neutral-500">{parent}</div>}
                      {refs.length > 0 && (
                        <div className="text-xs text-neutral-500">
                          Gelijk aan{" "}
                          {refs.map((x, i) => (
                            <span key={x.id}>
                              {i > 0 && ", "}
                              {x.norm} {x.clause}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <Count n={r._count.documents} />
                    <Count n={r._count.processes} />
                    <Count n={r._count.processSteps} />
                    <Count n={r._count.risks} />
                    <Count n={r._count.actions} />
                    <Count n={r._count.legalRequirements + r._count.environmentalAspects + r._count.objectives + r._count.evidenceSources} />
                    <td>
                      {isChapter ? (
                        <span className="text-xs text-neutral-400">Hoofdstuk</span>
                      ) : na.has(r.id) ? (
                        <span className="text-xs text-neutral-500" title={r.notApplicableReason ?? undefined}>
                          Niet van toepassing
                        </span>
                      ) : covered && !ownEvidence ? (
                        <Badge className="bg-green-100 text-green-800">
                          Bewijs via {refs.find((x) => x.covered)?.norm} {refs.find((x) => x.covered)?.clause}
                        </Badge>
                      ) : covered ? (
                        <Badge className="bg-green-100 text-green-800">Bewijs aanwezig</Badge>
                      ) : (
                        <Badge className="bg-red-100 text-brand-red-dark">Geen bewijs</Badge>
                      )}
                    </td>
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

function Count({ n }: { n: number }) {
  return <td className={`text-center tabular-nums ${n === 0 ? "text-neutral-300" : ""}`}>{n}</td>;
}
