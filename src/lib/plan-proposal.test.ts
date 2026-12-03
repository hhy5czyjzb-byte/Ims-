import { test } from "node:test";
import assert from "node:assert/strict";
import { proposePlan, type ProposalItem } from "./plan-proposal";
import { quarterLabel } from "./audit-program";

const qi = (year: number, q: number) => year * 4 + q - 1;
const labels = (p: ReturnType<typeof proposePlan>, id: string) => p.rows.find((r) => r.id === id)!.quarters.map(quarterLabel);

test("jaarlijks houdt het ritme, eens per cyclus wordt gespreid", () => {
  const items: ProposalItem[] = [
    { id: "S", label: "Systeem", external: false, frequencyMonths: 12, lastDone: qi(2026, 4), fixed: [] },
    { id: "E1", label: "Extern", external: true, frequencyMonths: 12, lastDone: qi(2026, 2), fixed: [] },
    { id: "P1", label: "Proces 1", external: false, frequencyMonths: 36, lastDone: qi(2024, 1), fixed: [] },
    { id: "P2", label: "Proces 2", external: false, frequencyMonths: 36, lastDone: qi(2025, 3), fixed: [] },
    { id: "P3", label: "Proces 3", external: false, frequencyMonths: 36, lastDone: null, fixed: [] },
    { id: "X", label: "Periodiek", external: false, frequencyMonths: null, lastDone: null, fixed: [] },
  ];
  const p = proposePlan(items, 2027, qi(2026, 4));
  assert.deepEqual(labels(p, "S"), ["Q4 2027", "Q4 2028", "Q4 2029"]);
  assert.deepEqual(labels(p, "E1"), ["Q2 2027", "Q2 2028", "Q2 2029"]);
  // P1 was uiterlijk Q1 2027 (te laat-grens): direct; P3 nooit: zo snel mogelijk maar rustiger kwartaal.
  assert.equal(labels(p, "P1")[0], "Q1 2027");
  assert.equal(labels(p, "P3").length, 1);
  assert.notEqual(labels(p, "P3")[0], "Q1 2027");
  // P2 uiterlijk Q3 2028: één keer in de cyclus, niet in een kwartaal dat al bezet is.
  assert.equal(labels(p, "P2").length, 1);
  assert.equal(labels(p, "X").length, 0);
  assert.equal(
    p.load.reduce((a, b) => a + b, 0),
    3 + 3, // S×3, P1, P2, P3 (extern telt niet)
  );
  assert.ok(Math.max(...p.load) <= 2);
});

test("al geplande audits tellen mee en worden niet dubbel gepland", () => {
  const items: ProposalItem[] = [{ id: "S", label: "Systeem", external: false, frequencyMonths: 12, lastDone: qi(2026, 4), fixed: [qi(2027, 3)] }];
  const p = proposePlan(items, 2027, qi(2026, 4));
  assert.deepEqual(labels(p, "S"), ["Q3 2028", "Q3 2029"]);
  assert.deepEqual(p.rows[0].kept.map(quarterLabel), ["Q3 2027"]);
});
