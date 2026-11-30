import { test } from "node:test";
import assert from "node:assert/strict";
import { filterFindings, findingWhere } from "@/lib/finding-filters";

const f = (status: string, classification: string, requirementId: string | null, description: string, clause = "4.1", title = "Context") => ({
  status,
  classification,
  requirementId,
  description,
  requirement: requirementId ? { clause, title } : null,
});
const list = [
  f("OPEN", "MINOR", "r1", "Omvang niet bepaald", "4.2", "Omvang"),
  f("CLOSED", "OBSERVATION", "r2", "Beleid", "5.2"),
  f("OPEN", "OBSERVATION", null, "Algemeen"),
];

test("bevindingen filteren op status, classificatie, normeis en tekst", () => {
  assert.equal(filterFindings(list, {}).length, 3, "op de auditpagina standaard alles");
  assert.equal(filterFindings(list, { status: "lopend" }).length, 2);
  assert.equal(filterFindings(list, { status: "CLOSED" }).length, 1);
  assert.equal(filterFindings(list, { klasse: "OBSERVATION" }).length, 2);
  assert.equal(filterFindings(list, { eis: "r1" })[0].description, "Omvang niet bepaald");
  assert.equal(filterFindings(list, { q: "4.2" }).length, 1);
  assert.equal(filterFindings(list, { q: "omvang" }).length, 1);
  assert.equal(filterFindings(list, { status: "lopend", klasse: "OBSERVATION" }).length, 1);
});

test("databasefilter: standaard open, combinaties in AND, onbekende classificatie genegeerd", () => {
  assert.deepEqual(findingWhere({}), { AND: [{ status: "OPEN" }] });
  assert.deepEqual(findingWhere({ status: "alle" }), {});
  const w = findingWhere({ status: "CLOSED", klasse: "MAJOR", norm: "n1", eis: "r1" }) as { AND: unknown[] };
  assert.equal(w.AND.length, 4);
  assert.deepEqual(findingWhere({ status: "alle", klasse: "ONZIN" }), {});
});
