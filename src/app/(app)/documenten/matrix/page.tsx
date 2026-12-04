import Link from "next/link";
import { Fragment } from "react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getDocumentSettings } from "@/lib/document-settings";
import { filterValues } from "@/lib/filter-values";
import { evidenceHref, moduleLabel } from "@/lib/evidence-sources";
import { MATRIX_KIND_LABEL } from "@/lib/labels";
import { clauseTokens, normSummary, resolveClause, ROW_STATUS_LABEL, rowStatus, SUGGESTED_MATRIX, type RowStatus } from "@/lib/document-matrix";
import { Badge, EmptyState, Field, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Filters } from "@/components/mobile-filters";
import { MultiSelect } from "@/components/multi-select";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { RichText } from "@/components/rich-text";
import { shortText } from "@/lib/rich-text";
import { MatrixForm } from "./matrix-form";
import { addSuggestedMatrix, importMatrix } from "./actions";

export const metadata = { title: "Documentenmatrix" };

const STATUS_CLASS: Record<RowStatus, string> = {
  missing: "bg-red-100 text-brand-red-dark",
  overdue: "bg-amber-100 text-amber-800",
  present: "bg-green-100 text-green-800",
};

type SP = { norm?: string; status?: string; soort?: string; q?: string; wijzig?: string; inactief?: string; geplakt?: string; onbekend?: string };

