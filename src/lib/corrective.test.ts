import { test } from "node:test";
import assert from "node:assert/strict";
import { findingCloseProblems, findingRootCauses, rootCauseProblem } from "@/lib/corrective";
import { smartCheck } from "@/lib/objectives";

test("oorzaak verplicht om een corrigerende maatregel op Gereed te zetten, niet bij aanmaken of andere acties", () => {
  assert.equal(rootCauseProblem("CORRECTIVE", null, "OPEN"), null);
  assert.equal(rootCauseProblem("CORRECTIVE", null, "IN_PROGRESS"), null);
  assert.ok(rootCauseProblem("CORRECTIVE", null, "DONE"));
  assert.ok(rootCauseProblem("CORRECTIVE", null));
  assert.ok(rootCauseProblem("CORRECTIVE", "  "));
  assert.equal(rootCauseProblem("CORRECTIVE", "Werkinstructie ontbrak"), null);
  assert.equal(rootCauseProblem("CORRECTION", null), null);
  assert.equal(rootCauseProblem("TASK", null), null);
  assert.equal(rootCauseProblem("IMPROVEMENT", null), null);
});

test("bevinding afhandelen: major/minor vraagt een corrigerende maatregel mét oorzaak (bij de actie)", () => {
  const base = {
    classification: "MINOR" as const,
    rootCause: null,
    actions: [{ status: "DONE", kind: "CORRECTIVE" as const, rootCause: "Werkinstructie ontbrak" }],
  };
  assert.deepEqual(findingCloseProblems(base), []);
  assert.deepEqual(findingRootCauses(base), ["Werkinstructie ontbrak"]);
  // oorzaak niet bij de actie en niet bij de bevinding
  assert.match(findingCloseProblems({ ...base, actions: [{ status: "DONE", kind: "CORRECTIVE", rootCause: null }] })[0], /oorzaak/);
  // een oorzaak die vroeger bij de bevinding is ingevuld telt ook
  assert.deepEqual(findingCloseProblems({ ...base, rootCause: "Oud", actions: [{ status: "DONE", kind: "CORRECTIVE", rootCause: null }] }), []);
  assert.equal(findingCloseProblems({ ...base, actions: [{ status: "DONE", kind: "CORRECTION", rootCause: null }] }).length, 1);
  assert.equal(findingCloseProblems({ ...base, actions: [{ status: "OPEN", kind: "CORRECTIVE", rootCause: "x" }] }).length, 1);
  assert.equal(findingCloseProblems({ ...base, actions: [{ status: "CANCELLED", kind: "CORRECTIVE", rootCause: "x" }] }).length, 1);
  // observatie: geen oorzaak of corrigerende maatregel nodig
  assert.deepEqual(findingCloseProblems({ classification: "OBSERVATION", rootCause: null, actions: [] }), []);
});

test("smartCheck: alle vijf letters nodig", () => {
  const full = {
    title: "Minder ongevallen",
    description: "IF omlaag door WPI's",
    indicator: "IF",
    targetText: "≤ 3,8",
    ownerText: "QHSE-manager",
    acceptance: "Vastgesteld in de directiebeoordeling",
    feasibility: "2025 was al 2,24",
    deadline: new Date("2027-12-31"),
  };
  assert.equal(smartCheck(full).ok, true);
  const noT = smartCheck({ ...full, deadline: null });
  assert.equal(noT.ok, false);
  assert.equal(noT.letters.T, false);
  assert.equal(smartCheck({ ...full, deadline: null, termText: "Per kwartaal" }).ok, true);
  assert.equal(smartCheck({ ...full, targetText: "", targetValue: 3.8 }).letters.M, true);
  assert.equal(smartCheck({ ...full, feasibility: "" }).letters.R, false);
  // Acceptabel = draagvlak (afgestemd met), niet de eigenaar; de eigenaar hoort bij Specifiek (wie).
  assert.equal(smartCheck({ ...full, acceptance: "" }).letters.A, false);
  assert.equal(smartCheck({ ...full, ownerText: null }).letters.A, true);
  assert.equal(smartCheck({ ...full, ownerText: null }).letters.S, false);
  assert.equal(smartCheck({ ...full, description: "" }).letters.S, false);
});
