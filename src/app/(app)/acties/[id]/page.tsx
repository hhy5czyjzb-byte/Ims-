import Link from "next/link";
import { notFound } from "next/navigation";
import { locationAuditCode } from "@/lib/location-audit";
import type { ActionStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can, canEditAction } from "@/lib/rbac";
import { getLookups, getRequirementOptions } from "@/lib/lookups";
import { formatDate, formatDateTime, isOverdue } from "@/lib/format";
import { riskDisplayCode } from "@/lib/risk";
import { legalDisplayCode } from "@/lib/compliance";
import { aspectDisplayCode } from "@/lib/aspects";
import { formatKg } from "@/lib/co2";
import { findingCode } from "@/lib/audit-plan";
import { ACTION_KIND_LABEL, ACTION_PRIORITY_LABEL, ACTION_SOURCE_LABEL, ACTION_STATUS_CLASS, ACTION_STATUS_LABEL, REPORT_TYPE_LABEL } from "@/lib/labels";
import { reportDisplayCode } from "@/lib/reports";
import { Badge } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { EditButton, EditSection } from "@/components/edit-section";
import { SubmitButton } from "@/components/submit-button";
import { ActionForm } from "@/components/action-form";
import { deleteAction, setActionRootCause, setActionStatus, updateAction } from "../actions";
import { Form } from "@/components/form";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

const NEXT_STATUS: Partial<Record<ActionStatus, { status: ActionStatus; label: string }[]>> = {
  OPEN: [
    { status: "IN_PROGRESS", label: "Start uitvoering" },
    { status: "DONE", label: "Gereed melden" },
  ],
  IN_PROGRESS: [{ status: "DONE", label: "Gereed melden" }],
  DONE: [{ status: "IN_PROGRESS", label: "Heropenen" }],
  CANCELLED: [{ status: "OPEN", label: "Heropenen" }],
};

