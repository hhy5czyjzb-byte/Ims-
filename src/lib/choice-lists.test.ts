import { test } from "node:test";
import assert from "node:assert/strict";
import { CHOICE_LISTS, choicesWithCurrent, isChoiceListKey } from "@/lib/choice-lists";

test("keuzelijsten: unieke sleutels, standaardwaarden zonder dubbele, huidige waarde blijft kiesbaar", () => {
  const keys = CHOICE_LISTS.map((l) => l.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const l of CHOICE_LISTS) assert.equal(new Set(l.defaults.map((d) => d.toLowerCase())).size, l.defaults.length, l.key);
  assert.equal(isChoiceListKey("injury"), true);
  assert.equal(isChoiceListKey("onbekend"), false);
  assert.deepEqual(choicesWithCurrent(["A", "B"], "C"), ["A", "B", "C"]);
  assert.deepEqual(choicesWithCurrent(["A", "B"], "A"), ["A", "B"]);
  assert.deepEqual(choicesWithCurrent(["A"], null), ["A"]);
});
