import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { auditCode, findingCode } from "@/lib/audit-plan";
import { FINDING_CLASS_CLASS, FINDING_CLASS_SHORT, FINDING_STATUS_LABEL } from "@/lib/labels";
import { recurringFindings } from "@/lib/finding-recurrence";
import { Badge, EmptyState, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { CycleNav } from "@/components/cycle-nav";
import { Filters } from "@/components/mobile-filters";

export const metadata = { title: "Terugkerende bevindingen" };

type Search = { vanaf?: string; norm?: string; ernst?: string; niveau?: string; min?: string };

export default async function RecurringFindingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const from = Number(sp.vanaf) >= 2000 && Number(sp.vanaf) <= 2100 ? Number(sp.vanaf) : thisYear - 2;
  const onlyNc = sp.ernst === "nc";
  const byParagraph = sp.niveau === "paragraaf";
  const minAudits = sp.min === "1" ? 1 : 2;

  const norms = await prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } });
  const normId = sp.norm && norms.some((n) => n.id === sp.norm) ? sp.norm : undefined;

  const findings = await prisma.auditFinding.findMany({
    where: {
      requirementId: { not: null },
      ...(onlyNc ? { classification: { in: ["MAJOR", "MINOR"] } } : {}),
      ...(normId ? { requirement: { normId } } : {}),
      audit: {
        status: { not: "CANCELLED" },
        OR: [{ completedDate: { gte: new Date(Date.UTC(from, 0, 1)) } }, { completedDate: null, plannedDate: { gte: new Date(Date.UTC(from, 0, 1)) } }],
      },
    },
    select: {
      id: true,
      number: true,
      requirementId: true,
      classification: true,
      status: true,
      closedAt: true,
      description: true,
      audit: { select: { id: true, number: true, title: true, completedDate: true, plannedDate: true } },
    },
  });

  // Eisen van de betrokken normen, om bij "per paragraaf" naar de paragraaf (bijv. 7.1) op te tellen.
  const reqIds = [...new Set(findings.map((f) => f.requirementId!))];
  const involved = await prisma.normRequirement.findMany({ where: { id: { in: reqIds } }, select: { normId: true } });
  const reqs = await prisma.normRequirement.findMany({
    where: { normId: { in: [...new Set(involved.map((r) => r.normId))] } },
    select: { id: true, normId: true, clause: true, title: true, parentId: true, norm: { select: { code: true } } },
  });
  const reqById = new Map(reqs.map((r) => [r.id, r]));
  const paragraphOf = (id: string) => {
    let r = reqById.get(id);
    while (r?.parentId && r.clause.split(".").length > 2) {
      const p = reqById.get(r.parentId);
      if (!p) break;
      r = p;
    }
    return r?.id ?? id;
  };

  const rows = recurringFindings(
    findings.map((f) => ({
      ...f,
      requirementId: byParagraph ? paragraphOf(f.requirementId!) : f.requirementId!,
      auditId: f.audit.id,
      auditDate: f.audit.completedDate ?? f.audit.plannedDate,
    })),
    minAudits,
  );
  const afterClosed = rows.filter((r) => r.afterClosed).length;

  return (
    <div>
      <PageHeader
        title="Auditplanning"
        description="Terugkerende bevindingen: dezelfde normeis met bevindingen in meerdere audits. Een bevinding die terugkomt nadat een eerdere is afgehandeld, wijst erop dat de maatregel (nog) niet effectief was (ISO 9001/14001 10.2)."
      />
      <CycleNav />

      <Filters>
        <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
          <Field label="Vanaf jaar">
            <select name="vanaf" defaultValue={String(from)} className="input">
              {Array.from({ length: 8 }, (_, i) => thisYear - 6 + i).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </Field>
          <Field label="Norm">
            <Select name="norm" options={norms.map((n) => ({ value: n.id, label: n.code }))} defaultValue={normId} placeholder="Alle" />
          </Field>
          <Field label="Classificatie">
            <select name="ernst" defaultValue={onlyNc ? "nc" : ""} className="input">
              <option value="">Alle (ook observaties)</option>
              <option value="nc">Alleen major en minor</option>
            </select>
          </Field>
          <Field label="Niveau">
            <select name="niveau" defaultValue={byParagraph ? "paragraaf" : ""} className="input">
              <option value="">Per normeis</option>
              <option value="paragraaf">Per paragraaf (bijv. 7.1)</option>
            </select>
          </Field>
          <Field label="Tonen">
            <select name="min" defaultValue={minAudits === 1 ? "1" : ""} className="input">
              <option value="">In 2 of meer audits</option>
              <option value="1">Alle eisen met bevindingen</option>
            </select>
          </Field>
          <button className="btn-secondary">Filteren</button>
        </form>
      </Filters>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="card">
          <div className="text-2xl font-semibold">{rows.length}</div>
          <div className="text-xs text-neutral-500">{minAudits === 1 ? "eisen met bevindingen" : "eisen met terugkerende bevindingen"}</div>
        </div>
        <div className="card">
          <div className={`text-2xl font-semibold ${afterClosed ? "text-brand-red-dark" : ""}`}>{afterClosed}</div>
          <div className="text-xs text-neutral-500">teruggekomen na afhandeling</div>
        </div>
        <div className="card">
          <div className="text-2xl font-semibold">{findings.length}</div>
          <div className="text-xs text-neutral-500">bevindingen op een normeis sinds {from}</div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState>
          Geen {minAudits === 1 ? "bevindingen op normeisen" : "terugkerende bevindingen"} sinds {from}. Bevindingen zonder normeis tellen niet mee: kies bij de
          bevinding de normeis.
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table" data-export-name="Terugkerende bevindingen">
            <thead>
              <tr>
                <th>Normeis</th>
                <th>Audits</th>
                <th>Zwaarste</th>
                <th>Open</th>
                <th>Bevindingen (oud → nieuw)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const req = reqById.get(r.requirementId);
                return (
                  <tr key={r.requirementId} className={r.afterClosed ? "bg-red-50/50" : undefined}>
                    <td className="align-top">
                      <Link href={req ? `/normen/${req.normId}/eisen/${req.id}` : "#"} className="font-medium">
                        {req ? `${req.norm.code} ${req.clause}` : "Normeis"}
                      </Link>
                      {req && <div className="text-xs text-neutral-500">{req.title}</div>}
                      {r.afterClosed && <Badge className="mt-1 bg-brand-red text-white">Terug na afhandeling</Badge>}
                    </td>
                    <td className="align-top">{r.audits}</td>
                    <td className="align-top">
                      <Badge className={FINDING_CLASS_CLASS[r.worst]}>{FINDING_CLASS_SHORT[r.worst]}</Badge>
                    </td>
                    <td className="align-top">{r.open}</td>
                    <td className="align-top">
                      <ul className="space-y-1">
                        {r.findings.map((f) => (
                          <li key={f.id} className="text-sm">
                            <Link href={`/audits/${f.audit.id}#bevindingen`}>{findingCode(f.audit.number, f.number)}</Link>{" "}
                            <span className="text-xs text-neutral-500">
                              {formatDate(f.auditDate)} · {FINDING_CLASS_SHORT[f.classification]} · {FINDING_STATUS_LABEL[f.status]}
                              {f.audit.title ? ` · ${f.audit.title}` : ` · ${auditCode(f.audit.number)}`}
                            </span>
                            <div className="text-xs text-neutral-700">{f.description.length > 160 ? `${f.description.slice(0, 160)}…` : f.description}</div>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
