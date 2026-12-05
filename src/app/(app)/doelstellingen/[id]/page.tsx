import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, canEditObjectiveReview, canReviewObjective } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { formatDate, toDateInput } from "@/lib/format";
import {
  ACTION_STATUS_CLASS,
  ACTION_STATUS_LABEL,
  OBJECTIVE_CATEGORY_CLASS,
  OBJECTIVE_CATEGORY_LABEL,
  OBJECTIVE_STATUS_CLASS,
  OBJECTIVE_STATUS_LABEL,
} from "@/lib/labels";
import { FINAL_STATUSES, STATUS_COLOR, objectiveDisplayCode, objectiveProgress, suggestStatus } from "@/lib/objectives";
import { getObjectiveLookups } from "@/lib/objective-data";
import { Badge, Field, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { EditButton, EditSection } from "@/components/edit-section";
import { ChartCard } from "@/components/charts";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ObjectiveForm } from "@/components/objective-form";
import { SmartCard } from "@/components/smart-card";
import { ActionButton } from "@/components/action-button";
import { createObjectiveAction, deleteObjective, deleteObjectiveReview, reviewObjective, updateObjective, updateObjectiveReview } from "../actions";
import type { ObjectiveStatus } from "@prisma/client";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Doelstelling" };

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const fmt = (v: number | null, unit?: string | null) =>
  v === null ? "—" : `${v.toLocaleString("nl-NL", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;

const REVIEW_STATUSES: ObjectiveStatus[] = ["ON_TRACK", "AT_RISK", "OFF_TRACK", "ACHIEVED", "PARTIAL", "NOT_ACHIEVED", "CANCELLED"];

export default async function ObjectivePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ beoordeling?: string; wijzig?: string }>;
}) {
  const { id } = await params;
  const { beoordeling: editReviewId, wijzig } = await searchParams;
  const editing = wijzig === "1";
  const user = await requireUser();
  const o = await prisma.objective.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      discipline: { select: { name: true } },
      reductionTarget: { select: { id: true, title: true } },
      norms: { select: { id: true, code: true } },
      requirements: { select: { id: true, clause: true, title: true, norm: { select: { code: true } } } },
      reviews: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { user: { select: { name: true } } } },
      actions: { orderBy: { number: "asc" }, include: { owner: { select: { name: true } } } },
    },
  });
  if (!o) notFound();
  await logAudit({ user, action: "VIEW", entityType: "Objective", entityId: id });
  const canEdit = can(user, "objectives.edit");
  const canReview = canReviewObjective(user, o);
  const lookups = canEdit ? await getObjectiveLookups() : null;
  const users = can(user, "actions.create")
    ? await prisma.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })
    : [];

  const base = n(o.baselineValue);
  const target = n(o.targetValue);
  const current = n(o.currentValue);
  const prog = objectiveProgress(base, target, current);
  const lastManual = o.reviews.find((r) => r.progressPct !== null)?.progressPct ?? null;
  const progressPct = prog?.pct ?? lastManual;
  const suggestion = suggestStatus(progressPct, o.startDate ?? o.createdAt, o.deadline);
  const now = new Date();
  const late = o.nextReviewDate && o.nextReviewDate < now && !FINAL_STATUSES.includes(o.status) && o.status !== "CANCELLED";

  // Verloop: voortgang per beoordeling (oud → nieuw).
  const history = [...o.reviews].reverse().map((r) => {
    const p = objectiveProgress(base, target, n(r.currentValue));
    return { r, pct: p?.pct ?? r.progressPct };
  });
  const hasChart = history.some((h) => h.pct !== null);

  return (
    <>
      <PageHeader
        title={`${objectiveDisplayCode(o)} ${o.title}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge className={OBJECTIVE_CATEGORY_CLASS[o.category]}>{OBJECTIVE_CATEGORY_LABEL[o.category]}</Badge>
            <Badge className={OBJECTIVE_STATUS_CLASS[o.status]}>{OBJECTIVE_STATUS_LABEL[o.status]}</Badge>
            {!o.active && <Badge>niet actief</Badge>}
            {late && <span className="text-xs font-semibold text-brand-red">beoordeling verlopen sinds {formatDate(o.nextReviewDate)}</span>}
          </span>
        }
        actions={canEdit && lookups && !editing ? <EditButton href={`/doelstellingen/${o.id}?wijzig=1#wijzigen`} /> : null}
        breadcrumb={[{ href: "/doelstellingen", label: "Doelstellingen" }]}
      />

      {editing && canEdit && lookups && (
        <EditSection title="Doelstelling wijzigen" closeHref={`/doelstellingen/${o.id}`}>
          <ObjectiveForm key={o.updatedAt.toISOString()} objective={o} formAction={updateObjective.bind(null, o.id)} lookups={lookups} submitLabel="Opslaan" />
          <Form action={deleteObjective.bind(null, o.id)} className="mt-4 border-t border-neutral-200 pt-3">
            <SubmitButton variant="link" confirm={`Doelstelling "${o.title}" verwijderen?`}>
              Verwijderen
            </SubmitButton>
          </Form>
        </EditSection>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SmartCard o={o} />
          <section className="card">
            <h2 className="mb-3">Voortgang en gegevens</h2>
            <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-neutral-500">Laatst gemeten</dt>
              <dd>{fmt(current, o.unit)}</dd>
              <dt className="text-neutral-500">Voortgang</dt>
              <dd className="max-w-xs">
                {progressPct !== null ? (
                  <ProgressBar value={progressPct} />
                ) : (
                  <span className="text-neutral-400">nog niet te berekenen (vul getallen in of geef een % bij de beoordeling)</span>
                )}
              </dd>
              <dt className="text-neutral-500">Bedrijfsonderdeel</dt>
              <dd>{o.discipline?.name ?? "Hele groep"}</dd>
              <dt className="text-neutral-500">Beoordeling</dt>
              <dd>
                laatst {formatDate(o.lastReviewDate)} · volgende {FINAL_STATUSES.includes(o.status) ? "—" : formatDate(o.nextReviewDate)}
              </dd>
              {o.norms.length > 0 && (
                <>
                  <dt className="text-neutral-500">Geldt voor</dt>
                  <dd>{o.norms.map((x) => x.code).join(", ")}</dd>
                </>
              )}
              {o.requirements.length > 0 && (
                <>
                  <dt className="text-neutral-500">Normeisen</dt>
                  <dd className="space-y-0.5">
                    {o.requirements.map((r) => (
                      <div key={r.id}>
                        {r.norm.code} {r.clause} {r.title}
                      </div>
                    ))}
                  </dd>
                </>
              )}
              {o.reductionTarget && (
                <>
                  <dt className="text-neutral-500">CO2-reductiedoel</dt>
                  <dd>
                    <Link href={`/co2/doelstellingen/${o.reductionTarget.id}`}>{o.reductionTarget.title}</Link>
                  </dd>
                </>
              )}
            </dl>
          </section>
        </div>

        <aside className="space-y-4">
          {canReview && (
            <section className="card">
              <h2 className="mb-2">Voortgang beoordelen</h2>
              <Form action={reviewObjective.bind(null, o.id)} resetOnSuccess className="space-y-3">
                <Field label="Status">
                  <select name="status" required className="input" defaultValue={suggestion ?? (o.status === "NOT_ASSESSED" ? "" : o.status)}>
                    <option value="">— Kies —</option>
                    {REVIEW_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {OBJECTIVE_STATUS_LABEL[s]}
                        {s === suggestion ? " (voorstel)" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={`Gemeten waarde${o.unit ? ` (${o.unit})` : ""}`}>
                    <input name="currentValue" inputMode="decimal" className="input" />
                  </Field>
                  <Field label="Of voortgang %">
                    <input name="progressPct" type="number" min={0} max={100} className="input" />
                  </Field>
                </div>
                <Field label="Datum">
                  <input name="date" type="date" className="input" defaultValue={toDateInput(new Date())} max={toDateInput(new Date())} />
                </Field>
                <Field label="Toelichting (oorzaak en vervolg)" hint="Verplicht bij aandacht nodig, achter op schema of niet behaald.">
                  <RichTextarea name="explanation" rows={3} />
                </Field>
                <SubmitButton>Beoordeling vastleggen</SubmitButton>
              </Form>
              {suggestion && (
                <p className="mt-2 text-xs text-neutral-500">
                  Voorstel op basis van voortgang en verstreken tijd: {OBJECTIVE_STATUS_LABEL[suggestion].toLowerCase()}.
                </p>
              )}
            </section>
          )}
        </aside>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2 scroll-mt-4" id="beoordelingen">
          <h2 className="mb-1">Beoordelingen (historie)</h2>
          {o.reviews.some((r) => canEditObjectiveReview(user, o, r)) && (
            <p className="mb-3 text-xs text-neutral-500 print:hidden">
              Een beoordeling aanpassen of verwijderen kan met &quot;Wijzigen&quot;. De status, gemeten waarde en volgende beoordeling van de doelstelling
              worden daarna opnieuw bepaald uit de meest recente beoordeling.
            </p>
          )}
          {o.reviews.length === 0 ? (
            <p className="text-sm text-neutral-500">Nog niet beoordeeld.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Status</th>
                  <th>Gemeten</th>
                  <th>Toelichting</th>
                  <th>Door</th>
                  <th className="print:hidden">
                    <span className="sr-only">Wijzigen</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {o.reviews.map((r) => {
                  const editable = canEditObjectiveReview(user, o, r);
                  const editing = editable && editReviewId === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className={editing ? "bg-amber-50" : undefined}>
                        <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                        <td>
                          <Badge className={OBJECTIVE_STATUS_CLASS[r.status]}>{OBJECTIVE_STATUS_LABEL[r.status]}</Badge>
                        </td>
                        <td className="whitespace-nowrap">
                          {r.currentValue !== null ? fmt(n(r.currentValue), o.unit) : r.progressPct !== null ? `${r.progressPct}%` : "—"}
                        </td>
                        <RichText as="td" className="text-sm" text={r.explanation} />
                        <td className="text-xs">{r.user?.name ?? "—"}</td>
                        <td className="text-right whitespace-nowrap print:hidden">
                          {editable && !editing && (
                            <Link href={`/doelstellingen/${o.id}?beoordeling=${r.id}#beoordeling-${r.id}`} className="text-xs">
                              Wijzigen
                            </Link>
                          )}
                        </td>
                      </tr>
                      {editing && (
                        <tr className="bg-amber-50 print:hidden" id={`beoordeling-${r.id}`}>
                          <td colSpan={6}>
                            <Form
                              key={`${r.id}-${r.date.toISOString()}-${r.status}`}
                              action={updateObjectiveReview.bind(null, r.id)}
                              className="grid gap-3 py-2 sm:grid-cols-4"
                            >
                              <Field label="Datum">
                                <input name="date" type="date" required className="input" defaultValue={toDateInput(r.date)} max={toDateInput(new Date())} />
                              </Field>
                              <Field label="Status">
                                <select name="status" required className="input" defaultValue={r.status}>
                                  {REVIEW_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {OBJECTIVE_STATUS_LABEL[s]}
                                    </option>
                                  ))}
                                </select>
                              </Field>
                              <Field label={`Gemeten waarde${o.unit ? ` (${o.unit})` : ""}`}>
                                <input
                                  name="currentValue"
                                  inputMode="decimal"
                                  className="input"
                                  defaultValue={r.currentValue !== null ? String(n(r.currentValue)).replace(".", ",") : ""}
                                />
                              </Field>
                              <Field label="Of voortgang %">
                                <input name="progressPct" type="number" min={0} max={100} className="input" defaultValue={r.progressPct ?? ""} />
                              </Field>
                              <Field
                                label="Toelichting (oorzaak en vervolg)"
                                className="sm:col-span-4"
                                hint="Verplicht bij aandacht nodig, achter op schema of niet behaald."
                              >
                                <RichTextarea name="explanation" rows={3} defaultValue={r.explanation ?? ""} />
                              </Field>
                              <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
                                <SubmitButton>Opslaan</SubmitButton>
                                <Link href={`/doelstellingen/${o.id}#beoordelingen`} className="text-sm">
                                  Annuleren
                                </Link>
                                <span className="ml-auto">
                                  <ActionButton
                                    action={deleteObjectiveReview.bind(null, r.id)}
                                    label="Beoordeling verwijderen"
                                    confirm={`Beoordeling van ${formatDate(r.date)} verwijderen? De status van de doelstelling wordt dan opnieuw bepaald uit de overige beoordelingen.`}
                                  />
                                </span>
                              </div>
                            </Form>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        <ChartCard title="Verloop van de voortgang" subtitle="Per beoordeling, kleur = status">
          {hasChart ? (
            <div className="flex h-40 items-end gap-[2px] border-b border-neutral-300">
              {history.map(({ r, pct }) => (
                <div
                  key={r.id}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end"
                  title={`${formatDate(r.date)}: ${pct ?? "—"}% · ${OBJECTIVE_STATUS_LABEL[r.status]}`}
                >
                  <span className="mb-0.5 text-[10px] text-neutral-600 tabular-nums">{pct !== null ? `${pct}%` : ""}</span>
                  <span className="w-full max-w-6 rounded-t-[4px]" style={{ height: `${Math.max(pct ?? 0, 2) * 0.85}%`, background: STATUS_COLOR[r.status] }} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">Nog geen meetwaarden of percentages vastgelegd.</p>
          )}
          {hasChart && (
            <div className="mt-1 flex gap-[2px] text-center text-[10px] text-neutral-500">
              {history.map(({ r }) => (
                <span key={r.id} className="flex-1 truncate">
                  {r.date.toLocaleDateString("nl-NL", { month: "short", year: "2-digit", timeZone: "Europe/Amsterdam" })}
                </span>
              ))}
            </div>
          )}
        </ChartCard>
      </div>

      <section className="card mt-6">
        <h2 className="mb-3">Acties (maatregelen om het doel te halen)</h2>
        {o.actions.length > 0 && (
          <table className="table mb-3">
            <tbody>
              {o.actions.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">
                    <Link href={`/acties/${a.id}`}>#{a.number}</Link>
                  </td>
                  <td>{a.title}</td>
                  <td className="text-xs">{a.owner?.name ?? a.ownerText ?? "—"}</td>
                  <td className="text-xs whitespace-nowrap">{formatDate(a.deadline)}</td>
                  <td>
                    <Badge className={ACTION_STATUS_CLASS[a.status]}>{ACTION_STATUS_LABEL[a.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {can(user, "actions.create") && (
          <Form resetOnSuccess action={createObjectiveAction.bind(null, o.id)} className="grid gap-3 sm:grid-cols-4">
            <Field label="Nieuwe actie" className="sm:col-span-2">
              <input name="title" required maxLength={300} className="input" />
            </Field>
            <Field label="Eigenaar">
              <select name="ownerId" className="input" defaultValue="">
                <option value="">—</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Deadline">
              <input name="deadline" type="date" className="input" />
            </Field>
            <div>
              <SubmitButton variant="secondary">Actie toevoegen</SubmitButton>
            </div>
          </Form>
        )}
      </section>
    </>
  );
}
