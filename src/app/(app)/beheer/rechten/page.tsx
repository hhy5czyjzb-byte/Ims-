import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDateTime } from "@/lib/format";
import {
  differsFromDefault,
  MODULES,
  parseRbacSettings,
  roleDefs,
  PERMISSION_INFO,
  permissionEditable,
  RBAC_SETTINGS_KEY,
  rolesFor,
  type RbacSettings,
  type RoleDef,
} from "@/lib/rbac-config";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { Disclosure, Field } from "@/components/ui";
import { BeheerNav } from "../beheer-nav";
import { ROLE_PREVIEW_PATH } from "@/lib/role-preview";
import { createCustomRole, deleteCustomRole, moveCustomRole, resetRbacSettings, saveRbacSettings, updateCustomRole } from "./actions";

export const metadata = { title: "Rollen en rechten" };

/** Per rol instellen welke onderdelen iemand ziet en wat hij mag, en eigen rollen toevoegen. Iedereen die Stamgegevens ziet kan het lezen; QHSE wijzigt. */
export default async function RightsPage({ searchParams }: { searchParams: Promise<{ rol?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "rbac.manage");
  const [row, baseCounts, customList] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY }, include: { updatedBy: { select: { name: true } } } }),
    prisma.user.groupBy({ by: ["role"], where: { active: true, customRoleId: null }, _count: true }),
    prisma.customRole.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { users: { where: { active: true } } } } },
    }),
  ]);
  // Vers gelezen (niet uit applyRbacSettings): na opslaan toont de pagina direct de nieuwe stand.
  const settings = parseRbacSettings(row?.value);
  const roles = roleDefs(customList);
  const count = (r: RoleDef) =>
    r.builtIn ? (baseCounts.find((c) => c.role === r.key)?._count ?? 0) : (customList.find((c) => c.id === r.id)?._count.users ?? 0);
  const builtInChanged = roles.some(
    (r) => r.builtIn && MODULES.some((m) => (m.hideable && !shownIn(settings, m.key, r)) || m.permissions.some((p) => differsFromDefault(settings, p, r))),
  );
  const custom = roles.filter((r) => !r.builtIn);

  return (
    <>
      <PageHeader
        title="Rollen en rechten"
        description="Per rol instellen welke onderdelen iemand ziet en wat hij daarin mag, en zelf rollen toevoegen. Wie welke rol heeft, stel je per persoon in bij Gebruikers."
      />
      <BeheerNav active="/beheer/rechten" />

      <section className="card mb-6 text-sm">
        <h2 className="mb-2">Rol, functie en eigenaar</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold">Rol</dt>
          <dd>
            Bepaalt wat iemand in het IMS ziet en mag. Er zijn vier vaste rollen (<strong>QHSE</strong>, <strong>Directie</strong>, <strong>Middenkader</strong>
            , <strong>Auditor</strong>) en je kunt hieronder <strong>eigen rollen</strong> toevoegen, bijvoorbeeld &lsquo;Interne auditor&rsquo; of
            &lsquo;Projectleider&rsquo;. Per persoon kies je de rol bij <Link href="/beheer/gebruikers">Gebruikers</Link>.
          </dd>
          <dt className="font-semibold">Functie</dt>
          <dd>
            De functie in de organisatie (bijv. uitvoerder). Wordt gebruikt in de RACI van de processen en geeft <em>geen</em> rechten. Beheer bij{" "}
            <Link href="/beheer/functies">Functies</Link>.
          </dd>
          <dt className="font-semibold">Eigenaar</dt>
          <dd>
            Geen rol, maar iemand die bij een actie, risico, wettelijke eis of doelstelling als eigenaar staat. Rechten met &lsquo;eigen&rsquo; gelden voor wat
            je eigenaar (of aanmaker) bent.
          </dd>
          <dt className="font-semibold">Vast</dt>
          <dd>
            QHSE ziet en mag altijd alles (zo kan niemand zichzelf buitensluiten). Een rol die <strong>alleen lezen</strong> is (de auditor, of een eigen rol
            met dat vinkje) kan nooit iets wijzigen; je kunt wel onderdelen uitzetten en leesrechten geven.
          </dd>
        </dl>
      </section>

      {(user.role === "QHSE" || user.previewing) && (
        <section className="card mb-6 scroll-mt-4" id="bekijk-als-rol">
          <h2 className="mb-1">Bekijk als rol</h2>
          <p className="mb-3 text-sm text-neutral-600">
            Zie het IMS zoals een rol het ziet: het menu, de pagina&apos;s, de knoppen en wat verborgen is. Zo controleer je je instellingen zonder testaccount.
            Tijdens het voorbeeld kun je niets wijzigen; bovenaan staat een balk met <strong>Voorbeeld stoppen</strong>. Na 8 uur stopt het vanzelf.
            &lsquo;Eigen&rsquo; acties en risico&apos;s zijn in het voorbeeld die van jezelf.
          </p>
          <div className="flex flex-wrap gap-2">
            {roles
              .filter((r) => r.key !== "QHSE")
              .map((r) =>
                user.previewing && user.roleLabel === r.label ? (
                  <span key={r.key} className="btn no-underline opacity-80" aria-current="true">
                    Nu: {r.label}
                  </span>
                ) : (
                  <a key={r.key} href={`${ROLE_PREVIEW_PATH}?rol=${encodeURIComponent(r.key)}`} className="btn-secondary no-underline">
                    Bekijk als {r.label}
                  </a>
                ),
              )}
            {user.previewing && (
              <a href={ROLE_PREVIEW_PATH} className="btn-link self-center">
                Voorbeeld stoppen
              </a>
            )}
          </div>
        </section>
      )}

      <section className="card mb-6" id="eigen-rollen">
        <h2 className="mb-2">Eigen rollen</h2>
        {customList.length === 0 ? (
          <p className="text-sm text-neutral-600">Nog geen eigen rollen.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Rol</th>
                <th>Soort</th>
                <th className="text-right">Personen</th>
                {canEdit && <th className="print:hidden" />}
              </tr>
            </thead>
            <tbody>
              {customList.map((c, i) => (
                <tr key={c.id} id={`rol-${c.id}`}>
                  <td>
                    <div className="font-medium">{c.name}</div>
                    {c.description && <div className="text-xs text-neutral-500">{c.description}</div>}
                    {canEdit && sp.rol === c.id && (
                      <Form action={updateCustomRole.bind(null, c.id)} className="mt-2 grid gap-2 sm:grid-cols-2" key={c.updatedAt.toISOString()}>
                        <RoleFields name={c.name} description={c.description ?? ""} readOnly={c.readOnly} />
                        <div className="flex gap-2 sm:col-span-2">
                          <SubmitButton>Opslaan</SubmitButton>
                          <Link href="/beheer/rechten#eigen-rollen" className="btn-secondary no-underline">
                            Annuleren
                          </Link>
                        </div>
                      </Form>
                    )}
                  </td>
                  <td className="text-sm">{c.readOnly ? "Alleen lezen" : "Lezen en (volgens de rechten) wijzigen"}</td>
                  <td className="text-right tabular-nums">{c._count.users ? <Link href="/beheer/gebruikers">{c._count.users}</Link> : 0}</td>
                  {canEdit && (
                    <td className="text-right whitespace-nowrap print:hidden">
                      <span className="inline-flex flex-wrap justify-end gap-1">
                        <Link href={`/beheer/rechten?rol=${c.id}#rol-${c.id}`} className="btn-secondary px-2 py-1 text-xs no-underline">
                          ✎ Wijzigen
                        </Link>
                        <ActionButton action={moveCustomRole.bind(null, c.id, -1)} label="▲" title="Kolom naar links" disabled={i === 0} />
                        <ActionButton action={moveCustomRole.bind(null, c.id, 1)} label="▼" title="Kolom naar rechts" disabled={i === customList.length - 1} />
                        <ActionButton
                          action={deleteCustomRole.bind(null, c.id)}
                          label="✕"
                          title={c._count.users ? "Kan pas weg als niemand deze rol meer heeft" : "Rol verwijderen"}
                          confirm={`Rol "${c.name}" verwijderen?`}
                        />
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canEdit && (
          <div className="mt-3 print:hidden">
            <Disclosure summary="+ Rol toevoegen">
              <Form action={createCustomRole} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
                <RoleFields name="" description="" readOnly={false} />
                <Field label="Begin met de rechten van">
                  <select name="from" defaultValue="MIDDENKADER" className="input">
                    <option value="">Niets (alle onderdelen bekijken, geen rechten)</option>
                    {roles
                      .filter((r) => r.key !== "QHSE")
                      .map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  <SubmitButton>Rol toevoegen</SubmitButton>
                  <p className="mt-1 text-xs text-neutral-500">Daarna pas je de rechten aan in de nieuwe kolom hieronder en kies je de rol bij de personen.</p>
                </div>
              </Form>
            </Disclosure>
          </div>
        )}
      </section>

      <Form action={saveRbacSettings} key={row?.updatedAt.toISOString() ?? "standaard"}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm text-neutral-600">
            {row ? (
              <>
                Laatst gewijzigd{row.updatedBy ? ` door ${row.updatedBy.name}` : ""} op {formatDateTime(row.updatedAt)}.{" "}
              </>
            ) : null}
            {builtInChanged ? (
              <>
                <span className="rounded bg-amber-100 px-1">Geel</span> = anders dan de standaard.
              </>
            ) : (
              "De vaste rollen staan op de standaard."
            )}
          </p>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              {builtInChanged && (
                <ActionButton
                  action={resetRbacSettings}
                  label="Vaste rollen naar standaard"
                  confirm="De rechten van QHSE, Directie, Middenkader en Auditor terugzetten naar de standaard? Eigen rollen blijven zoals ze zijn."
                />
              )}
              <SubmitButton>Opslaan</SubmitButton>
            </div>
          )}
        </div>

        <table className="table" data-export-name="Rollen en rechten">
          <thead>
            <tr>
              <th>Onderdeel / recht</th>
              {roles.map((r) => (
                <th key={r.key} className="w-28 text-center">
                  {r.label}
                  <div className="text-xs font-normal opacity-80">
                    {!r.builtIn && <div>{r.readOnly ? "eigen rol · alleen lezen" : "eigen rol"}</div>}
                    {count(r)} {count(r) === 1 ? "persoon" : "personen"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULES.map((m) => (
              <ModuleRows key={m.key} moduleKey={m.key} canEdit={canEdit} settings={settings} roles={roles} />
            ))}
          </tbody>
        </table>

        {canEdit && (
          <div className="mt-4 flex justify-end print:hidden">
            <SubmitButton>Opslaan</SubmitButton>
          </div>
        )}
      </Form>
      <p className="mt-4 text-xs text-neutral-500">
        Een onderdeel dat uitstaat verdwijnt uit het menu, de pagina&apos;s geven &lsquo;Geen toegang&rsquo; en het dashboard en Mijn werk laten het weg. Namen
        en gegevens uit dat onderdeel kunnen nog wel voorkomen op andere pagina&apos;s (bijv. de herkomst van een actie).
        {custom.length > 0 && " Bij een eigen rol is elk vakje een eigen keuze (er is geen standaard)."} Met de Microsoft 365-login heeft iemand met een eigen
        rol nog steeds een IMS-groep in Entra ID nodig om in te loggen; de eigen rol bepaalt daarna de rechten. Elke wijziging staat in het{" "}
        <Link href="/beheer/logboek">logboek</Link>.
      </p>
    </>
  );
}

const shownIn = (settings: RbacSettings, key: string, role: RoleDef) => role.key === "QHSE" || !(settings.hidden[role.key] ?? []).includes(key);

function RoleFields({ name, description, readOnly }: { name: string; description: string; readOnly: boolean }) {
  return (
    <>
      <Field label="Naam">
        <input name="name" required minLength={2} maxLength={60} defaultValue={name} className="input" placeholder="Bijv. Interne auditor" />
      </Field>
      <Field label="Omschrijving (optioneel)">
        <input name="description" maxLength={500} defaultValue={description} className="input" placeholder="Voor wie is deze rol?" />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="readOnly" defaultChecked={readOnly} /> Alleen lezen (zoals de auditor: kan nooit iets wijzigen)
      </label>
    </>
  );
}

function Cell({ name, checked, editable, differs, title }: { name: string; checked: boolean; editable: boolean; differs: boolean; title: string }) {
  return (
    <td className={`text-center ${differs ? "bg-amber-100" : ""}`} title={differs ? `${title} (anders dan de standaard)` : title}>
      {editable ? (
        <input type="checkbox" name={name} defaultChecked={checked} aria-label={title} className="size-4" />
      ) : (
        <span className={checked ? "text-green-700" : "text-neutral-300"} aria-label={`${title}: ${checked ? "ja" : "nee"}`}>
          {checked ? "✓" : "—"}
        </span>
      )}
    </td>
  );
}

function ModuleRows({ moduleKey, canEdit, settings, roles }: { moduleKey: string; canEdit: boolean; settings: RbacSettings; roles: RoleDef[] }) {
  const m = MODULES.find((x) => x.key === moduleKey)!;
  return (
    <>
      <tr className="bg-neutral-50">
        <td className="font-semibold">
          {m.label}
          <div className="text-xs font-normal text-neutral-500">{m.hideable ? "Onderdeel tonen (bekijken)" : "Altijd zichtbaar"}</div>
        </td>
        {roles.map((r) => {
          const on = shownIn(settings, m.key, r);
          return (
            <Cell
              key={r.key}
              name={`mod:${m.key}:${r.key}`}
              checked={!m.hideable || on}
              editable={canEdit && m.hideable && r.key !== "QHSE"}
              differs={r.builtIn && m.hideable && !on}
              title={`${m.label} tonen voor ${r.label}`}
            />
          );
        })}
      </tr>
      {m.permissions.map((p) => {
        const info = PERMISSION_INFO[p];
        const has = rolesFor(settings, p, roles);
        return (
          <tr key={p}>
            <td className="pl-6">
              {info.label}
              {info.help && <div className="text-xs text-neutral-500">{info.help}</div>}
            </td>
            {roles.map((r) => (
              <Cell
                key={r.key}
                name={`perm:${p}:${r.key}`}
                checked={has.includes(r.key)}
                editable={canEdit && permissionEditable(p, r)}
                differs={differsFromDefault(settings, p, r)}
                title={`${info.label} — ${r.label}`}
              />
            ))}
          </tr>
        );
      })}
    </>
  );
}
