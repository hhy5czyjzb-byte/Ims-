import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { auditCode } from "@/lib/audit-plan";
import { ownCode, quarterLabel, quarterOf, timesPerCycle } from "@/lib/audit-program";
import { getProgramSettings } from "@/lib/audit-program-data";
import { compareClause, coverageTotals, descendantMap } from "@/lib/program-coverage";
import { Badge, EmptyState, Field, progressColor } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { CycleNav } from "@/components/cycle-nav";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { AutoField } from "@/components/auto-field";
import { BarList, ChartCard } from "@/components/charts";
import { CoverageToggle } from "@/components/coverage-toggle";
import {
  addCoverageNorm,
  addCoverageRequirements,
  clearRequirementNotApplicable,
  removeCoverageRequirement,
  saveCoverageNote,
  setRequirementNotApplicable,
} from "../actions";
import { notApplicableReason, notApplicableSet } from "@/lib/applicability";
import { RichTextarea } from "@/components/rich-textarea";

export const metadata = { title: "Normdekking" };

/**
 * Normdekking van het auditprogramma (zoals het tabblad Normdekking): links wat de uitgevoerde audits hebben getoetst,
 * rechts in welke audit van het programma elke paragraaf terugkomt, met Gedekt/GAT. QHSE zet vakjes aan of uit.
 */
