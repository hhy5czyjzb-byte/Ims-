import { test } from "node:test";
import assert from "node:assert/strict";
import { recurringFindings, type RecFinding } from "./finding-recurrence";

const f = (id: string, req: string, audit: string, date: string, extra: Partial<RecFinding> = {}): RecFinding => ({
  id,
  requirementId: req,
  classification: "MINOR",
  status: "OPEN",
  closedAt: null,
  auditId: audit,
  auditDate: new Date(date),
  ...extra,
});

test("recurringFindings: alleen eisen met bevindingen in meerdere audits", () => {
  const list = [
    f("1", "7.5", "a1", "2025-03-01", { status: "CLOSED", closedAt: new Date("2025-06-01") }),
    f("2", "7.5", "a2", "2026-03-01"),
    f("3", "8.1", "a1", "2025-03-01", { classification: "OBSERVATION" }),
    f("4", "8.1", "a1", "2025-03-01"), // zelfde audit telt één keer
    f("5", "9.2", "a1", "2025-03-01", { classification: "OBSERVATION" }),
    f("6", "9.2", "a3", "2026-05-01", { classification: "MAJOR" }),
  ];
  const r = recurringFindings(list);
  assert.deepEqual(
    r.map((x) => x.requirementId),
    ["7.5", "9.2"],
  );
  assert.equal(r[0].afterClosed, true); // 7.5 kwam terug na afhandeling
  assert.equal(r[1].afterClosed, false);
  assert.equal(r[1].worst, "MAJOR");
  assert.equal(r[1].open, 2);
  assert.equal(recurringFindings(list, 1).length, 3);
});
