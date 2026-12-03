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
  quarterMid,
  quarterOf,
  openMarks,
  weakestUnit,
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
import { ProposalCard } from "./proposal-card";
import { yearCounts } from "@/lib/program-year-counts";
import {
  addTeamEntry,
  createProgramItem,
  createProgramUnit,
  deleteProgramUnit,
  saveProgramUnitField,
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
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";
import { inlineHtml, richHtml, richToPlain } from "@/lib/rich-text";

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
  searchParams: Promise<{ van?: string; cel?: string; weergave?: string; onderdeel?: string; kopje?: string; locatie?: string; voorstel?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user.role, "audits.edit");
  const today = new Date();
  const thisYear = today.getUTCFullYear();
  const from = Number(sp.van) >= 2000 && Number(sp.van) <= 2100 ? Number(sp.van) : thisYear - 1;
  const years = Array.from({ length: YEARS_SHOWN }, (_, i) => from + i);
  const nowQ = qIndex(quarterOf(today));
  // Planningsvoorstel (alleen QHSE): ?voorstel=<startjaar>; in Q4 standaard het volgende jaar.
  const proposalYear =
    canEdit && sp.voorstel !== undefined
      ? Number(sp.voorstel) >= 2000 && Number(sp.voorstel) <= 2100
        ? Number(sp.voorstel)
        : today.getUTCMonth() >= 9
          ? thisYear + 1
          : thisYear
      : null;
  const view = sp.weergave === "raster" ? "raster" : sp.weergave === "onderdelen" ? "onderdelen" : "tijdlijn";

  const [items, settings, units] = await Promise.all([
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
    prisma.auditProgramUnit.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
  ]);
  const unitLast = (u: (typeof units)[number]): Quarter | null => (u.lastYear && u.lastQuarter ? { year: u.lastYear, quarter: u.lastQuarter } : null);
  const unitsOf = (itemId: string) => units.filter((u) => u.itemId === itemId).map((u) => ({ ...u, last: unitLast(u) }));
  // Auditnummers van de onderdelen → audit (voor de link)
  const unitCodes = [...new Set(units.map((u) => u.lastAudit).filter((c): c is string => !!c))];
  const unitAudits = unitCodes.length
    ? await prisma.audit.findMany({ where: { OR: unitCodes.map((c) => ({ title: { contains: c } })) }, select: { id: true, title: true } })
    : [];
  const auditIdForCode = (code: string | null) => (code ? unitAudits.find((a) => ownCode(a.title) === code)?.id : undefined);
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
  const rows = ordered.map((it) => {
    // Audit over meerdere onderdelen: de basis is het onderdeel dat het langst geleden is geaudit.
    const basis = weakestUnit(unitsOf(it.id));
    const basisAudit = basis ? [{ status: "COMPLETED" as const, plannedDate: quarterMid(basis.unit.last!), completedDate: quarterMid(basis.unit.last!) }] : [];
    // Een geplande of uitgevoerde audit vervangt de P (projectie) in hetzelfde jaar.
    const marks = openMarks(it.marks, it.audits.map(auditQuarter));
    return {
      ...it,
      marks,
      label: it.code ? `${it.code} · ${it.name}` : it.name,
      basis,
      state: cycleState(it.frequencyMonths, [...it.audits, ...basisAudit], marks, today),
    };
  });
  const count = (k: CycleStateKind[]) => rows.filter((r) => k.includes(r.state.kind)).length;
  const doneThisYear = new Set(rows.flatMap((r) => r.audits.filter((a) => a.status === "COMPLETED" && auditQuarter(a).year === thisYear).map((a) => a.id)))
    .size;

  const editItem = canEdit && sp.onderdeel && sp.onderdeel !== "nieuw" ? rows.find((r) => r.id === sp.onderdeel) : undefined;
  const editUnit = canEdit && sp.locatie && sp.locatie !== "nieuw" ? units.find((u) => u.id === sp.locatie) : undefined;
  const itemOptions = [{ value: "", label: "— geen —" }, ...rows.map((r) => ({ value: r.id, label: r.label }))];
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
    `/audits/cyclus?${new URLSearchParams({ van: String(from), ...(view !== "tijdlijn" ? { weergave: view } : {}), ...extra }).toString()}`;
  const viewHref = (v: string) => `/audits/cyclus?${new URLSearchParams({ van: String(from), ...(v !== "tijdlijn" ? { weergave: v } : {}) }).toString()}`;

  // Knoppen per onderdeel en per kopje (afdeling), alleen QHSE.
  const itemDelete = (id: string, name: string) => (
    <span className="print:hidden">
      <ActionButton
        action={deleteProgramItem.bind(null, id)}
        label="✕"
        title={`${name} verwijderen`}
        confirm={`"${name}" uit het programma halen? De audits zelf blijven bestaan.`}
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
    name: r.label,
    group: r.group ?? null,
    focus: richToPlain([r.units && `Onderdelen: ${r.units}`, r.norms && `Normen: ${r.norms}`, r.focus].filter(Boolean).join("\n")) || null,
    months: r.frequencyMonths,
    meta: [frequencyLabel(r.frequencyMonths), r.auditor, r.kind !== "INTERNAL" ? AUDIT_TYPE_LABEL[r.kind].toLowerCase() : null].filter(Boolean).join(" · "),
    detail: r.units ? richToPlain(r.units) : null,
    points: [
      ...(r.basis
        ? [
            {
              at: r.basis.at,
              kind: "basis" as const,
              label: r.basis.unit.lastAudit ?? "basis",
              title: `Basis: ${r.basis.unit.name} is het langst geleden geaudit (${quarterLabel(r.basis.unit.last!)}${r.basis.unit.lastAudit ? `, ${r.basis.unit.lastAudit}` : ""})`,
            },
          ]
        : []),
      ...r.audits.map((a) => ({
        at: qIndex(auditQuarter(a)),
        kind: a.status === "COMPLETED" ? ("done" as const) : ("planned" as const),
        label: auditLabel(a),
        title: `${auditLabel(a)} · ${a.title} · ${AUDIT_STATUS_LABEL[a.status]} (${quarterLabel(auditQuarter(a))})`,
        href: `/audits/${a.id}`,
      })),
      ...r.marks.map((m) => ({ at: qIndex(m), kind: "projection" as const, label: "P", title: `Gepland (P) ${quarterLabel(m)}, nog zonder audit` })),
    ],
    status: (
      <>
        <Badge className={CYCLE_STATE_CLASS[r.state.kind]}>{r.state.label}</Badge>
        {r.state.lastDone && <div className="mt-0.5 text-xs text-neutral-500">Laatst: {quarterLabel(r.state.lastDone)}</div>}
        {r.basis === null && <div className="mt-0.5 text-xs text-amber-800">Een onderdeel is nog nooit geaudit</div>}
      </>
    ),
  }));

  // Per onderdeel/locatie: de eigen laatste audit, daarna de audits en geplande kwartalen van de audit die het afdekt.
  const itemById = new Map(rows.map((r) => [r.id, r]));
  const unitRows = units.map((u) => {
    const item = u.itemId ? itemById.get(u.itemId) : undefined;
    const last = unitLast(u);
    const lastI = last ? qIndex(last) : -1;
    const later = (item?.audits ?? []).filter((a) => qIndex(auditQuarter(a)) > lastI);
    const laterMarks = (item?.marks ?? []).filter((m) => qIndex(m) > lastI);
    const own = last ? [{ status: "COMPLETED" as const, plannedDate: quarterMid(last), completedDate: quarterMid(last) }] : [];
    const state = cycleState(item?.frequencyMonths ?? null, [...own, ...later], laterMarks, today);
    const lastAuditId = auditIdForCode(u.lastAudit);
    const row: TimelineRow = {
      id: u.id,
      name: u.name,
      group: u.group,
      focus: u.norms ? `Normen: ${u.norms}` : null,
      months: item?.frequencyMonths ?? null,
      meta: item ? `via ${item.label} · ${frequencyLabel(item.frequencyMonths).toLowerCase()}` : "nog niet in een audit van het programma",
      points: [
        ...(last
          ? [
              {
                at: lastI,
                kind: "done" as const,
                label: u.lastAudit ?? "laatst",
                title: `Laatst geaudit ${quarterLabel(last)}${u.lastAudit ? ` (${u.lastAudit})` : ""}${u.source ? ` · bron: ${u.source}` : ""}`,
                href: lastAuditId ? `/audits/${lastAuditId}` : undefined,
              },
            ]
          : []),
        ...later.map((a) => ({
          at: qIndex(auditQuarter(a)),
          kind: a.status === "COMPLETED" ? ("done" as const) : ("planned" as const),
          label: auditLabel(a),
          title: `${auditLabel(a)} · ${a.title} · ${AUDIT_STATUS_LABEL[a.status]} (${quarterLabel(auditQuarter(a))})`,
          href: `/audits/${a.id}`,
        })),
        ...laterMarks.map((m) => ({ at: qIndex(m), kind: "projection" as const, label: "P", title: `Gepland (P) in ${item?.label}: ${quarterLabel(m)}` })),
      ],
      status: (
        <>
          <Badge className={CYCLE_STATE_CLASS[state.kind]}>{state.label}</Badge>
          <div className="mt-0.5 text-xs text-neutral-500">{last ? `Laatst: ${quarterLabel(last)}` : "Nog nooit geaudit"}</div>
        </>
      ),
    };
    return { unit: u, item, state, row };
  });
  // Bedrijfsonderdeel altijd als één blok
  const unitGroupFirst = new Map<string, number>();
  unitRows.forEach((u, i) => {
    if (!unitGroupFirst.has(u.unit.group ?? "")) unitGroupFirst.set(u.unit.group ?? "", i);
  });
  const unitTimeline = unitRows
    .map((u, i) => ({ u, i }))
    .sort((a, b) => unitGroupFirst.get(a.u.unit.group ?? "")! - unitGroupFirst.get(b.u.unit.group ?? "")! || a.i - b.i)
    .map((x) => x.u.row);
  const unitCount = (k: CycleStateKind[]) => unitRows.filter((u) => k.includes(u.state.kind)).length;

  // Aantal audits per jaar per blok (zoals onderaan het programma in Excel): uitgevoerd/gepland + geplande kwartalen (P).
  // Ook uitgevoerde audits die niet aan een regel hangen tellen mee (via het auditnummer bij een onderdeel of 'laatst
  // uitgevoerd', anders via de normen), bijv. de proces-/locatieaudits van 2025.
  const codesOf = (it: (typeof items)[number]) => [
    ...unitsOf(it.id)
      .map((u) => u.lastAudit)
      .filter((c): c is string => !!c),
    ...((it.lastDone ?? "").match(/AUD-\d{2}-\d{1,3}/gi) ?? []).map((c) => c.toUpperCase()),
  ];
  const yearAudits = await prisma.audit.findMany({
    where: {
      status: { not: "CANCELLED" },
      OR: [
        { completedDate: { gte: new Date(Date.UTC(years[0], 0, 1)), lt: new Date(Date.UTC(years[years.length - 1] + 1, 0, 1)) } },
        { completedDate: null, plannedDate: { gte: new Date(Date.UTC(years[0], 0, 1)), lt: new Date(Date.UTC(years[years.length - 1] + 1, 0, 1)) } },
      ],
    },
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      plannedDate: true,
      completedDate: true,
      norms: { select: { code: true } },
      programItems: { select: { id: true } },
    },
  });
  const perYear = yearCounts(
    groups.flatMap((g) =>
      g.rows.map((r) => ({
        id: r.id,
        group: g.group ?? "Zonder kopje",
        kind: r.kind,
        norms: r.norms,
        marks: items.find((i) => i.id === r.id)!.marks,
        codes: codesOf(r),
      })),
    ),
    yearAudits.map((a) => ({
      id: a.id,
      code: ownCode(a.title),
      type: a.type,
      status: a.status,
      quarter: quarterOf(a.status === "COMPLETED" ? (a.completedDate ?? a.plannedDate) : a.plannedDate),
      normCodes: a.norms.map((n) => n.code),
      itemIds: a.programItems.map((p) => p.id),
    })),
    years,
  );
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
        description="De audits van het programma met hun frequentie en de planning per kwartaal (P = gepland, U = uitgevoerd). Elke audit dekt één of meer onderdelen of locaties af; de balk laat zien tot wanneer iets is afgedekt. Klik op een vakje om een audit in te plannen."
        actions={
          canEdit && (
            <>
              <Link href="/audits/cyclus?voorstel=#voorstel" className="btn no-underline">
                Planning voorstellen
              </Link>
              <Link href={`${href({ onderdeel: "nieuw" })}#onderdeel`} className="btn-secondary no-underline">
                + Audit toevoegen
              </Link>
              <Link href={`${href({ locatie: "nieuw" })}#locatie`} className="btn-secondary no-underline">
                + Onderdeel / locatie
              </Link>
              <Link href="/audits/cyclus/import" className="btn-secondary no-underline">
                Inlezen uit Excel
              </Link>
            </>
          )
        }
      />
      <CycleNav />

      {proposalYear !== null && <ProposalCard startYear={proposalYear} thisYear={thisYear} />}

      <section className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile n={rows.length} label="audits in het programma" />
        <Tile n={count(["overdue"])} label="te laat" tone={count(["overdue"]) ? "text-brand-red" : ""} />
        <Tile n={count(["due-soon", "never"])} label="inplannen (binnenkort of nog nooit)" tone={count(["due-soon", "never"]) ? "text-amber-700" : ""} />
        <Tile n={count(["planned-late"])} label="gepland, maar later dan de frequentie" tone={count(["planned-late"]) ? "text-amber-700" : ""} />
        <Tile
          n={unitCount(["overdue", "never"])}
          label={`van ${units.length} onderdelen/locaties te laat of nooit geaudit`}
          tone={unitCount(["overdue", "never"]) ? "text-brand-red" : ""}
        />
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
          <div className="grid gap-4">
            <ChartCard title="Stand van de audits" subtitle="Volgende audit ten opzichte van de frequentie">
              <SegmentBar parts={stateParts.map((p) => ({ label: p.label, value: count(p.kinds), color: p.color }))} />
            </ChartCard>
            {units.length > 0 && (
              <ChartCard title="Stand van de onderdelen en locaties" subtitle="Elk onderdeel minimaal één keer per cyclus">
                <SegmentBar parts={stateParts.map((p) => ({ label: p.label, value: unitCount(p.kinds), color: p.color }))} />
              </ChartCard>
            )}
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <section className="card mb-6">
          <h2 className="mb-2">Aantal audits per jaar</h2>
          <div className="overflow-x-auto">
            <table className="table text-sm" data-export-name="Audits per jaar">
              <thead>
                <tr>
                  <th>Blok</th>
                  {years.map((y) => (
                    <th key={y} className="text-right">
                      {y}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {perYear.map((g) => (
                  <tr key={g.group}>
                    <td>{g.group}</td>
                    {g.counts.map((c, k) => (
                      <td key={k} className="text-right tabular-nums">
                        {c.total}
                        {c.done > 0 && <span className="ml-1 text-xs text-green-700">({c.done} uitgevoerd)</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-neutral-500">Audits in de app plus geplande kwartalen (P) die nog geen audit hebben.</p>
        </section>
      )}

      {canEdit && sp.locatie && (
        <section className="card mb-4 border-brand-red/40 print:hidden" id="locatie">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2>{editUnit ? `Onderdeel / locatie aanpassen: ${editUnit.name}` : "Onderdeel / locatie toevoegen"}</h2>
            <Link href={href({})} className="text-sm">
              Sluiten
            </Link>
          </div>
          {editUnit ? (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="Bedrijfsonderdeel">
                  <AutoField
                    kind="input"
                    defaultValue={editUnit.group ?? ""}
                    save={saveProgramUnitField.bind(null, editUnit.id, "group")}
                    ariaLabel="Bedrijfsonderdeel"
                  />
                </Field>
                <Field label="Onderdeel / locatie">
                  <AutoField kind="input" defaultValue={editUnit.name} save={saveProgramUnitField.bind(null, editUnit.id, "name")} ariaLabel="Onderdeel" />
                </Field>
                <Field label="Afgedekt door audit">
                  <AutoField
                    kind="select"
                    defaultValue={editUnit.itemId ?? ""}
                    options={itemOptions}
                    save={saveProgramUnitField.bind(null, editUnit.id, "itemId")}
                    ariaLabel="Audit"
                  />
                </Field>
                <Field label="Laatst geaudit (bijv. Q2 2026; leeg = nooit)">
                  <AutoField
                    kind="input"
                    defaultValue={unitLast(editUnit) ? quarterLabel(unitLast(editUnit)!) : ""}
                    save={saveProgramUnitField.bind(null, editUnit.id, "last")}
                    ariaLabel="Laatst geaudit"
                  />
                </Field>
                <Field label="Auditnummer">
                  <AutoField
                    kind="input"
                    defaultValue={editUnit.lastAudit ?? ""}
                    save={saveProgramUnitField.bind(null, editUnit.id, "lastAudit")}
                    ariaLabel="Auditnummer"
                  />
                </Field>
                <Field label="Normen">
                  <AutoField kind="input" defaultValue={editUnit.norms ?? ""} save={saveProgramUnitField.bind(null, editUnit.id, "norms")} ariaLabel="Normen" />
                </Field>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">
                  Alles wordt direct opgeslagen. Na een nieuwe audit telt die vanzelf mee; dit vak is de stand van vóór het programma.
                </span>
                <ActionButton
                  action={deleteProgramUnit.bind(null, editUnit.id)}
                  label="Verwijderen"
                  title="Onderdeel/locatie verwijderen"
                  confirm={`"${editUnit.name}" verwijderen?`}
                />
              </div>
            </>
          ) : (
            <Form resetOnSuccess action={createProgramUnit} className="grid gap-3 md:grid-cols-6">
              <Field label="Bedrijfsonderdeel" className="md:col-span-2">
                <input name="group" list="programma-bedrijfsonderdelen" className="input" placeholder="Bijv. Infra" />
                <datalist id="programma-bedrijfsonderdelen">
                  {[...new Set(units.map((u) => u.group).filter((g): g is string => !!g))].map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </Field>
              <Field label="Onderdeel / locatie" className="md:col-span-2">
                <input name="name" required maxLength={300} className="input" placeholder="Bijv. Betoncentrale Rijssen" autoFocus />
              </Field>
              <Field label="Afgedekt door audit" className="md:col-span-2">
                <Select name="itemId" options={itemOptions} defaultValue="" />
              </Field>
              <Field label="Laatst geaudit (bijv. Q2 2026)" className="md:col-span-2">
                <input name="last" className="input" placeholder="Leeg = nooit" />
              </Field>
              <Field label="Auditnummer (optioneel)" className="md:col-span-2">
                <input name="lastAudit" className="input" placeholder="Bijv. AUD-26-09" />
              </Field>
              <div className="md:col-span-6">
                <SubmitButton>Toevoegen</SubmitButton>
                <span className="ml-3 text-xs text-neutral-500">Het vak blijft open, zodat je er meer kunt toevoegen.</span>
              </div>
            </Form>
          )}
        </section>
      )}

      {canEdit && sp.onderdeel && (
        <section className="card mb-4 border-brand-red/40 print:hidden" id="onderdeel">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2>{editItem ? `Audit aanpassen: ${editItem.label}` : "Audit aan het programma toevoegen"}</h2>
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
                <Field label="Code (bijv. S, P1)">
                  <AutoField kind="input" defaultValue={editItem.code ?? ""} save={saveProgramItemField.bind(null, editItem.id, "code")} ariaLabel="Code" />
                </Field>
                <Field label="Audit">
                  <AutoField kind="input" defaultValue={editItem.name} save={saveProgramItemField.bind(null, editItem.id, "name")} ariaLabel="Audit" />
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
                <Field label="Normen">
                  <AutoField kind="input" defaultValue={editItem.norms ?? ""} save={saveProgramItemField.bind(null, editItem.id, "norms")} ariaLabel="Normen" />
                </Field>
                <Field label="Onderdelen / locaties" className="md:col-span-2">
                  <AutoField
                    kind="textarea"
                    rows={1}
                    defaultValue={editItem.units ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "units")}
                    ariaLabel="Onderdelen"
                  />
                </Field>
                <Field label="Laatst uitgevoerd (basis)">
                  <AutoField
                    kind="textarea"
                    rows={1}
                    defaultValue={editItem.lastDone ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "lastDone")}
                    ariaLabel="Laatst uitgevoerd"
                  />
                </Field>
                <Field label="Focus / aandachtspunten" className="md:col-span-2">
                  <AutoField
                    kind="textarea"
                    rows={1}
                    defaultValue={editItem.focus ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "focus")}
                    ariaLabel="Aandachtspunten"
                  />
                </Field>
                <Field label="Opmerking">
                  <AutoField
                    kind="textarea"
                    rows={1}
                    defaultValue={editItem.notes ?? ""}
                    save={saveProgramItemField.bind(null, editItem.id, "notes")}
                    ariaLabel="Opmerking"
                  />
                </Field>
              </div>
              {unitsOf(editItem.id).length > 0 && (
                <p className="mt-2 text-sm text-neutral-600">
                  Dekt af:{" "}
                  {unitsOf(editItem.id)
                    .map((u) => `${u.name} (${u.last ? quarterLabel(u.last) : "nooit"})`)
                    .join(", ")}
                  . <Link href={`${viewHref("onderdelen")}`}>Per onderdeel bekijken</Link>
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">Alles wordt direct opgeslagen.</span>
                <ActionButton
                  action={deleteProgramItem.bind(null, editItem.id)}
                  label="Uit het programma halen"
                  title="Audit uit het programma halen"
                  confirm={`"${editItem.label}" uit het programma halen? De audits zelf blijven bestaan.`}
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
              <Field label="Code (optioneel)" className="md:col-span-1">
                <input name="code" maxLength={20} className="input" placeholder="Bijv. P10" />
              </Field>
              <Field label="Audit" className="md:col-span-3">
                <input name="name" required maxLength={300} className="input" placeholder="Bijv. Beton Twente" autoFocus />
              </Field>
              <Field label="Onderdelen / locaties (optioneel)" className="md:col-span-2">
                <input name="units" className="input" placeholder="Bijv. Kantoor Hengelo, Betoncentrale Hengelo" />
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
                <RichTextarea name="focus" rows={1} placeholder="Bijv. ISO 9001: 8.4, 8.5" />
              </Field>
              <div className="md:col-span-6">
                <SubmitButton>Audit toevoegen</SubmitButton>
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
              {cellItem.label} · {quarterLabel(cell)}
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
            {cellAudits.length === 0 && (
              <ActionButton
                action={toggleProgramMark.bind(null, cellItem.id, cell.year, cell.quarter)}
                label={cellMarked ? "Gepland (P) weghalen" : "Alleen als gepland (P) markeren"}
              />
            )}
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
            Inplannen maakt een geplande audit aan (titel, soort en uitvoerder overgenomen) en opent die, zodat je hem verder kunt invullen of meer onderdelen
            kunt aanvinken. Een geplande of uitgevoerde audit vervangt de P in hetzelfde jaar, ook als hij in een ander kwartaal valt.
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
            {(
              [
                ["tijdlijn", "Per audit"],
                ["onderdelen", "Per onderdeel / locatie"],
                ["raster", "Raster"],
              ] as const
            ).map(([v, label], k, all) => (
              <Link
                key={v}
                href={viewHref(v)}
                className={`px-3 py-1 no-underline ${k === 0 ? "rounded-l-md" : ""} ${k === all.length - 1 ? "rounded-r-md" : ""} ${view === v ? "bg-brand-red text-white" : "text-neutral-700 hover:bg-neutral-100"}`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
        <div className="mb-3 print:hidden">{view === "raster" ? <Legend /> : <TimelineLegend basis={view === "tijdlijn" && rows.some((r) => r.basis)} />}</div>
        {view === "onderdelen" ? (
          unitTimeline.length ? (
            <ProgramTimeline
              rows={unitTimeline}
              firstColumn="Onderdeel / locatie"
              from={firstQ}
              quarters={quarterCount}
              now={nowQ}
              todayPos={todayPos}
              cellHref={
                canEdit
                  ? (unitId, at) => {
                      const itemId = units.find((u) => u.id === unitId)?.itemId;
                      return itemId ? `${href({ cel: `${itemId}:${Math.floor(at / 4)}:${(at % 4) + 1}` })}#vakje` : `${href({ locatie: unitId })}#locatie`;
                    }
                  : undefined
              }
              itemHref={canEdit ? (unitId) => `${href({ locatie: unitId })}#locatie` : undefined}
            />
          ) : (
            <EmptyState>
              Nog geen onderdelen of locaties.{" "}
              {canEdit && 'Voeg ze toe met "+ Onderdeel / locatie", of lees het auditprogramma in uit Excel (tabblad Onderdelen).'}
            </EmptyState>
          )
        ) : rows.length > 0 && view === "tijdlijn" ? (
          <ProgramTimeline
            firstColumn="Audit"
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
          <EmptyState>Nog geen audits in het programma. {canEdit && 'Voeg ze toe met "+ Audit toevoegen", of lees je auditprogramma in uit Excel.'}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table text-sm" data-export-name="Auditprogramma">
              <thead>
                <tr>
                  <th rowSpan={2} className="min-w-56">
                    Audit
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
                              <Link href={`${href({ onderdeel: r.id })}#onderdeel`} className="font-medium text-neutral-900" title={`${r.label} aanpassen`}>
                                {r.label} <span className="text-xs text-neutral-400 print:hidden">✎</span>
                              </Link>
                            ) : (
                              <span className="font-medium" title={r.focus ? richToPlain(r.focus) : undefined}>
                                {r.label}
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
                                    title="Gepland (P), nog geen audit"
                                    className="rounded border border-dashed border-sky-400 bg-sky-50 px-1.5 text-[11px] leading-5 text-sky-800"
                                  >
                                    P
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
          <h2>Toelichting en criteria</h2>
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
          <Disclosure summary={`Alle audits van het programma in één tabel aanpassen (${rows.length})`}>
            {rows.length > 0 && (
              <div className="mb-4 overflow-x-auto">
                <table className="table text-sm">
                  <thead>
                    <tr>
                      <th className="w-48">Kopje</th>
                      <th className="w-20">Code</th>
                      <th className="w-56">Audit</th>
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
                            defaultValue={r.code ?? ""}
                            save={saveProgramItemField.bind(null, r.id, "code")}
                            className="px-2 py-1 text-sm"
                            ariaLabel="Code"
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
            <h3 className="mb-2 text-sm font-semibold">Audit toevoegen</h3>
            <Form resetOnSuccess action={createProgramItem} className="grid gap-3 md:grid-cols-6">
              <Field label="Kopje (optioneel)" className="md:col-span-2">
                <input name="group" list="programma-kopjes" className="input" placeholder="Bijv. Infra" />
                <datalist id="programma-kopjes">
                  {[...new Set(rows.map((r) => r.group).filter((g): g is string => !!g))].map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </Field>
              <Field label="Audit" className="md:col-span-2">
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
                <RichTextarea name="focus" rows={1} placeholder="Bijv. ISO 9001: 8.4, 8.5" />
              </Field>
              <div className="md:col-span-6">
                <SubmitButton>Audit toevoegen</SubmitButton>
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
        <span className="rounded border border-green-300 bg-green-100 px-1 text-green-900">AUD-xx</span> uitgevoerd (U)
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="rounded border border-sky-400 bg-white px-1 text-sky-900">AUD-xx</span> gepland
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="rounded border border-dashed border-sky-400 bg-sky-50 px-1.5 text-sky-800">P</span> gepland, nog zonder audit
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded-sm bg-amber-100" /> huidig kwartaal
      </span>
    </div>
  );
}

/**
 * Opmaak van de criteria: lege regel = alinea, korte regel zonder punt = kopje, "Label: tekst" = vet label; daarnaast de
 * gewone opmaak uit het tekstvak (vet, cursief, links, lijsten, kopjes).
 */
function RationaleText({ text }: { text: string }) {
  const blocks = text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <div className="max-w-none space-y-2 text-sm text-neutral-700 lg:columns-2 lg:gap-8">
      {blocks.map((b, i) => {
        if (b.length <= 70 && !/[.:;]$/.test(b) && !b.includes("\n") && !/^\s*([-•*]|\d{1,3}[.)])\s/.test(b))
          return (
            <h3
              key={i}
              className="pt-1 font-semibold text-neutral-900 break-after-avoid"
              dangerouslySetInnerHTML={{ __html: inlineHtml(b.replace(/^#{1,6}\s+/, "")) }}
            />
          );
        if (richHtml(b).block) return <RichText key={i} text={b} className="break-inside-avoid" />;
        const m = /^([^:\n]{3,45}):\s+([\s\S]+)$/.exec(b);
        const html = m ? `<b>${inlineHtml(m[1])}:</b> ${richHtml(m[2]).html}` : richHtml(b).html;
        return <p key={i} className="whitespace-pre-line break-inside-avoid" dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}
