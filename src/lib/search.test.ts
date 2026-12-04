import { test } from "node:test";
import assert from "node:assert/strict";
import { highlightParts, parseCode, searchTerms, snippet, termsWhere } from "./search";

test("searchTerms: woorden en zinsdelen tussen aanhalingstekens", () => {
  assert.deepEqual(searchTerms('  asbest "veilig werken" asbest '), ["asbest", "veilig werken"]);
  assert.deepEqual(searchTerms(""), []);
});

test("parseCode herkent de codes van de app", () => {
  assert.deepEqual(parseCode("#12"), { kind: "action", number: 12 });
  assert.deepEqual(parseCode("r-003"), { kind: "risk", number: 3, riskType: "RISK" });
  assert.deepEqual(parseCode("K-012"), { kind: "risk", number: 12, riskType: "OPPORTUNITY" });
  assert.deepEqual(parseCode("W-001"), { kind: "legal", number: 1 });
  assert.deepEqual(parseCode("M-004"), { kind: "report", number: 4 });
  assert.deepEqual(parseCode("AU-002"), { kind: "audit", number: 2 });
  assert.deepEqual(parseCode("AU-002/3"), { kind: "finding", number: 2, sub: 3 });
  assert.deepEqual(parseCode("MA-010"), { kind: "aspect", number: 10 });
  assert.deepEqual(parseCode("D-002"), { kind: "objective", number: 2 });
  assert.equal(parseCode("asbest"), null);
  assert.equal(parseCode("R01"), null, "eigen nummers zoeken via de tekst (externalRef)");
});

test("termsWhere: elk woord in een van de velden, ook geneste velden", () => {
  assert.deepEqual(termsWhere(["a"], ["title", "audit.title"]), {
    AND: [{ OR: [{ title: { contains: "a", mode: "insensitive" } }, { audit: { title: { contains: "a", mode: "insensitive" } } }] }],
  });
});

test("snippet en highlightParts", () => {
  const long = `${"x ".repeat(100)}hier staat **asbest** in de tekst ${"y ".repeat(100)}`;
  const s = snippet(long, ["asbest"], 60);
  assert.ok(s.includes("asbest") && s.startsWith("…") && s.endsWith("…"));
  assert.ok(!s.includes("**"));
  assert.equal(snippet("kort", ["x"]), "kort");
  assert.deepEqual(highlightParts("Asbest en meer asbest", ["asbest"]), [
    { text: "Asbest", hit: true },
    { text: " en meer ", hit: false },
    { text: "asbest", hit: true },
  ]);
  assert.deepEqual(highlightParts("a+b", ["+"]), [
    { text: "a", hit: false },
    { text: "+", hit: true },
    { text: "b", hit: false },
  ]);
});