export default async function ActionDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ wijzig?: string }> }) {
  const { id } = await params;
  const editing = (await searchParams).wijzig === "1";
  const user = await requireUser();
  const action = await prisma.action.findUnique({
    where: { id },
    include: {
      owner: true,
      createdBy: true,
      discipline: true,
      location: true,
      requirements: { include: { norm: true } },
      risk: true,
      legalRequirement: true,
      environmentalAspect: true,
      reductionTarget: true,
      finding: { include: { audit: true } },
      locationAuditAnswer: { include: { audit: { include: { location: { select: { name: true } } } } } },
      report: { select: { id: true, number: true, externalRef: true, title: true, type: true } },
    },
  });
  if (!action) notFound();
  await logAudit({ user, action: "VIEW", entityType: "Action", entityId: id });

  const editable = canEditAction(user, action);
  const overdue = (action.status === "OPEN" || action.status === "IN_PROGRESS") && isOverdue(action.deadline);
  const [lookups, requirementGroups] = editable ? await Promise.all([getLookups(), getRequirementOptions()]) : [null, []];
  const history = await prisma.auditLog.findMany({
    where: { entityType: "Action", entityId: id, action: { not: "VIEW" } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { user: { select: { name: true } } },
  });

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/acties", label: "Actielijst" }]}
        title={`#${action.number} ${action.title}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge className={ACTION_STATUS_CLASS[action.status]}>{ACTION_STATUS_LABEL[action.status]}</Badge>
            <span>Prioriteit {ACTION_PRIORITY_LABEL[action.priority].toLowerCase()}</span>
            <span>· {ACTION_KIND_LABEL[action.kind]}</span>
            <span>· Bron: {ACTION_SOURCE_LABEL[action.source]}</span>
            {action.source === "CO2_REDUCTION" && (
              <Link href={`/co2/plan/${action.id}`} className="text-sm">
                · Plan van aanpak (CO2-gegevens)
              </Link>
            )}
          </span>
        }
        actions={
          <>
            {editable &&
              NEXT_STATUS[action.status]?.map((n) => (
                <Form key={n.status} action={setActionStatus.bind(null, id, n.status)}>
                  <SubmitButton variant={n.status === "DONE" ? "primary" : "secondary"}>{n.label}</SubmitButton>
                </Form>
              ))}
            {editable && lookups && !editing && <EditButton href={`/acties/${id}?wijzig=1#wijzigen`} />}
          </>
        }
      />

      {editing && editable && lookups && (
        <EditSection title="Actie wijzigen" closeHref={`/acties/${id}`}>
          <ActionForm
            key={action.updatedAt.toISOString()}
            action={action}
            formAction={updateAction.bind(null, id)}
            lookups={lookups}
            requirementGroups={requirementGroups}
            submitLabel="Opslaan"
          />
          {can(user, "actions.editAny") && (
            <Form action={deleteAction.bind(null, id)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton variant="link" confirm="Actie definitief verwijderen? Overweeg liever de status 'Vervallen'.">
                Actie verwijderen
              </SubmitButton>
            </Form>
          )}
        </EditSection>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card text-sm lg:col-span-2">
          <h2 className="mb-2">Omschrijving</h2>
          <RichText as="p" text={action.description} empty={<span className="text-neutral-500">Geen omschrijving.</span>} />
          {(action.rootCause || action.kind === "CORRECTIVE") && (
            <>
              <h2 className="mt-5 mb-2">Oorzaak (root cause)</h2>
              {action.rootCause ? (
                <RichText as="p" text={action.rootCause} />
              ) : editable ? (
                <Form action={setActionRootCause.bind(null, action.id)} className="space-y-2 print:hidden">
                  <p className="text-sm font-medium text-brand-red">Nog niet vastgelegd — nodig om deze corrigerende maatregel op Gereed te zetten.</p>
                  <RichTextarea
                    name="rootCause"
                    required
                    rows={3}
                    maxLength={10000}

                    placeholder="Waarom is het gebeurd? Welke oorzaak neemt deze maatregel weg? (bijv. 5× waarom)"
                  />
                  <SubmitButton>Oorzaak opslaan</SubmitButton>
                </Form>
              ) : (
                <p className="font-medium text-brand-red">Nog niet vastgelegd — nodig om deze corrigerende maatregel op Gereed te zetten.</p>
              )}
            </>
          )}
          {action.result && (
            <>
              <h2 className="mt-5 mb-2">Resultaat / evaluatie</h2>
              <RichText as="p" text={action.result} />
            </>
          )}
          {action.requirements.length > 0 && (
            <>
              <h2 className="mt-5 mb-2">Normeisen</h2>
              <ul className="space-y-1">
                {action.requirements.map((r) => (
                  <li key={r.id}>
                    <Link href={`/normen/${r.normId}/eisen/${r.id}`}>
                      <Badge className="mr-1 bg-brand-grey-light text-neutral-900">{r.norm.code}</Badge>
                      {r.clause} {r.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card text-sm">
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5">
            <dt className="text-neutral-500">Eigenaar</dt>
            <dd>{action.owner?.name ?? action.ownerText ?? <span className="text-brand-red">Geen</span>}</dd>
            {(action.verifiedAt || action.verificationNote) && (
              <>
                <dt className="text-neutral-500">Effectiviteit</dt>
                <dd>
                  <RichText as="span" text={action.verificationNote} empty="Gecontroleerd" />
                  {action.verifiedAt && ` (${formatDate(action.verifiedAt)})`}
                </dd>
              </>
            )}
            <dt className="text-neutral-500">Deadline</dt>
            <dd className={overdue ? "font-semibold text-brand-red" : ""}>
              {formatDate(action.deadline)}
              {overdue && " — verlopen"}
            </dd>
            <dt className="text-neutral-500">Discipline</dt>
            <dd>{action.discipline?.name ?? "Bedrijfsbreed"}</dd>
            <dt className="text-neutral-500">Locatie</dt>
            <dd>{action.location?.name ?? "Alle locaties"}</dd>
            <dt className="text-neutral-500">Aangemaakt</dt>
            <dd>
              {formatDate(action.createdAt)}
              {action.createdBy && ` door ${action.createdBy.name}`}
            </dd>
            {action.completedAt && (
              <>
                <dt className="text-neutral-500">Gereed op</dt>
                <dd>{formatDate(action.completedAt)}</dd>
              </>
            )}
            {action.finding && (
              <>
                <dt className="text-neutral-500">Auditbevinding</dt>
                <dd>
                  <Link href={`/audits/${action.finding.auditId}/bevindingen/${action.finding.id}`}>
                    Bevinding {findingCode(action.finding.audit.number, action.finding.number)}
                  </Link>{" "}
                  — {action.finding.audit.title}
                </dd>
              </>
            )}
            {action.reductionTarget && (
              <>
                <dt className="text-neutral-500">CO2-doelstelling</dt>
                <dd>
                  <Link href={`/co2/doelstellingen/${action.reductionTarget.id}`}>{action.reductionTarget.title}</Link>
                  {action.expectedReductionKg && (
                    <div className="text-xs text-neutral-500">Verwachte reductie: {formatKg(Number(action.expectedReductionKg))} per jaar</div>
                  )}
                </dd>
              </>
            )}
            {action.environmentalAspect && (
              <>
                <dt className="text-neutral-500">Milieuaspect</dt>
                <dd>
                  <Link href={`/milieuaspecten/${action.environmentalAspect.id}`}>
                    {aspectDisplayCode(action.environmentalAspect)} {action.environmentalAspect.aspect}
                  </Link>
                </dd>
              </>
            )}
            {action.report && (
              <>
                <dt className="text-neutral-500">Melding</dt>
                <dd>
                  <Link href={`/meldingen/${action.report.id}`}>
                    {reportDisplayCode(action.report)} {action.report.title}
                  </Link>
                  <div className="text-xs text-neutral-500">{REPORT_TYPE_LABEL[action.report.type]}</div>
                </dd>
              </>
            )}
            {action.locationAuditAnswer && (
              <>
                <dt className="text-neutral-500">Compliance-audit</dt>
                <dd>
                  <Link href={`/wetgeving/vestigingen/${action.locationAuditAnswer.auditId}`}>
                    {locationAuditCode(action.locationAuditAnswer.audit.number)} {action.locationAuditAnswer.audit.location.name}
                  </Link>
                  <div className="text-xs text-neutral-500">{action.locationAuditAnswer.questionText}</div>
                </dd>
              </>
            )}
            {action.legalRequirement && (
              <>
                <dt className="text-neutral-500">Wettelijke eis</dt>
                <dd>
                  <Link href={`/wetgeving/${action.legalRequirement.id}`}>
                    {legalDisplayCode(action.legalRequirement)} {action.legalRequirement.title}
                  </Link>
                </dd>
              </>
            )}
            {action.risk && (
              <>
                <dt className="text-neutral-500">Risico</dt>
                <dd>
                  <Link href={`/risicos/${action.risk.id}`}>
                    {riskDisplayCode(action.risk)} {action.risk.title}
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      <div className="card mt-6">
        <h2 className="mb-2">Historie</h2>
        {history.length === 0 ? (
          <p className="text-sm text-neutral-500">Geen wijzigingen.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {history.map((h) => (
              <li key={h.id}>
                <span className="text-neutral-500">{formatDateTime(h.createdAt)}</span> — {h.user?.name ?? h.userEmail ?? "Systeem"}: {h.summary}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
