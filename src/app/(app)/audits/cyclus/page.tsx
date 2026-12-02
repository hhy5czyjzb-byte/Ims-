import Link from "next/link";
import type { AuditStatus, AuditType } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import {
  CYCLE_STATE_CLASS,
  FREQUENCY_OPTIONS,
  cycleState,
  frequencyLabel,
  ownCode,
  qIndex,
  quarterLabel,
  quarterOf,
  type CycleStateKind,
  type Quarter,
} from "@/lib/audit-program";
import { getProgramSettings } from "@/lib/audit-program-data";
import { AUDIT_STATUS_LABEL, AUDIT_TYPE_LABEL, options } from "@/lib/labels";
import { Badge, Disclosure, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { CycleNav } from "@/components/cycle-nav";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { AutoField } from "@/components/auto-field";
import { CriteriaEditor } from "@/components/criteria-editor";
import { SectionEditor } from "@/components/question-editor";
import { ProgramTimeline, TimelineLegend, type TimelineRow } from "@/components/program-timeline";
import { ChartCard, Columns, SegmentBar } from "@/components/charts";
import {
  addTeamEntry,
  createProgramItem,
  deleteProgramGroup,
  deleteProgramItem,
  renameProgramGroup,
  linkProgramAudit,
  moveProgramItem,
  planProgramAudit,
  removeTeamEntry,
  saveProgramItemField,
  toggleProgramMark,
  toggleTeamSkill,
  unlinkProgramAudit,
} from "./actions";

export const metadata = { title: "Auditprogramma" };

const YEARS_SHOWN = 3;

type ProgAudit = { id: string; number: number; title: string; status: AuditStatus; type: AuditType; plannedDate: Date; completedDate: Date | null };

const auditQuarter = (a: ProgAudit): Quarter => quarterOf(a.status === "COMPLETED" ? (a.completedDate ?? a.plannedDate) : a.plannedDate);
const auditLabel = (a: ProgAudit) => ownCode(a.title) ?? auditCode(a.number);
const AUDIT_CELL_CLASS: Record<AuditStatus, string> = {
  COMPLETED: "bg-green-100 text-green-900 border-green-300",
  PLANNED: "bg-white text-sky-900 border-sky-400",
  IN_PROGRESS: "bg-amber-50 text-amber-900 border-amber-400",
  CANCELLED: "bg-neutral-100 text-neutral-400 border-neutral-200 line-through",
};

export default async function AuditProgramPage({
  searchParams,
}: {
  searchParams: Promise<{ van?: string; cel?: string; weergave?: string; onderdeel?: string; kopje?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user.role, "audits.edit");
  const today = new Date();
  const thisYear = today.getUTCFullYear();
  const from = Number(sp.van) >= 2000 && Number(sp.van) <= 2100 ? Number(sp.van) : thisYear - 1;
  const years = Array.from({ length: YEARS_SHOWN }, (_, i) => from + i);
  const nowQ = qIndex(quarterOf(today));
  const view = sp.weergave === "raster" ? "raster" : "tijdlijn";

  const [items, settings] = await Promise.all([
    prisma.auditProgramItem.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        audits: {
          where: { status: { not: "CANCELLED" } },
          select: { id: true, number: true, title: true, status: true, type: true, plannedDate: true, completedDate: true },
          orderBy: { plannedDate: "asc" },
        },
        marks: { select: { year: true, quarter: true } },
      },
    }),
    getProgramSettings(),
  ]);
  await logAudit({ user, action: "VIEW", entityType: "AuditProgram", entityId: "programma" });

  // Een kopje (afdeling) altijd als één blok: op de plek van het eerste onderdeel van dat kopje.
  const groupFirst = new Map<string, number>();
  items.forEach((it, i) => {
    if (!groupFirst.has(it.group ?? "")) groupFirst.set(it.group ?? "", i);
  });
  const ordered = items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => groupFirst.get(a.it.group ?? "")! - groupFirst.get(b.it.group ?? "")! || a.i - b.i)
    .map((x) => x.it);
  const rows = ordered.map((it) => ({ ...it, state: cycleState(it.frequencyMonths, it.audits, it.marks, today) }));
  const count = (k: CycleStateKind[]) => rows.filter((r) => k.includes(r.state.kind)).length;
  const doneThisYear = new Set(rows.flatMap((r) => r.audits.filter((a) => a.status === "COMPLETED" && auditQuarter(a).year === thisYear).map((a) => a.id)))
    .size;
  const plannedAhead = new Set(rows.flatMap((r) => r.audits.filter((a) => a.status !== "COMPLETED" && qIndex(auditQuarter(a)) >= nowQ).map((a) => a.id))).size;

  const editItem = canEdit && sp.onderdeel && sp.onderdeel !== "nieuw" ? rows.find((r) => r.id === sp.onderdeel) : undefined;
  // Gekozen vakje (onderdeel + kwartaal) voor inplannen, projectie of koppelen.
  const [cellItemId, cellYear, cellQ] = (sp.cel ?? "").split(":");
  const cellItem = canEdit ? rows.find((r) => r.id === cellItemId) : undefined;
  const cell: Quarter | null = cellItem && Number(cellYear) && Number(cellQ) ? { year: Number(cellYear), quarter: Number(cellQ) } : null;
  const cellAudits = cellItem && cell ? cellItem.audits.filter((a) => qIndex(auditQuarter(a)) === qIndex(cell)) : [];
  const cellMarked = !!(cellItem && cell && cellItem.marks.some((m) => m.year === cell.year && m.quarter === cell.quarter));
  const linkable =
    cellItem && cell
      ? await prisma.audit.findMany({
          where: {
            status: { not: "CANCELLED" },
            plannedDate: { gte: new Date(Date.UTC(cell.year, 0, 1)), lt: new Date(Date.UTC(cell.year + 1, 0, 1)) },
            NOT: { programItems: { some: { id: cellItem.id } } },
          },
          orderBy: { plannedDate: "asc" },
          select: { id: true, number: true, title: true, plannedDate: true },
          take: 200,
        })
      : [];

  const groups: { group: string | null; rows: typeof rows }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.group === (r.group ?? null)) last.rows.push(r);
    else groups.push({ group: r.group ?? null, rows: [r] });
  }
  const href = (extra: Record<string, string>) =>
    `/audits/cyclus?${new URLSearchParams({ van: String(from), ...(view === "raster" ? { weergave: "raster" } : {}), ...extra }).toString()}`;

  // Knoppen per onderdeel en per kopje (afdeling), alleen QHSE.
  const itemDelete = (id: string, name: string) => (
    <span className="print:hidden">
      <ActionButton
        action={deleteProgramItem.bind(null, id)}
        label="✕"
        title={`${name} verwijderen`}
        confirm={`Onderdeel "${name}" verwijderen? De audits zelf blijven bestaan.`}
      />
    </span>
  );
  const groupTools = (group: string, n: number) => (
    <span className="inline-flex flex-wrap items-center gap-1.5 font-normal print:hidden">
      <Link href={`${href({ onderdeel: "nieuw", kopje: group })}#onderdeel`} className="btn-secondary px-2 py-0.5 text-xs no-underline">
        + onderdeel
      </Link>
      <SectionEditor action={renameProgramGroup.bind(null, group)} section={group} label="hernoemen" />
      <ActionButton
        action={deleteProgramGroup.bind(null, group)}
        label="✕ afdeling"
        title={`Afdeling "${group}" met ${n} onderdelen verwijderen`}
        confirm={`Afdeling "${group}" met ${n} onderdeel/onderdelen uit het programma halen? De audits zelf blijven bestaan.`}
      />
    </span>
  );

  // Tijdlijn en grafieken
  const firstQ = from * 4;
  const quarterCount = YEARS_SHOWN * 4;
  const windowStart = Date.UTC(from, 0, 1);
  const todayPos = Math.min(1, Math.max(0, (today.getTime() - windowStart) / (Date.UTC(from + YEARS_SHOWN, 0, 1) - windowStart)));
  const timelineRows: TimelineRow[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    group: r.group ?? null,
    focus: r.focus,
    months: r.frequencyMonths,
    meta: [frequencyLabel(r.frequencyMonths), r.auditor, r.kind !== "INTERNAL" ? AUDIT_TYPE_LABEL[r.kind].toLowerCase() : null].filter(Boolean).join(" · "),
    points: [
      ...r.audits.map((a) => ({
        at: qIndex(auditQuarter(a)),
        kind: a.status === "COMPLETED" ? ("done" as const) : ("planned" as const),
        label: auditLabel(a),
        title: `${auditLabel(a)} · ${a.title} · ${AUDIT_STATUS_LABEL[a.status]} (${quarterLabel(auditQuarter(a))})`,
        href: `/audits/${a.id}`,
      })),
      ...r.marks.map((m) => ({ at: qIndex(m), kind: "projection" as const, label: "x", title: `Projectie ${quarterLabel(m)} (nog geen audit)` })),
    ],
    status: (
      <>
        <Badge className={CYCLE_STATE_CLASS[r.state.kind]}>{r.state.label}</Badge>
        {r.state.lastDone && <div className="mt-0.5 text-xs text-neutral-500">Laatst: {quarterLabel(r.state.lastDone)}</div>}
      </>
    ),
  }));
  const periodQs = Array.from({ length: quarterCount }, (_, k) => firstQ + k);
  const uniqueAudits = [...new Map(rows.flatMap((r) => r.audits).map((a) => [a.id, a])).values()];
  const perQuarter = (pred: (a: ProgAudit) => boolean) => periodQs.map((qi) => uniqueAudits.filter((a) => pred(a) && qIndex(auditQuarter(a)) === qi).length);
  const marksPerQuarter = periodQs.map((qi) => rows.reduce((n, r) => n + r.marks.filter((m) => qIndex(m) === qi).length, 0));
  const stateParts: { kinds: CycleStateKind[]; label: string; color: string }[] = [
    { kinds: ["ok"], label: "Op schema", color: "#3fa34d" },
    { kinds: ["planned"], label: "Op tijd gepland", color: "#257de0" },
    { kinds: ["due-soon", "never"], label: "Inplannen", color: "#f2c12e" },
    { kinds: ["planned-late"], label: "Gepland, te laat", color: "#f47230" },
    { kinds: ["overdue"], label: "Te laat", color: "#e30613" },
    { kinds: ["periodic"], label: "Periodiek", color: "#a3a3a3" },
  ];
  const colCount = 2 + years.length * 4;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/audits", label: "Audits" }]}
        title="Auditprogramma"
        description="Per onderdeel de minimale auditfrequentie en de planning per kwartaal. De planning komt uit de audits zelf: een audit dekt één of meer onderdelen af. Klik op een vakje om een audit in te plannen of een projectie te zetten."
        actions={
          canEdit && (
            <>
              <Link href={`${href({ onderdeel: "nieuw" })}#onderdeel`} className="btn no-underline">
                + Onderdeel toevoegen
              </Link>
              <Link href="/audits/cyclus/import" className="btn-secondary no-underline">
                Inlezen uit Excel
              </Link>
            </>
          )
        }
      />
      <CycleNav />

      <section className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile n={rows.length} label="onderdelen" />
        <Tile n={count(["overdue"])} label="te laat" tone={count(["overdue"]) ? "text-brand-red" : ""} />
        <Tile n={count(["due-soon", "never"])} label="inplannen (binnenkort of nog nooit)" tone={count(["due-soon", "never"]) ? "text-amber-700" : ""} />
        <Tile n={count(["planned-late"])} label="gepland, maar later dan de frequentie" tone={count(["planned-late"]) ? "text-amber-700" : ""} />
        <Tile n={plannedAhead} label="audits gepland" />
        <Tile n={doneThisYear} label={`audits afgerond in ${thisYear}`} tone="text-green-700" />
      </section>

      {rows.length > 0 && (
        <div className="mb-6 grid gap-4 lg:grid-cols-3">
          <ChartCard title="Audits per kwartaal" subtitle={`${years[0]}–${years[years.length - 1]}: werklast en spreiding`} className="lg:col-span-2">
            <Columns
              periods={periodQs.map((qi) => ({
                label: `Q${(qi % 4) + 1}${qi % 4 === 0 ? ` '${String(Math.floor(qi / 4)).slice(2)}` : ""}`,
                title: quarterLabel({ year: Math.floor(qi / 4), quarter: (qi % 4) + 1 }),
              }))}
              series={[
                { name: "Afgerond", values: perQuarter((a) => a.status === "COMPLETED") },
                { name: "Gepland", values: perQuarter((a) => a.status !== "COMPLETED") },
                { name: "Projectie", values: marksPerQuarter },
              ]}
              colors={["#3fa34d", "#257de0", "#a3a3a3"]}
            />
          </ChartCard>
          <ChartCard title="Stand van de onderdelen" subtitle="Volgende audit ten opzichte van de minimale frequentie">
            <SegmentBar parts={stateParts.map((p) => ({ label: p.label, value: count(p.kinds), color: p.color }))} />
          </ChartCard>
        </div>
      )}

      {canEdit && sp.onderdeel && (
        <section className="card mb-4 border-brand-red/40 print:hidden" id="onderdeel">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2>{editItem ? `Onderdeel aanpassen: ${editItem.name}` : "Onderdeel toevoegen"}</h2>
            <Link href={href({})} className="text-sm">
              Sluiten
            </Link>
          </div>
          {editItem ? (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="Kopje (afdeling)">
                  <AutoField kind="input" defaultValue={editItem.group ?? ""} save={saveProgramItemField.bind(null, editItem.id, "group")} ariaLabel="Kopje" />
                </Field>
                <Field label="Onderdeel">
                  <AutoField kind="input" defaultValue={editItem.name} save={saveProgramItemField.bind(null, editItem.id, "name")} ariaLabel="Onderdeel" />
                </Field>
                <Field label="Minimale frequentie">
                  <AutoField
                    kind="select"
                    defaultValue={editItem.frequencyMonths === null ? "" : String(editItem.frequencyMonths)}
                    options={FREQUENCY_OPTIONS.map((o) => ({ value: o.months === null ? "" : String(o.months), label: o.label }))}
                    save={saveProgramItemField.bind(null, editItem.id, "frequencyMonths")}
                    ariaLabel="Frequentie"
                  />
                </Field>
                <Field label="Soort">
                  <AutoField
                    kind="select"
                    defaultValue={editItem.kind}
                    options={options(AUDIT_TYPE_LABEL)}
                    save={saveProgramItemField.bind(null, editItem.id, "kind")}
                    ariaLabel="Soort"
                  />
                </Field>
                <Field label="Uitvoerder">
                  <AutoField
                    kind="input"
                    defaultValue={editItem.auditor ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "auditor")}
                    ariaLabel="Uitvoerder"
                  />
                </Field>
                <Field label="Aandachtspunten / normparagrafen">
                  <AutoField
                    kind="textarea"
                    rows={1}
                    defaultValue={editItem.focus ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "focus")}
                    ariaLabel="Aandachtspunten"
                  />
                </Field>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">Alles wordt direct opgeslagen.</span>
                <ActionButton
                  action={deleteProgramItem.bind(null, editItem.id)}
                  label="Onderdeel verwijderen"
                  title="Onderdeel uit het programma halen"
                  confirm={`Onderdeel "${editItem.name}" verwijderen? De audits zelf blijven bestaan.`}
                />
              </div>
            </>
          ) : (
            <Form resetOnSuccess action={createProgramItem} className="grid gap-3 md:grid-cols-6">
              <Field label="Kopje (afdeling)" className="md:col-span-2">
                <input name="group" list="programma-kopjes-paneel" defaultValue={sp.kopje ?? ""} className="input" placeholder="Bijv. Infra" />
                <datalist id="programma-kopjes-paneel">
                  {[...new Set(rows.map((r) => r.group).filter((g): g is string => !!g))].map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </Field>
              <Field label="Onderdeel" className="md:col-span-2">
                <input name="name" required maxLength={300} className="input" placeholder="Bijv. Sloop" autoFocus />
              </Field>
              <Field label="Minimale frequentie" className="md:col-span-2">
                <Select
                  name="frequencyMonths"
                  options={FREQUENCY_OPTIONS.map((o) => ({ value: o.months === null ? "" : String(o.months), label: o.label }))}
                  defaultValue="18"
                />
              </Field>
              <Field label="Soort" className="md:col-span-2">
                <Select name="kind" options={options(AUDIT_TYPE_LABEL)} defaultValue="INTERNAL" />
              </Field>
              <Field label="Uitvoerder (optioneel)" className="md:col-span-2">
                <input name="auditor" className="input" placeholder="Bijv. Intern, Normec NCK" />
              </Field>
              <Field label="Aandachtspunten (optioneel)" className="md:col-span-2">
                <textarea name="focus" rows={1} className="input" placeholder="Bijv. ISO 9001: 8.4, 8.5" />
              </Field>
              <div className="md:col-span-6">
                <SubmitButton>Onderdeel toevoegen</SubmitButton>
                <span className="ml-3 text-xs text-neutral-500">Het vak blijft open, zodat je er meer kunt toevoegen.</span>
              </div>
            </Form>
          )}
        </section>
      )}

      {cellItem && cell && (
        <section className="card mb-4 border-brand-red/40 print:hidden" id="vakje">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2>
              {cellItem.name} · {quarterLabel(cell)}
            </h2>
            <Link href={href({})} className="text-sm">
              Sluiten
            </Link>
          </div>
          {cellAudits.length > 0 && (
            <ul className="mb-3 space-y-1 text-sm">
              {cellAudits.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/audits/${a.id}`}>{auditLabel(a)}</Link> {a.title !== auditLabel(a) && <span className="text-neutral-600">{a.title}</span>}
                  <Badge>{AUDIT_STATUS_LABEL[a.status]}</Badge>
                  <ActionButton action={unlinkProgramAudit.bind(null, cellItem.id, a.id)} label="Loskoppelen" title="Deze audit dekt dit onderdeel niet af" />
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton action={planProgramAudit.bind(null, cellItem.id, cell.year, cell.quarter)} label={`Audit inplannen in ${quarterLabel(cell)}`} />
            <ActionButton
              action={toggleProgramMark.bind(null, cellItem.id, cell.year, cell.quarter)}
              label={cellMarked ? "Projectie (x) weghalen" : "Alleen als projectie (x) markeren"}
            />
          </div>
          {linkable.length > 0 && (
            <Form action={linkProgramAudit.bind(null, cellItem.id)} className="mt-3 flex flex-wrap items-end gap-2">
              <Field label={`Of een bestaande audit uit ${cell.year} koppelen`} className="min-w-72 flex-1">
                <select name="auditId" className="input" defaultValue="" required>
                  <option value="" disabled>
                    — Kies een audit —
                  </option>
                  {linkable.map((a) => (
                    <option key={a.id} value={a.id}>
                      {auditCode(a.number)} {a.title} ({quarterLabel(quarterOf(a.plannedDate))})
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton variant="secondary">Koppelen</SubmitButton>
            </Form>
          )}
          <p className="mt-2 text-xs text-neutral-500">
            Inplannen maakt een geplande audit aan voor dit onderdeel (titel, soort en uitvoerder overgenomen) en opent die, zodat je hem verder kunt invullen
            of meer onderdelen kunt aanvinken.
          </p>
        </section>
      )}

      <section className="card mb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2 text-sm">
            <Link href={href({ van: String(from - 1) })} className="btn-secondary px-2 py-1 no-underline" title="Jaar eerder">
              ←
            </Link>
            <span className="font-medium">
              {years[0]} – {years[years.length - 1]}
            </span>
            <Link href={href({ van: String(from + 1) })} className="btn-secondary px-2 py-1 no-underline" title="Jaar later">
              →
            </Link>
          </div>
          <div className="flex rounded-md border border-neutral-300 text-sm" role="group" aria-label="Weergave">
            <Link
              href={`/audits/cyclus?${new URLSearchParams({ van: String(from) }).toString()}`}
              className={`rounded-l-md px-3 py-1 no-underline ${view === "tijdlijn" ? "bg-brand-red text-white" : "text-neutral-700 hover:bg-neutral-100"}`}
            >
              Tijdlijn
            </Link>
            <Link
              href={`/audits/cyclus?${new URLSearchParams({ van: String(from), weergave: "raster" }).toString()}`}
              className={`rounded-r-md px-3 py-1 no-underline ${view === "raster" ? "bg-brand-red text-white" : "text-neutral-700 hover:bg-neutral-100"}`}
            >
              Raster
            </Link>
          </div>
        </div>
        <div className="mb-3 print:hidden">{view === "raster" ? <Legend /> : <TimelineLegend />}</div>
        {rows.length > 0 && view === "tijdlijn" ? (
          <ProgramTimeline
            rows={timelineRows}
            from={firstQ}
            quarters={quarterCount}
            now={nowQ}
            todayPos={todayPos}
            cellHref={canEdit ? (itemId, at) => `${href({ cel: `${itemId}:${Math.floor(at / 4)}:${(at % 4) + 1}` })}#vakje` : undefined}
            itemHref={canEdit ? (itemId) => `${href({ onderdeel: itemId })}#onderdeel` : undefined}
            itemActions={canEdit ? (r) => itemDelete(r.id, r.name) : undefined}
            groupActions={canEdit ? (group, groupRows) => groupTools(group, groupRows.length) : undefined}
          />
        ) : rows.length === 0 ? (
          <EmptyState>Nog geen onderdelen. {canEdit && 'Voeg ze hieronder toe bij "Onderdelen beheren", of lees je auditprogramma in uit Excel.'}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table text-sm" data-export-name="Auditprogramma">
              <thead>
                <tr>
                  <th rowSpan={2} className="min-w-56">
                    Onderdeel
                  </th>
                  {years.map((y) => (
                    <th key={y} colSpan={4} className="border-l border-neutral-200 text-center">
                      {y}
                    </th>
                  ))}
                  <th rowSpan={2} className="min-w-48 border-l border-neutral-200">
                    Volgende audit
                  </th>
                </tr>
                <tr>
                  {years.flatMap((y) =>
                    [1, 2, 3, 4].map((q) => (
                      <th
                        key={`${y}-${q}`}
                        className={`w-14 min-w-14 px-1 text-center ${q === 1 ? "border-l border-neutral-200" : ""} ${qIndex({ year: y, quarter: q }) === nowQ ? "bg-amber-50" : ""}`}
                      >
                        Q{q}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <GroupRows key={gi} group={g.group} colSpan={colCount} tools={canEdit && g.group ? groupTools(g.group, g.rows.length) : null}>
                    {g.rows.map((r) => (
                      <tr key={r.id} className="align-top">
                        <td>
                          <div className="flex items-center gap-1">
                            {canEdit ? (
                              <Link href={`${href({ onderdeel: r.id })}#onderdeel`} className="font-medium text-neutral-900" title={`${r.name} aanpassen`}>
                                {r.name} <span className="text-xs text-neutral-400 print:hidden">✎</span>
                              </Link>
                            ) : (
                              <span className="font-medium" title={r.focus ?? undefined}>
                                {r.name}
                              </span>
                            )}
                            {canEdit && itemDelete(r.id, r.name)}
                          </div>
                          <div className="text-xs text-neutral-500">
                            {frequencyLabel(r.frequencyMonths)}
                            {r.auditor && ` · ${r.auditor}`}
                            {r.kind !== "INTERNAL" && ` · ${AUDIT_TYPE_LABEL[r.kind].toLowerCase()}`}
                          </div>
                        </td>
                        {years.flatMap((y) =>
                          [1, 2, 3, 4].map((q) => {
                            const qq = { year: y, quarter: q };
                            const here = r.audits.filter((a) => qIndex(auditQuarter(a)) === qIndex(qq));
                            const marked = r.marks.some((m) => m.year === y && m.quarter === q);
                            const isCurrent = qIndex(qq) === nowQ;
                            const content = (
                              <span className="flex min-h-7 flex-col items-center gap-0.5">
                                {here.map((a) => (
                                  <span
                                    key={a.id}
                                    title={`${a.title} – ${AUDIT_STATUS_LABEL[a.status]}`}
                                    className={`rounded border px-1 text-[11px] leading-5 whitespace-nowrap ${AUDIT_CELL_CLASS[a.status]}`}
                                  >
                                    {auditLabel(a)}
                                  </span>
                                ))}
                                {marked && (
                                  <span
                                    title="Projectie (nog geen audit)"
                                    className="rounded border border-dashed border-neutral-400 px-1.5 text-[11px] leading-5 text-neutral-500"
                                  >
                                    x
                                  </span>
                                )}
                              </span>
                            );
                            return (
                              <td
                                key={`${y}-${q}`}
                                className={`w-14 min-w-14 px-1 py-1 text-center ${q === 1 ? "border-l border-neutral-200" : ""} ${isCurrent ? "bg-amber-50/60" : ""}`}
                              >
                                {canEdit ? (
                                  <Link
                                    href={`${href({ cel: `${r.id}:${y}:${q}` })}#vakje`}
                                    className="block rounded no-underline hover:bg-neutral-100 hover:no-underline print:pointer-events-none"
                                    title={`${r.name} · ${quarterLabel(qq)}: inplannen, projectie of koppelen`}
                                    aria-label={`${r.name} ${quarterLabel(qq)}`}
                                  >
                                    {content}
                                  </Link>
                                ) : here.length > 0 ? (
                                  <Link href={`/audits/${here[0].id}`} className="block no-underline hover:no-underline">
                                    {content}
                                  </Link>
                                ) : (
                                  content
                                )}
                              </td>
                            );
                          }),
                        )}
                        <td className="border-l border-neutral-200">
                          <Badge className={CYCLE_STATE_CLASS[r.state.kind]}>{r.state.label}</Badge>
                          {r.state.lastDone && <div className="mt-0.5 text-xs text-neutral-500">Laatst: {quarterLabel(r.state.lastDone)}</div>}
                        </td>
                      </tr>
                    ))}
                  </GroupRows>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mb-6" id="criteria">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2>Criteria voor de auditfrequentie</h2>
        </div>
        {settings.rationale ? (
          <RationaleText text={settings.rationale} />
        ) : (
          <p className="text-sm text-neutral-500">
            Nog geen criteria vastgelegd. Beschrijf hier waarom elk onderdeel zo vaak wordt geaudit (normeisen, risico&apos;s, eerdere resultaten,
            veranderingen).
          </p>
        )}
        {canEdit && (
          <div className="mt-3 print:hidden">
            <CriteriaEditor text={settings.rationale ?? ""} />
          </div>
        )}
      </section>

      {canEdit && (
        <div className="mb-6">
          <Disclosure summary={`Alle onderdelen in één tabel aanpassen (${rows.length})`}>
            {rows.length > 0 && (
              <div className="mb-4 overflow-x-auto">
                <table className="table text-sm">
                  <thead>
                    <tr>
                      <th className="w-48">Kopje</th>
                      <th className="w-56">Onderdeel</th>
                      <th className="w-44">Minimale frequentie</th>
                      <th className="w-36">Soort</th>
                      <th className="w-40">Uitvoerder</th>
                      <th>Aandachtspunten / normparagrafen</th>
                      <th className="w-28" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.id} className="align-top">
                        <td>
                          <AutoField
                            kind="input"
                            defaultValue={r.group ?? ""}
                            save={saveProgramItemField.bind(null, r.id, "group")}
                            className="px-2 py-1 text-sm"
                            ariaLabel="Kopje"
                          />
                        </td>
                        <td>
                          <AutoField
                            kind="input"
                            defaultValue={r.name}
                            save={saveProgramItemField.bind(null, r.id, "name")}
                            className="px-2 py-1 text-sm"
                            ariaLabel="Onderdeel"
                          />
                        </td>
                        <td>
                          <AutoField
                            kind="select"
                            defaultValue={r.frequencyMonths === null ? "" : String(r.frequencyMonths)}
                            options={FREQUENCY_OPTIONS.map((o) => ({ value: o.months === null ? "" : String(o.months), label: o.label }))}
                            save={saveProgramItemField.bind(null, r.id, "frequencyMonths")}
                            className="py-1 text-sm"
                            ariaLabel="Frequentie"
                          />
                        </td>
                        <td>
                          <AutoField
                            kind="select"
                            defaultValue={r.kind}
                            options={options(AUDIT_TYPE_LABEL)}
                            save={saveProgramItemField.bind(null, r.id, "kind")}
                            className="py-1 text-sm"
                            ariaLabel="Soort"
                          />
                        </td>
                        <td>
                          <AutoField
                            kind="input"
                            defaultValue={r.auditor ?? ""}
                            save={saveProgramItemField.bind(null, r.id, "auditor")}
                            className="px-2 py-1 text-sm"
                            ariaLabel="Uitvoerder"
                          />
                        </td>
                        <td>
                          <AutoField
                            kind="textarea"
                            rows={1}
                            defaultValue={r.focus ?? ""}
                            save={saveProgramItemField.bind(null, r.id, "focus")}
                            className="py-1 text-sm"
                            ariaLabel="Aandachtspunten"
                          />
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <span className="inline-flex gap-1">
                            <ActionButton action={moveProgramItem.bind(null, r.id, "up")} label="▲" title="Omhoog" disabled={i === 0} />
                            <ActionButton action={moveProgramItem.bind(null, r.id, "down")} label="▼" title="Omlaag" disabled={i === rows.length - 1} />
                            <ActionButton
                              action={deleteProgramItem.bind(null, r.id)}
                              label="✕"
                              title="Onderdeel verwijderen"
                              confirm={`Onderdeel "${r.name}" verwijderen? De audits zelf blijven bestaan.`}
                            />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1 text-xs text-neutral-500">Alles wordt direct opgeslagen.</p>
              </div>
            )}
            <h3 className="mb-2 text-sm font-semibold">Onderdeel toevoegen</h3>
            <Form resetOnSuccess action={createProgramItem} className="grid gap-3 md:grid-cols-6">
              <Field label="Kopje (optioneel)" className="md:col-span-2">
                <input name="group" list="programma-kopjes" className="input" placeholder="Bijv. Infra" />
                <datalist id="programma-kopjes">
                  {[...new Set(rows.map((r) => r.group).filter((g): g is string => !!g))].map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </Field>
              <Field label="Onderdeel" className="md:col-span-2">
                <input name="name" required maxLength={300} className="input" placeholder="Bijv. Werkvoorbereiding" />
              </Field>
              <Field label="Minimale frequentie" className="md:col-span-2">
                <Select
                  name="frequencyMonths"
                  options={FREQUENCY_OPTIONS.map((o) => ({ value: o.months === null ? "" : String(o.months), label: o.label }))}
                  defaultValue="18"
                />
              </Field>
              <Field label="Soort" className="md:col-span-2">
                <Select name="kind" options={options(AUDIT_TYPE_LABEL)} defaultValue="INTERNAL" />
              </Field>
              <Field label="Uitvoerder (optioneel)" className="md:col-span-2">
                <input name="auditor" className="input" placeholder="Bijv. Intern, Normec NCK" />
              </Field>
              <Field label="Aandachtspunten (optioneel)" className="md:col-span-2">
                <textarea name="focus" rows={1} className="input" placeholder="Bijv. ISO 9001: 8.4, 8.5" />
              </Field>
              <div className="md:col-span-6">
                <SubmitButton>Onderdeel toevoegen</SubmitButton>
              </div>
            </Form>
          </Disclosure>
        </div>
      )}

      <div>
        <section className="card">
          <h2 className="mb-2">Auditteam en competenties</h2>
          {settings.team.rows.length === 0 || settings.team.columns.length === 0 ? (
            <p className="text-sm text-neutral-500">Nog geen auditteam vastgelegd.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table text-sm" data-export-name="Auditteam">
                <thead>
                  <tr>
                    <th>Auditor</th>
                    {settings.team.columns.map((c) => (
                      <th key={c} className="text-center text-xs">
                        {c}
                        {canEdit && (
                          <span className="ml-1 print:hidden">
                            <ActionButton
                              action={removeTeamEntry.bind(null, "skill", c)}
                              label="✕"
                              title={`Competentie "${c}" verwijderen`}
                              confirm={`Competentie "${c}" verwijderen?`}
                            />
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {settings.team.rows.map((p) => (
                    <tr key={p.name}>
                      <td className="whitespace-nowrap">
                        {p.name}
                        {canEdit && (
                          <span className="ml-1 print:hidden">
                            <ActionButton
                              action={removeTeamEntry.bind(null, "person", p.name)}
                              label="✕"
                              title={`${p.name} verwijderen`}
                              confirm={`${p.name} uit het auditteam verwijderen?`}
                            />
                          </span>
                        )}
                      </td>
                      {settings.team.columns.map((c) => {
                        const ok = p.skills.includes(c);
                        return (
                          <td key={c} className={`text-center ${ok ? "bg-green-100 text-green-800" : ""}`}>
                            {canEdit ? (
                              <ActionButton
                                action={toggleTeamSkill.bind(null, p.name, c)}
                                label={ok ? "✓" : "–"}
                                title={ok ? "Competent (klik om uit te zetten)" : "Niet competent (klik om aan te zetten)"}
                              />
                            ) : ok ? (
                              "✓"
                            ) : (
                              ""
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-neutral-500">Groen ✓ = competent om op dit gebied te auditen.</p>
            </div>
          )}
          {canEdit && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 print:hidden">
              <Form resetOnSuccess action={addTeamEntry.bind(null, "person")} className="flex items-end gap-2">
                <Field label="Auditor toevoegen" className="flex-1">
                  <input name="name" required maxLength={200} className="input" placeholder="Naam" />
                </Field>
                <SubmitButton variant="secondary">Toevoegen</SubmitButton>
              </Form>
              <Form resetOnSuccess action={addTeamEntry.bind(null, "skill")} className="flex items-end gap-2">
                <Field label="Competentie toevoegen" className="flex-1">
                  <input name="name" required maxLength={200} className="input" placeholder="Bijv. ISO 45001" />
                </Field>
                <SubmitButton variant="secondary">Toevoegen</SubmitButton>
              </Form>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Tile({ n, label, tone }: { n: number; label: string; tone?: string }) {
  return (
    <div className="rounded-md border border-neutral-200 bg-white px-3 py-2">
      <div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{n}</div>
      <div className="text-xs text-neutral-500">{label}</div>
    </div>
  );
}

function GroupRows({ group, colSpan, tools, children }: { group: string | null; colSpan: number; tools?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {group && (
        <tr>
          <td colSpan={colSpan} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
            <span className="flex flex-wrap items-center gap-2">
              {group}
              {tools}
            </span>
          </td>
        </tr>
      )}
      {children}
    </>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
      <span className="inline-flex items-center gap-1">
        <span className="rounded border border-green-300 bg-green-100 px-1 text-green-900">AUD-xx</span> afgerond
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="rounded border border-sky-400 bg-white px-1 text-sky-900">AUD-xx</span> gepland
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="rounded border border-dashed border-neutral-400 px-1.5 text-neutral-500">x</span> projectie
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded-sm bg-amber-100" /> huidig kwartaal
      </span>
    </div>
  );
}

/** Opmaak van de criteria: lege regel = alinea, korte regel zonder punt = kopje, "Label: tekst" = vet label. */
function RationaleText({ text }: { text: string }) {
  const blocks = text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <div className="max-w-none space-y-2 text-sm text-neutral-700 lg:columns-2 lg:gap-8">
      {blocks.map((b, i) => {
        if (b.length <= 70 && !/[.:;]$/.test(b) && !b.includes("\n"))
          return (
            <h3 key={i} className="pt-1 font-semibold text-neutral-900 break-after-avoid">
              {b}
            </h3>
          );
        const m = /^([^:\n]{3,45}):\s+([\s\S]+)$/.exec(b);
        return (
          <p key={i} className="whitespace-pre-line break-inside-avoid">
            {m ? (
              <>
                <b>{m[1]}:</b> {m[2]}
              </>
            ) : (
              b
            )}
          </p>
        );
      })}
    </div>
  );
}
