import { test } from "node:test";
import assert from "node:assert/strict";
import { can, canAssessLegal, canEditAction, canEditConsumption, canEditRisk, roleFromGroups } from "./rbac";

const cfg = { qhse: "g-qhse", directie: "g-dir", middenkader: "g-mk" };

test("roleFromGroups: hoogste rol wint", () => {
  assert.equal(roleFromGroups(["g-mk", "g-qhse"], cfg), "QHSE");
  assert.equal(roleFromGroups(["g-mk", "g-dir"], cfg), "DIRECTIE");
  assert.equal(roleFromGroups(["g-mk"], cfg), "MIDDENKADER");
});

test("roleFromGroups: geen passende groep = geen toegang", () => {
  assert.equal(roleFromGroups(["iets-anders"], cfg), null);
  assert.equal(roleFromGroups([], cfg), null);
  assert.equal(roleFromGroups(undefined, cfg), null);
  assert.equal(roleFromGroups(["g-qhse"], {}), null);
});

test("can: alleen QHSE beheert normen", () => {
  assert.equal(can("QHSE", "norms.edit"), true);
  assert.equal(can("DIRECTIE", "norms.edit"), false);
  assert.equal(can("MIDDENKADER", "norms.edit"), false);
  assert.equal(can(null, "actions.create"), false);
});

test("canEditAction: eigenaar of aanmaker, of QHSE", () => {
  const a = { ownerId: "u1", createdById: "u2" };
  assert.equal(canEditAction({ id: "u1", role: "MIDDENKADER" }, a), true);
  assert.equal(canEditAction({ id: "u2", role: "MIDDENKADER" }, a), true);
  assert.equal(canEditAction({ id: "u3", role: "MIDDENKADER" }, a), false);
  assert.equal(canEditAction({ id: "u3", role: "DIRECTIE" }, a), false);
  assert.equal(canEditAction({ id: "u3", role: "QHSE" }, a), true);
});

test("canEditRisk: QHSE altijd, middenkader alleen eigen, directie nooit", () => {
  const r = { ownerId: "u1", createdById: "u2" };
  assert.equal(canEditRisk({ id: "x", role: "QHSE" }, r), true);
  assert.equal(canEditRisk({ id: "u1", role: "MIDDENKADER" }, r), true);
  assert.equal(canEditRisk({ id: "u2", role: "MIDDENKADER" }, r), true);
  assert.equal(canEditRisk({ id: "u3", role: "MIDDENKADER" }, r), false);
  assert.equal(canEditRisk({ id: "u1", role: "DIRECTIE" }, r), false);
});

test("canAssessLegal: QHSE altijd, middenkader alleen als eigenaar, directie niet", () => {
  assert.equal(canAssessLegal({ id: "x", role: "QHSE" }, { ownerId: null }), true);
  assert.equal(canAssessLegal({ id: "u1", role: "MIDDENKADER" }, { ownerId: "u1" }), true);
  assert.equal(canAssessLegal({ id: "u2", role: "MIDDENKADER" }, { ownerId: "u1" }), false);
  assert.equal(canAssessLegal({ id: "u1", role: "DIRECTIE" }, { ownerId: "u1" }), false);
});

test("canEditConsumption: QHSE altijd, middenkader eigen invoer, directie niet", () => {
  assert.equal(canEditConsumption({ id: "x", role: "QHSE" }, { createdById: "u1" }), true);
  assert.equal(canEditConsumption({ id: "u1", role: "MIDDENKADER" }, { createdById: "u1" }), true);
  assert.equal(canEditConsumption({ id: "u2", role: "MIDDENKADER" }, { createdById: "u1" }), false);
  assert.equal(canEditConsumption({ id: "u1", role: "DIRECTIE" }, { createdById: "u1" }), false);
});

test("auditor: alles lezen, niets wijzigen (ook niet als eigenaar)", () => {
  const auditor = { id: "a", role: "AUDITOR" as const };
  assert.equal(can("AUDITOR", "auditlog.view"), true);
  for (const p of ["actions.create", "reports.create", "risks.create", "co2.enter", "masterdata.edit", "legal.edit"] as const)
    assert.equal(can("AUDITOR", p), false, p);
  assert.equal(canEditAction(auditor, { ownerId: "a", createdById: "a" }), false);
  assert.equal(canEditRisk(auditor, { ownerId: "a", createdById: "a" }), false);
  assert.equal(canAssessLegal(auditor, { ownerId: "a" }), false);
  assert.equal(canEditConsumption(auditor, { createdById: "a" }), false);
  assert.equal(roleFromGroups(["g-aud"], { auditor: "g-aud" }), "AUDITOR");
  assert.equal(roleFromGroups(["g-aud", "g-mk"], { auditor: "g-aud", middenkader: "g-mk" }), "MIDDENKADER");
});

test("leveranciersbeoordeling: beoordelaar vult eigen concept in, QHSE tot vrijgeven, vrijgegeven alleen-lezen", async () => {
  const { canFillSupplierEvaluation } = await import("./rbac");
  const ev = { evaluatorId: "u1", status: "DRAFT", roundStatus: "OPEN" };
  assert.equal(canFillSupplierEvaluation({ id: "u1", role: "MIDDENKADER" }, ev), true);
  assert.equal(canFillSupplierEvaluation({ id: "u2", role: "MIDDENKADER" }, ev), false);
  assert.equal(canFillSupplierEvaluation({ id: "u1", role: "MIDDENKADER" }, { ...ev, status: "SUBMITTED" }), false);
  assert.equal(canFillSupplierEvaluation({ id: "q", role: "QHSE" }, { ...ev, status: "SUBMITTED" }), true);
  assert.equal(canFillSupplierEvaluation({ id: "q", role: "QHSE" }, { ...ev, status: "RELEASED" }), false);
  assert.equal(canFillSupplierEvaluation({ id: "q", role: "QHSE" }, { ...ev, roundStatus: "CLOSED" }), false);
  assert.equal(canFillSupplierEvaluation({ id: "u1", role: "AUDITOR" }, ev), false);
});
