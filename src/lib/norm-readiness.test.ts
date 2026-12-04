import { test } from "node:test";
import assert from "node:assert/strict";
import { matrixRow, normReadiness, readinessAdvice, type EvidenceCounts, type MatrixInput } from "./norm-readiness";
import type { ChecklistHit } from "./audit-plan";

const none: EvidenceCounts = {
  documents: 0,
  processes: 0,
  processSteps: 0,
  risks: 0,
  legalRequirements: 0,
  environmentalAspects: 0,
  objectives: 0,
  contextLinks: 0,
  evidenceSources: 0,
};
const audit = (id: string, status: ChecklistHit["audit"]["status"], date: string): ChecklistHit["audit"] => ({
  id,
  number: 1,
  status,
  plannedDate: new Date(date),
  completedDate: status === "COMPLETED" ? new Date(date) : null,
});
const input = (over: Partial<MatrixInput>): MatrixInput => ({ id: "r", evidence: none, hits: [], openFindings: [], ...over });

test("matrixRow: bewijs, getoetst in de cyclus, gepland, open bevindingen", () => {
  const r = matrixRow(
    input({
      evidence: { ...none, documents: 2, risks: 1 },
      hits: [
        { result: "CONFORM", audit: audit("a1", "COMPLETED", "2025-05-01") },
        { result: "CONFORM", audit: audit("a2", "COMPLETED", "2026-03-01") },
      ],
    }),
    2026,
  );
  assert.equal(r.evidenceTotal, 3);
  assert.equal(r.assessed, true);
  assert.equal(r.lastAudit?.id, "a2");
  assert.equal(r.gap, false);

  // Te oud (buiten de cyclus 2024–2026) telt niet; een geplande audit wel als 'gepland'.
  const old = matrixRow(
    input({
      hits: [
        { result: "CONFORM", audit: audit("a0", "COMPLETED", "2023-05-01") },
        { result: "NOT_ASSESSED", audit: audit("p1", "PLANNED", "2026-11-01") },
      ],
      openFindings: [{ classification: "MINOR" }, { classification: "OBSERVATION" }],
    }),
    2026,
  );
  assert.equal(old.assessed, false);
  assert.equal(old.planned, true);
  assert.equal(old.plannedAudits[0].id, "p1");
  assert.equal(old.openMinor, 1);
  assert.equal(old.openObservation, 1);
  assert.equal(old.gap, true);
});

test("normReadiness: score en niveau", () => {
  const good = matrixRow(input({ evidence: { ...none, documents: 1 }, hits: [{ result: "CONFORM", audit: audit("a", "COMPLETED", "2026-01-10") }] }), 2026);
  const noEvidence = matrixRow(input({ hits: [{ result: "CONFORM", audit: audit("a", "COMPLETED", "2026-01-10") }] }), 2026);
  // 4 van 5 met bewijs, alles getoetst, geen bevindingen: 0,5·80 + 0,3·100 + 0,2·100 = 90 → audit-ready.
  const r = normReadiness([good, good, good, good, noEvidence]);
  assert.equal(r.evidencePct, 80);
  assert.equal(r.score, 90);
  assert.equal(r.level, "ready");
  // Een open major (ook niet aan een blad-eis): bevindingendeel 75 → score 85, maar nooit audit-ready.
  const m = normReadiness([good, good, good, good, noEvidence], [{ classification: "MAJOR" }]);
  assert.equal(m.findingsScore, 75);
  assert.equal(m.score, 85);
  assert.equal(m.level, "almost");
  assert.deepEqual(readinessAdvice(m), ["1 open major bevinding afhandelen", "bewijs koppelen aan 1 eis"]);
  // Leeg = 0, nog werk.
  assert.equal(normReadiness([]).level, "work");
  // Bevindingendeel niet onder 0.
  assert.equal(normReadiness([good], Array(5).fill({ classification: "MAJOR" })).findingsScore, 0);
});
