import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { loadCustomRoles } from "@/lib/rbac-data";
import { RoleSelect } from "@/components/role-select";
import { can } from "@/lib/rbac";
import { authMode } from "@/lib/env";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { Badge, Disclosure, Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { createUser } from "../actions";
import { BeheerNav } from "../beheer-nav";

export const metadata = { title: "Gebruikers" };

export default async function UsersPage() {
  const me = await requireUser();
  const canEdit = can(me, "masterdata.edit");
  const [users, functions, customRoles] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
      include: { jobFunction: true, customRole: { select: { name: true } }, _count: { select: { ownedActions: true } } },
    }),
    prisma.jobFunction.findMany({ orderBy: { name: "asc" } }),
    loadCustomRoles(),
  ]);
  const mode = authMode;
  return (
    <>
      <PageHeader
        title="Stamgegevens"
        description="Personen in het IMS met hun rol (QHSE, directie, middenkader, auditor of een eigen rol) en functie. De rol bepaalt wat iemand ziet en mag (zie Rollen en rechten); de functie is alleen informatief (RACI). Personen kunnen eigenaar zijn van acties, risico's, wettelijke eisen, processen en doelstellingen."
      />
      <BeheerNav active="/beheer/gebruikers" />
      {canEdit && (
        <div className="mb-6 print:hidden">
          <Disclosure summary="Persoon toevoegen">
            <Form action={createUser} resetOnSuccess className="grid gap-3 md:grid-cols-2">
              <Field label="Naam">
                <input name="name" required maxLength={200} className="input" placeholder="Voornaam Achternaam" />
              </Field>
              <Field label="E-mailadres" hint="Het werk-e-mailadres (Microsoft 365); daarmee wordt de persoon later gekoppeld.">
                <input name="email" type="email" required maxLength={200} className="input" placeholder="naam@rouwmaat.nl" />
              </Field>
              <Field label="Rol">
                <RoleSelect defaultValue="MIDDENKADER" customRoles={customRoles} />
              </Field>
              <Field label="Functie">
                <Select name="jobFunctionId" placeholder="Geen" options={functions.map((f) => ({ value: f.id, label: f.name }))} />
              </Field>
              <div className="md:col-span-2">
                <SubmitButton>Toevoegen</SubmitButton>
              </div>
            </Form>
            <p className="mt-3 text-xs text-neutral-500">
              {mode === "entra"
                ? "Met de Microsoft 365-login wordt deze persoon bij de eerste login op e-mailadres gekoppeld; de rol komt dan uit de Entra ID-groep."
                : mode === "password"
                  ? "Nu logt alleen de beheerder in; een toegevoegde persoon kan nog niet zelf inloggen, maar wel eigenaar zijn van acties, risico's enz. Zodra de Microsoft 365-login aanstaat, wordt hij bij de eerste login op e-mailadres gekoppeld."
                  : "In de lokale versie kun je met 'Bekijken als' zien wat deze persoon ziet. Zodra de Microsoft 365-login aanstaat, wordt hij bij de eerste login op e-mailadres gekoppeld."}
            </p>
          </Disclosure>
        </div>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Naam</th>
              <th>E-mail</th>
              <th>Rol</th>
              <th>Functie</th>
              <th className="text-right">Acties (eigenaar)</th>
              <th>Laatste login</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "text-neutral-400"}>
                <td>
                  <Link href={`/beheer/gebruikers/${u.id}`} className="font-medium">
                    {u.name}
                  </Link>
                  {!u.active && <Badge className="ml-2 bg-neutral-100 text-neutral-500">niet actief</Badge>}
                </td>
                <td className="text-neutral-600">{u.email}</td>
                <td>
                  <Badge
                    className={
                      u.customRole
                        ? "bg-violet-100 text-violet-900"
                        : u.role === "QHSE"
                          ? "bg-brand-red text-white"
                          : u.role === "DIRECTIE"
                            ? "bg-brand-grey-light text-neutral-900"
                            : u.role === "AUDITOR"
                              ? "bg-sky-100 text-sky-900"
                              : undefined
                    }
                  >
                    {u.customRole?.name ?? ROLE_LABEL[u.role]}
                  </Badge>
                </td>
                <td>{u.jobFunction?.name ?? "—"}</td>
                <td className="text-right tabular-nums">
                  {u._count.ownedActions > 0 ? <Link href={`/acties?eigenaar=${u.id}`}>{u._count.ownedActions}</Link> : 0}
                </td>
                <td className="text-neutral-600">{formatDateTime(u.lastLoginAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
