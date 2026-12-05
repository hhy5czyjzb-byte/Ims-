import { test } from "node:test";
import assert from "node:assert/strict";
import { coveredEquivalents, equivalentRefs, NORM_EQUIVALENCES } from "./norm-equivalence";

test("NORM_EQUIVALENCES: deel 1 CO2 → ISO 14001, geen CO2-eigen eisen", () => {
  const co2 = NORM_EQUIVALENCES.map((e) => e.clause);
  assert.ok(co2.includes("9.2") && co2.includes("10.2"));
  for (const own of ["4.2", "4.3", "7.2", "7.3b", "7.3c", "9.1.2", "9.1.3", "9.1.4"]) assert.ok(!co2.includes(own), own);
});

test("equivalentRefs: bewijs bij ISO 14001 telt voor de CO2-eis, niet andersom", () => {
  const refs = equivalentRefs([
    {
      code: "ISO 14001",
      requirements: [
        { id: "iso92", clause: "9.2", covered: true },
        { id: "iso93", clause: "9.3", covered: false },
        { id: "iso413", clause: "6.1.3", covered: true, notApplicable: true },
      ],
    },
    {
      code: "CO2-prestatieladder",
      requirements: [
        { id: "co92", clause: "9.2", covered: false },
        { id: "co93", clause: "9.3", covered: true },
        { id: "co44", clause: "4.4", covered: false },
        { id: "co42", clause: "4.2", covered: false },
      ],
    },
  ]);
  assert.deepEqual(refs.get("co92"), [{ id: "iso92", norm: "ISO 14001", clause: "9.2", covered: true }]);
  assert.equal(coveredEquivalents(refs.get("co92")), 1);
  assert.equal(coveredEquivalents(refs.get("co93")), 0);
  assert.equal(refs.get("co44"), undefined); // bron n.v.t.
  assert.equal(refs.get("co42"), undefined);
  assert.equal(refs.get("iso92"), undefined); // één richting
});
