import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { ROLE_LABEL } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import {
  differsFromDefault,
  MODULES,
  parseRbacSettings,
  PERMISSION_INFO,
  permissionEditable,
  RBAC_ROLES,
  RBAC_SETTINGS_KEY,
  rolesFor,
} from "@/lib/rbac-config";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { BeheerNav } from "../beheer-nav";
import { resetRbacSettings, saveRbacSettings } from "./actions";

export const metadata = { title: "Rollen en rechten" };

const ROLE_HEAD: Record<string, string> = { QHSE: "QHSE", DIRECTIE: "Directie", MIDDENKADER: "Middenkader", AUDITOR: "Auditor" };

/** Per rol instellen welke onderdelen iemand ziet en wat hij mag. Iedereen die Stamgegevens ziet kan het lezen; QHSE wijzigt. */
export default async function RightsPage() {
  const user = await requireUser();
  const canEdit = can(user.role, "rbac.manage");
  const [row, counts] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: RBAC_SETTINGS_KEY }, include: { updatedBy: { select: { name: true } } } }),
    prisma.user.groupBy({ by: ["role"], where: { active: true }, _count: true }),
  ]);
  const settings = parseRbacSettings(row?.value);
  const count = (r: string) => counts.find((c) => c.role === r)?._count ?? 0;
  const changed = Object.keys(settings.grants).length + Object.keys(settings.hidden).length > 0;
  const shown = (key: string, role: (typeof RBAC_ROLES)[number]) => role === "QHSE" || !(settings.hidden[role] ?? []).includes(key);

  return (
    <>
      <PageHeader
        title="Rollen en rechten"
        description="Per rol instellen welke onderdelen iemand ziet en wat hij daarin mag. Wie welke rol heeft, stel je per persoon in bij Gebruikers."
      />
      <BeheerNav active="/beheer/rechten" />

      <section className="card mb-6 text-sm">
        <h2 className="mb-2">Rol, functie en eigenaar</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold">Rol</dt>
          <dd>
            Bepaalt wat iemand in het IMS ziet en mag: <strong>QHSE</strong>, <strong>Directie</strong>, <strong>Middenkader</strong> of{" "}
            <strong>Auditor</strong>. Per persoon in te stellen bij <Link href="/beheer/gebruikers">Gebruikers</Link> (met de Microsoft 365-login komt de rol
            uit de groep in Entra ID). Wat een rol mag, stel je hieronder in.
          </dd>
          <dt className="font-semibold">Functie</dt>
          <dd>
            De functie in de organisatie (bijv. uitvoerder, projectleider). Wordt gebruikt in de RACI van de processen en geeft <em>geen</em> rechten. Beheer
            bij <Link href="/beheer/functies">Functies</Link>.
          </dd>
          <dt className="font-semibold">Eigenaar</dt>
          <dd>
            Geen rol, maar iemand die bij een actie, risico, wettelijke eis of doelstelling als eigenaar staat. Rechten met &lsquo;eigen&rsquo; gelden voor wat
            je eigenaar (of aanmaker) bent; zo mag middenkader de eigen wettelijke eisen toetsen en de eigen acties afwerken.
          </dd>
          <dt className="font-semibold">Vast</dt>
          <dd>
            QHSE ziet en mag altijd alles (zo kan niemand zichzelf buitensluiten). De auditor kan alleen kijken: je kunt onderdelen voor de auditor uitzetten en
            leesrechten geven, maar nooit wijzigrechten.
          </dd>
        </dl>
      </section>

      <Form action={saveRbacSettings} key={row?.updatedAt.toISOString() ?? "standaard"}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm text-neutral-600">
            {changed ? (
              <>
                Aangepast{row?.updatedBy ? ` door ${row.updatedBy.name}` : ""} op {row ? formatDateTime(row.updatedAt) : ""}.{" "}
                <span className="rounded bg-amber-100 px-1">Geel</span> = anders dan de standaard.
              </>
            ) : (
              "Dit is de standaardinstelling."
            )}
          </p>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              {changed && (
                <ActionButton action={resetRbacSettings} label="Standaard terugzetten" confirm="Alle rollen en rechten terugzetten naar de standaard?" />
              )}
              <SubmitButton>Opslaan</SubmitButton>
            </div>
          )}
        </div>

        <table className="table" data-export-name="Rollen en rechten">
          <thead>
            <tr>
              <th>Onderdeel / recht</th>
              {RBAC_ROLES.map((r) => (
                <th key={r} className="w-28 text-center">
                  {ROLE_HEAD[r]}
                  <div className="text-xs font-normal opacity-80">
                    {count(r)} {count(r) === 1 ? "persoon" : "personen"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULES.map((m) => (
              <ModuleRows key={m.key} moduleKey={m.key} canEdit={canEdit} settings={settings} shown={shown} />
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
        en gegevens uit dat onderdeel kunnen nog wel voorkomen op andere pagina&apos;s (bijv. de herkomst van een actie). Elke wijziging staat in het{" "}
        <Link href="/beheer/logboek">logboek</Link>.
      </p>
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

function ModuleRows({
  moduleKey,
  canEdit,
  settings,
  shown,
}: {
  moduleKey: string;
  canEdit: boolean;
  settings: ReturnType<typeof parseRbacSettings>;
  shown: (key: string, role: (typeof RBAC_ROLES)[number]) => boolean;
}) {
  const m = MODULES.find((x) => x.key === moduleKey)!;
  return (
    <>
      <tr className="bg-neutral-50">
        <td className="font-semibold">
          {m.label}
          <div className="text-xs font-normal text-neutral-500">{m.hideable ? "Onderdeel tonen (bekijken)" : "Altijd zichtbaar"}</div>
        </td>
        {RBAC_ROLES.map((r) => {
          const on = shown(m.key, r);
          return (
            <Cell
              key={r}
              name={`mod:${m.key}:${r}`}
              checked={!m.hideable || on}
              editable={canEdit && m.hideable && r !== "QHSE"}
              differs={m.hideable && !on}
              title={`${m.label} tonen voor ${ROLE_LABEL[r]}`}
            />
          );
        })}
      </tr>
      {m.permissions.map((p) => {
        const info = PERMISSION_INFO[p];
        const roles = rolesFor(settings, p);
        return (
          <tr key={p}>
            <td className="pl-6">
              {info.label}
              {info.help && <div className="text-xs text-neutral-500">{info.help}</div>}
            </td>
            {RBAC_ROLES.map((r) => (
              <Cell
                key={r}
                name={`perm:${p}:${r}`}
                checked={roles.includes(r)}
                editable={canEdit && permissionEditable(p, r)}
                differs={differsFromDefault(settings, p, r)}
                title={`${info.label} — ${ROLE_LABEL[r]}`}
              />
            ))}
          </tr>
        );
      })}
    </>
  );
}
