import { test } from "node:test";
import assert from "node:assert/strict";
import { roleDefs } from "./rbac-config";
import { previewRole } from "./role-preview";

const roles = roleDefs([
  { id: "pl", name: "Projectleider", readOnly: false },
  { id: "ia", name: "Interne auditor", readOnly: true },
]);

test("previewRole: alleen voor QHSE, alleen bestaande rollen, nooit QHSE zelf", () => {
  assert.deepEqual(previewRole("QHSE", "DIRECTIE", roles), { role: "DIRECTIE", customRoleId: null, label: "Directie" });
  assert.deepEqual(previewRole("QHSE", "c:pl", roles), { role: "MIDDENKADER", customRoleId: "pl", label: "Projectleider" });
  assert.deepEqual(previewRole("QHSE", "c:ia", roles), { role: "AUDITOR", customRoleId: "ia", label: "Interne auditor" });
  assert.equal(previewRole("QHSE", "QHSE", roles), null);
  assert.equal(previewRole("QHSE", "c:weg", roles), null);
  assert.equal(previewRole("QHSE", "", roles), null);
  assert.equal(previewRole("MIDDENKADER", "DIRECTIE", roles), null, "een cookie geeft niemand anders rechten");
  assert.equal(previewRole("DIRECTIE", "AUDITOR", roles), null);
});
