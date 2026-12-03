import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { SUPPLIER_CERT_KIND_LABEL, SUPPLIER_STATUS_LABEL, SUPPLIER_TYPE_LABEL, options } from "@/lib/labels";
import { certificateState, hasValidCertificate } from "@/lib/supplier-evaluation";
import { Badge, Disclosure, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Filters } from "@/components/mobile-filters";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { SupplierNav } from "../nav";
import { SupplierFields } from "../supplier-fields";
import { VERDICT_CLASS } from "../parts";
import { addSuppliersFromList, createSupplier } from "../actions";
import { enumValues } from "@/lib/filter-values";
import type { SupplierStatus, SupplierType } from "@prisma/client";
import { MultiSelect } from "@/components/multi-select";

export const metadata = { title: "Leveranciers" };

type SP = { q?: string; soort?: string; kritisch?: string; oordeel?: string; actief?: string; certificaat?: string };

export default async function SupplierRegisterPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canManage = can(user.role, "suppliers.manage");
  const where: Prisma.SupplierWhereInput = {
    ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { products: { contains: sp.q, mode: "insensitive" } }] } : {}),
    ...(enumValues<SupplierType>(sp.soort, ["SUPPLIER", "SUBCONTRACTOR"]).length
      ? { type: { in: enumValues<SupplierType>(sp.soort, ["SUPPLIER", "SUBCONTRACTOR"]) } }
      : {}),
    ...(sp.kritisch === "ja" ? { critical: true } : sp.kritisch === "nee" ? { critical: false } : {}),
    ...(enumValues<SupplierStatus>(sp.oordeel, ["NEW", "APPROVED", "CONDITIONAL", "REJECTED"]).length
      ? { status: { in: enumValues<SupplierStatus>(sp.oordeel, ["NEW", "APPROVED", "CONDITIONAL", "REJECTED"]) } }
      : {}),
    ...(sp.actief === "alle" ? {} : sp.actief === "nee" ? { active: false } : { active: true }),
  };
  const [suppliersAll, disciplines] = await Promise.all([
    prisma.supplier.findMany({
      where,
      orderBy: { name: "asc" },
      include: { certificates: { select: { kind: true, validUntil: true } }, discipline: { select: { name: true } } },
    }),
    prisma.discipline.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const today = new Date();
  const certWarn = (s: (typeof suppliersAll)[number]) => s.certificates.some((c) => certificateState(c.validUntil, today) !== "valid");
  const suppliers = sp.certificaat === "let-op" ? suppliersAll.filter(certWarn) : suppliersAll;

  return (
    <>
      <PageHeader
        title="Leveranciersbeoordeling"
        description="Register van leveranciers en onderaannemers met hun certificaten. Kritische leveranciers worden jaarlijks beoordeeld."
      />
      <SupplierNav />

      {canManage && (
        <div className="mb-6 grid gap-3 lg:grid-cols-2 print:hidden">
          <Disclosure summary="Leverancier toevoegen">
            <Form action={createSupplier} className="mt-3 space-y-3">
              <SupplierFields disciplines={disciplines} />
              <SubmitButton>Toevoegen</SubmitButton>
            </Form>
          </Disclosure>
          <Disclosure summary="Lijst plakken (meerdere in één keer)">
            <Form action={addSuppliersFromList} resetOnSuccess className="mt-3 space-y-3">
              <Field label="Namen (één per regel; bijv. uit de kolom in de oude Excel)">
                <textarea name="names" rows={8} required className="input" placeholder={"Leverancier A\nLeverancier B\nOnderaannemer C"} />
              </Field>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Soort">
                  <select name="type" className="input" defaultValue="SUPPLIER">
                    <option value="SUPPLIER">Leverancier</option>
                    <option value="SUBCONTRACTOR">Onderaannemer</option>
                  </select>
                </Field>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" name="critical" defaultChecked /> Kritisch
                </label>
                <SubmitButton>Toevoegen</SubmitButton>
              </div>
              <p className="text-xs text-neutral-500">
                Namen die al bestaan worden overgeslagen. Soort, contactpersoon en certificaten vul je daarna per leverancier aan.
              </p>
            </Form>
          </Disclosure>
        </div>
      )}

      <Filters>
        <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
          <Field label="Zoeken">
            <input name="q" defaultValue={sp.q} className="input w-48" placeholder="Naam, product…" />
          </Field>
          <Field label="Soort">
            <MultiSelect name="soort" options={options(SUPPLIER_TYPE_LABEL)} defaultValue={sp.soort} placeholder="Alle" />
          </Field>
          <Field label="Kritisch">
            <Select
              name="kritisch"
              options={[
                { value: "ja", label: "Kritisch" },
                { value: "nee", label: "Niet kritisch" },
              ]}
              defaultValue={sp.kritisch}
              placeholder="Alle"
            />
          </Field>
          <Field label="Laatste oordeel">
            <MultiSelect name="oordeel" options={options(SUPPLIER_STATUS_LABEL)} defaultValue={sp.oordeel} placeholder="Alle" />
          </Field>
          <Field label="Certificaten">
            <Select
              name="certificaat"
              options={[{ value: "let-op", label: "Verlopen of verloopt binnen 60 dagen" }]}
              defaultValue={sp.certificaat}
              placeholder="Alle"
            />
          </Field>
          <Field label="Actief">
            <Select
              name="actief"
              options={[
                { value: "nee", label: "Niet actief" },
                { value: "alle", label: "Alle" },
              ]}
              defaultValue={sp.actief}
              placeholder="Actief"
            />
          </Field>
          <button className="btn-secondary">Filteren</button>
        </form>
      </Filters>

      <div className="overflow-x-auto">
        <table className="table" data-export-name="Leveranciers">
          <thead>
            <tr>
              <th>Leverancier</th>
              <th>Soort</th>
              <th>Kritisch</th>
              <th>Product / dienst</th>
              <th>Certificaten</th>
              <th>Laatste oordeel</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id} className={s.active ? "" : "text-neutral-400"}>
                <td>
                  <Link href={`/leveranciers/register/${s.id}`}>{s.name}</Link>
                  {!s.active && <span className="ml-1 text-xs">(niet actief)</span>}
                </td>
                <td className="text-xs">{SUPPLIER_TYPE_LABEL[s.type]}</td>
                <td className="text-xs">{s.critical ? "ja" : "nee"}</td>
                <td className="text-xs">{s.products}</td>
                <td className="text-xs">
                  {s.certificates.length
                    ? s.certificates.map((c, i) => {
                        const st = certificateState(c.validUntil, today);
                        return (
                          <span key={i} className={st === "expired" ? "text-red-700" : st === "expiring" ? "text-amber-700" : ""}>
                            {i > 0 && ", "}
                            {SUPPLIER_CERT_KIND_LABEL[c.kind]}
                            {st === "expired" ? " (verlopen)" : st === "expiring" ? " (verloopt)" : ""}
                          </span>
                        );
                      })
                    : "—"}
                  {!hasValidCertificate(s.certificates, "VCA", today) && s.type === "SUBCONTRACTOR" && <div className="text-neutral-500">geen geldig VCA</div>}
                </td>
                <td>
                  <Badge className={VERDICT_CLASS[s.status]}>{SUPPLIER_STATUS_LABEL[s.status]}</Badge>
                </td>
              </tr>
            ))}
            {!suppliers.length && (
              <tr>
                <td colSpan={6} className="text-neutral-500">
                  Geen leveranciers{canManage ? " — voeg ze hierboven toe of plak een lijst." : "."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
