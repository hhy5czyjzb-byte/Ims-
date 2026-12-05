import { test } from "node:test";
import assert from "node:assert/strict";
import { co2Trede, co2TredeReason } from "./co2-trede";

test("co2Trede: trede uit het nummer van deel 2", () => {
  assert.equal(co2Trede("1.A.1"), 1);
  assert.equal(co2Trede("2.B.3-1b"), 2);
  assert.equal(co2Trede("3.c.1-P"), 3);
  assert.equal(co2Trede("4.1"), null);
  assert.equal(co2Trede("9.1.2"), null);
  assert.equal(co2Trede("Invalshoek A"), null);
  assert.equal(co2Trede("Deel 2"), null);
});

test("co2TredeReason: alleen boven de gecertificeerde trede", () => {
  assert.equal(co2TredeReason("1.A.1-1"), null);
  assert.equal(co2TredeReason("7.3"), null);
  assert.match(co2TredeReason("2.A.1") ?? "", /trede 2.*trede 1/);
  assert.equal(co2TredeReason("2.A.1", 2), null);
});
