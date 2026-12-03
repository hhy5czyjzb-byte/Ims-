import { test } from "node:test";
import assert from "node:assert/strict";
import { clause2026Hint, editionIn, mappedNorm, normEdition, translateClause } from "./norm-versions";

test("norm en editie herkennen", () => {
  assert.equal(mappedNorm("ISO 9001"), "ISO 9001");
  assert.equal(mappedNorm("iso-14001:2015"), "ISO 14001");
  assert.equal(mappedNorm("VCA**"), null);
  assert.equal(editionIn("ISO 9001:2026 (structuur gelijk aan 2015)"), "2026");
  assert.equal(editionIn("ISO 14001:2015"), "2015");
  assert.equal(editionIn("VCA** – vraagnummers VCA 2017/6.0"), null);
  assert.equal(normEdition("2015"), "2015");
  assert.equal(normEdition("2026"), "2026");
  assert.equal(normEdition(null), "2015");
});

test("2026 → 2015", () => {
  assert.deepEqual(translateClause("ISO 14001", "6.1.4", "2026", "2015"), ["6.1.1"]);
  assert.deepEqual(translateClause("ISO 14001", "6.1.5", "2026", "2015"), ["6.1.4"]);
  assert.deepEqual(translateClause("ISO 14001", "6.3", "2026", "2015"), []);
  assert.deepEqual(translateClause("ISO 9001", "10.1", "2026", "2015"), ["10.3"]);
  assert.deepEqual(translateClause("ISO 9001", "10.2", "2026", "2015"), ["10.2"]);
  assert.deepEqual(translateClause("ISO 9001", "7.1.5", "2026", "2015"), ["7.1.5"]);
  assert.deepEqual(translateClause("VCA**", "7.1", "2026", "2015"), ["7.1"]);
});

test("2015 → 2026 en de hint bij een 2015-eis", () => {
  assert.deepEqual(translateClause("ISO 14001", "6.1.4", "2015", "2026"), ["6.1.5"]);
  assert.deepEqual(translateClause("ISO 9001", "10.3", "2015", "2026"), ["10.1"]);
  assert.equal(clause2026Hint("ISO 9001", "10.3", "2015"), "10.1");
  assert.equal(clause2026Hint("ISO 14001", "6.1.1", "2015"), "6.1.1 + 6.1.4");
  assert.equal(clause2026Hint("ISO 9001", "7.2", "2015"), null);
  assert.equal(clause2026Hint("ISO 9001", "10.3", "2026"), null);
  assert.equal(clause2026Hint("VCA**", "1.1", "2015"), null);
});
