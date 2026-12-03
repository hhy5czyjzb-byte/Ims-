import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDate } from "@/lib/format";
import { SUPPLIER_EVALUATION_STATUS_LABEL, SUPPLIER_ROUND_STATUS_LABEL, SUPPLIER_STATUS_LABEL, SUPPLIER_TYPE_LABEL, options } from "@/lib/labels";
import { evaluationSummaries, loadRounds } from "@/lib/supplier-data";
import { isOverdue } from "@/lib/supplier-evaluation";
import { Field, ProgressBar, StatCard } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Filters } from "@/components/mobile-filters";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { SupplierNav } from "./nav";
import { EvalStatusBadge, LightDot, VerdictBadge } from "./parts";
import { addSupplierToRound } from "./actions";
import { filterValues, matchesAny } from "@/lib/filter-values";
import { MultiSelect } from "@/components/multi-select";

export const metadata = { title: "Leveranciersbeoordeling" };

type SP = { ronde?: string; status?: string; soort?: string; oordeel?: string; beoordelaar?: string };

export default async function SupplierEvaluationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canManage = can(user.role, "suppliers.manage");
  const rounds = await loadRounds();
  const round = rounds.find((r) => r.id === sp.ronde) ?? rounds.find((r) => r.status === "OPEN") ?? rounds[0];

  const header = (
    <PageHeader
      title="Leveranciersbeoordeling"
      description="Jaarlijkse beoordeling van kritische leveranciers en onderaannemers (ISO 9001 §8.4, ISO 14001, VCA): kwaliteit, milieu en — zonder geldig VCA-certificaat — veiligheid."
      excelHref={round ? `/leveranciers/rondes/${round.id}/export` : undefined}
      actions={
        round && (
          <Link href={`/leveranciers/rondes/${round.id}/bijlage`} className="btn-secondary">
            Bijlage (auditbewijs)
          </Link>
        )
      }
    />
  );

  if (!round)
    return (
      <>
        {header}
        <SupplierNav />
        <div className="card text-sm text-neutral-700">
          <p className="font-semibold">Nog geen beoordelingsronde.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Zet de leveranciers en onderaannemers in het <Link href="/leveranciers/register">register</Link> (een lijst plakken kan ook), met hun
              certificaten.
            </li>
            <li>
              Controleer de <Link href="/leveranciers/criteria">criteria en drempels</Link>.
            </li>
            <li>
              Open een <Link href="/leveranciers/rondes">ronde</Link>: voor elke actieve, kritische leverancier staat dan een conceptbeoordeling klaar.
            </li>
          </ol>
        </div>
      </>
    );

  const all = await evaluationSummaries({ roundId: round.id });
  const rows = all.filter(
    (e) =>
      // Meerdere keuzes per filter ("|") = een van de keuzes.
      matchesAny(sp.status, e.status) &&
      matchesAny(sp.soort, e.supplier.type) &&
      matchesAny(sp.oordeel, e.verdict ?? e.proposed) &&
      (!filterValues(sp.beoordelaar).length ||
        filterValues(sp.beoordelaar).some((b) => (b === "geen" ? !e.evaluatorId : b === "ik" ? e.evaluatorId === user.id : e.evaluatorId === b))),
  );
  const count = (s: string) => all.filter((e) => e.status === s).length;
  const overdue = all.filter((e) => isOverdue(e)).length;
  const mine = all.filter((e) => e.evaluatorId === user.id && e.status === "DRAFT").length;
  const released = count("RELEASED");
  const evaluators = [...new Map(all.filter((e) => e.evaluator).map((e) => [e.evaluator!.id, e.evaluator!.name])).entries()];
  const inRound = new Set(all.map((e) => e.supplierId));
  const addable =
    canManage && round.status === "OPEN"
      ? await prisma.supplier.findMany({ where: { active: true, id: { notIn: [...inRound] } }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : [];
  const users =
    canManage && round.status === "OPEN"
      ? await prisma.user.findMany({ where: { active: true, role: { not: "AUDITOR" } }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : [];
  const base = (extra: Partial<SP>) => `/leveranciers?${new URLSearchParams({ ronde: round.id, ...extra } as Record<string, string>).toString()}`;

  return (
    <>
      <span hidden data-export-title={`Leveranciersbeoordeling ${round.version}`} />
      {header}
      <SupplierNav />

      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <form className="flex items-end gap-2">
          <Field label="Ronde">
            <select name="ronde" defaultValue={round.id} className="input">
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.version} — {SUPPLIER_ROUND_STATUS_LABEL[r.status].toLowerCase()}
                </option>
              ))}
            </select>
          </Field>
          <button className="btn-secondary">Tonen</button>
        </form>
        <p className="text-sm text-neutral-600">
          Ronde <strong>{round.version}</strong> ({SUPPLIER_ROUND_STATUS_LABEL[round.status].toLowerCase()}), uiterlijk vrijgeven op{" "}
          <strong>{formatDate(round.dueDate)}</strong>.
        </p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard label="Beoordelingen" value={all.length} href={base({})} />
        <StatCard label="Concept" value={count("DRAFT")} href={base({ status: "DRAFT" })} hint={mine ? `${mine} van jou` : undefined} />
        <StatCard label="Ingediend" value={count("SUBMITTED")} href={base({ status: "SUBMITTED" })} hint="wacht op vrijgeven" />
        <StatCard label="Vrijgegeven" value={released} href={base({ status: "RELEASED" })} tone={released === all.length && all.length ? "ok" : "default"} />
        <StatCard label="Achterstallig" value={overdue} tone={overdue ? "alert" : "default"} hint={`na ${formatDate(round.dueDate)}`} />
      </div>
      <div className="card mb-4">
        <div className="mb-1 flex justify-between text-sm">
          <span className="font-medium">Voortgang ronde {round.version}</span>
          <span className="text-neutral-600">
            {released} van {all.length} vrijgegeven
          </span>
        </div>
        <ProgressBar value={all.length ? (released / all.length) * 100 : 0} />
      </div>

      <Filters>
        <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
          <input type="hidden" name="ronde" value={round.id} />
          <Field label="Status">
            <MultiSelect name="status" options={options(SUPPLIER_EVALUATION_STATUS_LABEL)} defaultValue={sp.status} placeholder="Alle" />
          </Field>
          <Field label="Soort">
            <MultiSelect name="soort" options={options(SUPPLIER_TYPE_LABEL)} defaultValue={sp.soort} placeholder="Alle" />
          </Field>
          <Field label="Oordeel">
            <MultiSelect
              name="oordeel"
              options={options(SUPPLIER_STATUS_LABEL).filter((o) => o.value !== "NEW")}
              defaultValue={sp.oordeel}
              placeholder="Alle"
            />
          </Field>
          <Field label="Beoordelaar">
            <MultiSelect
              name="beoordelaar"
              options={[
                { value: "ik", label: "Ik" },
                { value: "geen", label: "Nog niet toegewezen" },
                ...evaluators.map(([id, name]) => ({ value: id, label: name })),
              ]}
              defaultValue={sp.beoordelaar}
              placeholder="Iedereen"
            />
          </Field>
          <button className="btn-secondary">Filteren</button>
          {(sp.status || sp.soort || sp.oordeel || sp.beoordelaar) && (
            <Link href={base({})} className="btn-link">
              Wis filters
            </Link>
          )}
        </form>
      </Filters>

      <div className="overflow-x-auto">
        <table className="table" data-export-name="Beoordelingen">
          <thead>
            <tr>
              <th>Leverancier</th>
              <th>Soort</th>
              <th>Beoordelaar</th>
              <th>Status</th>
              <th>Kwaliteit</th>
              <th>Milieu</th>
              <th>Veiligheid</th>
              <th>Eindoordeel</th>
              <th className="print:hidden" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>
                  <Link href={`/leveranciers/register/${e.supplierId}`}>{e.supplier.name}</Link>
                  {!e.supplier.critical && <span className="ml-1 text-xs text-neutral-500">(niet kritisch)</span>}
                </td>
                <td className="text-xs">{SUPPLIER_TYPE_LABEL[e.supplier.type]}</td>
                <td className="text-xs">{e.evaluator?.name ?? <span className="text-amber-700">nog niet toegewezen</span>}</td>
                <td>
                  <EvalStatusBadge status={e.status} />
                  {isOverdue(e) && <span className="ml-1 text-xs font-semibold text-red-700">te laat</span>}
                  {e.status === "DRAFT" && e.filled > 0 && (
                    <div className="text-xs text-neutral-500">
                      {e.filled}/{e.total} ingevuld
                    </div>
                  )}
                </td>
                <td>
                  <LightDot light={e.lights.QUALITY} />
                </td>
                <td>
                  <LightDot light={e.lights.ENVIRONMENT} />
                </td>
                <td>
                  <LightDot light={e.lights.VCA} />
                  {e.vca && <div className="text-xs text-neutral-500">VCA-gecertificeerd</div>}
                </td>
                <td>
                  <VerdictBadge verdict={e.verdict} proposed={e.proposed} />
                  {e.openActions > 0 && <div className="text-xs text-neutral-500">{e.openActions} open actie(s)</div>}
                </td>
                <td className="print:hidden">
                  <Link href={`/leveranciers/beoordeling/${e.id}`} className="text-sm whitespace-nowrap">
                    {e.status === "RELEASED" ? "Bekijken" : e.evaluatorId === user.id || canManage ? "Openen →" : "Bekijken"}
                  </Link>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className="text-neutral-500">
                  Geen beoordelingen{all.length ? " met deze filters" : " in deze ronde"}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canManage && round.status === "OPEN" && addable.length > 0 && (
        <Form action={addSupplierToRound.bind(null, round.id)} resetOnSuccess className="mt-6 flex flex-wrap items-end gap-2 print:hidden">
          <Field label="Leverancier toevoegen aan deze ronde">
            <select name="supplierId" required className="input" defaultValue="">
              <option value="">— kies —</option>
              {addable.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Beoordelaar">
            <select name="evaluatorId" className="input" defaultValue="">
              <option value="">—</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <SubmitButton variant="secondary">Toevoegen</SubmitButton>
        </Form>
      )}
    </>
  );
}
