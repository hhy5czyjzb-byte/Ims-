import { test } from "node:test";
import assert from "node:assert/strict";
import { bulkPlan, bulkSummary, isEmptyChange, type BulkAction } from "./action-bulk";

const base: BulkAction = {
  id: "a",
  number: 1,
  kind: "TASK",
  status: "OPEN",
  priority: "MEDIUM",
  ownerId: null,
  ownerText: null,
  deadline: null,
  rootCause: null,
  completedAt: null,
};
const now = new Date("2026-12-04T10:00:00Z");

test("bulkPlan: eigenaar, deadline, status en prioriteit", () => {
  const actions: BulkAction[] = [
    { ...base, id: "a", number: 1, ownerText: "QHSE" },
    { ...base, id: "b", number: 2, ownerId: "u1", deadline: new Date("2027-01-01") },
  ];
  const plan = bulkPlan(actions, { ownerId: "u1", deadline: new Date("2027-01-01"), status: "DONE", priority: "HIGH" }, () => true, now);
  assert.deepEqual("data" in plan[0] && plan[0].data, {
    ownerId: "u1",
    ownerText: null,
    deadline: new Date("2027-01-01"),
    status: "DONE",
    completedAt: now,
    priority: "HIGH",
  });
  // b had al deze eigenaar en deadline.
  assert.deepEqual("data" in plan[1] && plan[1].data, { status: "DONE", completedAt: now, priority: "HIGH" });
});

test("bulkPlan: geen eigenaar en deadline weghalen; status terug haalt de gereed-datum weg", () => {
  const plan = bulkPlan(
    [{ ...base, ownerId: "u1", ownerText: "x", deadline: new Date("2027-01-01"), status: "DONE", completedAt: now }],
    { ownerId: null, deadline: null, status: "OPEN" },
    () => true,
  );
  assert.deepEqual("data" in plan[0] && plan[0].data, { ownerId: null, ownerText: null, deadline: null, status: "OPEN", completedAt: null });
});

test("bulkPlan: overslaan zonder recht en corrigerende maatregel zonder oorzaak", () => {
  const plan = bulkPlan(
    [
      { ...base, id: "a", number: 1 },
      { ...base, id: "b", number: 2, kind: "CORRECTIVE" },
      { ...base, id: "c", number: 3, kind: "CORRECTIVE", rootCause: "Instructie ontbrak" },
      { ...base, id: "d", number: 4, status: "DONE" },
    ],
    { status: "DONE" },
    (a) => a.id !== "a",
    now,
  );
  assert.equal("skip" in plan[0] && plan[0].skip, "geen recht");
  assert.equal("skip" in plan[1] && plan[1].skip, "oorzaak nog niet ingevuld");
  assert.ok("data" in plan[2] && plan[2].data.status === "DONE");
  assert.equal(
    bulkSummary(plan),
    "1 actie gewijzigd. 1 ongewijzigd (stond al zo). Overgeslagen (geen recht): #1. Overgeslagen (oorzaak nog niet ingevuld): #2.",
  );
});

test("isEmptyChange", () => {
  assert.equal(isEmptyChange({}), true);
  assert.equal(isEmptyChange({ deadline: null }), false);
});