export default async function NormCoveragePage({
  searchParams,
}: {
  searchParams: Promise<{ norm?: string; vanaf?: string; alle?: string; wijzig?: string; opmerking?: string; nvt?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user.role, "audits.edit");
  const canEditNorms = canEdit && can(user.role, "norms.edit");
  const thisYear = new Date().getUTCFullYear();
  const from = Number(sp.vanaf) >= 2000 && Number(sp.vanaf) <= 2100 ? Number(sp.vanaf) : thisYear - 1;
  const showAll = canEdit && sp.alle === "1";
  const settings = await getProgramSettings();
  const listIds = settings.coverage.requirementIds;

  const listed = listIds.length
    ? await prisma.normRequirement.findMany({
        where: { id: { in: listIds } },
        select: { id: true, clause: true, title: true, normId: true, norm: { select: { id: true, code: true, sortOrder: true } } },
      })
    : [];
  const normIds = [...new Set(listed.map((r) => r.normId))];
  const [allReqs, items, audits, norms] = await Promise.all([
    prisma.normRequirement.findMany({
      where: { normId: { in: normIds } },
      select: { id: true, parentId: true, clause: true, notApplicable: true, notApplicableReason: true },
    }),
    prisma.auditProgramItem.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, code: true, name: true, kind: true, frequencyMonths: true, requirements: { select: { id: true } } },
    }),
    prisma.audit.findMany({
      where: {
        status: "COMPLETED",
        type: "INTERNAL",
        OR: [{ completedDate: { gte: new Date(Date.UTC(from, 0, 1)) } }, { completedDate: null, plannedDate: { gte: new Date(Date.UTC(from, 0, 1)) } }],
      },
      orderBy: [{ completedDate: "asc" }, { plannedDate: "asc" }],
      select: {
        id: true,
        number: true,
        title: true,
        plannedDate: true,
        completedDate: true,
        coveredRequirements: { select: { id: true } },
        checklist: { where: { result: { in: ["CONFORM", "FINDING"] } }, select: { requirementId: true } },
        findings: { select: { requirementId: true } },
      },
    }),
    canEdit ? prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } }) : [],
  ]);
  await logAudit({ user, action: "VIEW", entityType: "AuditProgram", entityId: "normdekking" });

  const desc = descendantMap(allReqs);
  const na = notApplicableSet(allReqs);
  const order = new Map(listIds.map((id, i) => [id, i]));
  const normTabs = [...new Map(listed.map((r) => [r.norm.code, r.norm])).values()].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  const normFilter = sp.norm && normTabs.some((n) => n.code === sp.norm) ? sp.norm : null;
  const rowsAll = listed
    .sort((a, b) => a.norm.sortOrder - b.norm.sortOrder || order.get(a.id)! - order.get(b.id)! || compareClause(a.clause, b.clause))
    .map((r) => {
      const ids = desc.get(r.id) ?? new Set([r.id]);
      const auditHits = audits
        .map((a) => {
          const manual = a.coveredRequirements.some((x) => x.id === r.id);
          const derived =
            a.coveredRequirements.some((x) => x.id !== r.id && ids.has(x.id)) ||
            a.checklist.some((x) => ids.has(x.requirementId)) ||
            a.findings.some((x) => !!x.requirementId && ids.has(x.requirementId));
          return { audit: a, manual, derived };
        })
        .filter((h) => h.manual || h.derived);
      const itemHits = items
        .filter((it) => it.requirements.some((x) => ids.has(x.id)))
        .map((it) => ({ item: it, direct: it.requirements.some((x) => x.id === r.id) }));
      const planned = itemHits.reduce((n, h) => n + timesPerCycle(h.item.frequencyMonths), 0);
      return {
        req: r,
        auditHits,
        itemHits,
        planned,
        executed: auditHits.length,
        yearly: itemHits.some((h) => timesPerCycle(h.item.frequencyMonths) >= 3),
        // Niet van toepassing (zelf of via een bovenliggende eis): telt niet mee in de tellingen.
        na: na.has(r.id),
        naSelf: allReqs.find((x) => x.id === r.id)?.notApplicable ?? false,
        naReason: notApplicableReason(allReqs, r.id),
      };
    });
  const rows = normFilter ? rowsAll.filter((r) => r.req.norm.code === normFilter) : rowsAll;
  const totals = coverageTotals(rows.filter((r) => !r.na));
  const naCount = rows.filter((r) => r.na).length;

  // Kolommen: uitgevoerde audits en audits van het programma die iets toetsen (QHSE: met "alle audits" ook de rest).
  const auditCols = audits.filter((a) => showAll || rows.some((r) => r.auditHits.some((h) => h.audit.id === a.id)));
  const itemCols = items.filter((it) => (showAll ? it.kind === "INTERNAL" : rows.some((r) => r.itemHits.some((h) => h.item.id === it.id))));
  const label = (a: (typeof audits)[number]) => ownCode(a.title) ?? auditCode(a.number);
  const itemLabel = (it: (typeof items)[number]) => it.code ?? it.name;
  const href = (extra: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const all = { norm: normFilter, vanaf: sp.vanaf ?? null, alle: showAll ? "1" : null, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return `/audits/cyclus/normdekking${p.size ? `?${p}` : ""}`;
  };
  const perNorm = normTabs.map((n) => {
    const t = coverageTotals(rowsAll.filter((r) => r.req.norm.code === n.code && !r.na));
    return { code: n.code, ...t };
  });
  const addable =
    canEdit && sp.wijzig === "toevoegen"
      ? await prisma.normRequirement.findMany({
          where: { id: { notIn: listIds }, norm: { active: true } },
          select: { id: true, clause: true, title: true, norm: { select: { code: true } } },
          orderBy: [{ norm: { sortOrder: "asc" } }, { clause: "asc" }],
          take: 1500,
        })
      : [];
  const colCount = 6 + auditCols.length + itemCols.length + 3 + (canEdit ? 1 : 0);

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: "/audits/cyclus", label: "Auditplanning" },
        ]}
        title="Normdekking"
        description="Welke paragraaf wordt waar getoetst? Links wat de uitgevoerde interne audits aantoonbaar hebben getoetst, rechts in welke audit van het programma de paragraaf terugkomt (× per cyclus van 3 jaar). GAT = komt nergens in het programma terug."
      />
      <CycleNav />

      <section className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile n={totals.total} label={`paragrafen van toepassing${naCount ? ` (${naCount} niet van toepassing)` : ""}`} />
        <Tile n={totals.executed} label={`getoetst door uitgevoerde audits (vanaf ${from}); nog niet: ${totals.notExecuted}`} tone="text-green-700" />
        <Tile n={totals.planned} label="gedekt in het programma" tone="text-green-700" />
        <Tile n={totals.gaps} label="gaten in het programma (GAT)" tone={totals.gaps ? "text-brand-red" : ""} />
      </section>

      {perNorm.length > 0 && (
        <div className="mb-4 grid gap-4 md:grid-cols-2">
          <ChartCard title="Getoetst door uitgevoerde audits" subtitle={`Per norm, audits vanaf ${from}`}>
            <BarList
              max={100}
              unit="%"
              items={perNorm.map((n) => ({
                label: `${n.code} (${n.executed} van ${n.total})`,
                value: n.pctExecuted,
                color: progressColor(n.pctExecuted),
                href: href({ norm: n.code }),
              }))}
            />
          </ChartCard>
          <ChartCard title="Gedekt in het programma" subtitle="Per norm: paragrafen die in minstens één audit van het programma terugkomen">
            <BarList
              max={100}
              unit="%"
              items={perNorm.map((n) => ({
                label: `${n.code} (${n.planned} van ${n.total})`,
                value: n.pctPlanned,
                color: progressColor(n.pctPlanned),
                href: href({ norm: n.code }),
              }))}
            />
          </ChartCard>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <nav className="tabs flex gap-1" aria-label="Norm">
          <Link
            href={href({ norm: null })}
            className={`rounded px-2 py-1 text-sm no-underline ${!normFilter ? "bg-brand-red text-white" : "hover:bg-neutral-100"}`}
          >
            Alle normen
          </Link>
          {normTabs.map((n) => (
            <Link
              key={n.code}
              href={href({ norm: n.code })}
              className={`rounded px-2 py-1 text-sm no-underline ${normFilter === n.code ? "bg-brand-red text-white" : "hover:bg-neutral-100"}`}
            >
              {n.code}
            </Link>
          ))}
        </nav>
        <form className="ml-auto flex items-end gap-2 text-sm">
          {normFilter && <input type="hidden" name="norm" value={normFilter} />}
          {showAll && <input type="hidden" name="alle" value="1" />}
          <label className="flex items-center gap-1">
            Uitgevoerd vanaf
            <select name="vanaf" defaultValue={String(from)} className="input w-24 py-1">
              {Array.from({ length: 6 }, (_, i) => thisYear - 4 + i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-secondary py-1">Tonen</button>
        </form>
        {canEdit && (
          <>
            <Link href={href({ alle: showAll ? null : "1" })} className="btn-secondary py-1 text-sm no-underline">
              {showAll ? "Alleen audits met vinkjes" : "Alle audits als kolom"}
            </Link>
            <Link href={`${href({ wijzig: "toevoegen" })}#toevoegen`} className="btn-secondary py-1 text-sm no-underline">
              + Paragrafen
            </Link>
          </>
        )}
      </div>

      {canEdit && sp.wijzig === "toevoegen" && (
        <section className="card mb-4 border-brand-red/40 print:hidden" id="toevoegen">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2>Paragrafen toevoegen aan de normdekking</h2>
            <Link href={href({ wijzig: null })} className="text-sm">
              Sluiten
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Form action={addCoverageNorm} className="flex items-end gap-2">
              <Field label="Alle paragrafen van een norm" className="flex-1">
                <select name="normId" className="input" required defaultValue="">
                  <option value="" disabled>
                    — Kies een norm —
                  </option>
                  {norms.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.code}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton variant="secondary">Toevoegen</SubmitButton>
            </Form>
            <Form action={addCoverageRequirements} className="flex items-end gap-2">
              <Field label="Of losse paragrafen (Ctrl/⌘ voor meer)" className="flex-1">
                <select name="requirementIds" multiple size={6} className="input">
                  {addable.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.norm.code} {r.clause} — {r.title}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton variant="secondary">Toevoegen</SubmitButton>
            </Form>
          </div>
        </section>
      )}

      {rows.length === 0 ? (
        <EmptyState>
          Nog geen paragrafen in de normdekking.{" "}
          {canEdit && (
            <>
              Lees het auditprogramma in uit Excel (tabblad Normdekking) of kies <Link href={`${href({ wijzig: "toevoegen" })}#toevoegen`}>+ Paragrafen</Link>.
            </>
          )}
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table text-sm" data-export-name="Normdekking">
            <thead>
              <tr>
                <th colSpan={4} />
                <th colSpan={auditCols.length + 2} className="border-l border-neutral-200 text-center text-xs">
                  Uitgevoerd vanaf {from}
                </th>
                <th colSpan={itemCols.length + 3} className="border-l border-neutral-200 text-center text-xs">
                  Auditprogramma
                </th>
                {canEdit && <th />}
              </tr>
              <tr>
                <th>Norm</th>
                <th>Par.</th>
                <th className="min-w-64">Onderwerp</th>
                <th className="min-w-44">Opmerking</th>
                {auditCols.map((a, k) => (
                  <th key={a.id} className={`px-1 text-center text-[11px] whitespace-nowrap ${k === 0 ? "border-l border-neutral-200" : ""}`}>
                    <Link href={`/audits/${a.id}`} title={`${a.title} (${quarterLabel(quarterOf(a.completedDate ?? a.plannedDate))})`} className="text-inherit">
                      {label(a)}
                    </Link>
                  </th>
                ))}
                <th className={`text-center text-xs ${auditCols.length === 0 ? "border-l border-neutral-200" : ""}`}>Keer</th>
                <th className="text-xs">Status</th>
                {itemCols.map((it, k) => (
                  <th
                    key={it.id}
                    className={`px-1 text-center text-xs ${k === 0 ? "border-l border-neutral-200" : ""}`}
                    title={`${it.name} · ${timesPerCycle(it.frequencyMonths)}× per cyclus`}
                  >
                    {itemLabel(it)}
                    <div className="text-[10px] font-normal opacity-80">{timesPerCycle(it.frequencyMonths)}×</div>
                  </th>
                ))}
                <th className={`text-center text-xs ${itemCols.length === 0 ? "border-l border-neutral-200" : ""}`}>× per cyclus</th>
                <th className="text-xs">Status</th>
                <th className="text-xs">Elk jaar?</th>
                {canEdit && <th className="print:hidden" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const newNorm = i === 0 || rows[i - 1].req.norm.code !== r.req.norm.code;
                return (
                  <FragmentRows key={r.req.id} header={newNorm ? r.req.norm.code : null} colSpan={colCount}>
                    <tr className={`align-top ${r.na ? "bg-neutral-50 text-neutral-500" : ""}`} id={`par-${r.req.id}`}>
                      <td className="whitespace-nowrap text-neutral-500">{r.req.norm.code}</td>
                      <td className="tabular-nums whitespace-nowrap">{r.req.clause}</td>
                      <td>{r.req.title}</td>
                      <td className="text-xs text-neutral-600">
                        {r.na && (
                          <div className="mb-1">
                            <Badge className="bg-neutral-200 text-neutral-700">Niet van toepassing</Badge> {r.naReason}
                          </div>
                        )}
                        {canEditNorms && sp.nvt === r.req.id && !r.na && (
                          <Form action={setRequirementNotApplicable.bind(null, r.req.id)} className="mb-1 space-y-1 print:hidden">
                            <RichTextarea
                              name="reason"
                              rows={2}
                              required
                              maxLength={1000}
                              className="text-xs"
                              placeholder="Reden, bijv. Uitgesloten in het toepassingsgebied: geen ontwerp en ontwikkeling"
                            />
                            <div className="flex items-center gap-2">
                              <SubmitButton variant="secondary">Niet van toepassing</SubmitButton>
                              <Link href={href({ nvt: null })} className="text-xs">
                                Annuleren
                              </Link>
                            </div>
                          </Form>
                        )}
                        {canEdit && sp.opmerking === r.req.id ? (
                          <AutoField
                            kind="textarea"
                            rows={1}
                            defaultValue={settings.coverage.notes[r.req.id] ?? ""}
                            save={saveCoverageNote.bind(null, r.req.id)}
                            className="px-1 py-0.5 text-xs"
                            ariaLabel={`Opmerking ${r.req.clause}`}
                          />
                        ) : (
                          <>
                            {settings.coverage.notes[r.req.id]}
                            {canEdit && (
                              <Link
                                href={`${href({ opmerking: r.req.id })}#par-${r.req.id}`}
                                className="ml-1 text-neutral-400 no-underline print:hidden"
                                title="Opmerking wijzigen"
                              >
                                ✎
                              </Link>
                            )}
                          </>
                        )}
                      </td>
                      {auditCols.map((a, k) => {
                        const hit = r.auditHits.find((h) => h.audit.id === a.id);
                        return (
                          <td key={a.id} className={`px-1 text-center ${k === 0 ? "border-l border-neutral-200" : ""}`}>
                            {canEdit && !hit?.derived ? (
                              <CoverageToggle
                                kind="audit"
                                id={a.id}
                                requirementId={r.req.id}
                                on={!!hit?.manual}
                                label={`${r.req.clause} getoetst in ${label(a)}`}
                              />
                            ) : hit ? (
                              <span
                                className="inline-block rounded bg-green-100 px-1.5 text-xs font-semibold text-green-800"
                                title={hit.derived ? "Getoetst volgens de checklist, een bevinding of een onderliggende paragraaf" : "Getoetst"}
                              >
                                x
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                      <td className={`text-center tabular-nums ${auditCols.length === 0 ? "border-l border-neutral-200" : ""}`}>{r.executed}</td>
                      <td>
                        {r.na ? (
                          <Badge className="bg-neutral-200 text-neutral-700">n.v.t.</Badge>
                        ) : r.executed > 0 ? (
                          <Badge className="bg-green-100 text-green-800">Getoetst</Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-900">Nog niet</Badge>
                        )}
                      </td>
                      {itemCols.map((it, k) => {
                        const hit = r.itemHits.find((h) => h.item.id === it.id);
                        return (
                          <td key={it.id} className={`px-1 text-center ${k === 0 ? "border-l border-neutral-200" : ""}`}>
                            {canEdit && (!hit || hit.direct) ? (
                              <CoverageToggle kind="item" id={it.id} requirementId={r.req.id} on={!!hit} label={`${r.req.clause} in ${itemLabel(it)}`} />
                            ) : hit ? (
                              <span
                                className="inline-block rounded bg-amber-100 px-1.5 text-xs font-semibold text-amber-900"
                                title={hit.direct ? "In deze audit" : "Via een onderliggende paragraaf"}
                              >
                                x
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                      <td className={`text-center tabular-nums ${itemCols.length === 0 ? "border-l border-neutral-200" : ""}`}>{r.planned}</td>
                      <td>
                        {r.na ? (
                          <Badge className="bg-neutral-200 text-neutral-700">n.v.t.</Badge>
                        ) : r.planned > 0 ? (
                          <Badge className="bg-green-100 text-green-800">Gedekt</Badge>
                        ) : (
                          <Badge className="bg-red-100 text-brand-red-dark">GAT</Badge>
                        )}
                      </td>
                      <td className="text-center">{r.yearly ? "Ja" : "—"}</td>
                      {canEdit && (
                        <td className="whitespace-nowrap print:hidden">
                          {canEditNorms &&
                            (r.naSelf ? (
                              <ActionButton
                                action={clearRequirementNotApplicable.bind(null, r.req.id)}
                                label="Van toepassing"
                                title="Deze paragraaf telt weer mee in de dekking en de planning"
                              />
                            ) : !r.na ? (
                              <Link
                                href={`${href({ nvt: r.req.id })}#par-${r.req.id}`}
                                className="btn-secondary mr-1 px-2 py-1 text-xs no-underline"
                                title="Niet van toepassing verklaren (met reden), bijv. 8.3 zonder ontwerp en ontwikkeling"
                              >
                                n.v.t.
                              </Link>
                            ) : null)}
                          <ActionButton
                            action={removeCoverageRequirement.bind(null, r.req.id)}
                            label="✕"
                            title="Uit de normdekking halen (de normeis zelf blijft bestaan)"
                            confirm={`${r.req.norm.code} ${r.req.clause} uit de normdekking halen? De normeis zelf blijft bestaan.`}
                          />
                        </td>
                      )}
                    </tr>
                  </FragmentRows>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-neutral-500">
        Getoetst = vastgelegd bij de audit (vakje), of volgens de checklist of een bevinding op die paragraaf (of een onderliggende). × per cyclus: een
        jaarlijkse audit telt 3×, een audit die elke 3 jaar terugkomt 1×. Elk jaar? = de paragraaf zit in een jaarlijkse audit.
        {canEdit && " Klik op een vakje om het aan of uit te zetten; het wordt direct opgeslagen."}
      </p>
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

function FragmentRows({ header, colSpan, children }: { header: string | null; colSpan: number; children: React.ReactNode }) {
  return (
    <>
      {header && (
        <tr>
          <td colSpan={colSpan} className="bg-brand-grey-light/60 pt-3 text-sm font-semibold">
            {header}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
