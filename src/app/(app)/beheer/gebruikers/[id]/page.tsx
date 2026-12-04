import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { authMode } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { Field, Select } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { Form } from "@/components/form";
import { deleteUser, updateUserMasterData } from "../../actions";
import { userLinks } from "@/lib/user-links";
import { ActionButton } from "@/components/action-button";
import { PasswordAccess } from "./password-access";
import { mailConfigured } from "@/lib/mail";

export const metadata = { title: "Gebruiker" };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const canEdit = can(user.role, "masterdata.edit");
  const [u, functions] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: { jobFunction: true, _count: { select: { ownedActions: true, ownedRisks: true, ownedProcesses: true, ownedLegalRequirements: true } } },
    }),
    prisma.jobFunction.findMany({ orderBy: { name: "asc" } }),
  ]);
  if (!u) notFound();
  const links = canEdit && u.id !== user.id ? await userLinks(u.id) : [];
  const openLink = canEdit
    ? await prisma.passwordToken.findFirst({ where: { userId: u.id, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } })
    : null;
  await logAudit({ user, action: "VIEW", entityType: "User", entityId: u.id, summary: `Gebruiker "${u.name}" bekeken` });
  return (
    <>
      <PageHeader
        title={u.name}
        description={`${u.email} · ${ROLE_LABEL[u.role]} · laatste login ${formatDateTime(u.lastLoginAt)}`}
        breadcrumb={[
          { href: "/beheer", label: "Stamgegevens" },
          { href: "/beheer/gebruikers", label: "Gebruikers" },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          {canEdit ? (
            <Form key={u.updatedAt.toISOString()} action={updateUserMasterData.bind(null, id)} className="space-y-3">
              <Field label="Naam" hint="Bij een Microsoft 365-login wordt de naam uit Microsoft 365 overgenomen.">
                <input name="name" required defaultValue={u.name} className="input" />
              </Field>
              <Field label="Functie">
                <Select
                  name="jobFunctionId"
                  defaultValue={u.jobFunctionId}
                  placeholder="Geen"
                  options={functions.map((f) => ({ value: f.id, label: f.name }))}
                />
              </Field>
              <Field
                label="E-mailadres"
                hint={
                  u.entraObjectId
                    ? "Komt uit Microsoft 365 en kan hier niet worden gewijzigd."
                    : "Het werk-e-mailadres; daarmee wordt de persoon bij de Microsoft 365-login gekoppeld."
                }
              >
                <input name="email" type="email" required defaultValue={u.email} readOnly={!!u.entraObjectId} className="input" />
              </Field>
              <Field
                label="Rol"
                hint={
                  <>
                    Wat elke rol ziet en mag staat bij <Link href="/beheer/rechten">Rollen en rechten</Link>.
                    {authMode === "entra" ? " Let op: met de Microsoft 365-login wordt de rol bij elke login overgenomen uit de Entra ID-groep." : ""}
                  </>
                }
              >
                <select name="role" defaultValue={u.role} className="input" disabled={u.id === user.id}>
                  {(["MIDDENKADER", "DIRECTIE", "QHSE", "AUDITOR"] as const).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </Field>
              {u.id === user.id && <p className="text-xs text-neutral-500">Je eigen rol kun je niet wijzigen.</p>}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={u.active} /> Actief (niet actief = verdwijnt uit keuzelijsten voor eigenaar)
              </label>
              <SubmitButton>Opslaan</SubmitButton>
            </Form>
          ) : (
            <p className="text-sm">Functie: {u.jobFunction?.name ?? "—"}</p>
          )}
        </section>
        {canEdit && !u.entraObjectId && (
          <section className="card lg:col-span-2">
            <h2 className="mb-3">Inloggen met e-mail en wachtwoord</h2>
            <PasswordAccess
              key={u.passwordSetAt?.toISOString() ?? "geen"}
              userId={u.id}
              email={u.email}
              isSelf={u.id === user.id}
              hasPassword={!!u.passwordHash}
              passwordSetAt={u.passwordHash && u.passwordSetAt ? u.passwordSetAt.toISOString() : null}
              openLink={
                openLink ? { purpose: openLink.purpose, createdAt: openLink.createdAt.toISOString(), expiresAt: openLink.expiresAt.toISOString() } : null
              }
              mailConfigured={mailConfigured()}
              passwordMode={authMode === "password"}
              isAuditor={u.role === "AUDITOR"}
            />
          </section>
        )}
        <aside className="card text-sm lg:col-start-3 lg:row-start-1">
          <h2 className="mb-2">Eigenaar van</h2>
          <ul className="divide-y divide-neutral-100">
            {[
              ["Acties", u._count.ownedActions],
              ["Risico's en kansen", u._count.ownedRisks],
              ["Processen", u._count.ownedProcesses],
              ["Wettelijke eisen", u._count.ownedLegalRequirements],
            ].map(([k, v]) => (
              <li key={k} className="flex justify-between py-1.5">
                <span>{k}</span>
                <span className="tabular-nums">{v}</span>
              </li>
            ))}
          </ul>
          {canEdit && u.id !== user.id && (
            <div className="mt-4 border-t border-neutral-100 pt-3 print:hidden">
              <h3 className="mb-1 font-semibold">Verwijderen</h3>
              {links.length ? (
                <p className="text-xs text-neutral-600">
                  Kan niet: gekoppeld aan {links.map((l) => `${l.count} ${l.label}`).join(", ")}. Zet de persoon op <strong>niet actief</strong> (vinkje
                  hiernaast); dan verdwijnt hij uit de keuzelijsten en kan hij niet meer inloggen, maar blijft het bewijs kloppen.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-xs text-neutral-600">Nergens aan gekoppeld; verwijderen kan. Het logboek blijft bewaard.</p>
                  <ActionButton
                    action={deleteUser.bind(null, u.id)}
                    label="Persoon verwijderen"
                    confirm={`${u.name} verwijderen? Dit kan niet ongedaan worden.`}
                  />
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
