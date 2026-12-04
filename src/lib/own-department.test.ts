import { test } from "node:test";
import assert from "node:assert/strict";
import { disciplineIdWhere, disciplinesRelationWhere, withOwnDepartment } from "./own-department";

test("withOwnDepartment: alleen als het filter ontbreekt", () => {
  assert.deepEqual(withOwnDepartment<{ status?: string; discipline?: string }>({ status: "OPEN" }, ["infra", "beton"]), {
    sp: { status: "OPEN", discipline: "infra|beton|groep" },
    own: { applied: true, ids: ["infra", "beton"] },
  });
  // Zelf gekozen of leeg gemaakt: niet overschrijven.
  assert.equal(withOwnDepartment({ discipline: "prefab" }, ["infra"]).sp.discipline, "prefab");
  assert.equal(withOwnDepartment({ discipline: "" }, ["infra"]).own.applied, false);
  // "Alles tonen".
  assert.deepEqual(withOwnDepartment({ discipline: "alle" }, ["infra"]), { sp: { discipline: "" }, own: { applied: false, ids: ["infra"] } });
  // Geen eigen afdeling: niets.
  assert.deepEqual(withOwnDepartment({}, []), { sp: {}, own: { applied: false, ids: [] } });
});

test("disciplineIdWhere en disciplinesRelationWhere: 'groep' = zonder bedrijfsonderdeel", () => {
  assert.equal(disciplineIdWhere(undefined), null);
  assert.equal(disciplineIdWhere("alle"), null);
  assert.deepEqual(disciplineIdWhere("a|b"), { disciplineId: { in: ["a", "b"] } });
  assert.deepEqual(disciplineIdWhere("groep"), { disciplineId: null });
  assert.deepEqual(disciplineIdWhere("a|groep"), { OR: [{ disciplineId: { in: ["a"] } }, { disciplineId: null }] });
  assert.deepEqual(disciplinesRelationWhere("a|groep"), { OR: [{ disciplines: { some: { id: { in: ["a"] } } } }, { disciplines: { none: {} } }] });
  assert.deepEqual(disciplinesRelationWhere("groep"), { disciplines: { none: {} } });
  assert.equal(disciplinesRelationWhere(""), null);
});
