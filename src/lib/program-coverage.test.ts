import { test } from "node:test";
import assert from "node:assert/strict";
import { compareClause, coverageTotals, descendantMap } from "./program-coverage";
import { timesPerCycle, weakestUnit } from "./audit-program";

test("descendantMap: eis zelf plus alle onderliggende", () => {
  const m = descendantMap([
    { id: "9", parentId: null },
    { id: "9.1", parentId: "9" },
    { id: "9.1.1", parentId: "9.1" },
    { id: "9.2", parentId: "9" },
  ]);
  assert.deepEqual([...m.get("9.1")!].sort(), ["9.1", "9.1.1"]);
  assert.equal(m.get("9")!.size, 4);
  assert.deepEqual([...m.get("9.2")!], ["9.2"]);
});

test("coverageTotals telt getoetst, gedekt, gaten en jaarlijks", () => {
  const t = coverageTotals([
    { executed: 2, planned: 3, yearly: true },
    { executed: 0, planned: 1, yearly: false },
    { executed: 0, planned: 0, yearly: false },
  ]);
  assert.deepEqual(t, { total: 3, executed: 1, notExecuted: 2, planned: 2, gaps: 1, yearly: 1, pctExecuted: 33, pctPlanned: 67 });
});

test("compareClause sorteert op nummer", () => {
  assert.deepEqual(["10.1", "4.10", "4.2", "4", "11.2"].sort(compareClause), ["4", "4.2", "4.10", "10.1", "11.2"]);
});

test("timesPerCycle en weakestUnit", () => {
  assert.equal(timesPerCycle(12), 3);
  assert.equal(timesPerCycle(36), 1);
  assert.equal(timesPerCycle(null), 1);
  assert.equal(weakestUnit([]), undefined);
  assert.equal(weakestUnit([{ last: { year: 2025, quarter: 1 } }, { last: null }]), null);
  const w = weakestUnit([
    { name: "a", last: { year: 2025, quarter: 3 } },
    { name: "b", last: { year: 2023, quarter: 2 } },
  ]);
  assert.equal(w?.unit.name, "b");
});
