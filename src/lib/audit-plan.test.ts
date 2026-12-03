import { test } from "node:test";
import assert from "node:assert/strict";
import { auditCode, coverageGaps, coveredHits, cycleCell, cycleSummary, findingCode, type ChecklistHit } from "./audit-plan";

const hit = (status: ChecklistHit["audit"]["status"], date: string, result: ChecklistHit["result"] = "CONFORM", id = "a1"): ChecklistHit => ({
  result,
  audit: { id, number: 1, status, plannedDate: new Date(date), completedDate: status === "COMPLETED" ? new Date(date) : null },
});

test("codes", () => {
  assert.equal(auditCode(7), "AU-007");
  assert.equal(findingCode(7, 2), "AU-007/2");
});

test("cycleCell: getoetst, gepland, niet afgedekt", () => {
  assert.equal(cycleCell([hit("COMPLETED", "2026-03-01")], 2026).state, "assessed");
  assert.equal(cycleCell([hit("PLANNED", "2026-09-01", "NOT_ASSESSED")], 2026).state, "planned");
  assert.equal(cycleCell([hit("COMPLETED", "2026-03-01", "NOT_ASSESSED")], 2026).state, "planned");
  assert.equal(cycleCell([hit("COMPLETED", "2025-03-01")], 2026).state, "none");
  assert.equal(cycleCell([hit("CANCELLED", "2026-03-01")], 2026).state, "none");
});

test("cycleCell: afgerond wint van gepland in hetzelfde jaar", () => {
  const c = cycleCell([hit("PLANNED", "2026-10-01", "NOT_ASSESSED", "a2"), hit("COMPLETED", "2026-02-01", "FINDING", "a1")], 2026);
  assert.equal(c.state, "assessed");
  assert.deepEqual(
    c.audits.map((a) => a.id),
    ["a1"],
  );
});

test("coveredHits: paragraaf uit het rapport telt als getoetst bij een afgeronde audit", () => {
  const done = hit("COMPLETED", "2025-05-02").audit;
  const future = { ...hit("PLANNED", "2027-05-01").audit, id: "a2" };
  assert.equal(cycleCell(coveredHits([done]), 2025).state, "assessed");
  assert.equal(cycleCell(coveredHits([future]), 2027).state, "planned");
  assert.equal(cycleCell(coveredHits([done]), 2026).state, "none");
});

test("cycleCell: projectie (P) uit het auditprogramma telt als gepland", () => {
  const marks = [
    { code: "S", year: 2027, quarter: 2 },
    { code: "P1", year: 2027, quarter: 1 },
    { code: "S", year: 2027, quarter: 2 },
    { code: "S", year: 2028, quarter: 2 },
  ];
  const c = cycleCell([], 2027, marks);
  assert.equal(c.state, "planned");
  assert.deepEqual(
    c.marks.map((m) => `${m.code} Q${m.quarter}`),
    ["P1 Q1", "S Q2"],
  );
  assert.equal(cycleCell([], 2029, marks).state, "none");
  // een afgeronde audit in hetzelfde jaar wint van de projectie
  assert.equal(cycleCell([hit("COMPLETED", "2027-03-01")], 2027, marks).state, "assessed");
});

test("cycleSummary telt projecties mee als gepland", () => {
  const s = cycleSummary([[hit("COMPLETED", "2025-05-01")], [], []], 2025, [[], [{ code: "S", year: 2027, quarter: 2 }], []]);
  assert.deepEqual({ ...s, pct: Math.round(s.pct) }, { total: 3, assessed: 1, planned: 1, uncovered: 1, pct: 33 });
});

test("cycleSummary telt per eis over 3 jaar", () => {
  const s = cycleSummary([[hit("COMPLETED", "2027-05-01")], [hit("PLANNED", "2028-05-01", "NOT_ASSESSED")], [], [hit("COMPLETED", "2029-05-01")]], 2026);
  assert.deepEqual({ ...s, pct: Math.round(s.pct) }, { total: 4, assessed: 1, planned: 1, uncovered: 2, pct: 25 });
});

test("coverageGaps: eisen die in de cyclus nergens getoetst of elders gepland zijn", () => {
  const leaves = [
    { id: "getoetst", hits: [hit("COMPLETED", "2025-05-01", "CONFORM", "x")] },
    { id: "elders-gepland", hits: [hit("PLANNED", "2027-05-01", "NOT_ASSESSED", "y")] },
    { id: "alleen-in-deze-audit", hits: [hit("PLANNED", "2027-05-01", "NOT_ASSESSED", "eigen")] },
    { id: "te-oud", hits: [hit("COMPLETED", "2023-05-01", "CONFORM", "z")] },
    { id: "nooit", hits: [] },
  ];
  assert.deepEqual(coverageGaps(leaves, [2025, 2026, 2027], "eigen"), ["alleen-in-deze-audit", "te-oud", "nooit"]);
});
