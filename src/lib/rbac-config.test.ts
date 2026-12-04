import { test } from "node:test";
import assert from "node:assert/strict";
import { can, canAssessLegal, canEditRisk, hiddenModulesFor, PERMISSIONS, roleKeyOf, setEffectiveRbac, type Permission } from "./rbac";
import {
  BUILTIN_ROLES,
  copyRoleSettings,
  removeRoleSettings,
  roleDefs,
  describeChanges,
  effectiveTable,
  MODULES,
  moduleForPath,
  parseRbacSettings,
  pathVisible,
  PERMISSION_INFO,
  permissionEditable,
  rolesFor,
  settingsFromForm,
} from "./rbac-config";

const none = { grants: {}, hidden: {} };

test("elk recht hoort bij precies één onderdeel", () => {
  const all = MODULES.flatMap((m) => m.permissions);
  assert.equal(new Set(all).size, all.length, "dubbel");
  assert.deepEqual([...all].sort(), (Object.keys(PERMISSIONS) as Permission[]).sort());
  assert.equal(new Set(MODULES.map((m) => m.key)).size, MODULES.length);
});

test("zonder aanpassingen = de standaardtabel", () => {
  const t = effectiveTable(none);
  for (const p of Object.keys(PERMISSIONS) as Permission[]) assert.deepEqual([...t[p]].sort(), [...PERMISSIONS[p]].sort(), p);
});

test("vaste regels: QHSE altijd, auditor alleen leesrechten, locked niet in te stellen", () => {
  const s = parseRbacSettings(
    JSON.stringify({ grants: { "norms.edit": ["AUDITOR", "DIRECTIE"], "rbac.manage": ["DIRECTIE"], "auditlog.view": ["DIRECTIE"] } }),
  );
  assert.deepEqual(rolesFor(s, "norms.edit"), ["QHSE", "DIRECTIE"]);
  assert.deepEqual(rolesFor(s, "rbac.manage"), ["QHSE"]);
  assert.deepEqual(rolesFor(s, "auditlog.view"), ["QHSE", "DIRECTIE"]);
  const role = (key: string) => BUILTIN_ROLES.find((r) => r.key === key)!;
  assert.equal(permissionEditable("auditlog.view", role("AUDITOR")), true);
  assert.equal(permissionEditable("legal.edit", role("AUDITOR")), false);
  assert.equal(permissionEditable("legal.edit", role("QHSE")), false);
  assert.equal(PERMISSION_INFO["rbac.manage"].locked, true);
});

test("parseRbacSettings: onzin en onbekende sleutels vallen weg; QHSE kan niets verborgen worden", () => {
  assert.deepEqual(parseRbacSettings("{kapot"), none);
  const s = parseRbacSettings(JSON.stringify({ grants: { "bestaat.niet": ["QHSE"] }, hidden: { QHSE: ["co2"], AUDITOR: ["co2", "dashboard", "x"] } }));
  assert.deepEqual(s, { grants: {}, hidden: { AUDITOR: ["co2"] } });
});

test("moduleForPath en pathVisible", () => {
  assert.equal(moduleForPath("/co2/rapportage?concept=1")?.key, "co2");
  assert.equal(moduleForPath("/wetgeving/vestigingen/abc")?.key, "wetgeving");
  assert.equal(moduleForPath("/beheer/logboek")?.key, "beheer");
  assert.equal(moduleForPath("/"), undefined);
  assert.equal(moduleForPath("/co2x"), undefined);
  assert.equal(pathVisible(["co2"], "/co2/verbruik"), false);
  assert.equal(pathVisible(["co2"], "/acties/1"), true);
  assert.equal(pathVisible([], "/co2"), true);
});

