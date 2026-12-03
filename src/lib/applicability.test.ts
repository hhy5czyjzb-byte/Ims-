import { test } from "node:test";
import assert from "node:assert/strict";
import { notApplicableReason, notApplicableSet } from "./applicability";

const reqs = [
  { id: "8", parentId: null, clause: "8", notApplicable: false, notApplicableReason: null },
  { id: "8.3", parentId: "8", clause: "8.3", notApplicable: true, notApplicableReason: "Geen ontwerp en ontwikkeling" },
  { id: "8.3.1", parentId: "8.3", clause: "8.3.1", notApplicable: false, notApplicableReason: null },
  { id: "8.3.1.x", parentId: "8.3.1", clause: "8.3.1.x", notApplicable: false, notApplicableReason: null },
  { id: "8.4", parentId: "8", clause: "8.4", notApplicable: false, notApplicableReason: null },
];

test("niet van toepassing geldt ook voor onderliggende eisen", () => {
  assert.deepEqual([...notApplicableSet(reqs)].sort(), ["8.3", "8.3.1", "8.3.1.x"]);
});

test("reden van de eis zelf of van de bovenliggende eis", () => {
  assert.equal(notApplicableReason(reqs, "8.3"), "Geen ontwerp en ontwikkeling");
  assert.equal(notApplicableReason(reqs, "8.3.1.x"), "Via 8.3: Geen ontwerp en ontwikkeling");
  assert.equal(notApplicableReason(reqs, "8.4"), null);
});

test("kringverwijzing loopt niet vast", () => {
  const loop = [
    { id: "a", parentId: "b", notApplicable: false },
    { id: "b", parentId: "a", notApplicable: false },
  ];
  assert.equal(notApplicableSet(loop).size, 0);
});
