import { test } from "node:test";
import assert from "node:assert/strict";
import { anyOf, enumValues, filterValues, hasValue, joinFilter } from "./filter-values";

test("filterValues: één, meerdere, herhaald en leeg", () => {
  assert.deepEqual(filterValues("A"), ["A"]);
  assert.deepEqual(filterValues("A|B| A |"), ["A", "B"]);
  assert.deepEqual(filterValues(["A", "B|C"]), ["A", "B", "C"]);
  assert.deepEqual(filterValues(""), []);
  assert.deepEqual(filterValues(undefined), []);
  assert.equal(joinFilter(["A", "B"]), "A|B");
  assert.equal(hasValue("A|B", "B"), true);
});

test("enumValues en anyOf", () => {
  assert.deepEqual(enumValues("OPEN|FOUT|DONE", { OPEN: 1, DONE: 2 }), ["OPEN", "DONE"]);
  assert.deepEqual(enumValues("x|y", ["y"] as const), ["y"]);
  assert.equal(anyOf([]), null);
  assert.deepEqual(anyOf([{ a: 1 }, null]), { a: 1 });
  assert.deepEqual(anyOf([{ a: 1 }, { b: 2 }]), { OR: [{ a: 1 }, { b: 2 }] });
});
