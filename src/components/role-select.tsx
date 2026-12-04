import type { Role } from "@prisma/client";
import { ROLE_LABEL } from "@/lib/labels";

/** Waarde voor de rolkeuze: een eigen rol als `c:<id>`, anders de vaste rol. */
export const roleValue = (u: { role: Role; customRoleId?: string | null }) => (u.customRoleId ? `c:${u.customRoleId}` : u.role);

/** Keuzelijst met de vaste rollen en de eigen rollen (Stamgegevens → Rollen en rechten). */
export function RoleSelect({
  name = "role",
  defaultValue,
  customRoles,
  disabled,
}: {
  name?: string;
  defaultValue: string;
  customRoles: { id: string; name: string; readOnly: boolean }[];
  disabled?: boolean;
}) {
  return (
    <select name={name} defaultValue={defaultValue} className="input" disabled={disabled}>
      <optgroup label="Vaste rollen">
        {(["MIDDENKADER", "DIRECTIE", "QHSE", "AUDITOR"] as const).map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </optgroup>
      {customRoles.length > 0 && (
        <optgroup label="Eigen rollen">
          {customRoles.map((c) => (
            <option key={c.id} value={`c:${c.id}`}>
              {c.name}
              {c.readOnly ? " (alleen lezen)" : ""}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
