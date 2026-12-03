import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { compareRequirementFlat, getLookups } from "@/lib/lookups";
import { formatDate, formatDateTime, isOverdue, toDateInput } from "@/lib/format";
import { auditCode, findingCode } from "@/lib/audit-plan";
import { findingCloseProblems, findingRootCauses } from "@/lib/corrective";
import {
  ACTION_KIND_LABEL,
  ACTION_PRIORITY_LABEL,
  ACTION_STATUS_CLASS,
  ACTION_STATUS_LABEL,
  FINDING_CLASS_CLASS,
  FINDING_CLASS_LABEL,
  FINDING_STATUS_LABEL,
  options,
} from "@/lib/labels";
import { Badge, Disclosure, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { questionOptionGroups } from "@/lib/checklists";
import { SubmitButton } from "@/components/submit-button";
import { createFindingAction, deleteFinding, setFindingStatus, updateFinding } from "../../../actions";
import { deviationProcessHref } from "@/lib/deviation-process-link";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";
import { richToPlain } from "@/lib/rich-text";

export default async function FindingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; findingId: string }>;
  searchParams: Promise<{ wijzig?: string }>;
}) {
  const { id, findingId } = await params;
  const wijzig = (await searchParams).wijzig === "1";
  const user = await requireUser();
  const finding = await prisma.auditFinding.findFirst({
    where: { id: findingId, auditId: id },
    include: {
      audit: { include: { norms: { orderBy: { sortOrder: "asc" } } } },
      requirement: { include: { norm: true } },
      questions: { select: { id: true, clause: true, question: true, advice: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      actions: { orderBy: { number: "desc" }, include: { owner: { select: { name: true } } } },
    },
  });
  if (!finding) notFound();
  await logAudit({ user, action: "VIEW", entityType: "AuditFinding", entityId: findingId });

  const canEdit = can(user.role, "audits.edit");
  const code = findingCode(finding.audit.number, finding.number);
  const late = finding.status === "OPEN" && isOverdue(finding.dueDate);
  const closeProblems = findingCloseProblems(finding);
  const causes = findingRootCauses(finding);
  const correctiveWithCause = finding.actions.filter((a) => a.kind === "CORRECTIVE" && a.status !== "CANCELLED" && a.rootCause?.trim());

  const [lookups, processHref] = await Promise.all([getLookups(), deviationProcessHref()]);
  const requirementOptions = canEdit
    ? (
        await prisma.normRequirement.findMany({
          where: { normId: { in: finding.audit.norms.map((n) => n.id) } },
          select: { id: true, clause: true, title: true, sortOrder: true, norm: { select: { code: true, sortOrder: true } } },
        })
      )
        .sort((a, b) => a.norm.sortOrder - b.norm.sortOrder || compareRequirementFlat(a, b))
        .map((r) => ({ value: r.id, label: `${r.norm.code} ${r.clause} — ${r.title}` }))
    : [];
  const auditQuestions = canEdit
    ? await prisma.auditQuestion.findMany({
        where: { auditId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, section: true, clause: true, question: true },
      })
    : [];
  const history = await prisma.auditLog.findMany({
    where: { entityType: "AuditFinding", entityId: findingId, action: { not: "VIEW" } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { user: { select: { name: true } } },
  });

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: `/audits/${id}`, label: `${auditCode(finding.audit.number)} ${finding.audit.title}` },
        ]}
        title={`Bevinding ${code}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge className={FINDING_CLASS_CLASS[finding.classification]}>{FINDING_CLASS_LABEL[finding.classification]}</Badge>
            <Badge className={finding.status === "OPEN" ? "bg-blue-100 text-blue-800" : "bg-green-100 text-green-800"}>
              {FINDING_STATUS_LABEL[finding.status]}
              {finding.closedAt && ` op ${formatDate(finding.closedAt)}`}
            </Badge>
          </span>
        }
        actions={
          canEdit && (
            <>
              <Link href={`/audits/${id}/bevindingen/${findingId}?wijzig=1#wijzigen`} className="btn-secondary no-underline">
                Tekst wijzigen
              </Link>
              <Form action={setFindingStatus.bind(null, id, findingId, finding.status === "OPEN" ? "CLOSED" : "OPEN")}>
                <SubmitButton variant={finding.status === "OPEN" ? "primary" : "secondary"}>
                  {finding.status === "OPEN" ? "Afhandelen" : "Heropenen"}
                </SubmitButton>
              </Form>
            </>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card text-sm lg:col-span-2">
          {finding.questions.length > 0 && (
            <div className="mb-4 rounded-md bg-neutral-50 px-3 py-2">
              <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
                {finding.questions.length === 1 ? "Vraag uit de vragenlijst" : `Vragen uit de vragenlijst (${finding.questions.length})`}
              </div>
              <ul className="mt-1 space-y-1">
                {finding.questions.map((q) => (
                  <li key={q.id}>
                    <Link href={`/audits/${id}#vraag-${q.id}`} className="text-neutral-900">
                      {q.clause && <b>{q.clause} </b>}
                      {q.question}
                    </Link>
                    {q.advice && <span className="block text-xs text-neutral-600">Advies: {richToPlain(q.advice)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Bevinding</div>
          <RichText as="p" className="mt-1" text={finding.description} />
          <div className="mt-4 text-xs font-semibold tracking-wide text-neutral-500 uppercase">Oorzaak (uit de corrigerende maatregelen)</div>
          {causes.length ? (
            <ul className="mt-1 space-y-1">
              {correctiveWithCause.map((a) => (
                <li key={a.id}>
                  <RichText as="span" text={a.rootCause} />{" "}
                  <Link href={`/acties/${a.id}`} className="text-xs">
                    (actie #{a.number})
                  </Link>
                </li>
              ))}
              {finding.rootCause?.trim() && !correctiveWithCause.some((a) => a.rootCause?.trim() === finding.rootCause?.trim()) && (
                <RichText as="li" text={finding.rootCause} />
              )}
            </ul>
          ) : (
            <p className={`mt-1 ${finding.classification === "OBSERVATION" ? "text-neutral-400" : "text-brand-red"}`}>
              {finding.classification === "OBSERVATION"
                ? "Niet nodig bij een observatie."
                : "Nog geen oorzaak. Vul die in bij de corrigerende maatregel hieronder — verplicht vóór afhandeling."}
            </p>
          )}
        </section>
        <section className="card text-sm">
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5">
            <dt className="text-neutral-500">Normeis</dt>
            <dd>
              {finding.requirement ? (
                <Link href={`/normen/${finding.requirement.normId}/eisen/${finding.requirement.id}`}>
                  {finding.requirement.norm.code} {finding.requirement.clause} {finding.requirement.title}
                </Link>
              ) : (
                "—"
              )}
            </dd>
            <dt className="text-neutral-500">Afhandelen vóór</dt>
            <dd className={late ? "font-semibold text-brand-red" : ""}>
              {formatDate(finding.dueDate)}
              {late && " — verlopen"}
            </dd>
            <dt className="text-neutral-500">Audit</dt>
            <dd>
              <Link href={`/audits/${id}`}>{auditCode(finding.audit.number)}</Link> ({formatDate(finding.audit.completedDate ?? finding.audit.plannedDate)})
            </dd>
            <dt className="text-neutral-500">Vastgelegd</dt>
            <dd>{formatDate(finding.createdAt)}</dd>
          </dl>
        </section>
      </div>

      <section className="card mt-4">
        <h2 className="mb-1">Correcties en corrigerende maatregelen</h2>
        <p className="mb-3 text-sm text-neutral-600">
          <b>Correctie</b>: het directe probleem oplossen. <b>Corrigerende maatregel</b>: de oorzaak wegnemen zodat het niet terugkomt; de oorzaak
          (oorzaakanalyse) vul je later in bij die maatregel, als die bekend is. Bij een major of minor is minstens één corrigerende maatregel met oorzaak
          nodig.
          {processHref && (
            <>
              {" "}
              <Link href={processHref} className="print:hidden">
                Werkwijze en termijnen →
              </Link>
            </>
          )}
        </p>
        {finding.actions.length === 0 ? (
          <p className="mb-3 text-sm text-neutral-500">Nog geen acties.</p>
        ) : (
          <table className="table mb-4">
            <tbody>
              {finding.actions.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/acties/${a.id}`}>
                      #{a.number} {a.title}
                    </Link>
                    {a.rootCause && <div className="text-xs text-neutral-500">Oorzaak: {richToPlain(a.rootCause)}</div>}
                  </td>
                  <td>
                    <Badge
                      className={a.kind === "CORRECTIVE" ? "bg-brand-red text-white" : a.kind === "CORRECTION" ? "bg-amber-100 text-amber-900" : undefined}
                    >
                      {ACTION_KIND_LABEL[a.kind]}
                    </Badge>
                  </td>
                  <td className="text-neutral-600">{a.owner?.name ?? "—"}</td>
                  <td
                    className={`whitespace-nowrap ${(a.status === "OPEN" || a.status === "IN_PROGRESS") && isOverdue(a.deadline) ? "font-semibold text-brand-red" : ""}`}
                  >
                    {formatDate(a.deadline)}
                  </td>
                  <td>
                    <Badge className={ACTION_STATUS_CLASS[a.status]}>{ACTION_STATUS_LABEL[a.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {finding.status === "OPEN" && closeProblems.length > 0 && (
          <ul className="mb-3 list-disc space-y-0.5 pl-5 text-xs text-amber-800">
            {closeProblems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {can(user.role, "actions.create") && finding.status === "OPEN" && (
          <Form
            resetOnSuccess
            action={createFindingAction.bind(null, id, findingId)}
            className="grid gap-2 border-t border-neutral-100 pt-3 md:grid-cols-[12rem_1fr_12rem_10rem_8rem_auto] md:items-end"
          >
            <Field label="Soort">
              <select
                name="kind"
                className="input"
                defaultValue={finding.actions.some((a) => a.kind === "CORRECTIVE") || finding.classification === "OBSERVATION" ? "CORRECTION" : "CORRECTIVE"}
              >
                <option value="CORRECTION">Correctie (direct oplossen)</option>
                <option value="CORRECTIVE">Corrigerende maatregel (oorzaak wegnemen)</option>
                <option value="IMPROVEMENT">Verbetering / preventief</option>
              </select>
            </Field>
            <Field label="Nieuwe actie">
              <input name="title" required maxLength={300} className="input" placeholder="Wat wordt er gedaan?" />
            </Field>
            <Field label="Eigenaar">
              <Select name="ownerId" options={lookups.users} placeholder="— Kies —" />
            </Field>
            <Field label="Deadline">
              <input name="deadline" type="date" defaultValue={toDateInput(finding.dueDate)} className="input" />
            </Field>
            <Field label="Prioriteit">
              <Select name="priority" options={options(ACTION_PRIORITY_LABEL)} defaultValue={finding.classification === "MAJOR" ? "HIGH" : "MEDIUM"} />
            </Field>
            <SubmitButton variant="secondary">Actie toevoegen</SubmitButton>
            <Field label="Omschrijving (optioneel)" className="md:col-span-6">
              <RichTextarea
                name="description"
                rows={2}
                maxLength={5000}

                placeholder="Wat houdt de maatregel in? De oorzaak vul je later bij de actie in."
              />
            </Field>
          </Form>
        )}
      </section>

      {canEdit && (
        <div id="wijzigen" className="mt-6 scroll-mt-4">
          <Disclosure summary="Bevinding wijzigen (tekst, classificatie, normeis, vragen, termijn)" open={wijzig}>
            <Form key={finding.updatedAt.toISOString()} action={updateFinding.bind(null, id, findingId)} className="grid gap-3 md:grid-cols-4">
              <Field label="Classificatie">
                <Select name="classification" options={options(FINDING_CLASS_LABEL)} defaultValue={finding.classification} />
              </Field>
              <Field label="Normeis" className="md:col-span-2">
                <Select name="requirementId" options={requirementOptions} defaultValue={finding.requirementId} placeholder="— Geen specifieke eis —" />
              </Field>
              <Field label="Afhandelen vóór">
                <input name="dueDate" type="date" defaultValue={toDateInput(finding.dueDate)} className="input" />
              </Field>
              <Field label="Bevinding" className="md:col-span-4">
                <RichTextarea name="description" required rows={3} defaultValue={finding.description} />
              </Field>
              {auditQuestions.length > 0 && (
                <Field label="Hoort bij vraag / vragen uit de vragenlijst" className="md:col-span-4" group>
                  <CheckboxPicker
                    name="questionIds"
                    groups={questionOptionGroups(auditQuestions)}
                    selected={finding.questions.map((q) => q.id)}
                    height="14rem"
                  />
                </Field>
              )}
              {finding.rootCause && (
                <Field label="Oorzaak (oud veld)" className="md:col-span-4" hint="Vul de oorzaak voortaan in bij de corrigerende maatregel. Leegmaken mag.">
                  <RichTextarea name="rootCause" rows={2} defaultValue={finding.rootCause} />
                </Field>
              )}
              <div className="md:col-span-4">
                <SubmitButton>Opslaan</SubmitButton>
              </div>
            </Form>
            <Form action={deleteFinding.bind(null, id, findingId)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton variant="link" confirm={`Bevinding ${code} verwijderen? Gekoppelde acties blijven bestaan.`}>
                Bevinding verwijderen
              </SubmitButton>
            </Form>
          </Disclosure>
        </div>
      )}

      <section className="card mt-6">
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
      </section>
    </>
  );
}
