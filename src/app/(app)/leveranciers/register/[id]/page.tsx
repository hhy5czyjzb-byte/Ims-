import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { formatDate, toDateInput } from "@/lib/format";
import {
  ACTION_STATUS_CLASS,
  ACTION_STATUS_LABEL,
  REPORT_STATUS_LABEL,
  REPORT_TYPE_LABEL,
  SUPPLIER_CERT_KIND_LABEL,
  SUPPLIER_CRITERION_CATEGORY_LABEL,
  SUPPLIER_STATUS_LABEL,
  SUPPLIER_TYPE_LABEL,
} from "@/lib/labels";
import { reportDisplayCode } from "@/lib/reports";
import { CATEGORY_ORDER, SCORE_LABEL, visibleScores, type ScoreValue } from "@/lib/supplier-evaluation";
import { Badge, Disclosure, Field } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { SupplierNav } from "../../nav";
import { SupplierFields } from "../../supplier-fields";
import { CertDate, EvalStatusBadge, VERDICT_CLASS, VerdictBadge } from "../../parts";
import { addCertificate, deleteCertificate, deleteSupplier, updateCertificate, updateSupplier } from "../../actions";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Leverancier" };

const SCORE_CLASS: Record<string, string> = {
  G: "bg-green-100 text-green-800",
  JA: "bg-green-100 text-green-800",
  M: "bg-amber-100 text-amber-900",
  NEE: "bg-amber-100 text-amber-900",
  S: "bg-red-100 text-red-800",
};

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const canManage = can(user.role, "suppliers.manage");
  const s = await prisma.supplier.findUnique({
    where: { id },
    include: {
      discipline: { select: { name: true } },
      certificates: {
        orderBy: [{ kind: "asc" }, { validUntil: "desc" }],
        select: { id: true, kind: true, name: true, number: true, validUntil: true, link: true, fileName: true, fileSize: true, updatedAt: true },
      },
      evaluations: {
        orderBy: [{ round: { year: "desc" } }, { round: { version: "desc" } }],
        include: {
          round: { select: { version: true, year: true } },
          evaluator: { select: { name: true } },
          scores: { orderBy: { sortOrder: "asc" } },
          actions: { orderBy: { number: "asc" }, include: { owner: { select: { name: true } } } },
        },
      },
      reports: {
        orderBy: { occurredAt: "desc" },
        take: 20,
        select: { id: true, number: true, externalRef: true, type: true, title: true, occurredAt: true, status: true },
      },
    },
  });
  if (!s) notFound();
  await logAudit({ user, action: "VIEW", entityType: "Supplier", entityId: id, summary: `Leverancier "${s.name}" bekeken` });
  const disciplines = canManage
    ? await prisma.discipline.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })
    : [];

  // Scores over de jaren: per criterium (omschrijving) de score per vrijgegeven beoordeling.
  const released = s.evaluations.filter((e) => e.status === "RELEASED").slice(0, 6);
  const criteria = new Map<string, { category: (typeof CATEGORY_ORDER)[number]; sortOrder: number }>();
  for (const e of released)
    for (const sc of visibleScores(e.scores, e.vcaCertified ?? false))
      if (!criteria.has(sc.description)) criteria.set(sc.description, { category: sc.category, sortOrder: sc.sortOrder });
  const criteriaRows = [...criteria.entries()].sort(
    (a, b) => CATEGORY_ORDER.indexOf(a[1].category) - CATEGORY_ORDER.indexOf(b[1].category) || a[1].sortOrder - b[1].sortOrder,
  );
  const openActions = s.evaluations.flatMap((e) =>
    e.actions.filter((a) => a.status === "OPEN" || a.status === "IN_PROGRESS").map((a) => ({ ...a, version: e.round.version })),
  );

  return (
    <>
      <PageHeader
        title={s.name}
        description={`${SUPPLIER_TYPE_LABEL[s.type]} · ${s.critical ? "kritisch" : "niet kritisch"}${s.products ? ` · ${s.products}` : ""}${s.active ? "" : " · niet actief"}`}
        breadcrumb={[
          { href: "/leveranciers", label: "Leveranciersbeoordeling" },
          { href: "/leveranciers/register", label: "Leveranciers" },
        ]}
      />
      <SupplierNav />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card text-sm">
          <h2 className="mb-2">Gegevens</h2>
          <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-y-1">
            <dt className="text-neutral-500">Laatste oordeel</dt>
            <dd>
              <Badge className={VERDICT_CLASS[s.status]}>{SUPPLIER_STATUS_LABEL[s.status]}</Badge>
            </dd>
            <dt className="text-neutral-500">Contactpersoon</dt>
            <dd>{s.contactName ?? "—"}</dd>
            <dt className="text-neutral-500">E-mail</dt>
            <dd>{s.email ? <a href={`mailto:${s.email}`}>{s.email}</a> : "—"}</dd>
            <dt className="text-neutral-500">Telefoon</dt>
            <dd>{s.phone ?? "—"}</dd>
            <dt className="text-neutral-500">Bedrijfsonderdeel</dt>
            <dd>{s.discipline?.name ?? "Bedrijfsbreed"}</dd>
            {s.notes && (
              <>
                <dt className="text-neutral-500">Opmerkingen</dt>
                <RichText as="dd" text={s.notes} />
              </>
            )}
          </dl>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-2">Certificaten</h2>
          <div className="overflow-x-auto">
            <table className="table" data-export-name="Certificaten">
              <thead>
                <tr>
                  <th>Soort</th>
                  <th>Nummer</th>
                  <th>Geldig tot</th>
                  <th>Bijlage</th>
                  {canManage && <th className="print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {s.certificates.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td>{c.kind === "OTHER" ? (c.name ?? "Overig") : SUPPLIER_CERT_KIND_LABEL[c.kind]}</td>
                    <td className="text-xs">{c.number ?? "—"}</td>
                    <td className="text-sm">
                      <CertDate validUntil={c.validUntil} />
                    </td>
                    <td className="text-xs">
                      {c.fileName && (
                        <a href={`/leveranciers/certificaat/${c.id}`} target="_blank" rel="noopener">
                          {c.fileName}
                        </a>
                      )}
                      {c.fileName && c.link && <br />}
                      {c.link && (
                        <a href={c.link} target="_blank" rel="noopener noreferrer">
                          Link
                        </a>
                      )}
                      {!c.fileName && !c.link && "—"}
                    </td>
                    {canManage && (
                      <td className="print:hidden">
                        <Disclosure compact summary="Wijzigen">
                          <CertForm action={updateCertificate.bind(null, c.id)} c={c} key={c.updatedAt.toISOString()} />
                          <div className="mt-2">
                            <ActionButton action={deleteCertificate.bind(null, c.id)} label="Verwijderen" confirm="Certificaat verwijderen?" />
                          </div>
                        </Disclosure>
                      </td>
                    )}
                  </tr>
                ))}
                {!s.certificates.length && (
                  <tr>
                    <td colSpan={5} className="text-neutral-500">
                      Nog geen certificaten. Zonder geldig VCA-certificaat wordt ook de veiligheidszorg (RI&E, opleidingen, keuringen) beoordeeld.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {canManage && (
            <div className="mt-3 print:hidden">
              <Disclosure summary="Certificaat toevoegen">
                <CertForm action={addCertificate.bind(null, s.id)} reset />
              </Disclosure>
            </div>
          )}
        </section>
      </div>

      <section className="card mt-4">
        <h2 className="mb-2">Beoordelingen over de jaren</h2>
        {s.evaluations.length ? (
          <div className="overflow-x-auto">
            <table className="table" data-export-name="Scores per jaar">
              <thead>
                <tr>
                  <th>Criterium</th>
                  {released.map((e) => (
                    <th key={e.id} className="text-center">
                      <Link href={`/leveranciers/beoordeling/${e.id}`}>{e.round.version}</Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CATEGORY_ORDER.map((cat) => {
                  const rows = criteriaRows.filter(([, v]) => v.category === cat);
                  if (!rows.length) return null;
                  return [
                    <tr key={cat} className="bg-neutral-50">
                      <td colSpan={released.length + 1} className="font-semibold text-brand-red-dark">
                        {SUPPLIER_CRITERION_CATEGORY_LABEL[cat]}
                      </td>
                    </tr>,
                    ...rows.map(([desc]) => (
                      <tr key={desc}>
                        <td>{desc}</td>
                        {released.map((e) => {
                          const sc = e.scores.find((x) => x.description === desc);
                          const hidden = sc?.onlyWithoutVca && e.vcaCertified;
                          return (
                            <td key={e.id} className="text-center" title={sc?.note ?? undefined}>
                              {hidden ? (
                                <span className="text-xs text-neutral-400">n.v.t.</span>
                              ) : sc?.value ? (
                                <Badge className={SCORE_CLASS[sc.value]}>{SCORE_LABEL[sc.value as ScoreValue]}</Badge>
                              ) : (
                                "—"
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    )),
                  ];
                })}
                <tr className="bg-neutral-50 font-semibold">
                  <td>Eindoordeel</td>
                  {released.map((e) => (
                    <td key={e.id} className="text-center">
                      <VerdictBadge verdict={e.verdict} />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            {s.evaluations.some((e) => e.status !== "RELEASED") && (
              <p className="mt-2 text-sm">
                Lopend:{" "}
                {s.evaluations
                  .filter((e) => e.status !== "RELEASED")
                  .map((e) => (
                    <span key={e.id} className="mr-3 inline-flex items-center gap-1">
                      <Link href={`/leveranciers/beoordeling/${e.id}`}>{e.round.version}</Link> <EvalStatusBadge status={e.status} />
                    </span>
                  ))}
              </p>
            )}
            {!released.length && <p className="mt-2 text-sm text-neutral-500">Nog geen vrijgegeven beoordelingen.</p>}
          </div>
        ) : (
          <p className="text-sm text-neutral-500">Nog niet beoordeeld.</p>
        )}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2">Openstaande verbeteracties</h2>
          {openActions.length ? (
            <ul className="space-y-1 text-sm">
              {openActions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/acties/${a.id}`}>#{a.number}</Link> {a.title}
                  <Badge className={ACTION_STATUS_CLASS[a.status]}>{ACTION_STATUS_LABEL[a.status]}</Badge>
                  <span className="text-xs text-neutral-500">
                    {a.owner?.name ?? a.ownerText ?? "—"} · {formatDate(a.deadline)} · {a.version}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">Geen.</p>
          )}
        </section>
        <section className="card">
          <h2 className="mb-2">Meldingen over deze leverancier</h2>
          {s.reports.length ? (
            <ul className="space-y-1 text-sm">
              {s.reports.map((r) => (
                <li key={r.id}>
                  <Link href={`/meldingen/${r.id}`}>{reportDisplayCode(r)}</Link> {formatDate(r.occurredAt)} · {REPORT_TYPE_LABEL[r.type]} · {r.title}{" "}
                  <span className="text-xs text-neutral-500">({REPORT_STATUS_LABEL[r.status].toLowerCase()})</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">
              Geen. Koppel een klacht, afwijking of incident via &ldquo;Betreft leverancier/onderaannemer&rdquo; bij de melding.
            </p>
          )}
        </section>
      </div>

      {canManage && (
        <section className="mt-6 print:hidden">
          <Disclosure compact summary="Gegevens wijzigen">
            <Form key={s.updatedAt.toISOString()} action={updateSupplier.bind(null, s.id)} className="mt-3 space-y-3">
              <SupplierFields s={s} disciplines={disciplines} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={s.active} /> Actief (niet actief = niet meer in nieuwe rondes)
              </label>
              <div className="flex flex-wrap gap-2">
                <SubmitButton>Opslaan</SubmitButton>
              </div>
            </Form>
            <div className="mt-3">
              <ActionButton action={deleteSupplier.bind(null, s.id)} label="Leverancier verwijderen" confirm={`"${s.name}" verwijderen?`} />
            </div>
          </Disclosure>
        </section>
      )}
    </>
  );
}

function CertForm({
  action,
  c,
  reset,
}: {
  action: (fd: FormData) => Promise<{ error?: string } | void>;
  c?: { kind: string; name: string | null; number: string | null; validUntil: Date | null; link: string | null; fileName: string | null };
  reset?: boolean;
}) {
  return (
    <Form action={action} resetOnSuccess={reset} className="mt-3 grid gap-3 sm:grid-cols-3">
      <Field label="Soort">
        <select name="kind" defaultValue={c?.kind ?? "VCA"} className="input">
          {(["VCA", "ISO14001", "ISO9001", "OTHER"] as const).map((k) => (
            <option key={k} value={k}>
              {SUPPLIER_CERT_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Naam (bij overig)">
        <input name="name" maxLength={200} defaultValue={c?.name ?? ""} className="input" placeholder="bijv. BRL 9335" />
      </Field>
      <Field label="Nummer">
        <input name="number" maxLength={100} defaultValue={c?.number ?? ""} className="input" />
      </Field>
      <Field label="Geldig tot">
        <input name="validUntil" type="date" defaultValue={toDateInput(c?.validUntil)} className="input" />
      </Field>
      <Field label="Link (bijv. SharePoint)" className="sm:col-span-2">
        <input name="link" type="url" maxLength={1000} defaultValue={c?.link ?? ""} className="input" placeholder="https://…" />
      </Field>
      <Field label={c?.fileName ? `Bijlage vervangen (nu: ${c.fileName})` : "Bijlage (pdf of foto, max. 4 MB)"} className="sm:col-span-3">
        <input name="file" type="file" accept="application/pdf,image/png,image/jpeg" className="input" />
      </Field>
      <div className="sm:col-span-3">
        <SubmitButton variant="secondary">{c ? "Opslaan" : "Toevoegen"}</SubmitButton>
      </div>
    </Form>
  );
}
