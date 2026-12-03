import Link from "next/link";
import { notFound } from "next/navigation";
import { RaciType } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { getLookups, getRequirementOptions } from "@/lib/lookups";
import { RACI_CLASS, RACI_LABEL, ROLE_LABEL } from "@/lib/labels";
import { residual, riskDisplayCode } from "@/lib/risk";
import { ScoreBadge } from "@/components/risk-matrix";
import { LegalLinkItems, legalLinkSelect } from "@/components/legal-links";
import { AspectLinkItems, aspectLinkSelect } from "@/components/aspect-links";
import { Badge } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { ProcessFlow, RaciMatrix } from "@/components/process-flow";
import { coreTerm, processProblems, STEP_KIND_LABEL, stepNumbers, type FlowStep } from "@/lib/process-flow";
import { ProcessEditMode } from "./edit-mode";
import { ReleaseCard } from "./release-card";
import { parseSnapshot, snapshotSteps } from "@/lib/process-version";
import { formatDate } from "@/lib/format";
import { RichText } from "@/components/rich-text";

const RACI_ORDER: RaciType[] = ["R", "A", "C", "I"];

export default async function ProcessDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ stap?: string; bewerken?: string; wijzig?: string; versie?: string }>;
}) {
  const { id } = await params;
  const { stap, bewerken, wijzig, versie } = await searchParams;
  const user = await requireUser();

  const live = await prisma.process.findUnique({
    where: { id },
    include: {
      discipline: true,
      owner: true,
      documents: { orderBy: { title: "asc" } },
      requirements: { include: { norm: true } },
      risks: { where: { status: { not: "CLOSED" } }, orderBy: { number: "asc" } },
      legalRequirements: { where: { active: true }, select: legalLinkSelect, orderBy: [{ externalRef: "asc" }, { number: "asc" }] },
      environmentalAspects: { where: { active: true }, select: aspectLinkSelect, orderBy: [{ significant: "desc" }, { number: "asc" }] },
      steps: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          raci: { include: { jobFunction: true, user: true }, orderBy: { createdAt: "asc" } },
          transitionsOut: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, toStepId: true, label: true } },
          documents: { orderBy: { title: "asc" } },
          requirements: { include: { norm: true } },
        },
      },
    },
  });
  if (!live) notFound();

  const canEdit = can(user.role, "processes.edit");
  const editing = canEdit && bewerken === "1";

  // Versies: wie niet bewerkt ziet de laatst vrijgegeven versie; ?versie= toont een bepaalde versie; QHSE ziet het concept.
  const versions = await prisma.processVersion.findMany({
    where: { processId: id },
    orderBy: { releasedAt: "desc" },
    select: { id: true, version: true, note: true, releasedAt: true, releasedByName: true },
  });
  const latest = versions[0] ?? null;
  const shownMeta = editing ? null : (versions.find((v) => v.id === versie) ?? (!canEdit ? latest : null));
  const shownSnap = shownMeta
    ? parseSnapshot((await prisma.processVersion.findUnique({ where: { id: shownMeta.id }, select: { snapshot: true } }))?.snapshot)
    : null;
  const process = shownSnap
    ? {
        ...live,
        name: shownSnap.name,
        code: shownSnap.code,
        purpose: shownSnap.purpose,
        description: shownSnap.description,
        input: shownSnap.input,
        output: shownSnap.output,
        owner: (shownSnap.owner ? { ...live.owner, name: shownSnap.owner } : null) as typeof live.owner,
        discipline: (shownSnap.discipline ? { ...live.discipline, name: shownSnap.discipline } : null) as typeof live.discipline,
        steps: snapshotSteps(shownSnap) as unknown as typeof live.steps,
      }
    : live;
  await logAudit({
    user,
    action: "VIEW",
    entityType: "Process",
    entityId: id,
    summary: shownMeta ? `Proces bekeken (versie ${shownMeta.version})` : undefined,
  });
  const selected = process.steps.find((s) => s.id === stap) ?? null;
  const transitions = process.steps.flatMap((s) => s.transitionsOut.map((t) => ({ id: t.id, fromStepId: s.id, toStepId: t.toStepId, label: t.label })));
  const flowSteps: FlowStep[] = process.steps.map((s) => {
    const a = s.raci.find((r) => r.type === "A");
    return { id: s.id, name: s.name, type: s.type, accountable: a ? (a.jobFunction?.name ?? a.user?.name) : null, term: coreTerm(s.term), raci: s.raci };
  });
  const problems = processProblems(flowSteps, transitions);
  const numbers = stepNumbers(process.steps);

  const [lookups, requirementGroups, allDocuments] = editing
    ? await Promise.all([
        getLookups(),
        getRequirementOptions(),
        prisma.document.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true, documentNumber: true } }),
      ])
    : [null, [], []];
  const documentGroups = [
    { label: "Documenten", options: allDocuments.map((d) => ({ value: d.id, label: d.documentNumber ? `${d.documentNumber} — ${d.title}` : d.title })) },
  ];

  const header = (
    <PageHeader
      breadcrumb={[{ href: "/processen", label: "Processen" }]}
      title={editing ? `${process.name} — bewerken` : process.name}
      print={!editing}
      description={
        <>
          {process.code && <span className="mr-2 font-mono text-xs">{process.code}</span>}
          {process.discipline?.name ?? "Bedrijfsbreed"}
          {process.owner && <> · Proceseigenaar: {process.owner.name}</>}
          {" · "}
          {shownMeta ? (
            <b>
              Versie {shownMeta.version}, vrijgegeven op {formatDate(shownMeta.releasedAt)} door {shownMeta.releasedByName}
            </b>
          ) : live.status === "RELEASED" && latest ? (
            <b>
              Versie {latest.version}, vrijgegeven op {formatDate(latest.releasedAt)} door {latest.releasedByName}
            </b>
          ) : (
            <b className="text-amber-800">{live.version ? `Concept (wijzigingen sinds versie ${live.version})` : "Concept, nog niet vrijgegeven"}</b>
          )}
        </>
      }
      actions={
        canEdit &&
        (editing ? (
          <Link href={`/processen/${id}`} className="btn">
            Klaar met bewerken
          </Link>
        ) : shownMeta ? null : (
          <Link href={`/processen/${id}?bewerken=1`} className="btn">
            Bewerken
          </Link>
        ))
      }
    />
  );

  if (editing && lookups) {
    return (
      <>
        {header}
        <ProcessEditMode
          process={live}
          problems={problems}
          stepProblems={Object.fromEntries(flowSteps.map((s) => [s.id, processProblems([s], transitions).map((p) => p.replace(/^Stap \d+ \([^)]*\) /, ""))]))}
          editStepId={process.steps.some((s) => s.id === wijzig) ? (wijzig ?? null) : null}
          lookups={lookups}
          documentGroups={documentGroups}
          requirementGroups={requirementGroups.map((g) => ({ label: g.norm, options: g.options }))}
        />
      </>
    );
  }

  return (
    <>
      {header}
      {!canEdit && (
        <p className="mb-4 rounded-md bg-neutral-100 px-3 py-2 text-xs text-neutral-600 print:hidden">
          Alleen QHSE kan processen aanmaken, wijzigen en vrijgeven. Je bent nu ingelogd als <b>{ROLE_LABEL[user.role]}</b>.
        </p>
      )}
      {shownMeta && shownMeta.id !== latest?.id && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Je bekijkt een eerdere versie ({shownMeta.version}). De geldende versie is {latest?.version}.{" "}
          <Link href={`/processen/${id}`}>Naar de geldende versie →</Link>
        </p>
      )}
      {canEdit && shownMeta && (
        <p className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 print:hidden">
          Je bekijkt vrijgegeven versie {shownMeta.version} (alleen-lezen). <Link href={`/processen/${id}`}>Terug naar het concept →</Link>
        </p>
      )}
      {canEdit && !shownMeta && live.status === "CONCEPT" && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">
          {latest ? (
            <>
              Concept: de wijzigingen sinds versie {latest.version} zijn nog niet vrijgegeven; anderen zien versie {latest.version}.{" "}
              <Link href={`/processen/${id}?versie=${latest.id}`}>Versie {latest.version} bekijken</Link> ·{" "}
            </>
          ) : (
            <>Concept: dit proces is nog niet vrijgegeven. </>
          )}
          <a href="#vrijgave">Vrijgeven →</a>
        </p>
      )}
      {!canEdit && !latest && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Concept: dit proces is nog niet vrijgegeven door QHSE.
        </p>
      )}

      {(process.purpose || process.input || process.output || process.description) && (
        <div className="card mb-6 grid gap-4 text-sm md:grid-cols-3">
          {process.purpose && (
            <Info label="Doel" className="md:col-span-3">
              {process.purpose}
            </Info>
          )}
          {process.description && (
            <Info label="Omschrijving" className="md:col-span-3">
              {process.description}
            </Info>
          )}
          {process.input && <Info label="Input">{process.input}</Info>}
          {process.output && <Info label="Output">{process.output}</Info>}
        </div>
      )}

      {/* Processchema */}
      <h2 className="mb-3">Processchema</h2>
      {canEdit && !shownMeta && problems.length > 0 && (
        <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">
          Het schema is nog niet compleet ({problems.length} {problems.length === 1 ? "punt" : "punten"}).{" "}
          <Link href={`/processen/${id}?bewerken=1`}>Bekijken en aanvullen →</Link>
        </div>
      )}
      {process.steps.length === 0 ? (
        <p className="mb-4 text-sm text-neutral-500">Nog geen stappen.</p>
      ) : (
        <ProcessFlow steps={flowSteps} transitions={transitions} />
      )}

      {process.steps.length > 0 && (
        <section className="card mb-6 overflow-x-auto p-0">
          <h3 className="px-4 pt-3 font-semibold">Werkwijze in één overzicht</h3>
          <p className="px-4 pb-2 text-xs text-neutral-500 print:hidden">
            Deze tabel komt uit de stappen.{" "}
            {canEdit && !shownMeta ? "Aanpassen: klik bij de stap op Wijzigen (omschrijving, termijn, wie en daarna)." : "Klik op een stap voor de details."}
          </p>
          <table className="table text-sm" data-export-name="Werkwijze">
            <thead>
              <tr>
                <th style={{ "--pw": "4%" } as React.CSSProperties}>Stap</th>
                <th style={{ "--pw": "32%" } as React.CSSProperties}>Wat</th>
                <th style={{ "--pw": "20%" } as React.CSSProperties}>Wie (R / A / C / I)</th>
                <th style={{ "--pw": "22%" } as React.CSSProperties}>Termijn</th>
                <th style={{ "--pw": "12%" } as React.CSSProperties}>Daarna</th>
                <th style={{ "--pw": "10%" } as React.CSSProperties}>In het IMS</th>
                {canEdit && !shownMeta && <th className="print:hidden" />}
              </tr>
            </thead>
            <tbody>
              {process.steps.map((s, i) => {
                const who = (t: RaciType) =>
                  s.raci
                    .filter((r) => r.type === t)
                    .map((r) => r.jobFunction?.name ?? r.user?.name)
                    .join(", ");
                return (
                  <tr key={s.id} id={`werkwijze-${s.id}`} className="scroll-mt-4 target:bg-amber-50">
                    <td className="font-semibold text-brand-red">{i + 1}</td>
                    <td>
                      <Link href={`/processen/${id}?stap=${s.id}#stap-detail`} scroll={false} className="font-medium">
                        {s.name}
                      </Link>
                      {s.type !== "ACTIVITY" && (
                        <Badge className={`ml-1 ${s.type === "DECISION" ? "bg-amber-100 text-amber-900" : "bg-neutral-200 text-neutral-700"}`}>
                          {STEP_KIND_LABEL[s.type]}
                        </Badge>
                      )}
                      <RichText className="mt-0.5 text-xs text-neutral-600" text={s.description} />
                    </td>
                    <td className="text-xs">
                      {RACI_ORDER.map((t) =>
                        who(t) ? (
                          <div key={t}>
                            <b>{t}</b> {who(t)}
                          </div>
                        ) : null,
                      )}
                      {!s.raci.length && <span className="text-neutral-400">—</span>}
                    </td>
                    <td className="text-xs whitespace-pre-line">{s.term ?? <span className="text-neutral-400">—</span>}</td>
                    <td className="text-xs">
                      {s.transitionsOut.length ? (
                        s.transitionsOut.map((t) => (
                          <div key={t.id}>
                            {t.label && <b>{t.label} </b>}→{" "}
                            <a href={`#werkwijze-${t.toStepId}`} title={process.steps.find((x) => x.id === t.toStepId)?.name}>
                              stap {numbers.get(t.toStepId)}
                            </a>
                          </div>
                        ))
                      ) : (
                        <span className="text-neutral-400">{s.type === "END" ? "einde" : "—"}</span>
                      )}
                    </td>
                    <td className="text-xs">{s.imsLink ? <Link href={s.imsLink}>{s.imsLink}</Link> : <span className="text-neutral-400">—</span>}</td>
                    {canEdit && !shownMeta && (
                      <td className="text-right print:hidden">
                        <Link href={`/processen/${id}?bewerken=1&wijzig=${s.id}#stap-${s.id}`} className="btn-secondary whitespace-nowrap">
                          Wijzigen
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <RaciMatrix steps={process.steps} />

      <ReleaseCard
        processId={id}
        canRelease={can(user.role, "processes.release") && !shownMeta}
        status={live.status}
        version={live.version}
        problems={shownMeta ? [] : problems}
        hasSteps={live.steps.length > 0}
        versions={versions}
        shownId={shownMeta?.id ?? (live.status === "RELEASED" ? latest?.id : undefined)}
      />

      {canEdit && process.steps.length === 0 && (
        <p className="mb-6">
          <Link href={`/processen/${id}?bewerken=1`} className="btn">
            Stappen toevoegen
          </Link>
        </p>
      )}

      {/* Detail van de gekozen stap */}
      {selected && (
        <section id="stap-detail" className="card mb-8 scroll-mt-4 border-brand-red/40" aria-label={`Stap ${selected.name}`}>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-brand-red uppercase">Stap {process.steps.indexOf(selected) + 1}</div>
              <h2 className="text-xl">{selected.name}</h2>
              <RichText as="p" className="mt-1 text-sm text-neutral-600" text={selected.description} />
              {selected.term && (
                <p className="mt-2 text-sm">
                  <span className="font-semibold">Termijn:</span> <span className="whitespace-pre-line">{selected.term}</span>
                </p>
              )}
              {selected.imsLink && (
                <p className="mt-1 text-sm">
                  <Link href={selected.imsLink}>Openen in het IMS →</Link>
                </p>
              )}
            </div>
            {canEdit && (
              <Link href={`/processen/${id}?bewerken=1#stap-${selected.id}`} className="btn-secondary">
                Deze stap bewerken
              </Link>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 font-semibold">Eigenaarschap (RACI)</h3>
              <table className="table">
                <tbody>
                  {RACI_ORDER.map((t) => {
                    const items = selected.raci.filter((r) => r.type === t);
                    return (
                      <tr key={t}>
                        <td className="w-10">
                          <span className={`badge w-7 justify-center text-sm font-bold ${RACI_CLASS[t]}`} title={RACI_LABEL[t]}>
                            {t}
                          </span>
                        </td>
                        <td>
                          <div className="text-xs text-neutral-500">{RACI_LABEL[t]}</div>
                          {items.length === 0 ? (
                            <span className="text-neutral-400">—</span>
                          ) : (
                            <ul>
                              {items.map((r) => (
                                <li key={r.id} className="flex items-center gap-2">
                                  <span>
                                    {r.jobFunction ? r.jobFunction.name : r.user?.name}
                                    <span className="ml-1 text-xs text-neutral-500">({r.jobFunction ? "functie" : "persoon"})</span>
                                    {r.note && <span className="ml-1 text-xs text-neutral-500">— {r.note}</span>}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-4">
              <LinkedList title="Documenten bij deze stap" empty="Geen documenten gekoppeld.">
                {selected.documents.map((d) => (
                  <li key={d.id}>
                    <Link href={`/documenten/${d.id}`}>{d.title}</Link>
                  </li>
                ))}
              </LinkedList>
              <LinkedList title="Normeisen" empty="Geen normeisen gekoppeld.">
                {selected.requirements.map((r) => (
                  <li key={r.id}>
                    <Link href={`/normen/${r.normId}/eisen/${r.id}`}>
                      <Badge className="mr-1 bg-brand-grey-light text-neutral-900">{r.norm.code}</Badge>
                      {r.clause} {r.title}
                    </Link>
                  </li>
                ))}
              </LinkedList>
            </div>
          </div>
        </section>
      )}

      {/* Proces-niveau */}
      <div className="grid gap-4 lg:grid-cols-2">
        <LinkedList card title="Documenten bij dit proces" empty="Geen documenten gekoppeld.">
          {process.documents.map((d) => (
            <li key={d.id}>
              <Link href={`/documenten/${d.id}`}>{d.title}</Link>
            </li>
          ))}
        </LinkedList>
        <LinkedList card title="Normeisen bij dit proces" empty="Geen normeisen gekoppeld.">
          {process.requirements.map((r) => (
            <li key={r.id}>
              <Link href={`/normen/${r.normId}/eisen/${r.id}`}>
                <Badge className="mr-1 bg-brand-grey-light text-neutral-900">{r.norm.code}</Badge>
                {r.clause} {r.title}
              </Link>
            </li>
          ))}
        </LinkedList>
      </div>

      <section className="card mt-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="font-semibold">Risico&apos;s en kansen bij dit proces</h3>
          <Link href={`/risicos?proces=${id}`} className="text-sm">
            In het register →
          </Link>
        </div>
        {process.risks.length === 0 ? (
          <p className="text-sm text-neutral-500">Geen (open) risico&apos;s of kansen gekoppeld.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {process.risks.map((r) => {
              const res = residual(r);
              return (
                <li key={r.id} className="flex items-center gap-2">
                  <ScoreBadge likelihood={res.likelihood} impact={res.impact} type={r.type} />
                  <Link href={`/risicos/${r.id}`}>
                    {riskDisplayCode(r)} {r.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card mt-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="font-semibold">Wet- en regelgeving bij dit proces</h3>
          <Link href="/wetgeving" className="text-sm">
            Register →
          </Link>
        </div>
        {process.legalRequirements.length === 0 ? (
          <p className="text-sm text-neutral-500">Geen wettelijke eisen gekoppeld.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            <LegalLinkItems items={process.legalRequirements} />
          </ul>
        )}
      </section>

      <section className="card mt-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="font-semibold">Milieuaspecten bij dit proces</h3>
          <Link href={`/milieuaspecten?proces=${id}`} className="text-sm">
            In het register →
          </Link>
        </div>
        {process.environmentalAspects.length === 0 ? (
          <p className="text-sm text-neutral-500">Geen milieuaspecten gekoppeld.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            <AspectLinkItems items={process.environmentalAspects} moreHref={`/milieuaspecten?proces=${id}`} />
          </ul>
        )}
      </section>
    </>
  );
}

function Info({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{label}</div>
      {typeof children === "string" ? <RichText className="mt-0.5" text={children} /> : <div className="mt-0.5 whitespace-pre-line">{children}</div>}
    </div>
  );
}

function LinkedList({ title, empty, children, card }: { title: string; empty: string; children: React.ReactNode[]; card?: boolean }) {
  return (
    <div className={card ? "card" : ""}>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {children.length ? <ul className="space-y-1 text-sm">{children}</ul> : <p className="text-sm text-neutral-500">{empty}</p>}
    </div>
  );
}
