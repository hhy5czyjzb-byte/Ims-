import Link from "next/link";
import { notFound } from "next/navigation";
import type { AuditStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { getLookups, compareRequirementFlat } from "@/lib/lookups";
import { formatDate, formatDateTime, isOverdue } from "@/lib/format";
import { auditCode, findingCode } from "@/lib/audit-plan";
import {
  AUDIT_STATUS_CLASS,
  AUDIT_STATUS_LABEL,
  AUDIT_TYPE_CLASS,
  AUDIT_TYPE_LABEL,
  CHECKLIST_RESULT_CLASS,
  CHECKLIST_RESULT_LABEL,
  FINDING_CLASS_CLASS,
  FINDING_CLASS_LABEL,
  FINDING_CLASS_SHORT,
  FINDING_STATUS_LABEL,
  options,
} from "@/lib/labels";
import { Badge, Disclosure, EmptyState, Field, ProgressBar, Select } from "@/components/ui";
import { ToggleDetails } from "@/components/toggle-details";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { Filters } from "@/components/mobile-filters";
import { QuestionList } from "./question-list";
import { findingClassFor, questionOptionGroups, questionStats } from "@/lib/checklists";
import { AutoField } from "@/components/auto-field";
import { activeFindingFilters, filterFindings, type FindingSearch } from "@/lib/finding-filters";
import { SubmitButton } from "@/components/submit-button";
import { CheckboxPicker } from "@/components/checkbox-picker";
import { AuditForm } from "@/components/audit-form";
import { programItemGroups } from "@/lib/audit-program-options";
import { cycleGaps } from "@/lib/audit-gaps";
import { auditorChecks } from "@/lib/auditor-checks";
import { getProgramSettings } from "@/lib/audit-program-data";
import {
  addAllRequirements,
  addCoverageGaps,
  createFinding,
  deleteAudit,
  saveChecklistItemField,
  setAuditStatus,
  setChecklistItems,
  updateAudit,
  updateChecklistRequirement,
} from "../actions";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";
import { shortText } from "@/lib/rich-text";
import { MultiSelect } from "@/components/multi-select";

const NEXT_STATUS: Record<AuditStatus, { status: AuditStatus; label: string }[]> = {
  PLANNED: [
    { status: "IN_PROGRESS", label: "Audit starten" },
    { status: "COMPLETED", label: "Afronden" },
  ],
  IN_PROGRESS: [{ status: "COMPLETED", label: "Afronden" }],
  COMPLETED: [{ status: "IN_PROGRESS", label: "Heropenen" }],
  CANCELLED: [{ status: "PLANNED", label: "Opnieuw plannen" }],
};

export default async function AuditDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<FindingSearch & { wijzig?: string; eistekst?: string; bevinding?: string }>;
}) {
  const { id } = await params;
  const fsp = await searchParams;
  const user = await requireUser();
  const audit = await prisma.audit.findUnique({
    where: { id },
    include: {
      norms: { orderBy: { sortOrder: "asc" } },
      programItems: { select: { id: true, name: true, group: true, code: true }, orderBy: { sortOrder: "asc" } },
      location: true,
      discipline: true,
      checklist: { include: { requirement: { include: { norm: { select: { id: true, code: true, sortOrder: true } } } } } },
      findings: {
        orderBy: { number: "asc" },
        include: {
          requirement: { include: { norm: { select: { code: true } } } },
          questions: { select: { id: true, clause: true } },
          actions: { select: { status: true } },
        },
      },
      questions: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: { findings: { select: { id: true, number: true, classification: true }, orderBy: { number: "asc" } } },
      },
    },
  });
  if (!audit) notFound();
  await logAudit({ user, action: "VIEW", entityType: "Audit", entityId: id });

  const canEdit = can(user, "audits.edit");
  const canEditText = canEdit && can(user, "norms.edit");
  const findingQuestion = canEdit && fsp.bevinding ? audit.questions.find((q) => q.id === fsp.bevinding) : undefined;
  const qStats = questionStats(audit.questions.map((q) => q.answer));
  const templates = canEdit
    ? (
        await prisma.checklistTemplate.findMany({
          where: { active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, _count: { select: { questions: true } } },
        })
      ).map((t) => ({ id: t.id, name: t.name, count: t._count.questions }))
    : [];
  const textItem = canEditText && fsp.eistekst ? audit.checklist.find((c) => c.requirementId === fsp.eistekst) : undefined;
  const code = auditCode(audit.number);
  const normIds = audit.norms.map((n) => n.id);

  // Checklist gegroepeerd per norm, in paragraafvolgorde.
  const groups = audit.norms
    .map((n) => ({
      norm: n,
      items: audit.checklist.filter((c) => c.requirement.normId === n.id).sort((a, b) => compareRequirementFlat(a.requirement, b.requirement)),
    }))
    .filter((g) => g.items.length);
  // Ingeklapt per norm als er ook een vragenlijst is of de checklist lang is (anders wordt de pagina enorm lang); de
  // norm van de eis waarvan de tekst gewijzigd wordt, staat open. Vaste voorwaarden, zodat opslaan het niet dichtklapt.
  const collapseChecklist = audit.questions.length > 0 || audit.checklist.length > 25;
  const openGroup = (normId: string) => !collapseChecklist || textItem?.requirement.normId === normId;
  // Formulieren opnieuw opbouwen zodra de gegevens elders zijn gewijzigd (anders tonen ze verouderde waarden).
  const assessed = audit.checklist.filter((c) => c.result !== "NOT_ASSESSED").length;
  const shownFindings = filterFindings(audit.findings, fsp);
  const openFindings = audit.findings.filter((f) => f.status === "OPEN").length;
  const findingReqs = [...new Map(audit.findings.flatMap((f) => (f.requirement ? [[f.requirement.id, f.requirement] as const] : []))).values()].sort(
    (a, b) => a.norm.code.localeCompare(b.norm.code, "nl") || compareRequirementFlat(a, b),
  );
  const findingsByReq = new Map<string, typeof audit.findings>();
  for (const f of audit.findings) if (f.requirementId) findingsByReq.set(f.requirementId, [...(findingsByReq.get(f.requirementId) ?? []), f]);

  // Onafhankelijkheid en competentie van de auditor (signaal, blokkeert niets).
  const checks =
    audit.type === "INTERNAL"
      ? auditorChecks({
          type: audit.type,
          auditor: audit.auditor,
          auditee: audit.auditee,
          title: audit.title,
          scope: audit.scope,
          normCodes: audit.norms.map((n) => n.code),
          programCodes: audit.programItems.map((p) => p.code),
          team: (await getProgramSettings()).team,
          qhseNames: (await prisma.user.findMany({ where: { role: "QHSE", active: true }, select: { name: true } })).map((u) => u.name),
        })
      : [];
  const gapYear = (audit.completedDate ?? audit.plannedDate).getUTCFullYear();
  const onChecklist = new Set(audit.checklist.map((c) => c.requirementId));
  const gaps = canEdit ? (await cycleGaps(normIds, gapYear, id)).filter((g) => !onChecklist.has(g.id)) : [];
  const [lookups, scopeRequirements] = canEdit
    ? await Promise.all([
        getLookups(),
        prisma.normRequirement.findMany({
          where: { normId: { in: normIds } },
          select: { id: true, clause: true, title: true, sortOrder: true, normId: true, _count: { select: { children: true } } },
        }),
      ])
    : [null, []];
  const normOptions = canEdit
    ? (await prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } })).map(
        (n) => ({
          value: n.id,
          label: n.code,
        }),
      )
    : [];
  const scopeGroups = audit.norms.map((n) => ({
    label: n.code,
    options: scopeRequirements
      .filter((r) => r.normId === n.id)
      .sort(compareRequirementFlat)
      .map((r) => ({ value: r.id, label: `${n.code} ${r.clause} — ${r.title}${r._count.children ? " (hoofdstuk)" : ""}` })),
  }));
  const requirementOptions = scopeGroups.flatMap((g) => g.options);

  const history = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entityType: "Audit", entityId: id },
        { entityType: "AuditFinding", entityId: { in: audit.findings.map((f) => f.id) } },
      ],
      action: { not: "VIEW" },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { user: { select: { name: true } } },
  });

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/audits", label: "Audits" }]}
        title={`${code} ${audit.title}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge className={AUDIT_TYPE_CLASS[audit.type]}>{AUDIT_TYPE_LABEL[audit.type]}</Badge>
            <Badge className={AUDIT_STATUS_CLASS[audit.status]}>{AUDIT_STATUS_LABEL[audit.status]}</Badge>
            {audit.norms.map((n) => (
              <Badge key={n.id} className="bg-brand-grey-light text-neutral-900">
                {n.code}
              </Badge>
            ))}
          </span>
        }
        actions={
          canEdit && (
            <>
              <Link href={`/audits/${id}?wijzig=audit#wijzigen`} className="btn-secondary no-underline">
                Gegevens en teksten wijzigen
              </Link>
              {NEXT_STATUS[audit.status].map((n) => (
                <Form key={n.status} action={setAuditStatus.bind(null, id, n.status)}>
                  <SubmitButton variant={n.status === "COMPLETED" ? "primary" : "secondary"}>{n.label}</SubmitButton>
                </Form>
              ))}
            </>
          )
        }
      />

      {checks.length > 0 && (
        <section
          className={`mb-4 rounded-md border p-3 text-sm ${checks.some((c) => c.level === "warning") ? "border-amber-300 bg-amber-50" : "border-sky-200 bg-sky-50"}`}
          aria-label="Onafhankelijkheid en competentie auditor"
        >
          <h2 className="mb-1 text-sm font-semibold">Onafhankelijkheid en competentie van de auditor</h2>
          <ul className="list-disc space-y-0.5 pl-5">
            {checks.map((c, i) => (
              <li key={i}>{c.text}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card text-sm lg:col-span-2">
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1.5">
            <dt className="text-neutral-500">Gepland</dt>
            <dd>{formatDate(audit.plannedDate)}</dd>
            <dt className="text-neutral-500">Uitgevoerd</dt>
            <dd>{formatDate(audit.completedDate)}</dd>
            <dt className="text-neutral-500">Auditor(s)</dt>
            <dd>{audit.auditor ?? "—"}</dd>
            <dt className="text-neutral-500">Auditee(s)</dt>
            <dd className="whitespace-pre-line">{audit.auditee ?? "—"}</dd>
            {audit.programItems.length > 0 && (
              <>
                <dt className="text-neutral-500">Auditprogramma</dt>
                <dd>
                  <Link href="/audits/cyclus">{audit.programItems.map((p) => p.name).join(", ")}</Link>
                </dd>
              </>
            )}
            {audit.certificationBody && (
              <>
                <dt className="text-neutral-500">{audit.type === "CUSTOMER" ? "Klant" : "Certificatie-instelling"}</dt>
                <dd>{audit.certificationBody}</dd>
              </>
            )}
            <dt className="text-neutral-500">Locatie</dt>
            <dd>{audit.location?.name ?? "Alle locaties"}</dd>
            <dt className="text-neutral-500">Discipline</dt>
            <dd>{audit.discipline?.name ?? "Bedrijfsbreed"}</dd>
            <dt className="text-neutral-500">Rapport</dt>
            <dd>
              {audit.reportUrl ? (
                <a href={audit.reportUrl} target="_blank" rel="noopener noreferrer">
                  Openen in SharePoint ↗
                </a>
              ) : (
                "—"
              )}
            </dd>
          </dl>
          {audit.scope && (
            <div className="mt-4">
              <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Scope</div>
              <RichText as="p" className="mt-0.5" text={audit.scope} />
            </div>
          )}
          {audit.conclusion && (
            <div className="mt-4">
              <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Conclusie</div>
              <RichText as="p" className="mt-0.5" text={audit.conclusion} />
            </div>
          )}
        </section>
        <section className="card text-sm">
          <h2 className="mb-3">Voortgang</h2>
          {audit.questions.length > 0 && (
            <>
              <div className="mb-1 text-xs text-neutral-500">Vragenlijst beoordeeld</div>
              <ProgressBar value={(qStats.assessed / qStats.total) * 100} />
              <div className="mt-1 mb-3 text-xs text-neutral-500">
                {qStats.assessed} van {qStats.total} vragen · {qStats.partly} deels · {qStats.no} niet
              </div>
            </>
          )}
          <div className="mb-1 text-xs text-neutral-500">Checklist getoetst</div>
          {audit.checklist.length ? <ProgressBar value={(assessed / audit.checklist.length) * 100} /> : <p className="text-neutral-500">Nog geen checklist.</p>}
          <div className="mt-1 text-xs text-neutral-500">
            {assessed} van {audit.checklist.length} eisen
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {(["MAJOR", "MINOR", "OBSERVATION"] as const).map((c) => {
              const all = audit.findings.filter((f) => f.classification === c);
              const open = all.filter((f) => f.status === "OPEN").length;
              return (
                <div key={c} className="rounded-md bg-neutral-50 p-2">
                  <div className={`text-2xl font-bold ${c === "MAJOR" && all.length ? "text-brand-red" : ""}`}>{all.length}</div>
                  <div className="text-xs text-neutral-500">{FINDING_CLASS_SHORT[c]}</div>
                  {all.length > 0 && (
                    <Link
                      href={`/audits/${id}?status=lopend&klasse=${c}#bevindingen`}
                      className={`mt-1 block text-xs font-medium no-underline ${open ? (c === "OBSERVATION" ? "text-blue-800" : "text-amber-700") : "text-green-700"}`}
                    >
                      {open ? `${open} open` : "✓ alles afgehandeld"}
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
          {audit.findings.length > 0 && (
            <div className="mt-3 text-xs text-neutral-600">
              {openFindings ? (
                <Link href={`/audits/${id}?status=lopend#bevindingen`} className="font-medium">
                  {openFindings} van {audit.findings.length} bevindingen staan nog open
                </Link>
              ) : (
                <span className="text-green-700">Alle {audit.findings.length} bevindingen zijn afgehandeld.</span>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bevindingen */}
      <section id="bevindingen" className="card mt-4 scroll-mt-4">
        <h2 className="mb-3">Bevindingen</h2>
        {audit.findings.length > 1 && (
          <Filters>
            <form action={`/audits/${id}#bevindingen`} className="mb-3 flex flex-wrap items-end gap-2" role="search">
              <Field label="Status">
                <select name="status" defaultValue={fsp.status ?? "alle"} className="input">
                  <option value="alle">Alle</option>
                  <option value="lopend">Open</option>
                  <option value="CLOSED">Afgehandeld</option>
                </select>
              </Field>
              <Field label="Classificatie">
                <MultiSelect
                  name="klasse"
                  options={(["MAJOR", "MINOR", "OBSERVATION"] as const).map((c) => ({ value: c, label: FINDING_CLASS_LABEL[c] }))}
                  defaultValue={fsp.klasse}
                />
              </Field>
              <Field label="Normeis">
                <MultiSelect
                  name="eis"
                  options={findingReqs.map((r) => ({ value: r.id, label: `${r.norm.code} ${r.clause} ${shortText(r.title, 60)}` }))}
                  defaultValue={fsp.eis}
                  placeholder="Alle eisen"
                />
              </Field>
              <Field label="Zoeken">
                <input name="q" defaultValue={fsp.q ?? ""} className="input" placeholder="Tekst of paragraaf" />
              </Field>
              <button className="btn-secondary">Filteren</button>
              {activeFindingFilters(fsp, "alle") > 0 && (
                <Link href={`/audits/${id}#bevindingen`} className="self-center text-sm">
                  Wissen
                </Link>
              )}
            </form>
          </Filters>
        )}
        {audit.findings.length > 1 && activeFindingFilters(fsp, "alle") > 0 && (
          <p className="mb-2 text-xs text-neutral-500">
            {shownFindings.length} van {audit.findings.length} bevindingen
          </p>
        )}
        {audit.findings.length === 0 ? (
          <p className="mb-3 text-sm text-neutral-500">Nog geen bevindingen.</p>
        ) : shownFindings.length === 0 ? (
          <p className="mb-3 text-sm text-neutral-500">Geen bevindingen met deze filters.</p>
        ) : (
          <table className="table mb-4">
            <thead>
              <tr>
                <th>Nr.</th>
                <th>Classificatie</th>
                <th>Bevinding</th>
                <th>Normeis</th>
                <th>Termijn</th>
                <th>Acties</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shownFindings.map((f) => {
                const openActions = f.actions.filter((a) => a.status === "OPEN" || a.status === "IN_PROGRESS").length;
                const late = f.status === "OPEN" && isOverdue(f.dueDate);
                return (
                  <tr key={f.id}>
                    <td className="font-mono text-xs whitespace-nowrap">{findingCode(audit.number, f.number)}</td>
                    <td>
                      <Badge className={FINDING_CLASS_CLASS[f.classification]}>{FINDING_CLASS_SHORT[f.classification]}</Badge>
                    </td>
                    <td>
                      <Link href={`/audits/${id}/bevindingen/${f.id}`}>{shortText(f.description, 140)}</Link>
                    </td>
                    <td className="text-xs whitespace-nowrap">
                      {f.requirement
                        ? `${f.requirement.norm.code} ${f.requirement.clause}`
                        : f.questions.length
                          ? `Vraag ${f.questions
                              .map((q) => q.clause ?? "")
                              .filter(Boolean)
                              .join(", ")}`.trim()
                          : "—"}
                    </td>
                    <td className={`whitespace-nowrap ${late ? "font-semibold text-brand-red" : ""}`}>{formatDate(f.dueDate)}</td>
                    <td className="text-xs whitespace-nowrap">
                      {f.actions.length === 0 ? (
                        <span className={f.classification === "OBSERVATION" ? "text-neutral-400" : "text-brand-red"}>Geen</span>
                      ) : (
                        `${openActions} open / ${f.actions.length}`
                      )}
                    </td>
                    <td>
                      <Badge className={f.status === "OPEN" ? "bg-blue-100 text-blue-800" : "bg-green-100 text-green-800"}>
                        {FINDING_STATUS_LABEL[f.status]}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {canEdit && (
          <Disclosure summary="Bevinding vastleggen" open={!!findingQuestion}>
            <Form key={findingQuestion?.id ?? "nieuw"} resetOnSuccess action={createFinding.bind(null, id)} className="grid gap-3 md:grid-cols-4">
              <Field label="Classificatie">
                <Select
                  name="classification"
                  options={options(FINDING_CLASS_LABEL)}
                  defaultValue={(findingQuestion && findingClassFor(findingQuestion.answer)) || "MINOR"}
                />
              </Field>
              <Field label="Normeis" className="md:col-span-2">
                <Select name="requirementId" options={requirementOptions} placeholder="— Geen specifieke eis —" />
              </Field>
              <Field label="Afhandelen vóór">
                <input name="dueDate" type="date" className="input" />
              </Field>
              <Field label="Bevinding" className="md:col-span-4">
                <RichTextarea
                  name="description"
                  required
                  rows={3}
                  defaultValue={
                    findingQuestion
                      ? `${findingQuestion.answer === "PARTLY" ? "Verbeterkans: " : ""}${findingQuestion.notes ?? ""}${findingQuestion.advice ? `\nAdvies: ${findingQuestion.advice}` : ""}`
                      : undefined
                  }

                  placeholder="Wat is er vastgesteld, met objectief bewijs"
                />
              </Field>
              {audit.questions.length > 0 && (
                <Field label="Hoort bij vraag / vragen uit de vragenlijst (één of meer)" className="md:col-span-4" group>
                  <CheckboxPicker
                    name="questionIds"
                    groups={questionOptionGroups(audit.questions)}
                    selected={findingQuestion ? [findingQuestion.id] : []}
                    height="14rem"
                  />
                </Field>
              )}
              <div className="md:col-span-4">
                <SubmitButton>Bevinding opslaan</SubmitButton>
              </div>
            </Form>
          </Disclosure>
        )}
      </section>

      <QuestionList auditId={id} auditNumber={audit.number} auditTitle={audit.title} questions={audit.questions} templates={templates} canEdit={canEdit} />

      {/* Checklist */}
      <section id="checklist" className="card mt-4 scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2>Checklist per norm</h2>
          {groups.length > 0 && <ToggleDetails targetId="checklist" />}
        </div>
        <p className="mb-3 text-xs text-neutral-500">
          Toets per eis: conform, bevinding of niet van toepassing, met een korte toelichting of verwijzing naar bewijs.
          {collapseChecklist && groups.length > 0 && " Klik op een norm om de eisen te tonen."}
        </p>
        {groups.length === 0 ? (
          <EmptyState>
            Nog geen eisen op de checklist.
            {canEdit && " Stel hieronder de checklist samen of voeg alle eisen van de normen toe."}
          </EmptyState>
        ) : canEdit ? (
          <>
            {textItem && (
              <div className="mb-4 rounded-md border border-brand-red/40 bg-red-50/40 p-3">
                <h3 className="mb-2 text-sm font-semibold">
                  Tekst van eis {textItem.requirement.norm.code} {textItem.requirement.clause} wijzigen
                </h3>
                <Form
                  key={textItem.requirement.updatedAt.toISOString()}
                  action={updateChecklistRequirement.bind(null, id, textItem.requirementId)}
                  className="space-y-3"
                >
                  <Field label="Eis (korte titel)">
                    <textarea name="title" required maxLength={300} rows={1} defaultValue={textItem.requirement.title} className="input" />
                  </Field>
                  <Field label="Omschrijving / auditvraag">
                    <RichTextarea name="description" rows={4} defaultValue={textItem.requirement.description ?? ""} />
                  </Field>
                  <p className="text-xs text-neutral-500">
                    Dit is de tekst van de norm: hij verandert in elke audit waarin deze eis staat. Het resultaat en de toelichting van deze audit wijzig je in
                    de checklist hieronder.
                  </p>
                  <div className="flex items-center gap-3">
                    <SubmitButton>Tekst opslaan</SubmitButton>
                    <Link href={`/audits/${id}#checklist`} className="text-sm">
                      Annuleren
                    </Link>
                  </div>
                </Form>
              </div>
            )}
            <ChecklistTable
              groups={groups}
              findingsByReq={findingsByReq}
              auditId={id}
              auditNumber={audit.number}
              editable
              canEditText={canEditText}
              openGroup={openGroup}
            />
            <p className="mt-2 text-xs text-neutral-500">Resultaat en toelichting worden direct opgeslagen.</p>
          </>
        ) : (
          <ChecklistTable groups={groups} findingsByReq={findingsByReq} auditId={id} auditNumber={audit.number} openGroup={openGroup} />
        )}

        {canEdit && (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Disclosure summary="Checklist samenstellen">
              <Form action={setChecklistItems.bind(null, id)} className="space-y-3">
                <CheckboxPicker name="requirementIds" groups={scopeGroups} selected={audit.checklist.map((c) => c.requirementId)} height="18rem" />
                <p className="text-xs text-neutral-500">Uitvinken verwijdert de regel inclusief het ingevulde resultaat.</p>
                <SubmitButton>Checklist bijwerken</SubmitButton>
              </Form>
            </Disclosure>
            <div className="card lg:col-span-2" id="gaten">
              <h3 className="mb-1 text-sm font-semibold">
                Gaten in de cyclus {gapYear - 2}–{gapYear}
              </h3>
              {gaps.length === 0 ? (
                <p className="text-sm text-neutral-600">
                  {normIds.length
                    ? "Geen gaten: alle eisen van deze normen zijn in deze cyclus al getoetst, gepland in een andere audit of staan al op deze checklist."
                    : "Kies eerst de normen van deze audit."}
                </p>
              ) : (
                <>
                  <p className="mb-2 text-sm text-neutral-600">
                    {gaps.length} {gaps.length === 1 ? "eis is" : "eisen zijn"} in deze cyclus nog nergens getoetst en ook niet in een andere audit gepland. Zet
                    ze op de checklist van deze audit, dan is de cyclus rond. Eisen die niet van toepassing zijn tellen niet mee.
                  </p>
                  <p className="mb-3 text-xs text-neutral-500">
                    {gaps
                      .slice(0, 40)
                      .map((g) => `${g.normCode} ${g.clause}`)
                      .join(" · ")}
                    {gaps.length > 40 && ` · … (+${gaps.length - 40})`}
                  </p>
                  <Form action={addCoverageGaps.bind(null, id)}>
                    <SubmitButton>Checklist vullen met de gaten ({gaps.length})</SubmitButton>
                  </Form>
                </>
              )}
            </div>
            <div className="card">
              <p className="mb-3 text-sm text-neutral-600">
                Alle eisen (zonder hoofdstukken) van {audit.norms.map((n) => n.code).join(", ")} op de checklist zetten. Bestaande regels blijven staan.
              </p>
              <Form action={addAllRequirements.bind(null, id)}>
                <SubmitButton variant="secondary">Alle eisen toevoegen</SubmitButton>
              </Form>
            </div>
          </div>
        )}
      </section>

      {canEdit && lookups && (
        <div id="wijzigen" className="mt-6 scroll-mt-4">
          <Disclosure summary="Audit wijzigen (titel, datum, auditor, scope, conclusie, normen)" open={fsp.wijzig === "audit"}>
            <AuditForm
              key={audit.updatedAt.toISOString()}
              audit={audit}
              formAction={updateAudit.bind(null, id)}
              lookups={lookups}
              normOptions={normOptions}
              programGroups={await programItemGroups()}
              submitLabel="Opslaan"
            />
            <Form action={deleteAudit.bind(null, id)} className="mt-4 border-t border-neutral-200 pt-3">
              <SubmitButton
                variant="link"
                confirm={`${code} met checklist en bevindingen verwijderen? Gekoppelde acties blijven bestaan. Overweeg liever de status 'Geannuleerd'.`}
              >
                Audit verwijderen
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

type ChecklistGroup = {
  norm: { id: string; code: string };
  items: {
    id: string;
    result: keyof typeof CHECKLIST_RESULT_LABEL;
    notes: string | null;
    requirementId: string;
    requirement: { normId: string; clause: string; title: string; description: string | null };
  }[];
};

function ChecklistTable({
  groups,
  findingsByReq,
  auditId,
  auditNumber,
  editable,
  canEditText,
  openGroup,
}: {
  groups: ChecklistGroup[];
  findingsByReq: Map<string, { id: string; number: number; classification: keyof typeof FINDING_CLASS_SHORT }[]>;
  auditId: string;
  auditNumber: number;
  editable?: boolean;
  canEditText?: boolean;
  openGroup: (normId: string) => boolean;
}) {
  return (
    <div className="space-y-3">
      {groups.map((g) => {
        const done = g.items.filter((i) => i.result !== "NOT_ASSESSED").length;
        const count = (r: string) => g.items.filter((i) => i.result === r).length;
        const findings = g.items.reduce((n, i) => n + (findingsByReq.get(i.requirementId)?.length ?? 0), 0);
        return (
          <details key={g.norm.id} data-toggle-group open={openGroup(g.norm.id)} className="print-keep group rounded-lg border border-neutral-200">
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm select-none">
              <span className="font-semibold">
                <span className="mr-1 inline-block text-neutral-400 transition-transform group-open:rotate-90 print:hidden">▸</span>
                {g.norm.code}
              </span>
              <span className="text-neutral-600">
                {done} van {g.items.length} eisen getoetst
              </span>
              <span className="w-28 print:hidden">
                <ProgressBar value={(done / g.items.length) * 100} />
              </span>
              <span className="text-xs text-neutral-500">
                {[
                  count("CONFORM") && `${count("CONFORM")} conform`,
                  count("FINDING") && `${count("FINDING")} met bevinding`,
                  count("NOT_APPLICABLE") && `${count("NOT_APPLICABLE")} n.v.t.`,
                  findings && `${findings} ${findings === 1 ? "bevinding" : "bevindingen"}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </summary>
            <div className="overflow-x-auto border-t border-neutral-200">
              <table className="table">
                <thead>
                  <tr>
                    <th className="w-20">Par.</th>
                    <th className="w-[34%]">Eis</th>
                    <th className="w-40">Resultaat</th>
                    <th>Toelichting / bewijs</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((item) => {
                    const fs = findingsByReq.get(item.requirementId) ?? [];
                    return (
                      <tr key={item.id} className="align-top">
                        <td className="tabular-nums">{item.requirement.clause}</td>
                        <td>
                          <Link href={`/normen/${item.requirement.normId}/eisen/${item.requirementId}`} className="text-neutral-900">
                            {item.requirement.title}
                          </Link>
                          {item.requirement.description && item.requirement.description !== item.requirement.title && (
                            <details className="mt-0.5 text-xs text-neutral-600">
                              <summary className="cursor-pointer text-neutral-500 select-none">Omschrijving / auditvraag</summary>
                              <RichText as="p" className="mt-1" text={item.requirement.description} />
                            </details>
                          )}
                          {canEditText && (
                            <Link href={`/audits/${auditId}?eistekst=${item.requirementId}#checklist`} className="mt-0.5 block text-xs print:hidden">
                              Tekst wijzigen
                            </Link>
                          )}
                          {fs.map((f) => (
                            <Link key={f.id} href={`/audits/${auditId}/bevindingen/${f.id}`} className="ml-1.5 no-underline">
                              <Badge className={FINDING_CLASS_CLASS[f.classification]}>
                                {findingCode(auditNumber, f.number)} {FINDING_CLASS_SHORT[f.classification]}
                              </Badge>
                            </Link>
                          ))}
                        </td>
                        <td>
                          {editable ? (
                            <AutoField
                              kind="select"
                              defaultValue={item.result}
                              options={options(CHECKLIST_RESULT_LABEL)}
                              save={saveChecklistItemField.bind(null, auditId, item.id, "result")}
                              className="w-full py-1.5"
                              ariaLabel={`Resultaat ${item.requirement.clause}`}
                            />
                          ) : (
                            <Badge className={CHECKLIST_RESULT_CLASS[item.result]}>{CHECKLIST_RESULT_LABEL[item.result]}</Badge>
                          )}
                        </td>
                        <td>
                          {editable ? (
                            <AutoField
                              kind="textarea"
                              defaultValue={item.notes ?? ""}
                              maxLength={5000}
                              save={saveChecklistItemField.bind(null, auditId, item.id, "notes")}
                              className="min-w-[18rem] py-1.5 text-sm"
                              ariaLabel={`Toelichting ${item.requirement.clause}`}
                            />
                          ) : (
                            <RichText as="span" text={item.notes} empty="—" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
    </div>
  );
}