test("settingsFromForm bewaart alleen afwijkingen; describeChanges", () => {
  // Alle standaardvinkjes aan + alle onderdelen tonen = geen afwijkingen.
  const checked = new Set<string>();
  for (const p of Object.keys(PERMISSIONS) as Permission[]) for (const r of PERMISSIONS[p]) checked.add(`perm:${p}:${r}`);
  for (const m of MODULES) for (const r of ["DIRECTIE", "MIDDENKADER", "AUDITOR"]) checked.add(`mod:${m.key}:${r}`);
  assert.deepEqual(settingsFromForm(checked), none);

  checked.delete("mod:co2:AUDITOR");
  checked.delete("perm:legal.assessOwn:MIDDENKADER");
  checked.add("perm:risks.create:DIRECTIE");
  checked.add("perm:legal.edit:AUDITOR"); // telt niet: auditor kan geen wijzigrecht krijgen
  const s = settingsFromForm(checked);
  assert.deepEqual(s.hidden, { AUDITOR: ["co2"] });
  assert.deepEqual(s.grants, { "risks.create": ["QHSE", "DIRECTIE", "MIDDENKADER"], "legal.assessOwn": ["QHSE"] });
  const lines = describeChanges(none, s);
  assert.equal(lines.length, 3);
  assert.ok(lines.some((l) => l.includes("CO2-prestatieladder — Auditor: niet tonen")));
});

test("can() en hiddenModulesFor() volgen de ingestelde rechten", () => {
  const s = settingsFromForm(new Set(["perm:legal.edit:DIRECTIE"]));
  try {
    setEffectiveRbac(effectiveTable(s), s.hidden);
    assert.equal(can("DIRECTIE", "legal.edit"), true);
    assert.equal(can("MIDDENKADER", "actions.create"), false);
    assert.equal(can("QHSE", "actions.create"), true);
    assert.equal(canAssessLegal({ id: "u", role: "MIDDENKADER" }, { ownerId: "u" }), false);
    assert.ok(hiddenModulesFor("AUDITOR").includes("co2"));
    assert.deepEqual(hiddenModulesFor("QHSE"), []);
  } finally {
    setEffectiveRbac(PERMISSIONS, {});
  }
  assert.equal(can("MIDDENKADER", "actions.create"), true);
});

test("eigen rollen: kopiëren van een rol, eigen rechten, alleen lezen, verwijderen", () => {
  const roles = roleDefs([
    { id: "pl", name: "Projectleider", readOnly: false },
    { id: "ia", name: "Interne auditor", readOnly: true },
  ]);
  const pl = roles.find((r) => r.id === "pl")!;
  const ia = roles.find((r) => r.id === "ia")!;
  // Projectleider begint met de rechten van middenkader, de interne auditor met die van middenkader maar alleen lezen.
  let s = copyRoleSettings(
    none,
    roles.find((r) => r.key === "MIDDENKADER"),
    pl,
    roles,
  );
  s = copyRoleSettings(
    s,
    roles.find((r) => r.key === "MIDDENKADER"),
    ia,
    roles,
  );
  assert.ok(rolesFor(s, "risks.create", roles).includes("c:pl"));
  assert.ok(!rolesFor(s, "risks.create", roles).includes("c:ia"));
  assert.ok(!rolesFor(s, "norms.edit", roles).includes("c:pl"));
  assert.deepEqual(rolesFor(s, "risks.create", BUILTIN_ROLES), ["QHSE", "MIDDENKADER"], "vaste rollen ongewijzigd");

  // Rechten van de eigen rol gelden via can() voor een gebruiker met die rol.
  try {
    setEffectiveRbac(effectiveTable(s, roles), s.hidden, ["pl", "ia"]);
    const plUser = { id: "u1", role: "MIDDENKADER" as const, customRoleId: "pl" };
    assert.equal(roleKeyOf(plUser), "c:pl");
    assert.equal(can(plUser, "risks.create"), true);
    assert.equal(canEditRisk(plUser, { ownerId: "u1", createdById: null }), true);
    assert.equal(can({ role: "QHSE", customRoleId: "pl" }, "norms.edit"), true, "QHSE gaat voor");
    // Verwijderde/onbekende eigen rol = de basisrol.
    assert.equal(roleKeyOf({ role: "DIRECTIE", customRoleId: "weg" }), "DIRECTIE");
  } finally {
    setEffectiveRbac(PERMISSIONS, {});
  }

  // Verwijderen haalt de sleutel overal weg.
  const r = removeRoleSettings(s, "c:pl");
  assert.ok(!Object.values(r.grants).some((k) => k?.includes("c:pl")));
  assert.ok(!("c:pl" in r.hidden));
  // Beginnen met niets: geen rechten, wel alle onderdelen zien.
  const empty = copyRoleSettings(none, undefined, pl, roles);
  assert.equal(rolesFor(empty, "actions.create", roles).includes("c:pl"), false);
  assert.equal(empty.hidden["c:pl"], undefined);
});
