import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { SUPPLIER_CERT_KIND_LABEL, SUPPLIER_CRITERION_CATEGORY_LABEL, SUPPLIER_SCORE_TYPE_LABEL } from "@/lib/labels";
import { CATEGORY_ORDER } from "@/lib/supplier-evaluation";
import { getThresholds } from "@/lib/supplier-data";
import { Disclosure, Field } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { SupplierNav } from "../nav";
import { createCriterion, deleteCriterion, moveCriterion, saveThresholds, updateCriterion } from "../actions";

export const metadata = { title: "Criteria leveranciersbeoordeling" };

type Crit = Awaited<ReturnType<typeof prisma.supplierCriterion.findMany>>[number];

export default async function CriteriaPage() {
  const user = await requireUser();
  const canManage = can(user.role, "suppliers.manage");
  const [criteria, t] = await Promise.all([
    prisma.supplierCriterion.findMany({ orderBy: [{ sortOrder: "asc" }], include: { _count: { select: { scores: true } } } }),
    getThresholds(),
  ]);

  return (
    <>
      <PageHeader
        title="Leveranciersbeoordeling"
        description="Criteria en drempels. Wijzigingen gelden voor nieuwe beoordelingen; lopende beoordelingen houden de criteria waarmee ze zijn geopend (bewijs)."
      />
      <SupplierNav />

      <section className="card mb-6">
        <h2 className="mb-1">Drempels voor het eindoordeel</h2>
        <p className="mb-3 text-sm text-neutral-600">
          Het eindoordeel wordt voorgesteld uit de scores; Ja telt als G, Nee als M. QHSE kan bij het vrijgeven afwijken, met een reden.
        </p>
        {canManage ? (
          <Form key={JSON.stringify(t)} action={saveThresholds} className="flex flex-wrap items-end gap-3 text-sm">
            <Field label="Afgekeurd vanaf … × S">
              <input name="rejectS" type="number" min={1} max={50} defaultValue={t.rejectS} className="input w-24" />
            </Field>
            <Field label="Voorwaardelijk vanaf … × S">
              <input name="conditionalS" type="number" min={1} max={50} defaultValue={t.conditionalS} className="input w-24" />
            </Field>
            <Field label="of vanaf … × M">
              <input name="conditionalM" type="number" min={1} max={50} defaultValue={t.conditionalM} className="input w-24" />
            </Field>
            <SubmitButton variant="secondary">Opslaan</SubmitButton>
          </Form>
        ) : null}
        <p className="mt-2 text-sm">
          Nu: <strong>afgekeurd</strong> bij {t.rejectS} of meer × S; <strong>voorwaardelijk</strong> bij {t.conditionalS} of meer × S of {t.conditionalM} of
          meer × M; anders <strong>goedgekeurd</strong>.
        </p>
      </section>

      {CATEGORY_ORDER.map((cat) => {
        const rows = criteria.filter((c) => c.category === cat);
        return (
          <section key={cat} className="card mb-4">
            <h2 className="mb-2">{SUPPLIER_CRITERION_CATEGORY_LABEL[cat]}</h2>
            <div className="overflow-x-auto">
              <table className="table" data-export-name={SUPPLIER_CRITERION_CATEGORY_LABEL[cat]}>
                <thead>
                  <tr>
                    <th>Criterium</th>
                    <th>Score</th>
                    <th>Kenmerken</th>
                    <th className="text-right">Gebruikt</th>
                    {canManage && <th className="print:hidden" />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c, i) => (
                    <tr key={c.id} className={`align-top ${c.active ? "" : "text-neutral-400"}`}>
                      <td>
                        {c.description}
                        {!c.active && <span className="ml-1 text-xs">(niet actief)</span>}
                      </td>
                      <td className="text-xs">{SUPPLIER_SCORE_TYPE_LABEL[c.scoreType]}</td>
                      <td className="text-xs">
                        {[
                          c.onlyWithoutVca && "alleen zonder geldig VCA",
                          c.deriveFrom && `afgeleid uit ${SUPPLIER_CERT_KIND_LABEL[c.deriveFrom]}`,
                          c.helpSource === "complaints" && "hulpgetal: klachten",
                          c.helpSource === "incidents" && "hulpgetal: veiligheidsincidenten",
                          c.helpSource === "environment" && "hulpgetal: milieu-incidenten",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td className="text-right tabular-nums">{c._count.scores}</td>
                      {canManage && (
                        <td className="whitespace-nowrap print:hidden">
                          <ActionButton action={moveCriterion.bind(null, c.id, "up")} label="↑" title="Omhoog" disabled={i === 0} />{" "}
                          <ActionButton action={moveCriterion.bind(null, c.id, "down")} label="↓" title="Omlaag" disabled={i === rows.length - 1} />
                          <Disclosure compact summary="Wijzigen">
                            <CriterionForm action={updateCriterion.bind(null, c.id)} c={c} key={c.updatedAt.toISOString()} />
                            {c._count.scores === 0 && (
                              <div className="mt-2">
                                <ActionButton action={deleteCriterion.bind(null, c.id)} label="Verwijderen" confirm="Criterium verwijderen?" />
                              </div>
                            )}
                          </Disclosure>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {canManage && (
        <div className="print:hidden">
          <Disclosure summary="Criterium toevoegen">
            <CriterionForm action={createCriterion} reset />
          </Disclosure>
        </div>
      )}
    </>
  );
}

function CriterionForm({ action, c, reset }: { action: (fd: FormData) => Promise<{ error?: string } | void>; c?: Crit; reset?: boolean }) {
  return (
    <Form action={action} resetOnSuccess={reset} className="mt-3 grid gap-3 sm:grid-cols-4">
      <Field label="Categorie">
        <select name="category" defaultValue={c?.category ?? "QUALITY"} className="input">
          {CATEGORY_ORDER.map((k) => (
            <option key={k} value={k}>
              {SUPPLIER_CRITERION_CATEGORY_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Omschrijving" className="sm:col-span-3">
        <input name="description" required maxLength={300} defaultValue={c?.description} className="input" />
      </Field>
      <Field label="Score">
        <select name="scoreType" defaultValue={c?.scoreType ?? "GMS"} className="input">
          <option value="GMS">Goed / Matig / Slecht</option>
          <option value="YES_NO">Ja / Nee</option>
        </select>
      </Field>
      <Field label="Afleiden uit certificaat">
        <select name="deriveFrom" defaultValue={c?.deriveFrom ?? ""} className="input">
          <option value="">—</option>
          {(["ISO14001", "ISO9001", "VCA", "OTHER"] as const).map((k) => (
            <option key={k} value={k}>
              {SUPPLIER_CERT_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Hulpgetal uit Meldingen">
        <select name="helpSource" defaultValue={c?.helpSource ?? ""} className="input">
          <option value="">—</option>
          <option value="complaints">Klachten en afwijkingen</option>
          <option value="incidents">Veiligheidsincidenten</option>
          <option value="environment">Milieu-incidenten</option>
        </select>
      </Field>
      <div className="space-y-1 self-end pb-1 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="onlyWithoutVca" defaultChecked={c?.onlyWithoutVca ?? false} /> Alleen zonder geldig VCA
        </label>
        {c && (
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" defaultChecked={c.active} /> Actief
          </label>
        )}
      </div>
      <div className="sm:col-span-4">
        <SubmitButton variant="secondary">{c ? "Opslaan" : "Toevoegen"}</SubmitButton>
      </div>
    </Form>
  );
}