export default async function DocumentMatrixPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "documents.edit");
  const today = new Date();
  const [{ reviewMonths }, norms, rows, requirements, documents] = await Promise.all([
    getDocumentSettings(),
    prisma.norm.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } }),
    prisma.matrixDocument.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        norms: { select: { normId: true, need: true, clause: true } },
        documents: { select: { id: true, title: true, documentNumber: true, revisionDate: true, removedInSource: true }, orderBy: { title: "asc" } },
      },
    }),
    prisma.normRequirement.findMany({ select: { id: true, normId: true, clause: true } }),
    canEdit
      ? prisma.document.findMany({ orderBy: [{ documentNumber: "asc" }, { title: "asc" }], select: { id: true, title: true, documentNumber: true } })
      : [],
  ]);

  const activeNormIds = new Set(norms.map((n) => n.id));
  const withStatus = rows.map((r) => ({
    ...r,
    norms: r.norms.filter((c) => activeNormIds.has(c.normId)),
    status: rowStatus(r, today, reviewMonths),
  }));
  const counted = withStatus.filter((r) => r.active);

  // Per norm: wat is verplicht, wat is geregeld. Normen zonder regels: nog niet bekeken.
  const summaries = norms.map((n) => ({ norm: n, ...normSummary(counted, n.id) }));
  const usedNorms = summaries.filter((s) => s.required + s.recommended > 0);
  const unusedNorms = summaries.filter((s) => s.required + s.recommended === 0).map((s) => s.norm);

  // Filters
  const chosenNorms = filterValues(sp.norm).filter((id) => activeNormIds.has(id));
  const statuses = filterValues(sp.status) as RowStatus[];
  const kinds = filterValues(sp.soort);
  const q = (sp.q ?? "").trim().toLowerCase();
  const columns = chosenNorms.length ? norms.filter((n) => chosenNorms.includes(n.id)) : usedNorms.length ? usedNorms.map((s) => s.norm) : norms;
  const visible = withStatus.filter(
    (r) =>
      (sp.inactief === "ja" || r.active) &&
      (!chosenNorms.length || r.norms.some((c) => chosenNorms.includes(c.normId))) &&
      (!statuses.length || statuses.includes(r.status)) &&
      (!kinds.length || kinds.includes(r.kind)) &&
      (!q || [r.name, r.description, r.groupName, r.ownerText, r.note, ...r.documents.map((d) => d.title)].some((v) => v?.toLowerCase().includes(q))),
  );
  // Kopjes in de volgorde waarin ze voor het eerst voorkomen.
  const groupOrder: string[] = [];
  for (const r of visible) if (!groupOrder.includes(r.groupName ?? "")) groupOrder.push(r.groupName ?? "");
  const grouped = groupOrder.map((g) => ({ group: g, rows: visible.filter((r) => (r.groupName ?? "") === g) }));

  const reqByNorm = new Map<string, Map<string, string>>();
  for (const r of requirements) {
    if (!reqByNorm.has(r.normId)) reqByNorm.set(r.normId, new Map());
    reqByNorm.get(r.normId)!.set(r.clause, r.id);
  }
  const clauseLinks = (normId: string, clause: string | null) => {
    const map = reqByNorm.get(normId);
    if (!clause || !map) return clause;
    const existing = new Set(map.keys());
    const tokens = clauseTokens(clause);
    if (!tokens.length) return clause;
    return tokens.map((t, i) => {
      const c = resolveClause(t, existing);
      return (
        <Fragment key={t}>
          {i > 0 && ", "}
          {c ? (
            <Link href={`/normen/${normId}/eisen/${map.get(c)}`} title={c === t ? undefined : `In de app: ${c}`}>
              {t}
            </Link>
          ) : (
            t
          )}
        </Fragment>
      );
    });
  };

  const editRow = sp.wijzig && sp.wijzig !== "nieuw" ? (rows.find((r) => r.id === sp.wijzig) ?? null) : null;
  const showForm = canEdit && (sp.wijzig === "nieuw" || !!editRow);
  const names = new Set(rows.map((r) => r.name.toLowerCase()));
  const missingSuggestions = SUGGESTED_MATRIX.filter((s) => !names.has(s.name.toLowerCase()));
  const groups = [...new Set(rows.map((r) => r.groupName).filter((g): g is string => !!g))];
  const pasted = sp.geplakt?.split("-").map(Number);
  const totals = { missing: 0, overdue: 0, present: 0 } as Record<RowStatus, number>;
  for (const r of counted) if (r.norms.some((c) => c.need === "REQUIRED")) totals[r.status]++;
  const filterHref = (extra: Record<string, string>) => `/documenten/matrix?${new URLSearchParams(extra).toString()}`;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/documenten", label: "Documentbeheer" }]}
        title="Documentenmatrix"
        description="Welke documenten en registraties de normen vragen (verplicht of aanbevolen, met de paragraaf) en waarmee het is geregeld: een document uit Documentbeheer of een onderdeel van het IMS. Per norm zie je wat nodig is en wat nog ontbreekt."
        actions={
          canEdit ? (
            <Link href="/documenten/matrix?wijzig=nieuw#bewerken" className="btn-primary">
              + Document of registratie
            </Link>
          ) : undefined
        }
      />

      {pasted && (
        <div role="status" className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          Matrix ingelezen: {pasted[0]} nieuw, {pasted[1]} bijgewerkt.
          {sp.onbekend && <> Niet herkende kolommen (overgeslagen): {filterValues(sp.onbekend).join(", ")}.</>}
        </div>
      )}

      {showForm && (
        <MatrixForm
          row={editRow}
          norms={norms}
          documents={documents.map((d) => ({ value: d.id, label: d.documentNumber ? `${d.documentNumber} ${d.title}` : d.title }))}
          groups={groups}
          nextOrder={rows.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 10}
        />
      )}

      {/* Per norm: is er iets nodig en is het geregeld? */}
      {usedNorms.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {usedNorms.map((s) => (
            <div key={s.norm.id} className="card text-sm">
              <Link href={filterHref({ norm: s.norm.id })} className="font-semibold text-neutral-900">
                {s.norm.code}
              </Link>
              <div className="mt-1 text-xs text-neutral-500">
                {s.required} verplicht{s.recommended ? ` · ${s.recommended} aanbevolen` : ""}
              </div>
              {s.required > 0 && (
                <div className="mt-2">
                  <ProgressBar value={s.pct} />
                </div>
              )}
              <div className="mt-1 text-xs">
                {s.missing > 0 ? (
                  <Link href={filterHref({ norm: s.norm.id, status: "missing" })} className="text-brand-red-dark">
                    {s.missing} ontbreken
                  </Link>
                ) : s.required > 0 ? (
                  <span className="text-green-700">Alles geregeld</span>
                ) : null}
                {s.overdue > 0 && (
                  <Link href={filterHref({ norm: s.norm.id, status: "overdue" })} className="ml-2 text-amber-700">
                    {s.overdue} revisie verlopen
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {unusedNorms.length > 0 && (
        <p className="mb-4 text-sm text-neutral-600">
          <span className="font-medium">Nog niets vastgelegd voor:</span> {unusedNorms.map((n) => n.code).join(", ")}.{" "}
          {canEdit
            ? "Vraagt zo'n norm documenten (bijv. SVMS-007 een documentenmatrix), zet ze dan bij een regel op verplicht of plak de lijst uit Excel."
            : ""}
        </p>
      )}

      {canEdit && (
        <div className="mb-6 grid gap-3 lg:grid-cols-2 print:hidden">
          <details className="card group text-sm">
            <summary className="cursor-pointer list-none font-medium text-brand-red-dark select-none">
              <span className="mr-1 inline-block transition group-open:rotate-90">▸</span>Plakken uit Excel
            </summary>
            <p className="my-2 text-neutral-600">
              Kopieer de matrix uit Excel inclusief de kopregel. Kolommen: <b>Document</b> (of Naam), per norm een kolom met de normcode als kop (bijv. ISO
              9001, VCA, SVMS-007) en eventueel Soort, Kopje, Eigenaar, Bewaartermijn, Toelichting en Vindplaats. In een normkolom: paragraaf of &ldquo;x&rdquo;
              = verplicht, &ldquo;a&rdquo; of tekst tussen haakjes = aanbevolen, leeg = niet nodig. Een regel met alleen een naam is een kopje. Bestaande regels
              worden op naam bijgewerkt.
            </p>
            <Form action={importMatrix} className="space-y-2">
              <textarea
                name="text"
                required
                rows={6}
                className="input font-mono text-xs"
                placeholder={"Document\tSoort\tISO 9001\tVCA\tSVMS-007\nBeleidsverklaring\tDocument\t5.2\t1.1\tx"}
              />
              <SubmitButton variant="secondary">Inlezen</SubmitButton>
            </Form>
          </details>
          {missingSuggestions.length > 0 && (
            <div className="card text-sm">
              <h2 className="mb-1">Voorstel</h2>
              <p className="mb-2 text-neutral-600">
                De verplichte gedocumenteerde informatie uit ISO 9001 en ISO 14001 en de documenten die VCA** vraagt ({missingSuggestions.length} regels, met
                paragrafen en waar het in het IMS staat). Daarna aan te passen; andere normen vul je zelf aan.
              </p>
              <ActionButton action={addSuggestedMatrix} label={`Voorstel toevoegen (${missingSuggestions.length})`} />
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <Filters>
          <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
            <Field label="Zoeken">
              <input name="q" defaultValue={sp.q} className="input w-48" placeholder="Document, eigenaar…" />
            </Field>
            <Field label="Norm">
              <MultiSelect name="norm" options={norms.map((n) => ({ value: n.id, label: n.code }))} defaultValue={sp.norm} placeholder="Alle" />
            </Field>
            <Field label="Stand">
              <MultiSelect name="status" options={Object.entries(ROW_STATUS_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={sp.status} />
            </Field>
            <Field label="Soort">
              <MultiSelect name="soort" options={Object.entries(MATRIX_KIND_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={sp.soort} />
            </Field>
            <Field label="Niet actief">
              <select name="inactief" defaultValue={sp.inactief ?? ""} className="input">
                <option value="">Verbergen</option>
                <option value="ja">Tonen</option>
              </select>
            </Field>
            <button className="btn-secondary">Toepassen</button>
            <Link href="/documenten/matrix" className="pb-2 text-sm">
              Wissen
            </Link>
          </form>
        </Filters>
      )}

      {rows.length === 0 ? (
        <EmptyState>
          Nog geen documentenmatrix. {canEdit ? "Neem het voorstel over, plak de matrix uit Excel of voeg een document of registratie toe." : ""}
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState>Geen regels met deze filters.</EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-neutral-600">
            Verplicht voor een of meer normen: <b>{totals.present}</b> geregeld, <b className="text-amber-700">{totals.overdue}</b> revisie verlopen,{" "}
            <b className="text-brand-red-dark">{totals.missing}</b> ontbreken. V = verplicht, A = aanbevolen; de paragraaf linkt naar de normeis.
          </p>
          <div className="card overflow-x-auto p-0">
            <table className="table" data-export-name="Documentenmatrix">
              <thead>
                <tr>
                  <th>Document / registratie</th>
                  <th>Soort</th>
                  {columns.map((n) => (
                    <th key={n.id} className="text-center whitespace-nowrap">
                      {n.code}
                    </th>
                  ))}
                  <th>Geregeld met</th>
                  <th>Eigenaar</th>
                  <th>Stand</th>
                  {canEdit && <th className="print:hidden"></th>}
                </tr>
              </thead>
              <tbody>
                {grouped.map(({ group, rows: list }) => (
                  <Fragment key={group || "-"}>
                    {group && (
                      <tr>
                        <td colSpan={columns.length + 5 + (canEdit ? 1 : 0)} className="bg-neutral-50 font-semibold">
                          {group}
                        </td>
                      </tr>
                    )}
                    {list.map((r) => {
                      const href = r.moduleKey ? evidenceHref({ moduleKey: r.moduleKey, link: null }) : null;
                      return (
                        <tr key={r.id} id={`regel-${r.id}`} className={`scroll-mt-4 ${r.active ? "" : "opacity-50"}`}>
                          <td>
                            <div className="font-medium">{r.name}</div>
                            {r.description && <RichText as="div" className="text-xs text-neutral-500" text={shortText(r.description, 160)} />}
                            {r.retention && <div className="text-xs text-neutral-500">Bewaren: {r.retention}</div>}
                          </td>
                          <td className="text-xs whitespace-nowrap">{r.kind === "RECORD" ? "Registratie" : "Document"}</td>
                          {columns.map((n) => {
                            const cell = r.norms.find((c) => c.normId === n.id);
                            return (
                              <td key={n.id} className="text-center text-xs whitespace-nowrap">
                                {cell ? (
                                  <span className={cell.need === "REQUIRED" ? "font-medium" : "text-neutral-500 italic"}>
                                    <span
                                      className={`mr-1 inline-block rounded px-1 ${cell.need === "REQUIRED" ? "bg-brand-red text-white" : "border border-neutral-300"}`}
                                      title={cell.need === "REQUIRED" ? "Verplicht" : "Aanbevolen"}
                                    >
                                      {cell.need === "REQUIRED" ? "V" : "A"}
                                    </span>
                                    {clauseLinks(n.id, cell.clause)}
                                  </span>
                                ) : (
                                  <span className="text-neutral-300">—</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="text-xs">
                            <ul className="space-y-0.5">
                              {r.documents.map((d) => (
                                <li key={d.id} className={d.removedInSource ? "line-through opacity-60" : ""}>
                                  <Link href={`/documenten/${d.id}`}>{d.documentNumber ? `${d.documentNumber} ${d.title}` : d.title}</Link>
                                </li>
                              ))}
                              {r.moduleKey && <li>In het IMS: {href ? <Link href={href}>{moduleLabel(r.moduleKey)}</Link> : moduleLabel(r.moduleKey)}</li>}
                              {r.note && <li className="text-neutral-500">{r.note}</li>}
                            </ul>
                            {!r.documents.length && !r.moduleKey && !r.note && <span className="text-neutral-400">—</span>}
                          </td>
                          <td className="text-xs">{r.ownerText ?? "—"}</td>
                          <td>
                            <Badge className={STATUS_CLASS[r.status]}>{ROW_STATUS_LABEL[r.status]}</Badge>
                            {!r.active && <div className="text-xs text-neutral-500">Niet actief</div>}
                          </td>
                          {canEdit && (
                            <td className="print:hidden">
                              <Link href={`/documenten/matrix?wijzig=${r.id}#bewerken`} className="text-xs whitespace-nowrap">
                                Wijzigen
                              </Link>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
