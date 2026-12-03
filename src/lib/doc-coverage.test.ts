import { test } from "node:test";
import assert from "node:assert/strict";
import { matchRefs, normForRef } from "./doc-coverage";

const norms = [
  { id: "n9", code: "ISO 9001" },
  { id: "n14", code: "ISO 14001" },
  { id: "nv", code: "VCA**" },
  { id: "nc", code: "CO2-prestatieladder" },
];
const reqs = [
  { id: "9-7", normId: "n9", clause: "7", parentId: null },
  { id: "9-7.1", normId: "n9", clause: "7.1", parentId: "9-7" },
  { id: "9-7.1.1", normId: "n9", clause: "7.1.1", parentId: "9-7.1" },
  { id: "9-7.1.5", normId: "n9", clause: "7.1.5", parentId: "9-7.1" },
  { id: "9-7.2", normId: "n9", clause: "7.2", parentId: "9-7" },
  { id: "9-8.5", normId: "n9", clause: "8.5", parentId: null },
  { id: "14-7.2", normId: "n14", clause: "7.2", parentId: null },
  { id: "v-2.1", normId: "nv", clause: "2.1", parentId: null },
];

test("norm bij een referentiekolom", () => {
  assert.equal(normForRef("ISO 9001", norms)?.id, "n9");
  assert.equal(normForRef("ISO 14001", norms)?.id, "n14");
  assert.equal(normForRef("VCA", norms)?.id, "nv");
  assert.equal(normForRef("ISO 9001", [{ id: "x", code: "ISO-9001:2015" }])?.id, "x");
});

test("paragrafen koppelen: exact, met onderliggende eisen, bovenliggende als het nummer ontbreekt", () => {
  const r = matchRefs(
    [
      { norm: "ISO 9001", clause: "7.2" },
      { norm: "ISO 9001", clause: "7.1" },
      { norm: "ISO 9001", clause: "8.5.2" },
      { norm: "ISO 14001", clause: "7.2" },
      { norm: "VCA", clause: "2.1" },
      { norm: "VCA", clause: "11.2" },
    ],
    norms,
    reqs,
  );
  assert.deepEqual(r.matched[0].ids, ["9-7.2"]);
  assert.deepEqual(r.matched[1].ids, ["9-7.1", "9-7.1.1", "9-7.1.5"]);
  assert.deepEqual(r.matched[2].ids, ["9-8.5"]);
  assert.deepEqual(r.matched[3].ids, ["14-7.2"]);
  assert.deepEqual(r.matched[4].ids, ["v-2.1"]);
  assert.deepEqual(r.missing, [{ norm: "VCA", clause: "11.2" }]);
  assert.deepEqual(r.normIds.sort(), ["n14", "n9", "nv"]);
});

test("hoofdstuk telt voor alle onderliggende eisen", () => {
  const r = matchRefs([{ norm: "ISO 9001", clause: "7" }], norms, reqs);
  assert.deepEqual(r.matched[0].ids, ["9-7", "9-7.1", "9-7.1.1", "9-7.1.5", "9-7.2"]);
});
