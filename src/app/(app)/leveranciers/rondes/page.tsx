import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDate, toDateInput } from "@/lib/format";
import { SUPPLIER_ROUND_STATUS_LABEL } from "@/lib/labels";
import { loadRounds } from "@/lib/supplier-data";
import { Badge, Disclosure, Field, ProgressBar } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { SupplierNav } from "../nav";
import { closeRound, openRound, reopenRound, updateRound } from "../actions";
import { RichTextarea } from "@/components/rich-textarea";

export const metadata = { title: "Beoordelingsrondes" };

export default async function RoundsPage() {
  const user = await requireUser();
  const canManage = can(user.role, "suppliers.manage");
  const [rounds, criticalCount, users] = await Promise.all([
    loadRounds(),
    prisma.supplier.count({ where: { active: true, critical: true } }),
    canManage ? prisma.user.findMany({ where: { active: true, role: { not: "AUDITOR" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const year = new Date().getUTCFullYear();

  return (
    <>
      <PageHeader
        title="Leveranciersbeoordeling"
        description="Beoordelingsrondes: één (of meer) per jaar. Een nieuwe ronde zet voor elke actieve, kritische leverancier een conceptbeoordeling klaar."
      />
      <SupplierNav />

      {canManage && (
        <div className="mb-6 print:hidden">
          <Disclosure summary="Nieuwe ronde openen">
            <Form action={openRound} className="mt-3 grid gap-3 sm:grid-cols-4">
              <Field label="Jaar (beoordeelde periode)">
                <input name="year" type="number" min={2000} max={2100} required defaultValue={year} className="input" />
              </Field>
              <Field label="Uiterlijk vrijgeven op" hint="Leeg = 31 december van dat jaar">
                <input name="dueDate" type="date" className="input" />
              </Field>
              <Field label="Beoordelaar (voor alle beoordelingen)" hint="Per leverancier aan te passen">
                <select name="evaluatorId" className="input" defaultValue="">
                  <option value="">Later toewijzen</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Opmerking">
                <RichTextarea rows={1} name="notes" maxLength={1000} />
              </Field>
              <div className="sm:col-span-4">
                <SubmitButton>Ronde openen ({criticalCount} kritische leveranciers)</SubmitButton>
              </div>
            </Form>
          </Disclosure>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="table" data-export-name="Rondes">
          <thead>
            <tr>
              <th>Versie</th>
              <th>Jaar</th>
              <th>Status</th>
              <th>Uiterlijk</th>
              <th className="min-w-48">Vrijgegeven</th>
              <th className="print:hidden">Uitdraai</th>
              {canManage && <th className="print:hidden" />}
            </tr>
          </thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r.id} className="align-top">
                <td>
                  <Link href={`/leveranciers?ronde=${r.id}`}>{r.version}</Link>
                </td>
                <td>{r.year}</td>
                <td>
                  <Badge className={r.status === "OPEN" ? "bg-sky-100 text-sky-900" : "bg-neutral-100 text-neutral-700"}>
                    {SUPPLIER_ROUND_STATUS_LABEL[r.status]}
                  </Badge>
                  {r.closedAt && <div className="text-xs text-neutral-500">{formatDate(r.closedAt)}</div>}
                </td>
                <td className="whitespace-nowrap">{formatDate(r.dueDate)}</td>
                <td>
                  <ProgressBar value={r.count ? (r.released / r.count) * 100 : 0} />
                  <div className="text-xs text-neutral-500">
                    {r.released} van {r.count}
                    {r.submitted ? ` · ${r.submitted} ingediend` : ""}
                  </div>
                </td>
                <td className="text-sm whitespace-nowrap print:hidden">
                  <a href={`/leveranciers/rondes/${r.id}/export`}>Excel</a> · <Link href={`/leveranciers/rondes/${r.id}/bijlage`}>Bijlage (PDF)</Link>
                </td>
                {canManage && (
                  <td className="print:hidden">
                    {r.status === "OPEN" ? (
                      <div className="space-y-2">
                        <ActionButton action={closeRound.bind(null, r.id)} label="Ronde sluiten" confirm={`Ronde ${r.version} sluiten?`} />
                        <Disclosure compact summary="Wijzigen">
                          <Form key={r.updatedAt.toISOString()} action={updateRound.bind(null, r.id)} className="space-y-2">
                            <Field label="Uiterlijk vrijgeven op">
                              <input name="dueDate" type="date" defaultValue={toDateInput(r.dueDate)} className="input" />
                            </Field>
                            <Field label="Opmerking">
                              <RichTextarea rows={1} name="notes" defaultValue={r.notes ?? ""} maxLength={1000} />
                            </Field>
                            <SubmitButton variant="secondary">Opslaan</SubmitButton>
                          </Form>
                        </Disclosure>
                      </div>
                    ) : (
                      <ActionButton action={reopenRound.bind(null, r.id)} label="Heropenen" confirm={`Ronde ${r.version} heropenen?`} />
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!rounds.length && (
              <tr>
                <td colSpan={7} className="text-neutral-500">
                  Nog geen rondes.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-500">
        Een ronde sluiten kan pas als alle beoordelingen zijn vrijgegeven. Vrijgegeven beoordelingen blijven bewaard als bewijs.
      </p>
    </>
  );
}
